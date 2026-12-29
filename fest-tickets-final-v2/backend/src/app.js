import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { ZodError } from 'zod';
import { db } from './db.js';
import { authRouter, requireUser, requireAdmin } from './auth.js';
import { availability, reserveSeat } from './seats.js';
import { paymentRouter, webhook } from './payments.js';
import { ticketRouter } from './tickets.js';

export const app = express();
app.set('trust proxy', 1);
app.post('/api/webhooks/razorpay', express.raw({ type: 'application/json' }), webhook);
app.use(helmet(), cors({ origin: process.env.CLIENT_ORIGIN }), express.json({ limit: '20kb' }));
app.use('/api/auth', authRouter);
app.use('/api/payments', paymentRouter);
app.use('/api', ticketRouter);

app.get('/api/event', async (req, res) => res.json(await availability()));

app.post('/api/reservations', requireUser, async (req, res) => {
  if (req.user.role !== 'ATTENDEE') return res.status(403).json({ error: 'Attendees only' });
  res.status(201).json(await reserveSeat(req.user.id));
});

app.get('/api/reservations/mine', requireUser, async (req, res) =>
  res.json(await db.reservation.findMany({ where: { userId: req.user.id }, orderBy: { createdAt: 'desc' } })));

app.get('/api/admin/stats', requireUser, requireAdmin, async (req, res) => {
  const [seats, attendees, revenue, checkedIn] = await Promise.all([
    availability(),
    db.user.count({ where: { role: 'ATTENDEE' } }),
    db.payment.aggregate({ where: { status: 'PAID' }, _sum: { amountPaise: true } }),
    db.checkIn.count(),
  ]);
  res.json({ ...seats, attendees, revenuePaise: revenue._sum.amountPaise ?? 0, checkedIn });
});

app.use((error, req, res, next) => {
  if (error instanceof ZodError) return res.status(400).json({ error: error.issues[0].message });
  if (error.code === 'P2002') return res.status(409).json({ error: 'That email is already registered' });
  const status = error.status ?? 500;
  if (status === 500) console.error(error);
  res.status(status).json({ error: status === 500 ? 'Something went wrong. Try again.' : error.message });
});

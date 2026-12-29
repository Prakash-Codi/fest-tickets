import { Router } from 'express';
import QRCode from 'qrcode';
import { z } from 'zod';
import { db } from './db.js';
import { requireUser, requireAdmin } from './auth.js';

export const ticketRouter = Router();
const attendee = { select: { name: true, email: true } };

ticketRouter.get('/bookings/mine', requireUser, async (req, res) =>
  res.json(await db.reservation.findMany({
    where: { userId: req.user.id }, orderBy: { createdAt: 'desc' },
    include: { payments: true, booking: { include: { ticket: { include: { checkIn: true } } } } },
  })));

ticketRouter.get('/tickets/:id/qr', requireUser, async (req, res) => {
  const ticket = await db.ticket.findFirst({
    where: { id: req.params.id, booking: { userId: req.user.id, status: 'CONFIRMED' } },
  });
  if (!ticket) return res.status(404).json({ error: 'Ticket not found' });
  res.type('png').send(await QRCode.toBuffer(ticket.qrToken, { width: 600 }));
});

ticketRouter.post('/admin/checkins', requireUser, requireAdmin, async (req, res) => {
  const { code } = z.object({ code: z.string().trim().min(1).max(100) }).parse(req.body);
  const ticket = await db.ticket.findFirst({
    where: { OR: [{ qrToken: code }, { id: code }] }, include: { booking: { include: { user: attendee } } },
  });
  if (!ticket) return res.status(404).json({ error: 'Invalid ticket' });
  if (ticket.booking.status !== 'CONFIRMED') return res.status(409).json({ error: 'Ticket is cancelled' });
  try {
    // The unique ticketId lets only one of two simultaneous scanners succeed.
    const checkIn = await db.checkIn.create({ data: { ticketId: ticket.id, organizerId: req.user.id } });
    res.status(201).json({ attendee: ticket.booking.user, checkedInAt: checkIn.createdAt });
  } catch (error) {
    if (error.code !== 'P2002') throw error;
    res.status(409).json({ error: 'Already checked in' });
  }
});

ticketRouter.get('/admin/bookings', requireUser, requireAdmin, async (req, res) =>
  res.json(await db.booking.findMany({
    orderBy: { createdAt: 'desc' }, include: { user: attendee, ticket: { select: { id: true, checkIn: true } } },
  })));

ticketRouter.get('/admin/payments', requireUser, requireAdmin, async (req, res) =>
  res.json(await db.payment.findMany({
    orderBy: { createdAt: 'desc' }, include: { reservation: { select: { user: attendee } } },
  })));

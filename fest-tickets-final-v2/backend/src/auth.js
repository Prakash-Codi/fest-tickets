import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { db } from './db.js';

const email = z.string().trim().toLowerCase().email();
const registerBody = z.object({ name: z.string().trim().min(2).max(80), email, password: z.string().min(8).max(72) });
const loginBody = z.object({ email, password: z.string().max(72) });
const passwordBody = z.object({ currentPassword: z.string().max(72), newPassword: z.string().min(10).max(72) });

const session = ({ id, name, email, role, mustChangePassword }) => ({
  token: jwt.sign({ sub: id }, process.env.JWT_SECRET, { expiresIn: '8h' }),
  user: { id, name, email, role, mustChangePassword },
});

export async function requireUser(req, res, next) {
  try {
    const { sub } = jwt.verify(req.headers.authorization?.slice(7), process.env.JWT_SECRET);
    req.user = await db.user.findUnique({ where: { id: sub } });
  } catch (error) {
    if (!['JsonWebTokenError', 'TokenExpiredError'].includes(error.name)) throw error;
  }
  if (!req.user) return res.status(401).json({ error: 'Please sign in' });
  next();
}

export function requireAdmin(req, res, next) {
  if (req.user.role !== 'ADMIN') return res.status(403).json({ error: 'Organizers only' });
  if (process.env.NODE_ENV === 'production' && req.user.mustChangePassword)
    return res.status(403).json({ error: 'Change the demo password first' });
  next();
}

export const authRouter = Router();
authRouter.use(rateLimit({ windowMs: 15 * 60_000, limit: 50, skip: () => process.env.NODE_ENV === 'test' }));

authRouter.post('/register', async (req, res) => {
  const { name, email, password } = registerBody.parse(req.body);
  // Role is never read from the request; the schema default is ATTENDEE.
  const user = await db.user.create({ data: { name, email, passwordHash: await bcrypt.hash(password, 12) } });
  res.status(201).json(session(user));
});

authRouter.post('/login', async (req, res) => {
  const body = loginBody.parse(req.body);
  const user = await db.user.findUnique({ where: { email: body.email } });
  if (!user || !(await bcrypt.compare(body.password, user.passwordHash)))
    return res.status(401).json({ error: 'Wrong email or password' });
  res.json(session(user));
});

authRouter.post('/password', requireUser, async (req, res) => {
  const { currentPassword, newPassword } = passwordBody.parse(req.body);
  if (currentPassword === newPassword || !(await bcrypt.compare(currentPassword, req.user.passwordHash)))
    return res.status(400).json({ error: 'Check your current password and choose a new one' });
  await db.user.update({
    where: { id: req.user.id },
    data: { passwordHash: await bcrypt.hash(newPassword, 12), mustChangePassword: false },
  });
  res.sendStatus(204);
});

import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const db = new PrismaClient();
const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
if (!ADMIN_EMAIL || !ADMIN_PASSWORD) throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD');

// Empty `update` blocks: re-running never resets existing data.
await db.event.upsert({
  where: { id: 1 }, update: {},
  create: { name: 'College Fest', capacity: 100, pricePaise: 19900, holdMinutes: 5 },
});
await db.user.upsert({
  where: { email: ADMIN_EMAIL.toLowerCase() }, update: {},
  create: {
    name: 'Organizer', email: ADMIN_EMAIL.toLowerCase(), role: 'ADMIN',
    passwordHash: await bcrypt.hash(ADMIN_PASSWORD, 12), mustChangePassword: true,
  },
});
await db.$disconnect();

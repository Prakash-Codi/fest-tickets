import { db } from './db.js';

export async function availability(client = db) {
  const event = await client.event.findUniqueOrThrow({ where: { id: 1 } });
  const confirmed = await client.booking.count({ where: { status: 'CONFIRMED' } });
  const reserved = await client.reservation.count({ where: { status: 'HELD', expiresAt: { gt: new Date() } } });
  return { ...event, confirmed, reserved, available: Math.max(0, event.capacity - confirmed - reserved) };
}

export const reserveSeat = (userId) => db.$transaction(async (tx) => {
  // Row lock: reservation attempts queue here, so count-then-insert cannot race.
  await tx.$queryRaw`SELECT id FROM "Event" WHERE id = 1 FOR UPDATE`;
  await tx.reservation.updateMany({
    where: { status: 'HELD', expiresAt: { lte: new Date() } }, data: { status: 'EXPIRED' },
  });

  const held = await tx.reservation.findFirst({ where: { userId, status: 'HELD' } });
  if (held) return held; // double clicks and refreshes reuse the same hold

  const { available, holdMinutes } = await availability(tx);
  if (!available) throw Object.assign(new Error('All seats are booked or on hold'), { status: 409 });
  return tx.reservation.create({
    data: { userId, eventId: 1, expiresAt: new Date(Date.now() + holdMinutes * 60_000) },
  });
}, { maxWait: 15_000, timeout: 15_000 });

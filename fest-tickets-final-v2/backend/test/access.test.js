import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { app } from '../src/app.js';
import { db } from '../src/db.js';
import { reserveSeat, availability } from '../src/seats.js';

Object.assign(process.env, { RAZORPAY_WEBHOOK_SECRET: 'test-secret', RAZORPAY_KEY_ID: 'rzp_test_fake' });
const realFetch = fetch;
globalThis.fetch = (url, options) => {
  if (!String(url).startsWith('https://api.razorpay.com')) return realFetch(url, options);
  return Promise.resolve(Response.json({ items: [{ id: 'pay_1', status: 'captured', amount: 19900 }] }));
};

let server, base;
before(async () => {
  assert.match(process.env.DATABASE_URL, /_test(\?|$)/);
  await db.$executeRaw`TRUNCATE "User" CASCADE`;
  server = app.listen(0);
  base = `http://localhost:${server.address().port}/api`;
});
after(async () => {
  await db.event.update({ where: { id: 1 }, data: { capacity: 100 } });
  server.close();
  await db.$disconnect();
});

const call = (path, body, token, headers) => fetch(base + path, {
  method: body ? 'POST' : 'GET',
  headers: { 'content-type': 'application/json', authorization: `Bearer ${token}`, ...headers },
  body: typeof body === 'string' ? body : body && JSON.stringify(body),
});
const register = async (email) =>
  (await call('/auth/register', { name: 'Test', email, password: 'longpassword' })).json();
const webhook = (orderId) => {
  const body = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { order_id: orderId } } } });
  const signature = crypto.createHmac('sha256', 'test-secret').update(body).digest('hex');
  return call('/webhooks/razorpay', body, '', { 'x-razorpay-signature': signature });
};

test('authentication, last seat, late payment, ticket access and check-in', async () => {
  const a = await register('a@test.dev');
  const b = await register('b@test.dev');
  assert.equal((await call('/auth/login', { email: 'a@test.dev', password: 'wrong' })).status, 401);
  assert.equal((await call('/bookings/mine', null, 'bad-token')).status, 401);
  assert.equal((await call('/webhooks/razorpay', '{}', '', { 'x-razorpay-signature': 'bad' })).status, 400);

  // One seat: the second buyer waits until the first hold expires.
  await db.event.update({ where: { id: 1 }, data: { capacity: 1 } });
  const first = await reserveSeat(a.user.id);
  await assert.rejects(reserveSeat(b.user.id), { status: 409 });
  await db.reservation.update({ where: { id: first.id }, data: { expiresAt: new Date(0) } });
  assert.equal((await availability()).available, 1);
  const second = await reserveSeat(b.user.id);
  for (const [reservationId, razorpayOrderId] of [[first.id, 'order_a'], [second.id, 'order_b']])
    await db.payment.create({ data: { reservationId, razorpayOrderId, amountPaise: 19900 } });

  // A pays late while B holds the only seat, so A is refunded and B is booked.
  await webhook('order_a');
  await webhook('order_b');
  const late = await db.payment.findUnique({ where: { razorpayOrderId: 'order_a' } });
  assert.equal(late.status, 'REFUNDED');

  const ticket = await db.ticket.findFirstOrThrow();
  assert.equal((await call(`/tickets/${ticket.id}/qr`, null, a.token)).status, 404);
  assert.equal((await call(`/tickets/${ticket.id}/qr`, null, b.token)).status, 200);

  await db.user.update({ where: { id: a.user.id }, data: { role: 'ADMIN' } });
  assert.equal((await call('/admin/checkins', { code: 'nope' }, a.token)).status, 404);
  assert.equal((await call('/admin/checkins', { code: ticket.qrToken }, a.token)).status, 201);
  assert.equal((await call('/admin/checkins', { code: ticket.id }, a.token)).status, 409);
});

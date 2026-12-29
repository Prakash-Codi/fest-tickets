import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { app } from '../src/app.js';
import { db } from '../src/db.js';
import { reserveSeat } from '../src/seats.js';

process.env.RAZORPAY_WEBHOOK_SECRET = 'test-secret';
process.env.RAZORPAY_KEY_ID = 'rzp_test_fake';
const realFetch = fetch;
globalThis.fetch = (url, options) => String(url).startsWith('https://api.razorpay.com')
  ? Promise.resolve(Response.json({ items: [{ id: 'pay_1', status: 'captured', amount: 19900 }] }))
  : realFetch(url, options);
after(() => db.$disconnect());

test('duplicate webhooks create one ticket, which checks in once', async (t) => {
  assert.match(process.env.DATABASE_URL, /_test(\?|$)/);
  await db.$executeRaw`TRUNCATE "User" CASCADE`;
  const server = app.listen(0);
  t.after(() => server.close());
  const url = `http://localhost:${server.address().port}/api`;
  const user = await db.user.create({ data: { name: 'A', email: 'a@test.dev', passwordHash: 'x' } });
  const { id } = await reserveSeat(user.id);
  await db.payment.create({ data: { reservationId: id, razorpayOrderId: 'order_1', amountPaise: 19900 } });

  const body = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { order_id: 'order_1' } } } });
  const signature = crypto.createHmac('sha256', 'test-secret').update(body).digest('hex');
  const hook = () => fetch(`${url}/webhooks/razorpay`, {
    method: 'POST', body, headers: { 'content-type': 'application/json', 'x-razorpay-signature': signature },
  });
  await Promise.all([hook(), hook()]);
  assert.equal(await db.ticket.count(), 1);

  const { id: ticketId } = await db.ticket.findFirstOrThrow();
  const scan = () => db.checkIn.create({ data: { ticketId, organizerId: user.id } });
  const scans = await Promise.allSettled([scan(), scan()]);
  assert.equal(scans.filter((s) => s.status === 'fulfilled').length, 1);
});

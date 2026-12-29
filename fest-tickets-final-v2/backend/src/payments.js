import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { db } from './db.js';
import { requireUser } from './auth.js';
import { availability } from './seats.js';

const fail = (status, message) => Object.assign(new Error(message), { status });
const signed = (data, secret, signature = '') => {
  if (!secret) throw new Error('Razorpay secret is not set');
  const expected = Buffer.from(crypto.createHmac('sha256', secret).update(data).digest('hex'));
  const given = Buffer.from(signature);
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
};

async function razorpay(path, body) {
  const { RAZORPAY_KEY_ID: id, RAZORPAY_KEY_SECRET: secret } = process.env;
  if (!id?.startsWith('rzp_test_')) throw fail(503, 'Test Mode payments are not configured');
  const res = await fetch(`https://api.razorpay.com/v1/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`, 'content-type': 'application/json' },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw fail(502, 'Payment provider error. Check your payment status before retrying.');
  return res.json();
}

// Books a paid order exactly once, or marks it for refund if no seat is left.
const settle = (orderId, paymentId) => db.$transaction(async (tx) => {
  await tx.$queryRaw`SELECT id FROM "Event" WHERE id = 1 FOR UPDATE`;
  const payment = await tx.payment.findUnique({
    where: { razorpayOrderId: orderId }, include: { reservation: { include: { booking: true } } },
  });
  if (['PAID', 'REFUND_DUE', 'REFUNDED'].includes(payment.status)) return payment;

  const { reservation: r } = payment;
  let status = 'REFUND_DUE';
  if (!r.booking) {
    await tx.reservation.updateMany({
      where: { userId: r.userId, status: 'HELD', id: { not: r.id } }, data: { status: 'CANCELLED' },
    });
    const live = r.status === 'HELD' && r.expiresAt > new Date();
    if (live || (await availability(tx)).available > 0) {
      await tx.reservation.update({ where: { id: r.id }, data: { status: 'CONFIRMED' } });
      await tx.booking.create({ data: {
        userId: r.userId, reservationId: r.id,
        ticket: { create: { qrToken: crypto.randomBytes(32).toString('base64url') } },
      } });
      status = 'PAID';
    }
  }
  return tx.payment.update({ where: { id: payment.id }, data: { status, razorpayPaymentId: paymentId } });
}, { maxWait: 15_000, timeout: 15_000 });

// Razorpay's records are the source of truth for verify, webhook and status checks.
async function reconcile(orderId) {
  let payment = await db.payment.findUnique({ where: { razorpayOrderId: orderId } });
  if (!payment) return null;
  const { items } = await razorpay(`orders/${orderId}/payments`);
  const paid = items.find((p) => ['captured', 'refunded'].includes(p.status) && p.amount === payment.amountPaise);
  const update = (data) => db.payment.update({ where: { id: payment.id }, data });
  if (!paid) return items.some((p) => p.status === 'authorized') ? update({ status: 'PENDING' }) : payment;
  if (paid.status === 'refunded') return update({ status: 'REFUNDED', razorpayPaymentId: paid.id });
  payment = await settle(orderId, paid.id);
  if (payment.status !== 'REFUND_DUE') return payment;
  await razorpay(`payments/${paid.id}/refund`, { amount: payment.amountPaise });
  return update({ status: 'REFUNDED' });
}

async function ownPayment(orderId, userId) {
  const found = await db.payment.findFirst({ where: { razorpayOrderId: orderId, reservation: { userId } } });
  if (!found) throw fail(404, 'Payment not found');
}

export const paymentRouter = Router();
paymentRouter.use(requireUser);

paymentRouter.post('/order', async (req, res) => {
  const { reservationId } = z.object({ reservationId: z.string().uuid() }).parse(req.body);
  const order = await db.$transaction(async (tx) => {
    // Lock this reservation so a double click cannot create two orders.
    await tx.$queryRaw`SELECT id FROM "Reservation" WHERE id = ${reservationId} FOR UPDATE`;
    const r = await tx.reservation.findFirst({
      where: { id: reservationId, userId: req.user.id, status: 'HELD', expiresAt: { gt: new Date() } },
      include: { event: true, payments: true },
    });
    if (!r) throw fail(409, 'This reservation has expired. Reserve again.');
    let payment = r.payments[0];
    if (!payment) {
      const created = await razorpay('orders', { amount: r.event.pricePaise, currency: 'INR', receipt: r.id });
      payment = await tx.payment.create({ data: { reservationId, razorpayOrderId: created.id, amountPaise: r.event.pricePaise } });
    }
    return { orderId: payment.razorpayOrderId, amount: payment.amountPaise, currency: 'INR', expiresAt: r.expiresAt };
  }, { timeout: 15_000 });
  res.json({ ...order, keyId: process.env.RAZORPAY_KEY_ID });
});

paymentRouter.post('/verify', async (req, res) => {
  const b = z.object({
    razorpay_order_id: z.string(), razorpay_payment_id: z.string(), razorpay_signature: z.string(),
  }).parse(req.body);
  await ownPayment(b.razorpay_order_id, req.user.id);
  if (!signed(`${b.razorpay_order_id}|${b.razorpay_payment_id}`, process.env.RAZORPAY_KEY_SECRET, b.razorpay_signature))
    throw fail(400, 'Payment signature is invalid');
  res.json({ status: (await reconcile(b.razorpay_order_id)).status });
});

// Used after a timeout or page refresh.
paymentRouter.get('/:orderId', async (req, res) => {
  await ownPayment(req.params.orderId, req.user.id);
  res.json({ status: (await reconcile(req.params.orderId)).status });
});

export async function webhook(req, res) {
  if (!signed(req.body, process.env.RAZORPAY_WEBHOOK_SECRET, req.get('x-razorpay-signature')))
    throw fail(400, 'Bad signature');
  const { event, payload } = JSON.parse(req.body);
  const orderId = payload.payment?.entity.order_id;
  if (orderId && ['payment.captured', 'order.paid'].includes(event)) await reconcile(orderId);
  if (orderId && event === 'payment.failed') await db.payment.updateMany({
    where: { razorpayOrderId: orderId, status: { in: ['CREATED', 'PENDING'] } }, data: { status: 'FAILED' },
  });
  res.sendStatus(200);
}

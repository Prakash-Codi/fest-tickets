# College Fest Tickets

College fest ticketing with timed seat holds, Razorpay Test Mode and QR entry.

## Run (Node 20.6+, PostgreSQL)
    cd backend
    npm install
    cp .env.example .env          # set DATABASE_URL and JWT_SECRET
    npx prisma migrate dev --name init
    npm run seed
    npm start

## Test
Create `.env.test` with a database ending in `_test`, apply migrations and seed it, then `npm test`.

## API
| Method | Path | Access |
|---|---|---|
| POST | /api/auth/register, /api/auth/login | public |
| POST | /api/auth/password | signed in |
| GET | /api/event | public |
| POST | /api/reservations | attendee |
| GET | /api/reservations/mine | attendee's own |
| GET | /api/admin/stats | admin |

## Concurrency
Each reservation transaction locks the event row (`SELECT ... FOR UPDATE`), then expires old holds,
counts confirmed plus active seats and inserts. Requests run one at a time, so seat 101 cannot be sold.
Expired holds stop counting immediately, with no cron job.

## Payments and tickets
| Method | Path | Access |
|---|---|---|
| POST | /api/payments/order, /api/payments/verify | owner |
| GET | /api/payments/:orderId (recheck status) | owner |
| POST | /api/webhooks/razorpay | signed by Razorpay |
| GET | /api/bookings/mine, /api/tickets/:id/qr | owner |
| POST | /api/admin/checkins (`code`: QR value or ticket ID) | admin |
| GET | /api/admin/bookings, /api/admin/payments | admin |

Razorpay setup: use Test Mode keys, enable automatic capture, and add a webhook to
`/api/webhooks/razorpay` for `payment.captured`, `order.paid` and `payment.failed`.
A payment arriving after its hold expired still gets a seat if one is free; otherwise it is refunded.

## Frontend
    cd frontend
    npm install
    cp .env.example .env
    npm run dev

Deploy on Vercel: root directory `frontend`, set `VITE_API_URL` to the backend URL (no trailing slash), then set the backend `CLIENT_ORIGIN` to the Vercel URL.

## Architecture
React (Vercel) calls an Express API (Render), which uses PostgreSQL through Prisma and talks to Razorpay.

## Booking lifecycle
1. A seat is held for 5 minutes (`HELD`).
2. The server creates the Razorpay order and fixes the price.
3. Verify, webhook and status check all ask Razorpay whether the money was captured.
4. One locked transaction confirms the reservation and creates the booking and ticket.
5. A late payment with no free seat is refunded.
6. The organizer scans the ticket; a unique constraint allows one check-in.

## Environment variables
See `backend/.env.example` and `frontend/.env.example`.

## Known limits
- Check-in and booking data refresh every 5 seconds rather than by push.
- A database outage returns a generic error; retry once it is back.
- No password reset or ticket cancellation screen.

## Author
YOUR_NAME

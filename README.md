# College Fest Tickets

**Status: phase 1 of 4.** Backend only: auth, roles, initial setup, timed seat holds, admin stats.
Next: (2) Razorpay, QR tickets, check-in; (3) React UI; (4) full tests, docs, deployment.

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

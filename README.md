# College Fest Tickets

A ticket booking and entry system for a college fest. Students hold one of 100 seats, pay ₹199 through Razorpay (Test Mode) and get a QR ticket. Organizers watch bookings and check people in at the gate.

## Features
**Attendees**
- Sign up, sign in and see seats left on a live 100-seat map
- Seat held for 5 minutes while paying
- QR ticket to download, plus booking and payment history

**Organizers**
- Bookings, payments, revenue and check-in figures from real data
- QR check-in by camera or ticket ID, once per ticket

## How to use it
**Book a ticket**
1. Choose **Sign in**, then **Create an account**.
2. On the home page, choose **Book a seat**, then **Reserve my seat**.
3. Choose **Pay with Razorpay** within 5 minutes.
4. Open **My tickets** and download your QR code.

**Test payments (no real money):** pick Netbanking and press Success or Failure on the mock page, or use the UPI ID `success@razorpay` or `failure@razorpay` if UPI is offered.

**Run the gate**
1. Sign in with the organizer account (`ADMIN_EMAIL` and `ADMIN_PASSWORD`).
2. Change the password when the dashboard asks.
3. Choose **Scan with camera**, or type the ticket ID and choose **Verify ticket**.

## Tech stack
React, Vite, CSS, Node.js, Express, PostgreSQL, Prisma, JWT, bcrypt, Razorpay.

## Run locally
You need Node.js 22, PostgreSQL and Razorpay Test Mode keys.

Backend:

    cd backend
    npm install
    cp .env.example .env      # fill in the values
    npx prisma db push
    npm run seed
    npm start

Frontend, in a second terminal:

    cd frontend
    npm install
    cp .env.example .env
    npm run dev

Open http://localhost:5173.

## Environment variables
| Name | Where | Purpose |
|---|---|---|
| DATABASE_URL | backend | PostgreSQL connection |
| JWT_SECRET | backend | 32+ random characters |
| CLIENT_ORIGIN | backend | Frontend address, no trailing slash |
| ADMIN_EMAIL, ADMIN_PASSWORD | backend | First organizer account |
| RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET | backend | Test Mode keys |
| RAZORPAY_WEBHOOK_SECRET | backend | Webhook signature check |
| VITE_API_URL | frontend | Backend address, no trailing slash |
| VITE_EVENT_DATE | frontend | Optional, for the countdown |

## Deploy
1. **Render:** create a PostgreSQL database and a Web Service with root directory `backend`.
   Build: `npm install --include=dev && npx prisma db push && node prisma/seed.js`. Start: `node src/server.js`.
   Add the backend variables and `NODE_ENV=production`. Use a strong `ADMIN_PASSWORD`.
2. **Vercel:** import the repository with root directory `frontend` and add the frontend variables.
3. Set `CLIENT_ORIGIN` on Render to the Vercel address.
4. In Razorpay, enable automatic capture and add a webhook to `<backend>/api/webhooks/razorpay`
   for `payment.captured`, `order.paid` and `payment.failed`.

## Tests
GitHub Actions runs them on every push. Locally, create `backend/.env.test` pointing to a database
ending in `_test` (tests erase its data), apply the schema and seed, then run `npm test`.

## How it works
React calls an Express API, which stores data in PostgreSQL and talks to Razorpay.

Tables: User, Event, Reservation, Booking, Payment, Ticket, CheckIn (`backend/prisma/schema.prisma`).

- **No overbooking:** reservations and payment confirmations lock the event row and count seats one at a time.
- **Payments:** the server sets the price and asks Razorpay whether money was captured. Repeated webhooks create one ticket.
- **Late payment:** it gets a seat if one is free, otherwise a refund is requested.
- **Check-in:** a unique database constraint allows one per ticket.

## API (all under /api)
| Endpoint | Access |
|---|---|
| POST /auth/register, /auth/login; GET /event | public |
| POST /auth/password | signed in |
| POST /reservations; GET /reservations/mine | signed in |
| POST /payments/order, /payments/verify; GET /payments/:orderId | owner |
| GET /bookings/mine, /tickets/:id/qr | owner |
| GET /admin/stats, /admin/bookings, /admin/payments; POST /admin/checkins | admin |
| POST /webhooks/razorpay | signed by Razorpay |

## Known limits
No password reset or ticket cancellation. Figures refresh every 5 seconds. Migration files are not included yet.

## Credits
See [CREDITS.md](CREDITS.md).


import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { app } from '../src/app.js';
import { db } from '../src/db.js';
import { reserveSeat, availability } from '../src/seats.js';

let server, url;
before(async () => {
  // These tests delete data, so they only run on a *_test database.
  assert.match(process.env.DATABASE_URL, /_test(\?|$)/);
  await db.reservation.deleteMany({ where: { booking: null } });
  await db.user.deleteMany({ where: { role: 'ATTENDEE' } });
  server = app.listen(0);
  url = `http://localhost:${server.address().port}/api`;
});
after(async () => { server.close(); await db.$disconnect(); });

test('registration cannot create an admin', async () => {
  const res = await fetch(`${url}/auth/register`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Test', email: 'a@test.dev', password: 'longpassword', role: 'ADMIN' }),
  });
  const { token, user } = await res.json();
  assert.equal(user.role, 'ATTENDEE');
  const stats = await fetch(`${url}/admin/stats`, { headers: { authorization: `Bearer ${token}` } });
  assert.equal(stats.status, 403);
});

test('150 simultaneous buyers get exactly 100 seats', async () => {
  const users = await Promise.all(Array.from({ length: 150 }, (_, i) =>
    db.user.create({ data: { name: `U${i}`, email: `u${i}@test.dev`, passwordHash: 'x' } })));
  const results = await Promise.allSettled(users.map((u) => reserveSeat(u.id)));
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 100);
  assert.equal((await availability()).available, 0);
});

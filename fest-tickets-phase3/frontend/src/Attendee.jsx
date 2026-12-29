import { useEffect, useState } from 'react';
import { api, rupees, formData } from './api.js';

export function Auth({ user, signIn, notify }) {
  const [isNew, setNew] = useState(false);
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    const body = formData(e);
    setBusy(true);
    try {
      const session = await api(`/auth/${isNew ? 'register' : 'login'}`, body);
      signIn(session);
      if (location.hash === '#/login') location.hash = session.user.role === 'ADMIN' ? '#/admin' : '#/';
    } catch (err) { notify(err.message); setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="narrow">
      <h2>{isNew ? 'Create your account' : 'Sign in'}</h2>
      {isNew && <label>Name<input name="name" required minLength="2" /></label>}
      <label>Email<input name="email" type="email" required /></label>
      <label>Password<input name="password" type="password" required minLength={isNew ? 8 : 1} /></label>
      <button disabled={busy}>{isNew ? 'Create account' : 'Sign in'}</button>
      <button type="button" className="plain" onClick={() => setNew(!isNew)}>{isNew ? 'I already have an account' : 'Create an account'}</button>
    </form>
  );
}

const loadCheckout = () => window.Razorpay || new Promise((resolve, reject) => {
  const script = Object.assign(document.createElement('script'),
    { src: 'https://checkout.razorpay.com/v1/checkout.js', onload: resolve, onerror: () => reject(new Error('Could not load Razorpay')) });
  document.body.append(script);
});

export function Book({ user, notify }) {
  const [hold, setHold] = useState();
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api('/reservations/mine').then((list) =>
      setHold(list.find((r) => r.status === 'HELD' && new Date(r.expiresAt) > Date.now()) || null), (e) => notify(e.message));
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const left = hold ? Math.max(0, Math.floor((new Date(hold.expiresAt) - now) / 1000)) : 0;

  const reserve = async () => {
    setBusy(true);
    try { setHold(await api('/reservations', {})); } catch (e) { notify(e.message); }
    setBusy(false);
  };
  const pay = async () => {
    setBusy(true);
    try {
      const order = await api('/payments/order', { reservationId: hold.id });
      await loadCheckout();
      new window.Razorpay({
        key: order.keyId, order_id: order.orderId, amount: order.amount, currency: order.currency,
        name: 'College Fest', prefill: { name: user.name, email: user.email }, timeout: left,
        handler: async (response) => {
          try {
            const { status } = await api('/payments/verify', response);
            notify(status === 'PAID' ? 'Seat booked' : `Payment status: ${status.toLowerCase()}`);
          } catch { notify('Could not confirm yet. Check the status below before paying again.'); }
          location.hash = '#/tickets';
        },
        modal: { ondismiss: () => setBusy(false) },
      }).open();
    } catch (e) { notify(e.message); setBusy(false); }
  };

  if (hold === undefined) return <p>Checking your reservation…</p>;
  return (
    <section className="narrow">
      <ol className="steps"><li className={left ? '' : 'on'}>Reserve</li><li className={left ? 'on' : ''}>Pay</li><li>Get ticket</li></ol>
      {left ? (<>
        <h2>Your seat is held</h2>
        <p className="clock" role="timer">{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</p>
        <button onClick={pay} disabled={busy}>Pay with Razorpay</button>
      </>) : (<>
        <h2>{hold ? 'Your hold expired' : 'Reserve a seat'}</h2>
        <button onClick={reserve} disabled={busy}>Reserve my seat</button>
      </>)}
    </section>
  );
}

function Qr({ id }) {
  const [src, setSrc] = useState('');
  useEffect(() => { api(`/tickets/${id}/qr`, null, true).then((b) => setSrc(URL.createObjectURL(b)), () => {}); }, [id]);
  return src ? (<><img src={src} alt="Entry QR code" /><a href={src} download={`ticket-${id}.png`}>Download ticket</a></>) : <p>Loading QR…</p>;
}

export function Tickets({ notify }) {
  const [list, setList] = useState();
  const load = () => api('/bookings/mine').then(setList, (e) => notify(e.message));
  useEffect(() => { load(); }, []);
  if (!list) return <p>Loading your tickets…</p>;
  const shown = list.filter((r) => r.booking || r.payments.length);
  const check = async (orderId) => {
    try { notify(`Payment status: ${(await api(`/payments/${orderId}`)).status.toLowerCase()}`); await load(); }
    catch (e) { notify(e.message); }
  };
  return (
    <section>
      <h2>My tickets</h2>
      {!shown.length && <p>No bookings yet. <a href="#/book">Book a seat</a></p>}
      {shown.map((r) => (
        <article className="stub" key={r.id}>
          <div>
            <h3>{r.booking ? 'Entry for one' : 'Payment not confirmed'}</h3>
            <p>{new Date(r.createdAt).toLocaleString('en-IN')}</p>
            {r.payments.map((p) => <p key={p.id}>{rupees(p.amountPaise)}, {p.status.toLowerCase().replace('_', ' ')}</p>)}
            {r.booking?.ticket && <p className="code">Ticket ID: {r.booking.ticket.id}</p>}
            {r.booking?.ticket?.checkIn && <p><b>Checked in</b></p>}
            {!r.booking && r.payments[0]?.status !== 'REFUNDED' && <button onClick={() => check(r.payments[0].razorpayOrderId)}>Check payment status</button>}
          </div>
          {r.booking?.ticket && <div><Qr id={r.booking.ticket.id} /></div>}
        </article>
      ))}
    </section>
  );
}

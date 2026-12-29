import { useEffect, useState } from 'react';
import { api, rupees } from './api.js';

export default function Home({ admin }) {
  const [event, setEvent] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const load = () => api('/event').then((e) => { setEvent(e); setError(''); }, (e) => setError(e.message));
    load();
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, []);
  if (!event) return <p>{error ? 'Cannot reach the ticket server. Retrying…' : 'Loading seats…'}</p>;

  const date = import.meta.env.VITE_EVENT_DATE;
  const days = date && Math.ceil((new Date(date) - Date.now()) / 86_400_000);
  return (
    <section className="hero">
      <div>
        <h1>{event.name}</h1>
        <p className="lead">{event.capacity} seats. One night on campus. Book yours and walk in with a QR ticket.</p>
        {days > 0 && <p><b>{days} days to go</b>, {new Date(date).toLocaleDateString('en-IN', { dateStyle: 'full' })}</p>}
        {!admin && (event.available
          ? <a className="button" href="#/book">Book a seat for {rupees(event.pricePaise)}</a>
          : <p><b>All seats are booked or on hold.</b> Held seats can free up within {event.holdMinutes} minutes.</p>)}
        <p>Your seat is held for {event.holdMinutes} minutes while you pay.</p>
      </div>
      <figure>
        <div className="seats" aria-hidden="true">
          {Array.from({ length: event.capacity }, (_, i) =>
            <i key={i} className={i < event.confirmed ? 'sold' : i < event.confirmed + event.reserved ? 'held' : ''} />)}
        </div>
        <figcaption><b>{event.available}</b> free, {event.reserved} on hold, {event.confirmed} booked</figcaption>
      </figure>
    </section>
  );
}

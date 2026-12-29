import { useEffect, useRef, useState } from 'react';
import { Html5QrcodeScanner } from 'html5-qrcode';
import { api, rupees, formData } from './api.js';

function Scanner({ onCode }) {
  const last = useRef('');
  useEffect(() => {
    const scanner = new Html5QrcodeScanner('reader', { fps: 8, qrbox: 220 }, false);
    scanner.render((code) => { if (code !== last.current) { last.current = code; onCode(code); } });
    return () => { scanner.clear().catch(() => {}); };
  }, []);
  return <div id="reader" />;
}

export default function Admin({ user, signIn, notify }) {
  const [data, setData] = useState();
  const [camera, setCamera] = useState(false);
  const [result, setResult] = useState('');
  const load = () => Promise.all([api('/admin/stats'), api('/admin/bookings'), api('/admin/payments')])
    .then(([stats, bookings, payments]) => setData({ stats, bookings, payments }), (e) => notify(e.message));
  useEffect(() => { load(); const t = setInterval(load, 5000); return () => clearInterval(t); }, []);

  const checkIn = async (code) => {
    try { setResult(`✅ Let in ${(await api('/admin/checkins', { code })).attendee.name}`); load(); }
    catch (e) { setResult(`⛔ ${e.message}`); }
  };
  const changePassword = async (e) => {
    try {
      await api('/auth/password', formData(e));
      signIn(null);
      notify('Password changed. Sign in again.');
    } catch (err) { notify(err.message); }
  };

  return (
    <section>
      <h2>Organizer dashboard</h2>
      {user.mustChangePassword && (
        <form onSubmit={changePassword} className="narrow">
          <p><b>Change the demo password before going live.</b></p>
          <label>Current password<input name="currentPassword" type="password" required /></label>
          <label>New password<input name="newPassword" type="password" minLength="10" required /></label>
          <button>Change password</button>
        </form>
      )}
      {!data ? <p>Loading figures…</p> : (<>
        <dl>
          {[['Registered', data.stats.attendees], ['Booked', data.stats.confirmed], ['On hold', data.stats.reserved],
            ['Free', data.stats.available], ['Revenue', rupees(data.stats.revenuePaise)], ['Checked in', data.stats.checkedIn]]
            .map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
        <meter max={data.stats.capacity} value={data.stats.confirmed} aria-label="Seats booked" />
        <h3>Payments by status</h3>
        {!data.payments.length && <p>The chart appears after the first payment.</p>}
        {[...new Set(data.payments.map((p) => p.status))].map((status) => {
          const count = data.payments.filter((p) => p.status === status).length;
          return (
            <div className="bar" key={status} title={`${count} of ${data.payments.length} payments`}>
              <span>{status.toLowerCase().replace('_', ' ')}</span>
              <i style={{ width: `${(count / data.payments.length) * 60}%` }} /><b>{count}</b>
            </div>
          );
        })}
      </>)}
      <h3>Check in</h3>
      <button onClick={() => setCamera(!camera)}>{camera ? 'Stop camera' : 'Scan with camera'}</button>
      {camera && <Scanner onCode={checkIn} />}
      <form className="narrow" onSubmit={(e) => { checkIn(formData(e).code); e.target.reset(); }}>
        <label>Ticket ID<input name="code" required /></label><button>Verify ticket</button>
      </form>
      <p role="status"><b>{result}</b></p>
      {data && (<>
        <h3>Attendees</h3>
        <div className="scroll"><table><tbody>
          {data.bookings.map((b) => <tr key={b.id}><td>{b.user.name}</td><td>{b.user.email}</td><td>{b.ticket?.checkIn ? 'Checked in' : 'Not yet'}</td></tr>)}
        </tbody></table>{!data.bookings.length && <p>No bookings yet.</p>}</div>
        <h3>Transactions</h3>
        <div className="scroll"><table><tbody>
          {data.payments.map((p) => <tr key={p.id}><td>{p.reservation.user.name}</td><td>{rupees(p.amountPaise)}</td><td>{p.status}</td><td>{p.razorpayOrderId}</td></tr>)}
        </tbody></table>{!data.payments.length && <p>No payments yet.</p>}</div>
      </>)}
    </section>
  );
}

import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import Home from './Home.jsx';
import { Auth, Book, Tickets } from './Attendee.jsx';
import Admin from './Admin.jsx';
import './styles.css';

function App() {
  const [page, setPage] = useState(location.hash);
  const [user, setUser] = useState(() => JSON.parse(sessionStorage.getItem('user')));
  const [toast, setToast] = useState('');
  useEffect(() => { addEventListener('hashchange', () => setPage(location.hash)); }, []);
  useEffect(() => { const t = setTimeout(setToast, 5000, ''); return () => clearTimeout(t); }, [toast]);

  const signIn = (s) => {
    if (s) { sessionStorage.setItem('token', s.token); sessionStorage.setItem('user', JSON.stringify(s.user)); }
    else sessionStorage.clear();
    setUser(s?.user ?? null);
  };
  const props = { user, signIn, notify: setToast };
  const admin = user?.role === 'ADMIN';
  let view = <Home admin={admin} />;
  if (page === '#/login' || (!user && ['#/book', '#/tickets', '#/admin'].includes(page))) view = <Auth {...props} />;
  else if (page === '#/book' && !admin) view = <Book {...props} />;
  else if (page === '#/tickets' && !admin) view = <Tickets {...props} />;
  else if (page === '#/admin' && admin) view = <Admin {...props} />;

  return (<>
    <nav>
      <a className="brand" href="#/">College Fest</a>
      {user && <a href={admin ? '#/admin' : '#/tickets'}>{admin ? 'Dashboard' : 'My tickets'}</a>}
      {user ? <button className="plain" onClick={() => { signIn(null); location.hash = '#/'; }}>Sign out</button> : <a href="#/login">Sign in</a>}
    </nav>
    <main key={page}>{view}</main>
    <footer>Built by YOUR_NAME</footer>
    {toast && <p className="toast" role="status">{toast}</p>}
  </>);
}
createRoot(document.getElementById('root')).render(<App />);

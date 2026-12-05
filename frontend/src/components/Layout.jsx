import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router';
import { useAuth } from '../auth.jsx';
import { Logo } from './ui.jsx';

export default function Layout() {
  const { student, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  const links = student
    ? [
        ['/sections', 'Sections'],
        ['/registrations', 'My Registrations'],
        ['/progress', 'Progress'],
        ['/status', 'System Status'],
      ]
    : [['/status', 'System Status']];

  return (
    <div className="app">
      <header className="topbar">
        <div className="container topbar-inner">
          <Link to="/" className="brand" onClick={() => setOpen(false)}>
            <Logo size={34} />
            <span className="brand-text">
              <span className="brand-name">FairSeat</span>
              <span className="brand-tagline">A fair seat instead of a 502.</span>
            </span>
          </Link>

          <button
            type="button"
            className="nav-toggle"
            aria-label="Toggle navigation"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            <span />
            <span />
            <span />
          </button>

          <nav className={`nav ${open ? 'nav-open' : ''}`} aria-label="Main">
            {links.map(([to, label]) => (
              <NavLink key={to} to={to} onClick={() => setOpen(false)} className={({ isActive }) => (isActive ? 'active' : undefined)}>
                {label}
              </NavLink>
            ))}
            {student ? (
              <div className="user-chip">
                <span className="avatar" aria-hidden="true">{student.name.charAt(0)}</span>
                <span className="user-meta">
                  <span className="user-name">{student.name}</span>
                  <span className="user-id">{student.studentId}</span>
                </span>
                <button
                  type="button"
                  className="btn btn-small btn-ghost"
                  onClick={() => {
                    logout();
                    navigate('/login');
                  }}
                >
                  Sign out
                </button>
              </div>
            ) : (
              <Link to="/login" className="btn btn-small btn-primary" onClick={() => setOpen(false)}>
                Sign in
              </Link>
            )}
          </nav>
        </div>
      </header>

      <main className="container main">
        <Outlet />
      </main>

      <footer className="footer">
        <div className="container footer-inner">
          <span>FairSeat · CSE472 Cloud Computing · Independent University, Bangladesh</span>
          <span className="muted">All data is mock data. No real IUB student information.</span>
        </div>
      </footer>
    </div>
  );
}

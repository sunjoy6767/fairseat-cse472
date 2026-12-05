import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../auth.jsx';
import { Logo } from '../components/ui.jsx';

const DEMO_ACCOUNTS = [
  { id: '2390001', label: 'Senior student', hint: 'Missing CSE305, failed CSE309' },
  { id: '2390002', label: 'Second-semester student', hint: 'Most courses still locked' },
];

export default function LoginPage() {
  const { session, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [studentId, setStudentId] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  if (session) return <Navigate to={location.state?.from ?? '/sections'} replace />;

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(studentId.trim(), password);
      navigate(location.state?.from ?? '/sections', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-page">
      <section className="login-hero">
        <div className="login-hero-inner">
          <div className="brand brand-light">
            <Logo size={44} />
            <span className="brand-text">
              <span className="brand-name">FairSeat</span>
              <span className="brand-tagline">A fair seat instead of a 502.</span>
            </span>
          </div>
          <h1>Advising day, without the meltdown.</h1>
          <p>
            Thousands of students click <em>Register</em> in the same minute. FairSeat puts every click into a fair,
            durable queue and assigns seats atomically, so the portal stays up and a section can never be overbooked.
          </p>
          <ul className="hero-points">
            <li><strong>Fair waiting room</strong> · requests are queued in order, never lost</li>
            <li><strong>Atomic seats</strong> · conditional writes, overbook count = 0</li>
            <li><strong>Elastic</strong> · built for AWS Auto Scaling, SQS and DynamoDB</li>
          </ul>
        </div>
      </section>

      <section className="login-panel">
        <form className="card login-card" onSubmit={submit} noValidate>
          <h2>Sign in</h2>
          <p className="muted">Use your student ID. This is a demo with mock data.</p>

          <label className="field">
            <span>Student ID</span>
            <input
              inputMode="numeric"
              autoComplete="username"
              placeholder="e.g. 2390001"
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              required
            />
          </label>
          <label className="field">
            <span>Password</span>
            <input
              type="password"
              autoComplete="current-password"
              placeholder="••••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>

          {error && <div className="alert alert-error" role="alert">{error}</div>}

          <button className="btn btn-primary btn-block" disabled={busy || !studentId || !password}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>

          <div className="demo-accounts">
            <span className="muted small">Demo accounts (password <code>fairseat123</code>)</span>
            {DEMO_ACCOUNTS.map((a) => (
              <button
                key={a.id}
                type="button"
                className="demo-account"
                onClick={() => {
                  setStudentId(a.id);
                  setPassword('fairseat123');
                }}
              >
                <strong>{a.id}</strong> · {a.label}
                <span className="muted small">{a.hint}</span>
              </button>
            ))}
          </div>
        </form>
      </section>
    </div>
  );
}

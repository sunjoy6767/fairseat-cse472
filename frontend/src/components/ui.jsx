// Small presentational building blocks.

export function Logo({ size = 32 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="currentColor" />
      <path d="M20 14h24a4 4 0 0 1 4 4v18H16V18a4 4 0 0 1 4-4z" fill="#93c5fd" />
      <rect x="12" y="36" width="40" height="8" rx="3" fill="#fff" />
      <rect x="16" y="44" width="5" height="10" rx="2" fill="#fff" />
      <rect x="43" y="44" width="5" height="10" rx="2" fill="#fff" />
      <path d="M25 25l5 5 9-10" fill="none" stroke="#1e3a8a" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Spinner({ label = 'Loading…' }) {
  return (
    <div className="spinner-wrap" role="status">
      <span className="spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function ErrorBanner({ error, onRetry }) {
  if (!error) return null;
  return (
    <div className="alert alert-error" role="alert">
      <strong>Something went wrong.</strong> {error.message}
      {onRetry && (
        <button type="button" className="btn btn-small btn-ghost" onClick={() => onRetry()}>
          Retry
        </button>
      )}
    </div>
  );
}

export function SeatsBadge({ seatsLeft, capacity }) {
  let tone = 'ok';
  let text = `${seatsLeft} of ${capacity} seats left`;
  if (seatsLeft <= 0) {
    tone = 'full';
    text = 'Full';
  } else if (seatsLeft <= 3) {
    tone = 'low';
    text = `Only ${seatsLeft} left`;
  }
  return <span className={`badge badge-${tone}`}>{text}</span>;
}

const STATUS_LABELS = {
  queued: 'In queue',
  confirmed: 'Confirmed',
  full: 'Section full',
  duplicate: 'Already registered',
  prereq_missing: 'Prerequisite missing',
  error: 'Error',
};

export function StatusPill({ status }) {
  return <span className={`pill pill-${status}`}>{STATUS_LABELS[status] ?? status}</span>;
}

export function EmptyState({ title, children }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      {children}
    </div>
  );
}

export function PageHeader({ title, subtitle, children }) {
  return (
    <div className="page-header">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
      </div>
      {children && <div className="page-actions">{children}</div>}
    </div>
  );
}

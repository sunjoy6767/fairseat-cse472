import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api.js';

const POLL_MS = 1000;
const GIVE_UP_MS = 120_000;

const RESULT = {
  confirmed: { icon: '✓', tone: 'success', title: 'Seat confirmed!' },
  full: { icon: '✕', tone: 'danger', title: 'Section is full' },
  duplicate: { icon: '!', tone: 'warning', title: 'Already registered' },
  prereq_missing: { icon: '!', tone: 'warning', title: 'Prerequisite missing' },
  error: { icon: '✕', tone: 'danger', title: 'Could not process' },
};

/**
 * Waiting room + result modal.
 * Shows "queued" while polling GET /api/register/:requestId, then the final outcome.
 */
export default function WaitingRoom({ section, initial, error, onClose }) {
  const [request, setRequest] = useState(initial);
  const [elapsed, setElapsed] = useState(0);
  const [pollError, setPollError] = useState(null);
  const started = useRef(Date.now());
  const closeRef = useRef(null);

  const status = error ? 'error' : request?.status ?? 'submitting';
  const waiting = status === 'submitting' || status === 'queued';

  useEffect(() => setRequest(initial), [initial]);

  // Poll while queued.
  useEffect(() => {
    if (status !== 'queued' || !request?.requestId) return undefined;
    let stopped = false;
    const timer = setInterval(async () => {
      if (Date.now() - started.current > GIVE_UP_MS) {
        clearInterval(timer);
        setPollError('Still processing. Your place is kept in the queue; check My Registrations in a moment.');
        return;
      }
      try {
        const { data } = await api(`/register/${request.requestId}`);
        if (!stopped) setRequest(data);
      } catch (err) {
        if (!stopped) setPollError(err.message);
      }
    }, POLL_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [status, request?.requestId]);

  // Elapsed timer for the waiting animation.
  useEffect(() => {
    if (!waiting) return undefined;
    const t = setInterval(() => setElapsed(Math.floor((Date.now() - started.current) / 1000)), 250);
    return () => clearInterval(t);
  }, [waiting]);

  // Escape closes once a result is shown; focus the close button for keyboard users.
  useEffect(() => {
    if (waiting) return undefined;
    closeRef.current?.focus();
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [waiting, onClose]);

  const result = RESULT[status];

  return (
    <div className="modal-backdrop" role="presentation">
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="wr-title" aria-live="polite">
        <div className="modal-section-tag">
          {section.courseId} · Section {section.sectionId} · {section.title}
        </div>

        {waiting ? (
          <div className="waiting">
            <div className="queue-anim" aria-hidden="true">
              <span />
              <span />
              <span />
              <span />
              <span />
            </div>
            <h2 id="wr-title">You&apos;re in the waiting room</h2>
            <p className="muted">
              {status === 'submitting'
                ? 'Sending your request…'
                : 'Your request is safely queued and will be processed in order. Please don’t refresh: your place is already held.'}
            </p>
            <div className="waiting-meta">
              <span>
                Waiting <strong>{elapsed}s</strong>
              </span>
              {request?.requestId && (
                <span className="mono" title="Request ID">
                  #{request.requestId.slice(0, 8)}
                </span>
              )}
            </div>
            {pollError && <p className="alert alert-warning">{pollError}</p>}
            {pollError && (
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                Close
              </button>
            )}
          </div>
        ) : (
          <div className={`result result-${result.tone}`}>
            <div className="result-icon" aria-hidden="true">{result.icon}</div>
            <h2 id="wr-title">{result.title}</h2>
            <p>{error ? error.message : request.message}</p>
            {request?.missingPrereqs?.length > 0 && (
              <div className="chips">
                {request.missingPrereqs.map((p) => (
                  <span key={p} className="chip chip-missing">{p}</span>
                ))}
              </div>
            )}
            <div className="modal-actions">
              {status === 'confirmed' && (
                <Link to="/registrations" className="btn btn-primary" onClick={onClose}>
                  View my registrations
                </Link>
              )}
              {status === 'prereq_missing' && (
                <Link to="/progress" className="btn btn-primary" onClick={onClose}>
                  Check my progress
                </Link>
              )}
              <button ref={closeRef} type="button" className="btn btn-ghost" onClick={onClose}>
                {status === 'confirmed' ? 'Keep browsing' : 'Close'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

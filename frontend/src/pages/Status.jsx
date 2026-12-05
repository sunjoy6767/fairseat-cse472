import { useState } from 'react';
import { useApi } from '../useApi.js';
import { ErrorBanner, PageHeader, Spinner, StatusPill } from '../components/ui.jsx';

function formatUptime(s) {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}h ${m}m` : m ? `${m}m ${s % 60}s` : `${s}s`;
}

const MODE_INFO = {
  data: { memory: 'In-memory store', dynamodb: 'Amazon DynamoDB' },
  queue: { inline: 'Inline (no queue)', sqs: 'Amazon SQS waiting room' },
  auth: { local: 'Local JWT', cognito: 'Amazon Cognito' },
  notify: { console: 'Console log', sns: 'Amazon SNS' },
};

export default function StatusPage() {
  const [auto, setAuto] = useState(true);
  const health = useApi('/health', { intervalMs: auto ? 5000 : 0 });
  const stats = useApi('/stats', { intervalMs: auto ? 3000 : 0 });
  const [showAll, setShowAll] = useState(false);

  const s = stats.data;
  const h = health.data;
  const rows = s ? (showAll ? s.sections : s.sections.filter((r) => r.enrolled > 0 || r.seatsLeft <= 3)) : [];

  return (
    <>
      <PageHeader title="System status" subtitle="Live view of the registration pipeline">
        <label className="toggle">
          <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />
          Auto-refresh
        </label>
      </PageHeader>

      <ErrorBanner error={stats.error || health.error} onRetry={() => { stats.reload(); health.reload(); }} />
      {!s && stats.loading && <Spinner label="Loading system status…" />}

      {s && (
        <>
          <div className={`card overbook ${s.overbookCount === 0 ? 'overbook-ok' : 'overbook-bad'}`}>
            <div>
              <div className="overbook-label">Overbook count</div>
              <div className="overbook-value">= {s.overbookCount}</div>
            </div>
            <div className="overbook-text">
              {s.overbookCount === 0 ? (
                <>
                  <strong>No section is overbooked.</strong>
                  <span>
                    Across {s.totals.sections} sections, {s.totals.enrolled} seats are confirmed and enrollments + seats left
                    always equal capacity.
                  </span>
                </>
              ) : (
                <>
                  <strong>Overbooking detected in {s.overbookedSections.join(', ')}</strong>
                  <span>This should never happen with atomic seat assignment.</span>
                </>
              )}
            </div>
          </div>

          <div className="kpis">
            <div className="card kpi">
              <span className="kpi-label">Requests</span>
              <span className="kpi-value">{s.requests.total}</span>
              <span className="kpi-sub">submitted since start</span>
            </div>
            <div className="card kpi">
              <span className="kpi-label">Seats confirmed</span>
              <span className="kpi-value">{s.totals.enrolled}</span>
              <span className="kpi-sub">of {s.totals.capacity} total capacity</span>
            </div>
            <div className="card kpi">
              <span className="kpi-label">Queue depth</span>
              <span className="kpi-value">{s.queue?.visible ?? 0}</span>
              <span className="kpi-sub">{s.queue?.inFlight ?? 0} in flight · DLQ {s.queue?.deadLetter ?? '–'}</span>
            </div>
            <div className="card kpi">
              <span className="kpi-label">Full sections</span>
              <span className="kpi-value">{s.totals.fullSections}</span>
              <span className="kpi-sub">{s.totals.seatsLeft} seats still open</span>
            </div>
          </div>
        </>
      )}

      <div className="two-col">
        <div className="card">
          <h2>Drivers</h2>
          {h ? (
            <dl className="modes">
              {Object.entries(h.modes).map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>
                    <span className={`mode mode-${v}`}>{v}</span>
                    <span className="muted small">{MODE_INFO[k]?.[v]}</span>
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <Spinner />
          )}
        </div>
        <div className="card">
          <h2>Health</h2>
          {h ? (
            <dl className="modes">
              <div><dt>Status</dt><dd><span className="health-dot" /> {h.status.toUpperCase()}</dd></div>
              <div><dt>Platform</dt><dd>{h.platform}</dd></div>
              <div><dt>Instance</dt><dd className="mono">{h.instance}</dd></div>
              <div><dt>Uptime</dt><dd>{formatUptime(h.uptimeSeconds)}</dd></div>
              <div><dt>Node.js</dt><dd>{h.node}</dd></div>
            </dl>
          ) : (
            <Spinner />
          )}
        </div>
      </div>

      {s && (
        <div className="card">
          <h2>Requests by outcome</h2>
          <div className="outcomes">
            {Object.keys(s.requests.byStatus).length === 0 && <span className="muted">No registrations yet.</span>}
            {Object.entries(s.requests.byStatus).map(([status, n]) => (
              <span key={status} className="outcome"><StatusPill status={status} /> <strong>{n}</strong></span>
            ))}
          </div>
        </div>
      )}

      {s && (
        <div className="card table-card">
          <div className="card-title-row">
            <h2 className="card-title">Sections</h2>
            <label className="toggle">
              <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
              Show all {s.sections.length}
            </label>
          </div>
          {!showAll && <p className="muted small pad">Showing sections with registrations or 3 or fewer seats.</p>}
          <div className="table-scroll">
            <table className="table compact">
              <thead>
                <tr>
                  <th>Section</th>
                  <th>Title</th>
                  <th className="num">Capacity</th>
                  <th className="num">Enrolled</th>
                  <th className="num">Seats left</th>
                  <th>Overbooked</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.sectionId}>
                    <td><strong>{r.sectionId}</strong></td>
                    <td>{r.title}</td>
                    <td className="num">{r.capacity}</td>
                    <td className="num">{r.enrolled}</td>
                    <td className="num">{r.seatsLeft}</td>
                    <td>{r.overbooked ? <span className="pill pill-error">Yes</span> : <span className="pill pill-confirmed">No</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}

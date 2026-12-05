import { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { useApi } from '../useApi.js';
import WaitingRoom from '../components/WaitingRoom.jsx';
import { EmptyState, ErrorBanner, PageHeader, SeatsBadge, Spinner } from '../components/ui.jsx';

function useDebounced(value, ms = 250) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export default function SectionsPage() {
  const [query, setQuery] = useState('');
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [onlyEligible, setOnlyEligible] = useState(false);
  const [active, setActive] = useState(null); // { section, request, error }
  const q = useDebounced(query.trim());

  const path = `/sections?q=${encodeURIComponent(q)}${onlyOpen ? '&available=true' : ''}`;
  const { data, error, loading, reload } = useApi(path);

  const sections = useMemo(
    () => (data?.sections ?? []).filter((s) => !onlyEligible || s.prereqsMet),
    [data, onlyEligible],
  );

  async function register(section) {
    setActive({ section, request: null, error: null });
    try {
      const { data: request } = await api('/register', { method: 'POST', body: { sectionId: section.sectionId } });
      setActive({ section, request, error: null });
    } catch (err) {
      setActive({ section, request: null, error: err });
    }
  }

  function closeModal() {
    setActive(null);
    reload({ silent: true });
  }

  return (
    <>
      <PageHeader title="Course sections" subtitle="Spring 2027 registration · search by course code, title or faculty">
        <button type="button" className="btn btn-ghost" onClick={() => reload()}>
          Refresh seats
        </button>
      </PageHeader>

      <div className="toolbar card">
        <input
          type="search"
          className="search"
          placeholder="Search e.g. CSE472, data structures, Dr. Hasan…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search sections"
        />
        <label className="toggle">
          <input type="checkbox" checked={onlyOpen} onChange={(e) => setOnlyOpen(e.target.checked)} />
          Open seats only
        </label>
        <label className="toggle">
          <input type="checkbox" checked={onlyEligible} onChange={(e) => setOnlyEligible(e.target.checked)} />
          Prerequisites met
        </label>
        <span className="muted small toolbar-count">{loading ? 'Loading…' : `${sections.length} sections`}</span>
      </div>

      <ErrorBanner error={error} onRetry={reload} />
      {loading && !data && <Spinner label="Loading sections…" />}
      {data && sections.length === 0 && (
        <EmptyState title="No sections match">Try another course code or clear the filters.</EmptyState>
      )}

      <div className="section-grid">
        {sections.map((s) => (
          <article key={s.sectionId} className={`card section-card ${s.enrolled ? 'is-enrolled' : ''}`}>
            <header className="section-card-head">
              <div>
                <div className="course-code">
                  {s.courseId} <span className="muted">· Sec {s.sectionId.split('-')[1]}</span>
                </div>
                <h3>{s.title}</h3>
              </div>
              <SeatsBadge seatsLeft={s.seatsLeft} capacity={s.capacity} />
            </header>

            <dl className="section-meta">
              <div><dt>Faculty</dt><dd>{s.faculty}</dd></div>
              <div><dt>Schedule</dt><dd>{s.schedule}</dd></div>
              <div><dt>Room</dt><dd>{s.room}</dd></div>
              <div><dt>Credits</dt><dd>{s.credits}</dd></div>
            </dl>

            <div className="seat-bar" aria-hidden="true">
              <span style={{ width: `${Math.max(0, ((s.capacity - s.seatsLeft) / s.capacity) * 100)}%` }} />
            </div>

            <div className="section-card-foot">
              <div className="chips">
                {s.prereqs.length === 0 && <span className="chip">No prerequisites</span>}
                {s.prereqs.map((p) => (
                  <span key={p} className={`chip ${s.missingPrereqs?.includes(p) ? 'chip-missing' : 'chip-met'}`}>
                    {s.missingPrereqs?.includes(p) ? '✕' : '✓'} {p}
                  </span>
                ))}
              </div>
              {s.enrolled ? (
                <span className="btn btn-success-soft" aria-disabled="true">✓ Registered</span>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={s.seatsLeft <= 0}
                  onClick={() => register(s)}
                  title={s.prereqsMet === false ? `Missing: ${s.missingPrereqs.join(', ')}` : undefined}
                >
                  {s.seatsLeft <= 0 ? 'Full' : 'Register'}
                </button>
              )}
            </div>
          </article>
        ))}
      </div>

      {active && (
        <WaitingRoom section={active.section} initial={active.request} error={active.error} onClose={closeModal} />
      )}
    </>
  );
}

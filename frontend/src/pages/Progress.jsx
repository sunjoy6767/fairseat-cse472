import { useMemo, useState } from 'react';
import { useApi } from '../useApi.js';
import { ErrorBanner, PageHeader, Spinner } from '../components/ui.jsx';

function groupBySemester(history) {
  const groups = [];
  for (const c of history) {
    const last = groups.at(-1);
    if (last?.semester === c.semester) last.courses.push(c);
    else groups.push({ semester: c.semester, courses: [c] });
  }
  return groups.reverse(); // most recent first
}

export default function ProgressPage() {
  const { data, error, loading, reload } = useApi('/progress');
  const [prereqFilter, setPrereqFilter] = useState('eligible');
  const semesters = useMemo(() => (data ? groupBySemester(data.history) : []), [data]);

  if (loading && !data) return <Spinner label="Loading your progress…" />;
  if (error && !data) return <ErrorBanner error={error} onRetry={reload} />;
  if (!data) return null;

  const earnedPct = Math.min(100, (data.creditsEarned / data.requiredCredits) * 100);
  const enrolledPct = Math.min(100 - earnedPct, (data.enrolledCredits / data.requiredCredits) * 100);
  const prereqs = data.prerequisites.filter((p) => (prereqFilter === 'all' ? true : prereqFilter === 'eligible' ? p.eligible : !p.eligible));

  return (
    <>
      <PageHeader title="Academic progress" subtitle={`${data.student.name} · ${data.student.studentId} · ${data.student.program}`} />

      <div className="kpis">
        <div className="card kpi kpi-accent">
          <span className="kpi-label">CGPA</span>
          <span className="kpi-value">{data.cgpa.toFixed(2)}</span>
          <span className="kpi-sub">out of 4.00</span>
        </div>
        <div className="card kpi">
          <span className="kpi-label">Credits earned</span>
          <span className="kpi-value">{data.creditsEarned}</span>
          <span className="kpi-sub">of {data.requiredCredits} required</span>
        </div>
        <div className="card kpi">
          <span className="kpi-label">Courses passed</span>
          <span className="kpi-value">{data.coursesPassed}</span>
          <span className="kpi-sub">{data.creditsAttempted} credits attempted</span>
        </div>
        <div className="card kpi">
          <span className="kpi-label">This term</span>
          <span className="kpi-value">{data.enrolledCredits}</span>
          <span className="kpi-sub">credits registered</span>
        </div>
      </div>

      <div className="card">
        <div className="progress-head">
          <h2>Degree progress</h2>
          <span className="muted">{data.percentComplete}% complete · {data.creditsRemaining} credits to go</span>
        </div>
        <div className="progress-bar" role="progressbar" aria-valuemin={0} aria-valuemax={data.requiredCredits} aria-valuenow={data.creditsEarned}>
          <span className="progress-earned" style={{ width: `${earnedPct}%` }} />
          <span className="progress-enrolled" style={{ width: `${enrolledPct}%` }} />
        </div>
        <div className="legend">
          <span><i className="dot dot-earned" /> Earned ({data.creditsEarned})</span>
          <span><i className="dot dot-enrolled" /> Registered this term ({data.enrolledCredits})</span>
          <span><i className="dot dot-remaining" /> Remaining</span>
        </div>
      </div>

      {data.warnings.length > 0 && (
        <div className="card">
          <h2>Warnings</h2>
          <ul className="warnings">
            {data.warnings.map((w, i) => (
              <li key={i} className={`warning warning-${w.type}`}>{w.message}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="two-col">
        <div className="card table-card">
          <h2 className="card-title">Course history</h2>
          {semesters.length === 0 && <p className="muted pad">No completed courses yet.</p>}
          {semesters.map((g) => (
            <div key={g.semester} className="semester">
              <div className="semester-head">{g.semester}</div>
              <table className="table compact">
                <tbody>
                  {g.courses.map((c) => (
                    <tr key={c.courseId}>
                      <td><strong>{c.courseId}</strong></td>
                      <td>{c.title}</td>
                      <td className="num">{c.credits} cr</td>
                      <td className="num"><span className={`grade ${c.passed ? '' : 'grade-f'}`}>{c.grade}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>

        <div className="card table-card">
          <div className="card-title-row">
            <h2 className="card-title">Prerequisite status</h2>
            <div className="segmented" role="tablist">
              {['eligible', 'locked', 'all'].map((f) => (
                <button key={f} type="button" role="tab" aria-selected={prereqFilter === f} className={prereqFilter === f ? 'on' : ''} onClick={() => setPrereqFilter(f)}>
                  {f[0].toUpperCase() + f.slice(1)}
                </button>
              ))}
            </div>
          </div>
          <table className="table compact">
            <tbody>
              {prereqs.map((p) => (
                <tr key={p.courseId}>
                  <td><strong>{p.courseId}</strong><div className="muted small">{p.title}</div></td>
                  <td>
                    <div className="chips">
                      {p.prereqs.length === 0 && <span className="chip">None</span>}
                      {p.prereqs.map((r) => (
                        <span key={r.courseId} className={`chip ${r.met ? 'chip-met' : 'chip-missing'}`}>{r.met ? '✓' : '✕'} {r.courseId}</span>
                      ))}
                    </div>
                  </td>
                  <td className="num">{p.eligible ? <span className="pill pill-confirmed">Eligible</span> : <span className="pill pill-prereq_missing">Locked</span>}</td>
                </tr>
              ))}
              {prereqs.length === 0 && (
                <tr><td className="muted">Nothing here.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

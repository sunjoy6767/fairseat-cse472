import { Link } from 'react-router';
import { useApi } from '../useApi.js';
import { EmptyState, ErrorBanner, PageHeader, Spinner } from '../components/ui.jsx';

export default function RegistrationsPage() {
  const { data, error, loading, reload } = useApi('/enrollments');

  return (
    <>
      <PageHeader title="My registrations" subtitle="Seats confirmed for Spring 2027">
        {data && (
          <div className="stat-inline">
            <span><strong>{data.count}</strong> courses</span>
            <span><strong>{data.totalCredits}</strong> credits</span>
          </div>
        )}
      </PageHeader>

      <ErrorBanner error={error} onRetry={reload} />
      {loading && !data && <Spinner />}

      {data && data.count === 0 && (
        <EmptyState title="No confirmed seats yet">
          <p>Find a section and press Register. You will be placed in the fair waiting room.</p>
          <Link to="/sections" className="btn btn-primary">Browse sections</Link>
        </EmptyState>
      )}

      {data && data.count > 0 && (
        <div className="card table-card">
          <table className="table">
            <thead>
              <tr>
                <th>Course</th>
                <th>Section</th>
                <th>Faculty</th>
                <th>Schedule</th>
                <th>Room</th>
                <th className="num">Credits</th>
                <th>Confirmed at</th>
              </tr>
            </thead>
            <tbody>
              {data.enrollments.map((e) => (
                <tr key={e.sectionId}>
                  <td>
                    <strong>{e.courseId}</strong>
                    <div className="muted small">{e.section?.title}</div>
                  </td>
                  <td>{e.sectionId}</td>
                  <td>{e.section?.faculty}</td>
                  <td>{e.section?.schedule}</td>
                  <td>{e.section?.room}</td>
                  <td className="num">{e.section?.credits}</td>
                  <td className="muted small">{new Date(e.createdAt).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

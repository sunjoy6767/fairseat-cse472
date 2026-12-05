import { Link } from 'react-router';
import { EmptyState } from '../components/ui.jsx';

export default function NotFoundPage() {
  return (
    <EmptyState title="Page not found">
      <p>That page does not exist. (At least it is a 404, not a 502.)</p>
      <Link to="/" className="btn btn-primary">Go home</Link>
    </EmptyState>
  );
}

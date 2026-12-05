import { Navigate, Route, Routes, useLocation } from 'react-router';
import { useAuth } from './auth.jsx';
import Layout from './components/Layout.jsx';
import LoginPage from './pages/Login.jsx';
import SectionsPage from './pages/Sections.jsx';
import RegistrationsPage from './pages/Registrations.jsx';
import ProgressPage from './pages/Progress.jsx';
import StatusPage from './pages/Status.jsx';
import NotFoundPage from './pages/NotFound.jsx';

function RequireAuth({ children }) {
  const { session } = useAuth();
  const location = useLocation();
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<Layout />}>
        <Route index element={<Navigate to="/sections" replace />} />
        <Route path="/sections" element={<RequireAuth><SectionsPage /></RequireAuth>} />
        <Route path="/registrations" element={<RequireAuth><RegistrationsPage /></RequireAuth>} />
        <Route path="/progress" element={<RequireAuth><ProgressPage /></RequireAuth>} />
        <Route path="/status" element={<StatusPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

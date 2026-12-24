import { Navigate, Route, Routes } from 'react-router';
import AppLayout from './components/layout/AppLayout';
import { pillarNavItems } from './config/navigation';
import { AuthProvider } from './features/auth/AuthContext';
import ProtectedRoute from './features/auth/ProtectedRoute';
import DashboardPage from './pages/DashboardPage';
import DataHygienePage from './pages/DataHygienePage';
import LoginPage from './pages/LoginPage';
import ModulePlaceholderPage from './pages/ModulePlaceholderPage';
import NotFoundPage from './pages/NotFoundPage';
import ServiceDetailPage from './pages/ServiceDetailPage';
import ServicesPage from './pages/ServicesPage';
import SimilarityPage from './pages/SimilarityPage';
import TicketDetailPage from './pages/TicketDetailPage';
import TicketsPage from './pages/TicketsPage';

const IMPLEMENTED_PILLAR_PATHS = new Set(['/monitoring', '/hygiene', '/similarity', '/tickets']);

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<ProtectedRoute />}>
          <Route element={<AppLayout />}>
            <Route index element={<DashboardPage />} />
            <Route path="/services" element={<ServicesPage />} />
            <Route path="/services/:id" element={<ServiceDetailPage />} />
            <Route path="/monitoring" element={<DashboardPage />} />
            <Route path="/hygiene" element={<DataHygienePage />} />
            <Route path="/similarity" element={<SimilarityPage />} />
            <Route path="/tickets" element={<TicketsPage />} />
            <Route path="/tickets/:id" element={<TicketDetailPage />} />
            {/* Redirect path lama ke rute resmi */}
            <Route path="/data-hygiene" element={<Navigate to="/hygiene" replace />} />
            <Route path="/rasionalisasi" element={<Navigate to="/similarity" replace />} />
            <Route path="/tiket" element={<Navigate to="/tickets" replace />} />
            {pillarNavItems
              .filter((item) => !IMPLEMENTED_PILLAR_PATHS.has(item.path))
              .map((item) => (
                <Route key={item.path} path={item.path} element={<ModulePlaceholderPage item={item} />} />
              ))}
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Route>
      </Routes>
    </AuthProvider>
  );
}

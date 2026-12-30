import { Navigate, Route, Routes } from 'react-router';
import AppLayout from './components/layout/AppLayout';
import CursorLogoTrail from './components/ui/CursorLogoTrail';
import { ToastProvider } from './components/ui/Toast';
import { AuthProvider } from './features/auth/AuthContext';
import ProtectedRoute from './features/auth/ProtectedRoute';
import DashboardPage from './pages/DashboardPage';
import DataHygienePage from './pages/DataHygienePage';
import LoginPage from './pages/LoginPage';
import NotFoundPage from './pages/NotFoundPage';
import ServiceDetailPage from './pages/ServiceDetailPage';
import ServicesPage from './pages/ServicesPage';
import SimilarityPage from './pages/SimilarityPage';
import TicketDetailPage from './pages/TicketDetailPage';
import TicketsPage from './pages/TicketsPage';
import UsersPage from './pages/UsersPage';

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <CursorLogoTrail />
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route element={<ProtectedRoute />}>
            <Route element={<AppLayout />}>
              <Route index element={<DashboardPage />} />
              <Route path="/services" element={<ServicesPage />} />
              <Route path="/services/:id" element={<ServiceDetailPage />} />
              <Route path="/hygiene" element={<DataHygienePage />} />
              <Route path="/similarity" element={<SimilarityPage />} />
              <Route path="/tickets" element={<TicketsPage />} />
              <Route path="/tickets/:id" element={<TicketDetailPage />} />
              <Route element={<ProtectedRoute allowedRoles={['admin_kominfo']} />}>
                <Route path="/users" element={<UsersPage />} />
              </Route>
              {/* Redirect path lama ke rute resmi */}
              <Route path="/monitoring" element={<Navigate to="/" replace />} />
              <Route path="/data-hygiene" element={<Navigate to="/hygiene" replace />} />
              <Route path="/rasionalisasi" element={<Navigate to="/similarity" replace />} />
              <Route path="/tiket" element={<Navigate to="/tickets" replace />} />
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Route>
        </Routes>
      </ToastProvider>
    </AuthProvider>
  );
}

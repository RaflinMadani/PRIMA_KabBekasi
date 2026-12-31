import { Loader2 } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import AppLayout from './components/layout/AppLayout';
import CursorLogoTrail from './components/ui/CursorLogoTrail';
import ErrorBoundary from './components/ui/ErrorBoundary';
import { ToastProvider } from './components/ui/Toast';
import { AuthProvider } from './features/auth/AuthContext';
import ProtectedRoute from './features/auth/ProtectedRoute';

const ChangePasswordPage = lazy(() => import('./pages/ChangePasswordPage'));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const DataHygienePage = lazy(() => import('./pages/DataHygienePage'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));
const ServiceDetailPage = lazy(() => import('./pages/ServiceDetailPage'));
const ServicesPage = lazy(() => import('./pages/ServicesPage'));
const SimilarityPage = lazy(() => import('./pages/SimilarityPage'));
const TicketDetailPage = lazy(() => import('./pages/TicketDetailPage'));
const TicketsPage = lazy(() => import('./pages/TicketsPage'));
const UsersPage = lazy(() => import('./pages/UsersPage'));

function PageLoadingFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[50dvh] items-center justify-center px-4"
    >
      <div className="flex items-center gap-3 rounded-xl border border-line bg-surface px-5 py-3.5 text-sm font-medium text-ink-muted">
        <Loader2
          className="h-5 w-5 shrink-0 animate-spin text-brand motion-reduce:animate-none"
          aria-hidden="true"
        />
        <span>Memuat halaman...</span>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary variant="fullscreen">
      <AuthProvider>
        <ToastProvider>
          <CursorLogoTrail />
          <Suspense fallback={<PageLoadingFallback />}>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route element={<ProtectedRoute allowPasswordChange />}>
                <Route path="/change-password" element={<ChangePasswordPage />} />
              </Route>
              <Route element={<ProtectedRoute />}>
                <Route element={<AppLayout />}>
                  <Route index element={<DashboardPage />} />
                  <Route path="/services" element={<ServicesPage />} />
                  <Route path="/services/:id" element={<ServiceDetailPage />} />
                  <Route path="/hygiene" element={<DataHygienePage />} />
                  <Route element={<ProtectedRoute allowedRoles={['admin_kominfo', 'tim_csirt']} />}>
                    <Route path="/similarity" element={<SimilarityPage />} />
                  </Route>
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
          </Suspense>
        </ToastProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}

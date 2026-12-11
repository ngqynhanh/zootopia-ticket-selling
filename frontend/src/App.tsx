import { lazy, Suspense } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { AdminLayout } from './components/layout/AdminLayout';
import { Layout } from './components/layout/Layout';
import { AuthProvider } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import { CheckoutPage } from './pages/CheckoutPage';
import { CombosPage } from './pages/CombosPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { ProfilePage } from './pages/ProfilePage';
import { RegisterPage } from './pages/RegisterPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { TicketsPage } from './pages/TicketsPage';
import { VerifyEmailPage } from './pages/VerifyEmailPage';

// Code-splitting cho các trang nặng để giảm dung lượng bundle ban đầu
const GroupBookingPage = lazy(() =>
  import('./pages/GroupBookingPage').then((m) => ({ default: m.GroupBookingPage }))
);
const MyOrdersPage = lazy(() =>
  import('./pages/MyOrdersPage').then((m) => ({ default: m.MyOrdersPage }))
);
const PaymentResultPage = lazy(() =>
  import('./pages/PaymentResultPage').then((m) => ({ default: m.PaymentResultPage }))
);
const StaffDashboardPage = lazy(() =>
  import('./pages/StaffDashboardPage').then((m) => ({ default: m.StaffDashboardPage }))
);
const AdminDashboardPage = lazy(() =>
  import('./pages/admin/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage }))
);
const AdminTicketsPage = lazy(() =>
  import('./pages/admin/AdminTicketsPage').then((m) => ({ default: m.AdminTicketsPage }))
);
const AdminCombosPage = lazy(() =>
  import('./pages/admin/AdminCombosPage').then((m) => ({ default: m.AdminCombosPage }))
);
const AdminUsersPage = lazy(() =>
  import('./pages/admin/AdminUsersPage').then((m) => ({ default: m.AdminUsersPage }))
);
const AdminAuditLogsPage = lazy(() =>
  import('./pages/admin/AdminAuditLogsPage').then((m) => ({ default: m.AdminAuditLogsPage }))
);

function RouteLoadingFallback() {
  return (
    <div className="py-16 flex flex-col items-center justify-center text-gray-500 gap-2">
      <Loader2 className="h-7 w-7 animate-spin text-zoo-green" aria-hidden="true" />
      <p className="text-sm">Đang tải trang...</p>
    </div>
  );
}

function NotFoundPage() {
  return (
    <section className="bg-white p-8 rounded-xl shadow-sm border border-gray-200 text-center max-w-lg mx-auto">
      <p className="text-5xl font-extrabold text-zoo-green">404</p>
      <h1 className="mt-3 text-xl font-bold text-gray-900">Không tìm thấy trang</h1>
      <p className="mt-2 text-sm text-gray-600">
        Đường dẫn bạn truy cập không tồn tại hoặc đã được thay đổi.
      </p>
      <Link
        to="/"
        className="inline-block mt-6 px-5 py-2.5 rounded-lg bg-zoo-green text-white text-sm font-semibold hover:bg-zoo-green-dark transition-colors"
      >
        Quay về Trang chủ
      </Link>
    </section>
  );
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <CartProvider>
          <Layout>
            <Suspense fallback={<RouteLoadingFallback />}>
              <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/tickets" element={<TicketsPage />} />
                <Route path="/combos" element={<CombosPage />} />
                <Route path="/checkout" element={<CheckoutPage />} />
                <Route path="/group-booking" element={<GroupBookingPage />} />
                <Route path="/payment/result" element={<PaymentResultPage />} />

                {/* Auth Routes */}
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterPage />} />
                <Route path="/verify-email" element={<VerifyEmailPage />} />
                <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                <Route path="/reset-password" element={<ResetPasswordPage />} />

                {/* Protected Customer / Staff / Admin Routes */}
                <Route
                  path="/orders"
                  element={
                    <ProtectedRoute allowedRoles={['CUSTOMER']}>
                      <MyOrdersPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/profile"
                  element={
                    <ProtectedRoute>
                      <ProfilePage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/staff"
                  element={
                    <ProtectedRoute allowedRoles={['STAFF', 'MANAGER', 'ADMIN']}>
                      <StaffDashboardPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin"
                  element={
                    <ProtectedRoute allowedRoles={['ADMIN', 'MANAGER']}>
                      <AdminLayout />
                    </ProtectedRoute>
                  }
                >
                  <Route index element={<Navigate to="dashboard" replace />} />
                  <Route path="dashboard" element={<AdminDashboardPage />} />
                  <Route path="tickets" element={<AdminTicketsPage />} />
                  <Route path="combos" element={<AdminCombosPage />} />
                  <Route
                    path="users"
                    element={
                      <ProtectedRoute allowedRoles={['ADMIN']}>
                        <AdminUsersPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="audit-logs"
                    element={
                      <ProtectedRoute allowedRoles={['ADMIN']}>
                        <AdminAuditLogsPage />
                      </ProtectedRoute>
                    }
                  />
                </Route>
                <Route path="*" element={<NotFoundPage />} />
              </Routes>
            </Suspense>
          </Layout>
        </CartProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
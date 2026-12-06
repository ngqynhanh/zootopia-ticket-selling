import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { AdminLayout } from './components/layout/AdminLayout';
import { Layout } from './components/layout/Layout';
import { AuthProvider } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import { AdminAuditLogsPage } from './pages/admin/AdminAuditLogsPage';
import { AdminCombosPage } from './pages/admin/AdminCombosPage';
import { AdminTicketsPage } from './pages/admin/AdminTicketsPage';
import { AdminUsersPage } from './pages/admin/AdminUsersPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { CombosPage } from './pages/CombosPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { GroupBookingPage } from './pages/GroupBookingPage';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { ProfilePage } from './pages/ProfilePage';
import { RegisterPage } from './pages/RegisterPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { TicketsPage } from './pages/TicketsPage';
import { VerifyEmailPage } from './pages/VerifyEmailPage';

function PagePlaceholder({ title, description }: { title: string; description: string }) {
  return (
    <section className="bg-white p-6 sm:p-8 rounded-xl shadow-sm border border-gray-200">
      <h1 className="text-2xl font-bold text-zoo-green">{title}</h1>
      <p className="mt-2 text-gray-600">{description}</p>
    </section>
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
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/tickets" element={<TicketsPage />} />
              <Route path="/combos" element={<CombosPage />} />
              <Route path="/checkout" element={<CheckoutPage />} />
              <Route path="/group-booking" element={<GroupBookingPage />} />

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
                  <ProtectedRoute>
                    <PagePlaceholder
                      title="Vé của tôi"
                      description="Lịch sử đơn hàng, thanh toán và mã QR vé điện tử sẽ được hoàn thiện ở Commit 3."
                    />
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
                    <PagePlaceholder
                      title="Khu vực Nhân viên (Staff)"
                      description="Hàng đợi duyệt minh chứng vé đoàn và soát vé check-in."
                    />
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
                <Route index element={<Navigate to="tickets" replace />} />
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
          </Layout>
        </CartProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
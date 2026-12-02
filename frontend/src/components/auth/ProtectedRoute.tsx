import type { ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { Loader2, ShieldAlert } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import type { Role } from '../../types/api';

interface ProtectedRouteProps {
  children: ReactNode;
  allowedRoles?: Role[];
}

export function ProtectedRoute({ children, allowedRoles }: ProtectedRouteProps) {
  const { user, isAuthenticated, isInitializing } = useAuth();
  const location = useLocation();

  // 1. Đang kiểm tra cookie khi mới mở/F5 trang -> hiện spinner chờ
  if (isInitializing) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-gray-500">
        <Loader2 className="h-8 w-8 animate-spin text-zoo-green" aria-hidden="true" />
        <p className="mt-3 text-sm">Đang kiểm tra phiên đăng nhập...</p>
      </div>
    );
  }

  // 2. Chưa đăng nhập -> chuyển sang /login, ghi nhớ trang cũ trong location.state
  if (!isAuthenticated || !user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  // 3. Đã đăng nhập nhưng role không nằm trong danh sách cho phép -> hiện 403
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return (
      <section className="bg-white p-8 rounded-xl shadow-sm border border-gray-200 text-center max-w-lg mx-auto">
        <ShieldAlert className="h-12 w-12 text-red-600 mx-auto" aria-hidden="true" />
        <h1 className="mt-4 text-xl font-bold text-gray-900">Không có quyền truy cập (403)</h1>
        <p className="mt-2 text-sm text-gray-600">
          Tài khoản hiện tại ({user.role}) không được phép truy cập khu vực này.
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

  return <>{children}</>;
}
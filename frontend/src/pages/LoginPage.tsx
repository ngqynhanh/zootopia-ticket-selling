import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Eye, EyeOff, Loader2, LogIn } from 'lucide-react';
import { z } from 'zod';
import { authApi } from '../api/authApi';
import { getApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import type { Role } from '../types/api';

const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập địa chỉ email.')
    .email('Định dạng email không hợp lệ (ví dụ: ten@email.com).'),
  password: z
    .string()
    .min(1, 'Vui lòng nhập mật khẩu.')
    .min(8, 'Mật khẩu phải có ít nhất 8 ký tự.'),
});

type LoginFormValues = z.infer<typeof loginSchema>;

function getDefaultRouteByRole(role: Role): string {
  if (role === 'ADMIN' || role === 'MANAGER') return '/admin';
  if (role === 'STAFF') return '/staff';
  return '/';
}

export function LoginPage() {
  const { login, isAuthenticated, isInitializing, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<string | null>(() =>
    new URLSearchParams(location.search).has('locked')
      ? 'Tài khoản của bạn đã bị quản trị viên khóa nên phiên đăng nhập đã kết thúc. Vui lòng liên hệ quản trị viên.'
      : null
  );
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const [resendMessage, setResendMessage] = useState<string | null>(null);
  const [isResending, setIsResending] = useState(false);

  const fromPath = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname;

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    mode: 'onTouched',
    defaultValues: {
      email: '',
      password: '',
    },
  });

  // Nếu đã đăng nhập từ trước, tự chuyển ra khỏi trang /login
  if (!isInitializing && isAuthenticated && user) {
    return <Navigate to={fromPath || getDefaultRouteByRole(user.role)} replace />;
  }

  const onSubmit = async (data: LoginFormValues) => {
    setServerError(null);
    setUnverifiedEmail(null);
    setResendMessage(null);

    try {
      const profile = await login({
        email: data.email.trim(),
        password: data.password,
      });
      const target = fromPath || getDefaultRouteByRole(profile.role);
      navigate(target, { replace: true });
    } catch (err) {
      const apiErr = getApiError(err);

      if (!apiErr) {
        setServerError('Không thể kết nối đến máy chủ. Vui lòng kiểm tra Backend (:8080) và thử lại.');
        return;
      }

      if (apiErr.code === 'VALIDATION_FAILED' && apiErr.errors?.length) {
        apiErr.errors.forEach((item) => {
          if (item.field === 'email' || item.field === 'password') {
            setError(item.field, { type: 'server', message: item.message });
          }
        });
        setServerError(apiErr.message || 'Vui lòng kiểm tra lại thông tin đăng nhập.');
        return;
      }

      if (apiErr.code === 'EMAIL_NOT_VERIFIED') {
        setUnverifiedEmail(data.email.trim());
        setServerError('Tài khoản của bạn chưa xác thực email. Vui lòng kiểm tra hộp thư hoặc gửi lại mã.');
        return;
      }

      if (apiErr.code === 'ACCOUNT_DISABLED') {
        setServerError('Tài khoản này đã bị vô hiệu hóa. Vui lòng liên hệ quản trị viên.');
        return;
      }

      if (apiErr.code === 'TOO_MANY_REQUESTS') {
        setServerError('Bạn đã đăng nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút.');
        return;
      }

      if (apiErr.code === 'UNAUTHORIZED') {
        setServerError('Email hoặc mật khẩu không chính xác.');
        return;
      }

      setServerError(apiErr.message || 'Đăng nhập thất bại. Vui lòng thử lại.');
    }
  };

  const handleResendVerification = async () => {
    if (!unverifiedEmail) return;
    setIsResending(true);
    setResendMessage(null);
    try {
      await authApi.resendVerification(unverifiedEmail);
      setResendMessage('Đã gửi lại liên kết xác thực. Vui lòng kiểm tra email (hoặc log Backend khi chạy local).');
    } catch {
      setServerError('Không thể gửi lại email xác thực lúc này. Vui lòng thử lại sau.');
    } finally {
      setIsResending(false);
    }
  };

  const hasFieldErrors = Boolean(errors.email || errors.password);

  return (
    <div className="max-w-md mx-auto py-4 sm:py-8">
      <section className="bg-white rounded-2xl shadow-sm border border-gray-200 p-6 sm:p-8">
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center h-12 w-12 rounded-full bg-green-100 text-zoo-green mb-3">
            <LogIn className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900">Đăng nhập ZooPass</h1>
          <p className="mt-1 text-sm text-gray-600">
            Quản lý vé điện tử, đặt vé đoàn và lịch trình tham quan của bạn.
          </p>
        </div>

        {/* Form-level Server Error */}
        {serverError && (
          <div
            role="alert"
            className="mb-5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="flex-1">
                <p>{serverError}</p>
                {unverifiedEmail && (
                  <button
                    type="button"
                    onClick={handleResendVerification}
                    disabled={isResending}
                    className="mt-2 text-xs font-semibold text-zoo-green underline hover:text-zoo-green-dark disabled:opacity-50"
                  >
                    {isResending ? 'Đang gửi lại...' : 'Gửi lại email xác thực'}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Resend Verification Success */}
        {resendMessage && (
          <div
            role="status"
            className="mb-5 p-3.5 rounded-lg bg-green-50 border border-green-200 text-sm text-green-800 flex items-start gap-2.5"
          >
            <CheckCircle2 className="h-5 w-5 text-green-600 shrink-0 mt-0.5" aria-hidden="true" />
            <p>{resendMessage}</p>
          </div>
        )}

        {/* Form-level Client Validation Summary */}
        {hasFieldErrors && !serverError && (
          <div
            role="alert"
            className="mb-5 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900"
          >
            Vui lòng sửa các trường đang báo lỗi bên dưới trước khi đăng nhập.
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
          {/* Email */}
          <div>
            <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-1.5">
              Email
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="customer@zoopass.test"
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? 'email-error' : undefined}
              {...register('email')}
              className={`w-full px-3.5 py-2.5 rounded-lg border text-sm focus:outline-none focus:ring-2 transition-colors ${
                errors.email
                  ? 'border-red-400 focus:ring-red-200 focus:border-red-500'
                  : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
              }`}
            />
            {errors.email && (
              <p id="email-error" className="mt-1.5 text-xs text-red-600">
                {errors.email.message}
              </p>
            )}
          </div>

          {/* Password */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="password" className="block text-sm font-medium text-gray-700">
                Mật khẩu
              </label>
              <Link
                to="/forgot-password"
                className="text-xs font-medium text-zoo-green hover:underline"
              >
                Quên mật khẩu?
              </Link>
            </div>
            <div className="relative">
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Nhập mật khẩu của bạn"
                aria-invalid={Boolean(errors.password)}
                aria-describedby={errors.password ? 'password-error' : undefined}
                {...register('password')}
                className={`w-full pl-3.5 pr-10 py-2.5 rounded-lg border text-sm focus:outline-none focus:ring-2 transition-colors ${
                  errors.password
                    ? 'border-red-400 focus:ring-red-200 focus:border-red-500'
                    : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                }`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-gray-500 hover:text-gray-700"
                aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
            {errors.password && (
              <p id="password-error" className="mt-1.5 text-xs text-red-600">
                {errors.password.message}
              </p>
            )}
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-zoo-green text-white text-sm font-semibold hover:bg-zoo-green-dark focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-zoo-green transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Đang đăng nhập...</span>
              </>
            ) : (
              <span>Đăng nhập</span>
            )}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-gray-600">
          Chưa có tài khoản?{' '}
          <Link to="/register" className="font-semibold text-zoo-green hover:underline">
            Đăng ký ngay
          </Link>
        </p>
      </section>
    </div>
  );
}
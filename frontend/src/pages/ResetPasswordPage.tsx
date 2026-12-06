import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Eye, EyeOff, KeyRound, Loader2 } from 'lucide-react';
import { z } from 'zod';
import { authApi } from '../api/authApi';
import { getApiError } from '../api/client';

const resetSchema = z
  .object({
    token: z.string().trim().min(1, 'Vui lòng nhập mã đặt lại mật khẩu.'),
    newPassword: z
      .string()
      .min(8, 'Mật khẩu mới phải có từ 8 đến 64 ký tự.')
      .max(64, 'Mật khẩu mới tối đa 64 ký tự.'),
    confirmPassword: z.string().min(1, 'Vui lòng nhập lại mật khẩu mới.'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Mật khẩu nhập lại không khớp.',
    path: ['confirmPassword'],
  });

type ResetFormValues = z.infer<typeof resetSchema>;

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const [showPassword, setShowPassword] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ResetFormValues>({
    resolver: zodResolver(resetSchema),
    mode: 'onTouched',
    defaultValues: {
      token: searchParams.get('token') ?? '',
      newPassword: '',
      confirmPassword: '',
    },
  });

  const onSubmit = async (data: ResetFormValues) => {
    setServerError(null);
    try {
      await authApi.resetPassword(data.token.trim(), data.newPassword);
      setIsSuccess(true);
    } catch (err) {
      const apiErr = getApiError(err);
      if (!apiErr) {
        setServerError('Không thể kết nối máy chủ. Vui lòng thử lại sau.');
        return;
      }

      if (apiErr.code === 'VALIDATION_FAILED' && apiErr.errors?.length) {
        apiErr.errors.forEach((item) => {
          if (item.field === 'newPassword' || item.field === 'token') {
            setError(item.field, { type: 'server', message: item.message });
          }
        });
      }

      setServerError(
        apiErr.message || 'Mã đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.'
      );
    }
  };

  return (
    <div className="max-w-md mx-auto py-6 sm:py-8">
      <section className="bg-white rounded-2xl shadow-sm border border-gray-200 p-6 sm:p-8">
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center h-12 w-12 rounded-full bg-green-100 text-zoo-green mb-3">
            <KeyRound className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900">Đặt lại mật khẩu</h1>
          <p className="mt-1 text-sm text-gray-600">
            Nhập mã từ email và thiết lập mật khẩu mới cho tài khoản của bạn.
          </p>
        </div>

        {isSuccess ? (
          <div className="space-y-5 text-center">
            <div className="p-4 rounded-xl bg-green-50 border border-green-200 text-sm text-green-900">
              <CheckCircle2 className="h-7 w-7 text-green-600 mx-auto mb-2" aria-hidden="true" />
              <p className="font-semibold">Đặt lại mật khẩu thành công!</p>
              <p className="mt-1">Bạn có thể đăng nhập bằng mật khẩu mới ngay bây giờ.</p>
            </div>
            <Link
              to="/login"
              className="inline-block w-full py-2.5 px-4 rounded-lg bg-zoo-green text-white text-sm font-semibold hover:bg-zoo-green-dark transition-colors"
            >
              Đi đến trang Đăng nhập
            </Link>
          </div>
        ) : (
          <>
            {serverError && (
              <div
                role="alert"
                className="mb-5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800 flex items-start gap-2.5"
              >
                <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
                <p>{serverError}</p>
              </div>
            )}

            <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
              <div>
                <label htmlFor="reset-token" className="block text-sm font-medium text-gray-700 mb-1.5">
                  Mã xác nhận (Token)
                </label>
                <input
                  id="reset-token"
                  type="text"
                  placeholder="Dán token từ liên kết khôi phục"
                  aria-invalid={Boolean(errors.token)}
                  {...register('token')}
                  className={`w-full px-3.5 py-2.5 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                    errors.token
                      ? 'border-red-400 focus:ring-red-200'
                      : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                  }`}
                />
                {errors.token && (
                  <p className="mt-1.5 text-xs text-red-600">{errors.token.message}</p>
                )}
              </div>

              <div>
                <label htmlFor="new-password" className="block text-sm font-medium text-gray-700 mb-1.5">
                  Mật khẩu mới
                </label>
                <div className="relative">
                  <input
                    id="new-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="Tối thiểu 8 ký tự"
                    aria-invalid={Boolean(errors.newPassword)}
                    {...register('newPassword')}
                    className={`w-full pl-3.5 pr-10 py-2.5 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                      errors.newPassword
                        ? 'border-red-400 focus:ring-red-200'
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
                {errors.newPassword && (
                  <p className="mt-1.5 text-xs text-red-600">{errors.newPassword.message}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="confirm-new-password"
                  className="block text-sm font-medium text-gray-700 mb-1.5"
                >
                  Nhập lại mật khẩu mới
                </label>
                <input
                  id="confirm-new-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Nhập lại mật khẩu mới"
                  aria-invalid={Boolean(errors.confirmPassword)}
                  {...register('confirmPassword')}
                  className={`w-full px-3.5 py-2.5 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                    errors.confirmPassword
                      ? 'border-red-400 focus:ring-red-200'
                      : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                  }`}
                />
                {errors.confirmPassword && (
                  <p className="mt-1.5 text-xs text-red-600">{errors.confirmPassword.message}</p>
                )}
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-zoo-green text-white text-sm font-semibold hover:bg-zoo-green-dark transition-colors disabled:opacity-60"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Đang cập nhật...</span>
                  </>
                ) : (
                  <span>Xác nhận đổi mật khẩu</span>
                )}
              </button>
            </form>
          </>
        )}
      </section>
    </div>
  );
}
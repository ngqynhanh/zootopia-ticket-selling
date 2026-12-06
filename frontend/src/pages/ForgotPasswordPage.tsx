import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, KeyRound, Loader2 } from 'lucide-react';
import { z } from 'zod';
import { authApi } from '../api/authApi';
import { getApiError } from '../api/client';

const forgotSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập email đã đăng ký.')
    .email('Định dạng email không hợp lệ.'),
});

type ForgotFormValues = z.infer<typeof forgotSchema>;

export function ForgotPasswordPage() {
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotFormValues>({
    resolver: zodResolver(forgotSchema),
    mode: 'onTouched',
    defaultValues: { email: '' },
  });

  const onSubmit = async (data: ForgotFormValues) => {
    setServerError(null);
    try {
      await authApi.forgotPassword(data.email.trim());
      setSubmittedEmail(data.email.trim());
    } catch (err) {
      const apiErr = getApiError(err);
      setServerError(
        apiErr?.message || 'Không thể gửi yêu cầu khôi phục mật khẩu lúc này. Vui lòng thử lại.'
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
          <h1 className="text-2xl font-bold text-gray-900">Quên mật khẩu</h1>
          <p className="mt-1 text-sm text-gray-600">
            Nhập email tài khoản để nhận liên kết đặt lại mật khẩu mới.
          </p>
        </div>

        {submittedEmail ? (
          <div className="space-y-5 text-center">
            <div className="p-4 rounded-xl bg-green-50 border border-green-200 text-sm text-green-900">
              <CheckCircle2 className="h-7 w-7 text-green-600 mx-auto mb-2" aria-hidden="true" />
              <p>
                Nếu địa chỉ <span className="font-semibold">{submittedEmail}</span> tồn tại trong
                hệ thống, chúng tôi đã gửi hướng dẫn đặt lại mật khẩu.
              </p>
            </div>
            <Link
              to="/reset-password"
              className="inline-block w-full py-2.5 px-4 rounded-lg bg-zoo-green text-white text-sm font-semibold hover:bg-zoo-green-dark transition-colors"
            >
              Tôi đã có mã đặt lại mật khẩu
            </Link>
            <p className="text-xs text-gray-600">
              <Link to="/login" className="font-semibold text-zoo-green hover:underline">
                Quay về Đăng nhập
              </Link>
            </p>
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
                <label htmlFor="forgot-email" className="block text-sm font-medium text-gray-700 mb-1.5">
                  Email tài khoản
                </label>
                <input
                  id="forgot-email"
                  type="email"
                  autoComplete="email"
                  placeholder="customer@zoopass.test"
                  aria-invalid={Boolean(errors.email)}
                  {...register('email')}
                  className={`w-full px-3.5 py-2.5 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                    errors.email
                      ? 'border-red-400 focus:ring-red-200'
                      : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                  }`}
                />
                {errors.email && (
                  <p className="mt-1.5 text-xs text-red-600">{errors.email.message}</p>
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
                    <span>Đang gửi yêu cầu...</span>
                  </>
                ) : (
                  <span>Gửi liên kết đặt lại mật khẩu</span>
                )}
              </button>
            </form>

            <p className="mt-6 text-center text-sm text-gray-600">
              Nhớ lại mật khẩu?{' '}
              <Link to="/login" className="font-semibold text-zoo-green hover:underline">
                Đăng nhập
              </Link>
            </p>
          </>
        )}
      </section>
    </div>
  );
}
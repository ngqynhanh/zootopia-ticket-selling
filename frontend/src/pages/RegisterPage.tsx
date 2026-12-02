import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, Navigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  MailCheck,
  UserPlus,
} from 'lucide-react';
import { z } from 'zod';
import { authApi } from '../api/authApi';
import { getApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';

const TODAY_ISO = new Date().toISOString().split('T')[0];

const registerSchema = z
  .object({
    email: z
      .string()
      .trim()
      .min(1, 'Vui lòng nhập địa chỉ email.')
      .email('Định dạng email không hợp lệ.'),
    password: z
      .string()
      .min(8, 'Mật khẩu phải có từ 8 đến 64 ký tự.')
      .max(64, 'Mật khẩu không được vượt quá 64 ký tự.'),
    confirmPassword: z.string().min(1, 'Vui lòng nhập lại mật khẩu.'),
    fullName: z
      .string()
      .trim()
      .min(2, 'Họ và tên phải có ít nhất 2 ký tự.')
      .max(100, 'Họ và tên tối đa 100 ký tự.'),
    phone: z
      .string()
      .trim()
      .refine(
        (val) => val === '' || /^[0-9+\-\s]{9,15}$/.test(val),
        'Số điện thoại không hợp lệ (9–15 chữ số).'
      ),
    dateOfBirth: z
      .string()
      .refine(
        (val) => val === '' || val <= TODAY_ISO,
        'Ngày sinh không được lớn hơn ngày hiện tại.'
      ),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Mật khẩu nhập lại không khớp.',
    path: ['confirmPassword'],
  });

type RegisterFormValues = z.infer<typeof registerSchema>;

const STEPS = [
  { id: 1, label: 'Tài khoản' },
  { id: 2, label: 'Thông tin cá nhân' },
  { id: 3, label: 'Xác thực email' },
] as const;

export function RegisterPage() {
  const { isAuthenticated, isInitializing } = useAuth();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [showPassword, setShowPassword] = useState(false);
  const [isCheckingEmail, setIsCheckingEmail] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [registeredEmail, setRegisteredEmail] = useState('');

  // State cho Bước 3 (xác thực trực tiếp bằng token hoặc gửi lại email)
  const [verifyToken, setVerifyToken] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [isVerified, setIsVerified] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [step3Notice, setStep3Notice] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    trigger,
    getValues,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    mode: 'onTouched',
    defaultValues: {
      email: '',
      password: '',
      confirmPassword: '',
      fullName: '',
      phone: '',
      dateOfBirth: '',
    },
  });

  if (!isInitializing && isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  // Kiểm tra bước 1 + gọi GET /auth/email-available trước khi qua bước 2
  const handleNextStep = async () => {
    setServerError(null);
    const valid = await trigger(['email', 'password', 'confirmPassword']);
    if (!valid) return;

    const email = getValues('email').trim();
    setIsCheckingEmail(true);
    try {
      const available = await authApi.checkEmailAvailable(email);
      if (!available) {
        setError('email', {
          type: 'server',
          message: 'Email này đã được đăng ký. Vui lòng dùng email khác hoặc đăng nhập.',
        });
        return;
      }
      setStep(2);
    } catch (err) {
      const apiErr = getApiError(err);
      setServerError(
        apiErr?.message || 'Không thể kiểm tra email lúc này. Vui lòng kiểm tra kết nối máy chủ.'
      );
    } finally {
      setIsCheckingEmail(false);
    }
  };

  // Gửi POST /auth/register ở bước 2
  const onSubmit = async (data: RegisterFormValues) => {
    setServerError(null);
    try {
      await authApi.register({
        email: data.email.trim(),
        password: data.password,
        fullName: data.fullName.trim(),
        phone: data.phone.trim() || undefined,
        dateOfBirth: data.dateOfBirth || undefined,
      });
      setRegisteredEmail(data.email.trim());
      setStep(3);
    } catch (err) {
      const apiErr = getApiError(err);
      if (!apiErr) {
        setServerError('Không thể kết nối đến máy chủ. Vui lòng thử lại sau.');
        return;
      }

      if (apiErr.code === 'CONFLICT') {
        setError('email', { type: 'server', message: apiErr.message || 'Email này đã tồn tại.' });
        setStep(1);
        return;
      }

      if (apiErr.code === 'VALIDATION_FAILED' && apiErr.errors?.length) {
        let shouldReturnToStep1 = false;
        apiErr.errors.forEach((item) => {
          if (
            item.field === 'email' ||
            item.field === 'password' ||
            item.field === 'fullName' ||
            item.field === 'phone' ||
            item.field === 'dateOfBirth'
          ) {
            setError(item.field, { type: 'server', message: item.message });
            if (item.field === 'email' || item.field === 'password') {
              shouldReturnToStep1 = true;
            }
          }
        });
        if (shouldReturnToStep1) setStep(1);
        setServerError(apiErr.message || 'Dữ liệu đăng ký chưa hợp lệ.');
        return;
      }

      setServerError(apiErr.message || 'Đăng ký thất bại. Vui lòng thử lại.');
    }
  };

  const handleVerifyToken = async () => {
    const trimmed = verifyToken.trim();
    if (!trimmed) {
      setServerError('Vui lòng dán mã xác thực từ email.');
      return;
    }
    setServerError(null);
    setStep3Notice(null);
    setIsVerifying(true);
    try {
      await authApi.verifyEmail(trimmed);
      setIsVerified(true);
    } catch (err) {
      const apiErr = getApiError(err);
      setServerError(
        apiErr?.message || 'Mã xác thực không hợp lệ hoặc đã hết hạn. Vui lòng kiểm tra lại.'
      );
    } finally {
      setIsVerifying(false);
    }
  };

  const handleResend = async () => {
    if (!registeredEmail) return;
    setServerError(null);
    setStep3Notice(null);
    setIsResending(true);
    try {
      await authApi.resendVerification(registeredEmail);
      setStep3Notice('Đã gửi lại email xác thực. Hãy kiểm tra hộp thư (hoặc log Backend).');
    } catch {
      setServerError('Không thể gửi lại email xác thực lúc này.');
    } finally {
      setIsResending(false);
    }
  };

  return (
    <div className="max-w-lg mx-auto py-4 sm:py-8">
      <section className="bg-white rounded-2xl shadow-sm border border-gray-200 p-6 sm:p-8">
        {/* Header */}
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center h-12 w-12 rounded-full bg-green-100 text-zoo-green mb-3">
            {step === 3 ? (
              <MailCheck className="h-6 w-6" aria-hidden="true" />
            ) : (
              <UserPlus className="h-6 w-6" aria-hidden="true" />
            )}
          </div>
          <h1 className="text-2xl font-bold text-gray-900">Đăng ký tài khoản ZooPass</h1>
          <p className="mt-1 text-sm text-gray-600">
            Hoàn tất 3 bước ngắn để đặt vé và lưu lịch trình tham quan.
          </p>
        </div>

        {/* Stepper Progress */}
        <ol className="flex items-center justify-between mb-7" aria-label="Tiến trình đăng ký">
          {STEPS.map((item, idx) => {
            const isCompleted = step > item.id || (item.id === 3 && isVerified);
            const isCurrent = step === item.id && !isVerified;
            return (
              <li key={item.id} className="flex-1 flex items-center">
                <div className="flex flex-col items-center flex-1">
                  <div
                    className={`h-8 w-8 rounded-full flex items-center justify-center text-xs font-bold transition-colors ${
                      isCompleted
                        ? 'bg-zoo-green text-white'
                        : isCurrent
                          ? 'bg-ticket-gold text-zoo-green-dark ring-4 ring-amber-100'
                          : 'bg-gray-200 text-gray-500'
                    }`}
                  >
                    {isCompleted ? <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> : item.id}
                  </div>
                  <span
                    className={`mt-1.5 text-xs font-medium text-center ${
                      isCurrent || isCompleted ? 'text-zoo-green' : 'text-gray-400'
                    }`}
                  >
                    {item.label}
                  </span>
                </div>
                {idx < STEPS.length - 1 && (
                  <div
                    className={`h-0.5 flex-1 -mt-5 ${
                      step > item.id ? 'bg-zoo-green' : 'bg-gray-200'
                    }`}
                    aria-hidden="true"
                  />
                )}
              </li>
            );
          })}
        </ol>

        {/* Server Error Alert */}
        {serverError && (
          <div
            role="alert"
            className="mb-5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800 flex items-start gap-2.5"
          >
            <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
            <p>{serverError}</p>
          </div>
        )}

        {/* Bước 1 & Bước 2 dùng chung 1 React Hook Form để giữ nguyên data khi quay lại */}
        {step !== 3 ? (
          <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
            {step === 1 && (
              <>
                <div>
                  <label htmlFor="reg-email" className="block text-sm font-medium text-gray-700 mb-1.5">
                    Email <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="reg-email"
                    type="email"
                    autoComplete="email"
                    placeholder="ban@example.com"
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

                <div>
                  <label htmlFor="reg-password" className="block text-sm font-medium text-gray-700 mb-1.5">
                    Mật khẩu <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="reg-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder="Tối thiểu 8 ký tự (có chữ hoa, chữ thường, số)"
                      aria-invalid={Boolean(errors.password)}
                      {...register('password')}
                      className={`w-full pl-3.5 pr-10 py-2.5 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                        errors.password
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
                  {errors.password && (
                    <p className="mt-1.5 text-xs text-red-600">{errors.password.message}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="reg-confirm-password"
                    className="block text-sm font-medium text-gray-700 mb-1.5"
                  >
                    Nhập lại mật khẩu <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="reg-confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="Nhập lại mật khẩu giống ở trên"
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
                  type="button"
                  onClick={handleNextStep}
                  disabled={isCheckingEmail}
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-zoo-green text-white text-sm font-semibold hover:bg-zoo-green-dark transition-colors disabled:opacity-60"
                >
                  {isCheckingEmail ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Đang kiểm tra email...</span>
                    </>
                  ) : (
                    <>
                      <span>Tiếp tục</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </>
                  )}
                </button>
              </>
            )}

            {step === 2 && (
              <>
                <div>
                  <label htmlFor="reg-fullName" className="block text-sm font-medium text-gray-700 mb-1.5">
                    Họ và tên <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="reg-fullName"
                    type="text"
                    autoComplete="name"
                    placeholder="Nguyễn Văn A"
                    aria-invalid={Boolean(errors.fullName)}
                    {...register('fullName')}
                    className={`w-full px-3.5 py-2.5 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                      errors.fullName
                        ? 'border-red-400 focus:ring-red-200'
                        : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                    }`}
                  />
                  {errors.fullName && (
                    <p className="mt-1.5 text-xs text-red-600">{errors.fullName.message}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="reg-phone" className="block text-sm font-medium text-gray-700 mb-1.5">
                    Số điện thoại <span className="text-gray-400 font-normal">(không bắt buộc)</span>
                  </label>
                  <input
                    id="reg-phone"
                    type="tel"
                    autoComplete="tel"
                    placeholder="0901234567"
                    aria-invalid={Boolean(errors.phone)}
                    {...register('phone')}
                    className={`w-full px-3.5 py-2.5 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                      errors.phone
                        ? 'border-red-400 focus:ring-red-200'
                        : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                    }`}
                  />
                  {errors.phone && (
                    <p className="mt-1.5 text-xs text-red-600">{errors.phone.message}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="reg-dob" className="block text-sm font-medium text-gray-700 mb-1.5">
                    Ngày sinh <span className="text-gray-400 font-normal">(không bắt buộc)</span>
                  </label>
                  <input
                    id="reg-dob"
                    type="date"
                    max={TODAY_ISO}
                    aria-invalid={Boolean(errors.dateOfBirth)}
                    {...register('dateOfBirth')}
                    className={`w-full px-3.5 py-2.5 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                      errors.dateOfBirth
                        ? 'border-red-400 focus:ring-red-200'
                        : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                    }`}
                  />
                  {errors.dateOfBirth && (
                    <p className="mt-1.5 text-xs text-red-600">{errors.dateOfBirth.message}</p>
                  )}
                </div>

                <div className="flex gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setServerError(null);
                      setStep(1);
                    }}
                    disabled={isSubmitting}
                    className="flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg border border-gray-300 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    <span>Quay lại</span>
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-zoo-green text-white text-sm font-semibold hover:bg-zoo-green-dark transition-colors disabled:opacity-60"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        <span>Đang tạo tài khoản...</span>
                      </>
                    ) : (
                      <span>Hoàn tất đăng ký</span>
                    )}
                  </button>
                </div>
              </>
            )}
          </form>
        ) : isVerified ? (
          <div className="text-center space-y-4 py-2">
            <div className="p-4 rounded-xl bg-green-50 border border-green-200 text-green-800 text-sm">
              <CheckCircle2 className="h-8 w-8 text-green-600 mx-auto mb-2" aria-hidden="true" />
              <p className="font-semibold">Xác thực email thành công!</p>
              <p className="mt-1">Tài khoản của bạn đã sẵn sàng để đăng nhập.</p>
            </div>
            <Link
              to="/login"
              className="inline-block w-full py-2.5 px-4 rounded-lg bg-zoo-green text-white text-sm font-semibold hover:bg-zoo-green-dark transition-colors"
            >
              Đi đến trang Đăng nhập
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-green-50 border border-green-200 text-sm text-green-900">
              <p className="font-semibold">Tài khoản đã được tạo!</p>
              <p className="mt-1">
                Chúng tôi đã gửi liên kết xác thực tới{' '}
                <span className="font-semibold">{registeredEmail}</span>. Bạn có thể bấm link trong
                email hoặc dán mã token bên dưới để kích hoạt ngay.
              </p>
            </div>

            {step3Notice && (
              <div
                role="status"
                className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-800"
              >
                {step3Notice}
              </div>
            )}

            <div>
              <label htmlFor="verify-token" className="block text-sm font-medium text-gray-700 mb-1.5">
                Mã xác thực (Token)
              </label>
              <input
                id="verify-token"
                type="text"
                value={verifyToken}
                onChange={(e) => setVerifyToken(e.target.value)}
                placeholder="Dán token xác thực từ email hoặc console Backend"
                className="w-full px-3.5 py-2.5 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
              />
            </div>

            <button
              type="button"
              onClick={handleVerifyToken}
              disabled={isVerifying}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-zoo-green text-white text-sm font-semibold hover:bg-zoo-green-dark disabled:opacity-60"
            >
              {isVerifying ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Đang xác thực...</span>
                </>
              ) : (
                <span>Xác thực tài khoản</span>
              )}
            </button>

            <div className="flex items-center justify-between pt-2 text-xs text-gray-600">
              <button
                type="button"
                onClick={handleResend}
                disabled={isResending}
                className="font-semibold text-zoo-green hover:underline disabled:opacity-50"
              >
                {isResending ? 'Đang gửi lại...' : 'Gửi lại email xác thực'}
              </button>
              <Link to="/login" className="hover:underline">
                Đăng nhập sau
              </Link>
            </div>
          </div>
        )}

        {step !== 3 && (
          <p className="mt-6 text-center text-sm text-gray-600">
            Đã có tài khoản?{' '}
            <Link to="/login" className="font-semibold text-zoo-green hover:underline">
              Đăng nhập
            </Link>
          </p>
        )}
      </section>
    </div>
  );
}
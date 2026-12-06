import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, CheckCircle2, KeyRound, Loader2, ShieldCheck, User } from 'lucide-react';
import { z } from 'zod';
import { authApi } from '../api/authApi';
import { getApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';

const TODAY_ISO = new Date().toISOString().split('T')[0];

const profileSchema = z.object({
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
});

const passwordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Vui lòng nhập mật khẩu hiện tại.'),
    newPassword: z
      .string()
      .min(8, 'Mật khẩu mới phải có từ 8 đến 64 ký tự.')
      .max(64, 'Mật khẩu mới tối đa 64 ký tự.'),
    confirmNewPassword: z.string().min(1, 'Vui lòng nhập lại mật khẩu mới.'),
  })
  .refine((data) => data.newPassword === data.confirmNewPassword, {
    message: 'Mật khẩu mới nhập lại không khớp.',
    path: ['confirmNewPassword'],
  })
  .refine((data) => data.currentPassword !== data.newPassword, {
    message: 'Mật khẩu mới phải khác mật khẩu hiện tại.',
    path: ['newPassword'],
  });

type ProfileFormValues = z.infer<typeof profileSchema>;
type PasswordFormValues = z.infer<typeof passwordSchema>;

export function ProfilePage() {
  const { user, refreshProfile } = useAuth();

  const [profileFeedback, setProfileFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [passwordFeedback, setPasswordFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const profileForm = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    mode: 'onTouched',
    defaultValues: {
      fullName: user?.fullName ?? '',
      phone: user?.phone ?? '',
      dateOfBirth: user?.dateOfBirth ?? '',
    },
  });

  const passwordForm = useForm<PasswordFormValues>({
    resolver: zodResolver(passwordSchema),
    mode: 'onTouched',
    defaultValues: {
      currentPassword: '',
      newPassword: '',
      confirmNewPassword: '',
    },
  });

  // Đồng bộ form mỗi khi user từ AuthContext cập nhật
  useEffect(() => {
    if (user) {
      profileForm.reset({
        fullName: user.fullName ?? '',
        phone: user.phone ?? '',
        dateOfBirth: user.dateOfBirth ?? '',
      });
    }
  }, [user, profileForm]);

  const onUpdateProfile = async (data: ProfileFormValues) => {
    setProfileFeedback(null);
    try {
      await authApi.updateMe({
        fullName: data.fullName.trim(),
        phone: data.phone.trim() || undefined,
        dateOfBirth: data.dateOfBirth || undefined,
      });
      await refreshProfile();
      setProfileFeedback({ type: 'success', text: 'Cập nhật thông tin cá nhân thành công.' });
    } catch (err) {
      const apiErr = getApiError(err);
      if (apiErr?.code === 'VALIDATION_FAILED' && apiErr.errors?.length) {
        apiErr.errors.forEach((item) => {
          if (
            item.field === 'fullName' ||
            item.field === 'phone' ||
            item.field === 'dateOfBirth'
          ) {
            profileForm.setError(item.field, { type: 'server', message: item.message });
          }
        });
      }
      setProfileFeedback({
        type: 'error',
        text: apiErr?.message || 'Không thể cập nhật hồ sơ. Vui lòng thử lại.',
      });
    }
  };

  const onChangePassword = async (data: PasswordFormValues) => {
    setPasswordFeedback(null);
    try {
      await authApi.changePassword({
        currentPassword: data.currentPassword,
        newPassword: data.newPassword,
      });
      passwordForm.reset();
      setPasswordFeedback({ type: 'success', text: 'Đổi mật khẩu thành công.' });
    } catch (err) {
      const apiErr = getApiError(err);
      if (apiErr?.code === 'VALIDATION_FAILED' && apiErr.errors?.length) {
        apiErr.errors.forEach((item) => {
          if (item.field === 'currentPassword' || item.field === 'newPassword') {
            passwordForm.setError(item.field, { type: 'server', message: item.message });
          }
        });
      }
      setPasswordFeedback({
        type: 'error',
        text: apiErr?.message || 'Mật khẩu hiện tại không đúng hoặc không thể đổi mật khẩu.',
      });
    }
  };

  if (!user) return null;

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Account Summary Header */}
      <section className="bg-white rounded-2xl shadow-sm border border-gray-200 p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="h-14 w-14 rounded-full bg-zoo-green text-ticket-gold flex items-center justify-center font-bold text-xl shrink-0">
            {user.fullName.charAt(0).toUpperCase()}
          </div>
          <div>
            <h1 className="text-xl font-bold text-gray-900">{user.fullName}</h1>
            <p className="text-sm text-gray-600">{user.email}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-zoo-green text-ticket-gold">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            {user.role}
          </span>
          <span
            className={`px-3 py-1 rounded-full text-xs font-semibold ${
              user.emailVerified
                ? 'bg-green-100 text-green-800'
                : 'bg-amber-100 text-amber-800'
            }`}
          >
            {user.emailVerified ? 'Đã xác thực email' : 'Chưa xác thực email'}
          </span>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Form 1: Cập nhật thông tin cá nhân */}
        <section className="bg-white rounded-2xl shadow-sm border border-gray-200 p-6">
          <div className="flex items-center gap-2 mb-5">
            <User className="h-5 w-5 text-zoo-green" aria-hidden="true" />
            <h2 className="text-lg font-bold text-gray-900">Thông tin cá nhân</h2>
          </div>

          {profileFeedback && (
            <div
              role={profileFeedback.type === 'error' ? 'alert' : 'status'}
              className={`mb-4 p-3 rounded-lg border text-sm flex items-start gap-2 ${
                profileFeedback.type === 'success'
                  ? 'bg-green-50 border-green-200 text-green-800'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              {profileFeedback.type === 'success' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <p>{profileFeedback.text}</p>
            </div>
          )}

          <form onSubmit={profileForm.handleSubmit(onUpdateProfile)} noValidate className="space-y-4">
            <div>
              <label htmlFor="profile-email" className="block text-sm font-medium text-gray-700 mb-1">
                Email
              </label>
              <input
                id="profile-email"
                type="email"
                value={user.email}
                disabled
                className="w-full px-3.5 py-2.5 rounded-lg border border-gray-200 bg-gray-100 text-gray-500 text-sm cursor-not-allowed"
              />
            </div>

            <div>
              <label htmlFor="profile-fullName" className="block text-sm font-medium text-gray-700 mb-1">
                Họ và tên <span className="text-red-500">*</span>
              </label>
              <input
                id="profile-fullName"
                type="text"
                aria-invalid={Boolean(profileForm.formState.errors.fullName)}
                {...profileForm.register('fullName')}
                className={`w-full px-3.5 py-2.5 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                  profileForm.formState.errors.fullName
                    ? 'border-red-400 focus:ring-red-200'
                    : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                }`}
              />
              {profileForm.formState.errors.fullName && (
                <p className="mt-1 text-xs text-red-600">
                  {profileForm.formState.errors.fullName.message}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="profile-phone" className="block text-sm font-medium text-gray-700 mb-1">
                Số điện thoại
              </label>
              <input
                id="profile-phone"
                type="tel"
                placeholder="0901234567"
                aria-invalid={Boolean(profileForm.formState.errors.phone)}
                {...profileForm.register('phone')}
                className={`w-full px-3.5 py-2.5 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                  profileForm.formState.errors.phone
                    ? 'border-red-400 focus:ring-red-200'
                    : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                }`}
              />
              {profileForm.formState.errors.phone && (
                <p className="mt-1 text-xs text-red-600">
                  {profileForm.formState.errors.phone.message}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="profile-dob" className="block text-sm font-medium text-gray-700 mb-1">
                Ngày sinh
              </label>
              <input
                id="profile-dob"
                type="date"
                max={TODAY_ISO}
                aria-invalid={Boolean(profileForm.formState.errors.dateOfBirth)}
                {...profileForm.register('dateOfBirth')}
                className={`w-full px-3.5 py-2.5 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                  profileForm.formState.errors.dateOfBirth
                    ? 'border-red-400 focus:ring-red-200'
                    : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                }`}
              />
              {profileForm.formState.errors.dateOfBirth && (
                <p className="mt-1 text-xs text-red-600">
                  {profileForm.formState.errors.dateOfBirth.message}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={profileForm.formState.isSubmitting}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-zoo-green text-white text-sm font-semibold hover:bg-zoo-green-dark transition-colors disabled:opacity-60"
            >
              {profileForm.formState.isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Đang lưu...</span>
                </>
              ) : (
                <span>Lưu thay đổi</span>
              )}
            </button>
          </form>
        </section>

        {/* Form 2: Đổi mật khẩu */}
        <section className="bg-white rounded-2xl shadow-sm border border-gray-200 p-6">
          <div className="flex items-center gap-2 mb-5">
            <KeyRound className="h-5 w-5 text-zoo-green" aria-hidden="true" />
            <h2 className="text-lg font-bold text-gray-900">Đổi mật khẩu</h2>
          </div>

          {passwordFeedback && (
            <div
              role={passwordFeedback.type === 'error' ? 'alert' : 'status'}
              className={`mb-4 p-3 rounded-lg border text-sm flex items-start gap-2 ${
                passwordFeedback.type === 'success'
                  ? 'bg-green-50 border-green-200 text-green-800'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              {passwordFeedback.type === 'success' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <p>{passwordFeedback.text}</p>
            </div>
          )}

          <form onSubmit={passwordForm.handleSubmit(onChangePassword)} noValidate className="space-y-4">
            <div>
              <label htmlFor="current-password" className="block text-sm font-medium text-gray-700 mb-1">
                Mật khẩu hiện tại <span className="text-red-500">*</span>
              </label>
              <input
                id="current-password"
                type="password"
                autoComplete="current-password"
                aria-invalid={Boolean(passwordForm.formState.errors.currentPassword)}
                {...passwordForm.register('currentPassword')}
                className={`w-full px-3.5 py-2.5 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                  passwordForm.formState.errors.currentPassword
                    ? 'border-red-400 focus:ring-red-200'
                    : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                }`}
              />
              {passwordForm.formState.errors.currentPassword && (
                <p className="mt-1 text-xs text-red-600">
                  {passwordForm.formState.errors.currentPassword.message}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="profile-new-password" className="block text-sm font-medium text-gray-700 mb-1">
                Mật khẩu mới <span className="text-red-500">*</span>
              </label>
              <input
                id="profile-new-password"
                type="password"
                autoComplete="new-password"
                aria-invalid={Boolean(passwordForm.formState.errors.newPassword)}
                {...passwordForm.register('newPassword')}
                className={`w-full px-3.5 py-2.5 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                  passwordForm.formState.errors.newPassword
                    ? 'border-red-400 focus:ring-red-200'
                    : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                }`}
              />
              {passwordForm.formState.errors.newPassword && (
                <p className="mt-1 text-xs text-red-600">
                  {passwordForm.formState.errors.newPassword.message}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="profile-confirm-new-password"
                className="block text-sm font-medium text-gray-700 mb-1"
              >
                Nhập lại mật khẩu mới <span className="text-red-500">*</span>
              </label>
              <input
                id="profile-confirm-new-password"
                type="password"
                autoComplete="new-password"
                aria-invalid={Boolean(passwordForm.formState.errors.confirmNewPassword)}
                {...passwordForm.register('confirmNewPassword')}
                className={`w-full px-3.5 py-2.5 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                  passwordForm.formState.errors.confirmNewPassword
                    ? 'border-red-400 focus:ring-red-200'
                    : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                }`}
              />
              {passwordForm.formState.errors.confirmNewPassword && (
                <p className="mt-1 text-xs text-red-600">
                  {passwordForm.formState.errors.confirmNewPassword.message}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={passwordForm.formState.isSubmitting}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-zoo-green text-white text-sm font-semibold hover:bg-zoo-green-dark transition-colors disabled:opacity-60"
            >
              {passwordForm.formState.isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Đang cập nhật...</span>
                </>
              ) : (
                <span>Đổi mật khẩu</span>
              )}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
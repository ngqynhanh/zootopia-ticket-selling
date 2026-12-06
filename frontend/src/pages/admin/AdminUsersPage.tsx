import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  AlertCircle,
  CheckCircle2,
  Edit2,
  Loader2,
  RotateCcw,
  Search,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  X,
} from 'lucide-react';
import { z } from 'zod';
import { adminApi } from '../../api/adminApi';
import { getApiError } from '../../api/client';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { EmptyState } from '../../components/ui/EmptyState';
import { HighlightText } from '../../components/ui/HighlightText';
import { Pagination } from '../../components/ui/Pagination';
import { useAuth } from '../../context/AuthContext';
import type { AdminUser } from '../../types/admin';
import type { PageResponse, Role } from '../../types/api';
import { formatDateTime } from '../../utils/format';
import { todayLocal } from '../../utils/format';

const ROLES: Role[] = ['CUSTOMER', 'STAFF', 'MANAGER', 'ADMIN'];

const createUserSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập email.')
    .email('Email không đúng định dạng.')
    .max(255, 'Email tối đa 255 ký tự.'),
  password: z
    .string()
    .min(8, 'Mật khẩu phải có từ 8 đến 64 ký tự.')
    .max(64, 'Mật khẩu tối đa 64 ký tự.'),
  fullName: z
    .string()
    .trim()
    .min(2, 'Họ tên phải có ít nhất 2 ký tự.')
    .max(120, 'Họ tên tối đa 120 ký tự.'),
  phone: z
    .string()
    .trim()
    .refine(
      (val) => val === '' || /^[0-9+\-\s]{9,15}$/.test(val),
      'Số điện thoại không hợp lệ (9–15 chữ số).'
    ),
  role: z.enum(['CUSTOMER', 'STAFF', 'MANAGER', 'ADMIN']),
});

const editUserSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'Họ tên phải có ít nhất 2 ký tự.')
    .max(120, 'Họ tên tối đa 120 ký tự.'),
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
      (val) => val === '' || val < todayLocal(),
      'Ngày sinh phải ở trong quá khứ.'
    ),
});

type CreateUserFormValues = z.infer<typeof createUserSchema>;
type EditUserFormValues = z.infer<typeof editUserSchema>;

interface FiltersState {
  q: string;
  role: Role | '';
  active: '' | 'true' | 'false';
  emailVerified: '' | 'true' | 'false';
  createdFrom: string;
  createdTo: string;
  sort: string;
}

const INITIAL_FILTERS: FiltersState = {
  q: '',
  role: '',
  active: '',
  emailVerified: '',
  createdFrom: '',
  createdTo: '',
  sort: '',
};

function toStartOfDayIso(dateStr: string): string | undefined {
  if (!dateStr) return undefined;
  const date = new Date(`${dateStr}T00:00:00`);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

function toNextDayIso(dateStr: string): string | undefined {
  if (!dateStr) return undefined;
  const date = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(date.getTime())) return undefined;
  date.setDate(date.getDate() + 1);
  return date.toISOString();
}

export function AdminUsersPage() {
  const { user: currentUser } = useAuth();
  const [today] = useState(todayLocal);

  const [filters, setFilters] = useState<FiltersState>(INITIAL_FILTERS);
  const [debouncedFilters, setDebouncedFilters] = useState<FiltersState>(INITIAL_FILTERS);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(10);

  const [data, setData] = useState<PageResponse<AdminUser> | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Modal tạo mới & chỉnh sửa
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [editingUser, setEditingUser] = useState<AdminUser | null>(null);
  const [editError, setEditError] = useState<string | null>(null);

  // Xác nhận đổi trạng thái (khóa/mở) hoặc đổi vai trò
  const [statusTarget, setStatusTarget] = useState<AdminUser | null>(null);
  const [roleTarget, setRoleTarget] = useState<{ user: AdminUser; nextRole: Role } | null>(null);
  const [isActionLoading, setIsActionLoading] = useState(false);

  const createForm = useForm<CreateUserFormValues>({
    resolver: zodResolver(createUserSchema),
    mode: 'onTouched',
    defaultValues: {
      email: '',
      password: '',
      fullName: '',
      phone: '',
      role: 'STAFF',
    },
  });

  const editForm = useForm<EditUserFormValues>({
    resolver: zodResolver(editUserSchema),
    mode: 'onTouched',
    defaultValues: {
      fullName: '',
      phone: '',
      dateOfBirth: '',
    },
  });

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedFilters(filters);
      setPage(0);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [filters]);

  const [reloadKey, setReloadKey] = useState(0);
  const reload = () => setReloadKey((k) => k + 1);

  useEffect(() => {
    const controller = new AbortController();

    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await adminApi.getUsers(
          {
            q: debouncedFilters.q,
            role: debouncedFilters.role,
            active:
              debouncedFilters.active === '' ? undefined : debouncedFilters.active === 'true',
            emailVerified:
              debouncedFilters.emailVerified === ''
                ? undefined
                : debouncedFilters.emailVerified === 'true',
            createdFrom: toStartOfDayIso(debouncedFilters.createdFrom),
            createdTo: toNextDayIso(debouncedFilters.createdTo),
            sort: debouncedFilters.sort || undefined,
            page,
            size,
          },
          controller.signal
        );
        if (!controller.signal.aborted) {
          setData(res);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        const apiErr = getApiError(err);
        setError(apiErr?.message || 'Không thể tải danh sách người dùng.');
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    };

    void load();
    return () => controller.abort();
  }, [debouncedFilters, page, size, reloadKey]);

  const openCreateModal = () => {
    setCreateError(null);
    createForm.reset({
      email: '',
      password: '',
      fullName: '',
      phone: '',
      role: 'STAFF',
    });
    setIsCreateOpen(true);
  };

  const openEditModal = (target: AdminUser) => {
    setEditError(null);
    setEditingUser(target);
    editForm.reset({
      fullName: target.fullName ?? '',
      phone: target.phone ?? '',
      dateOfBirth: target.dateOfBirth ?? '',
    });
  };

  const onSubmitCreate = async (values: CreateUserFormValues) => {
    setCreateError(null);
    try {
      await adminApi.createUser({
        email: values.email.trim(),
        password: values.password,
        fullName: values.fullName.trim(),
        phone: values.phone.trim() || undefined,
        role: values.role,
      });
      setIsCreateOpen(false);
      setFeedback({
        type: 'success',
        text: `Đã tạo tài khoản ${values.email.trim()} (${values.role}). Tài khoản đã được xác thực sẵn.`,
      });
      reload();
    } catch (err) {
      const apiErr = getApiError(err);
      if (!apiErr) {
        setCreateError('Không thể kết nối máy chủ. Vui lòng thử lại.');
        return;
      }
      if (apiErr.code === 'CONFLICT') {
        createForm.setError('email', {
          type: 'server',
          message: apiErr.message || 'Email này đã được sử dụng.',
        });
      }
      if (apiErr.code === 'VALIDATION_FAILED' && apiErr.errors?.length) {
        apiErr.errors.forEach((item) => {
          if (
            item.field === 'email' ||
            item.field === 'password' ||
            item.field === 'fullName' ||
            item.field === 'phone' ||
            item.field === 'role'
          ) {
            createForm.setError(item.field, { type: 'server', message: item.message });
          }
        });
      }
      setCreateError(apiErr.message || 'Không thể tạo người dùng mới.');
    }
  };

  const onSubmitEdit = async (values: EditUserFormValues) => {
    if (!editingUser) return;
    setEditError(null);
    try {
      await adminApi.updateUser(editingUser.id, {
        fullName: values.fullName.trim(),
        phone: values.phone.trim() || undefined,
        dateOfBirth: values.dateOfBirth || undefined,
      });
      setFeedback({
        type: 'success',
        text: `Đã cập nhật hồ sơ của "${values.fullName.trim()}".`,
      });
      setEditingUser(null);
      reload();
    } catch (err) {
      const apiErr = getApiError(err);
      if (apiErr?.code === 'VALIDATION_FAILED' && apiErr.errors?.length) {
        apiErr.errors.forEach((item) => {
          if (
            item.field === 'fullName' ||
            item.field === 'phone' ||
            item.field === 'dateOfBirth'
          ) {
            editForm.setError(item.field, { type: 'server', message: item.message });
          }
        });
      }
      setEditError(apiErr?.message || 'Không thể cập nhật hồ sơ người dùng.');
    }
  };

  const handleConfirmStatusChange = async () => {
    if (!statusTarget) return;
    setIsActionLoading(true);
    setFeedback(null);
    const nextActive = !statusTarget.active;
    try {
      await adminApi.changeUserStatus(statusTarget.id, nextActive);
      setFeedback({
        type: 'success',
        text: nextActive
          ? `Đã mở khóa tài khoản ${statusTarget.email}.`
          : `Đã vô hiệu hóa tài khoản ${statusTarget.email}.`,
      });
      setStatusTarget(null);
      reload();
    } catch (err) {
      const apiErr = getApiError(err);
      setFeedback({
        type: 'error',
        text: apiErr?.message || 'Không thể thay đổi trạng thái tài khoản này.',
      });
      setStatusTarget(null);
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleConfirmRoleChange = async () => {
    if (!roleTarget) return;
    setIsActionLoading(true);
    setFeedback(null);
    try {
      await adminApi.changeUserRole(roleTarget.user.id, roleTarget.nextRole);
      setFeedback({
        type: 'success',
        text: `Đã đổi vai trò của ${roleTarget.user.email} thành ${roleTarget.nextRole}.`,
      });
      setRoleTarget(null);
      reload();
    } catch (err) {
      const apiErr = getApiError(err);
      setFeedback({
        type: 'error',
        text: apiErr?.message || 'Không thể đổi vai trò tài khoản này.',
      });
      setRoleTarget(null);
    } finally {
      setIsActionLoading(false);
    }
  };

  const hasActiveFilters = Object.values(filters).some((v) => v !== '');

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Quản lý Người dùng</h1>
          <p className="text-sm text-gray-600 mt-0.5">
            Tìm kiếm, tạo tài khoản nội bộ, phân quyền vai trò và khóa/mở khóa người dùng.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-zoo-green text-white text-sm font-semibold hover:bg-zoo-green-dark transition-colors shrink-0"
        >
          <UserPlus className="h-4 w-4" aria-hidden="true" />
          <span>Tạo người dùng</span>
        </button>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`p-3.5 rounded-xl border text-sm flex items-start justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-green-50 border-green-200 text-green-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <div className="flex items-start gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="h-5 w-5 text-green-600 shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
            )}
            <p>{feedback.text}</p>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Đóng thông báo"
            className="text-current opacity-60 hover:opacity-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Filter Bar (6 filters + sort) */}
      <section className="bg-white rounded-2xl border border-gray-200 shadow-sm p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative sm:col-span-2">
            <Search
              className="h-4 w-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={filters.q}
              onChange={(e) => setFilters((prev) => ({ ...prev, q: e.target.value }))}
              placeholder="Tìm theo tên, email hoặc SĐT..."
              aria-label="Tìm theo tên, email hoặc số điện thoại"
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
            />
          </div>

          <select
            value={filters.role}
            onChange={(e) => setFilters((prev) => ({ ...prev, role: e.target.value as Role | '' }))}
            aria-label="Lọc theo vai trò"
            className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
          >
            <option value="">Tất cả vai trò</option>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>

          <select
            value={filters.active}
            onChange={(e) =>
              setFilters((prev) => ({ ...prev, active: e.target.value as '' | 'true' | 'false' }))
            }
            aria-label="Lọc theo trạng thái hoạt động"
            className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
          >
            <option value="">Mọi trạng thái</option>
            <option value="true">Đang hoạt động</option>
            <option value="false">Đã khóa</option>
          </select>

          <select
            value={filters.emailVerified}
            onChange={(e) =>
              setFilters((prev) => ({
                ...prev,
                emailVerified: e.target.value as '' | 'true' | 'false',
              }))
            }
            aria-label="Lọc theo trạng thái xác thực email"
            className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
          >
            <option value="">Email: Tất cả</option>
            <option value="true">Đã xác thực email</option>
            <option value="false">Chưa xác thực email</option>
          </select>

          <div>
            <label htmlFor="user-from" className="sr-only">
              Tạo từ ngày
            </label>
            <input
              id="user-from"
              type="date"
              max={today}
              value={filters.createdFrom}
              onChange={(e) => setFilters((prev) => ({ ...prev, createdFrom: e.target.value }))}
              title="Ngày tạo từ"
              className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
            />
          </div>

          <div>
            <label htmlFor="user-to" className="sr-only">
              Tạo đến ngày
            </label>
            <input
              id="user-to"
              type="date"
              max={today}
              value={filters.createdTo}
              onChange={(e) => setFilters((prev) => ({ ...prev, createdTo: e.target.value }))}
              title="Ngày tạo đến"
              className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
            />
          </div>

          <select
            value={filters.sort}
            onChange={(e) => setFilters((prev) => ({ ...prev, sort: e.target.value }))}
            aria-label="Sắp xếp người dùng"
            className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
          >
            <option value="">Sắp xếp mặc định</option>
            <option value="createdAt:desc">Mới nhất trước</option>
            <option value="createdAt:asc">Cũ nhất trước</option>
            <option value="fullName:asc">Họ tên: A → Z</option>
            <option value="email:asc">Email: A → Z</option>
          </select>
        </div>

        {hasActiveFilters && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setFilters(INITIAL_FILTERS);
                setPage(0);
              }}
              className="inline-flex items-center gap-1 text-xs font-semibold text-zoo-green hover:underline"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Xóa bộ lọc</span>
            </button>
          </div>
        )}
      </section>

      {/* Error State */}
      {error && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 flex items-center justify-between gap-3"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={reload}
            className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
          >
            Thử lại
          </button>
        </div>
      )}

      {/* Users Table */}
      <section className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
        {isLoading ? (
          <div className="py-16 flex flex-col items-center justify-center text-gray-500">
            <Loader2 className="h-7 w-7 animate-spin text-zoo-green" aria-hidden="true" />
            <p className="mt-2 text-sm">Đang tải danh sách người dùng...</p>
          </div>
        ) : !data || data.content.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<Users className="h-6 w-6" aria-hidden="true" />}
              title="Không tìm thấy tài khoản phù hợp"
              description="Thử thay đổi bộ lọc tìm kiếm hoặc tạo người dùng mới."
              actionLabel={hasActiveFilters ? 'Xóa bộ lọc' : 'Tạo người dùng'}
              onAction={
                hasActiveFilters
                  ? () => {
                      setFilters(INITIAL_FILTERS);
                      setPage(0);
                    }
                  : openCreateModal
              }
            />
          </div>
        ) : (
          <div className="p-4">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-gray-200 text-xs uppercase tracking-wide text-gray-500 bg-gray-50">
                    <th className="py-3 px-3 font-semibold">Người dùng</th>
                    <th className="py-3 px-3 font-semibold">SĐT</th>
                    <th className="py-3 px-3 font-semibold">Vai trò</th>
                    <th className="py-3 px-3 font-semibold">Trạng thái</th>
                    <th className="py-3 px-3 font-semibold">Ngày tạo</th>
                    <th className="py-3 px-3 font-semibold text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {data.content.map((item) => {
                    const isSelf = currentUser?.id === item.id;
                    return (
                      <tr
                        key={item.id}
                        className={`hover:bg-gray-50/80 transition-colors ${
                          !item.active ? 'bg-gray-50/60 opacity-75' : ''
                        }`}
                      >
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-2">
                            <p className="font-semibold text-gray-900">
                              <HighlightText text={item.fullName} query={debouncedFilters.q} />
                            </p>
                            {isSelf && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-900">
                                Bạn
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-gray-500">
                            <HighlightText text={item.email} query={debouncedFilters.q} />
                          </p>
                        </td>

                        <td className="py-3 px-3 text-xs text-gray-600 whitespace-nowrap">
                          {item.phone ? (
                            <HighlightText text={item.phone} query={debouncedFilters.q} />
                          ) : (
                            '—'
                          )}
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap">
                          <select
                            value={item.role}
                            disabled={isSelf}
                            title={
                              isSelf
                                ? 'Không thể tự thay đổi vai trò của chính mình'
                                : 'Đổi vai trò tài khoản'
                            }
                            aria-label={`Vai trò của ${item.email}`}
                            onChange={(e) => {
                              const nextRole = e.target.value as Role;
                              if (nextRole !== item.role) {
                                setRoleTarget({ user: item, nextRole });
                              }
                            }}
                            className="px-2.5 py-1 rounded-lg border border-gray-300 bg-white text-xs font-semibold text-gray-800 focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green disabled:bg-gray-100 disabled:text-gray-500 disabled:cursor-not-allowed"
                          >
                            {ROLES.map((r) => (
                              <option key={r} value={r}>
                                {r}
                              </option>
                            ))}
                          </select>
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="flex flex-col gap-1 items-start">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                item.active
                                  ? 'bg-green-100 text-green-800'
                                  : 'bg-red-100 text-red-700'
                              }`}
                            >
                              {item.active ? 'Hoạt động' : 'Đã khóa'}
                            </span>
                            <span
                              className={`text-[11px] ${
                                item.emailVerified ? 'text-gray-500' : 'text-amber-700 font-medium'
                              }`}
                            >
                              {item.emailVerified ? '✓ Email xác thực' : 'Chưa xác thực email'}
                            </span>
                          </div>
                        </td>

                        <td className="py-3 px-3 text-xs text-gray-500 whitespace-nowrap">
                          {formatDateTime(item.createdAt)}
                        </td>

                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(item)}
                              className="p-1.5 rounded-lg text-gray-600 hover:bg-gray-100 hover:text-zoo-green"
                              title="Chỉnh sửa hồ sơ"
                              aria-label={`Chỉnh sửa ${item.fullName}`}
                            >
                              <Edit2 className="h-4 w-4" aria-hidden="true" />
                            </button>

                            <button
                              type="button"
                              disabled={isSelf}
                              onClick={() => setStatusTarget(item)}
                              title={
                                isSelf
                                  ? 'Không thể tự khóa tài khoản của chính mình'
                                  : item.active
                                    ? 'Vô hiệu hóa tài khoản'
                                    : 'Mở khóa tài khoản'
                              }
                              aria-label={
                                item.active ? `Khóa ${item.email}` : `Mở khóa ${item.email}`
                              }
                              className={`p-1.5 rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed ${
                                item.active
                                  ? 'text-gray-600 hover:bg-red-50 hover:text-red-600'
                                  : 'text-green-700 hover:bg-green-50'
                              }`}
                            >
                              {item.active ? (
                                <UserX className="h-4 w-4" aria-hidden="true" />
                              ) : (
                                <UserCheck className="h-4 w-4" aria-hidden="true" />
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <Pagination
              page={data.page}
              size={data.size}
              totalElements={data.totalElements}
              totalPages={data.totalPages}
              from={data.from}
              to={data.to}
              onPageChange={setPage}
              onSizeChange={(nextSize) => {
                setSize(nextSize);
                setPage(0);
              }}
            />
          </div>
        )}
      </section>

      {/* Modal 1: Tạo người dùng mới */}
      {isCreateOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-user-title"
          onClick={() => {
            if (!createForm.formState.isSubmitting) setIsCreateOpen(false);
          }}
        >
          <div
            className="bg-white rounded-2xl shadow-xl border border-gray-200 max-w-lg w-full overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-zoo-green text-white flex items-center justify-between">
              <h2 id="create-user-title" className="text-lg font-bold">
                Tạo tài khoản người dùng
              </h2>
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                disabled={createForm.formState.isSubmitting}
                aria-label="Đóng biểu mẫu"
                className="p-1 rounded-md text-gray-200 hover:bg-zoo-green-dark"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <form
              onSubmit={createForm.handleSubmit(onSubmitCreate)}
              noValidate
              className="p-6 space-y-4"
            >
              {createError && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800 flex items-start gap-2"
                >
                  <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{createError}</span>
                </div>
              )}

              <div>
                <label htmlFor="cu-email" className="block text-xs font-semibold text-gray-700 mb-1">
                  Email <span className="text-red-500">*</span>
                </label>
                <input
                  id="cu-email"
                  type="email"
                  placeholder="staff2@zoopass.test"
                  {...createForm.register('email')}
                  className={`w-full px-3 py-2 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                    createForm.formState.errors.email
                      ? 'border-red-400 focus:ring-red-200'
                      : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                  }`}
                />
                {createForm.formState.errors.email && (
                  <p className="mt-1 text-xs text-red-600">
                    {createForm.formState.errors.email.message}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="cu-password" className="block text-xs font-semibold text-gray-700 mb-1">
                  Mật khẩu <span className="text-red-500">*</span>
                </label>
                <input
                  id="cu-password"
                  type="password"
                  placeholder="Tối thiểu 8 ký tự (chữ hoa, thường, số)"
                  {...createForm.register('password')}
                  className={`w-full px-3 py-2 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                    createForm.formState.errors.password
                      ? 'border-red-400 focus:ring-red-200'
                      : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                  }`}
                />
                {createForm.formState.errors.password && (
                  <p className="mt-1 text-xs text-red-600">
                    {createForm.formState.errors.password.message}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="cu-name" className="block text-xs font-semibold text-gray-700 mb-1">
                  Họ và tên <span className="text-red-500">*</span>
                </label>
                <input
                  id="cu-name"
                  type="text"
                  placeholder="Trần Minh Khoa"
                  {...createForm.register('fullName')}
                  className={`w-full px-3 py-2 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                    createForm.formState.errors.fullName
                      ? 'border-red-400 focus:ring-red-200'
                      : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                  }`}
                />
                {createForm.formState.errors.fullName && (
                  <p className="mt-1 text-xs text-red-600">
                    {createForm.formState.errors.fullName.message}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="cu-phone" className="block text-xs font-semibold text-gray-700 mb-1">
                    Số điện thoại
                  </label>
                  <input
                    id="cu-phone"
                    type="tel"
                    placeholder="0901234567"
                    {...createForm.register('phone')}
                    className={`w-full px-3 py-2 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                      createForm.formState.errors.phone
                        ? 'border-red-400 focus:ring-red-200'
                        : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                    }`}
                  />
                  {createForm.formState.errors.phone && (
                    <p className="mt-1 text-xs text-red-600">
                      {createForm.formState.errors.phone.message}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="cu-role" className="block text-xs font-semibold text-gray-700 mb-1">
                    Vai trò <span className="text-red-500">*</span>
                  </label>
                  <select
                    id="cu-role"
                    {...createForm.register('role')}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="pt-3 border-t border-gray-100 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  disabled={createForm.formState.isSubmitting}
                  className="px-4 py-2 rounded-lg border border-gray-300 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={createForm.formState.isSubmitting}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-zoo-green text-white text-sm font-semibold hover:bg-zoo-green-dark disabled:opacity-60"
                >
                  {createForm.formState.isSubmitting && (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  )}
                  <span>Tạo tài khoản</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: Chỉnh sửa hồ sơ người dùng */}
      {editingUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-user-title"
          onClick={() => {
            if (!editForm.formState.isSubmitting) setEditingUser(null);
          }}
        >
          <div
            className="bg-white rounded-2xl shadow-xl border border-gray-200 max-w-md w-full overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-zoo-green text-white flex items-center justify-between">
              <div>
                <h2 id="edit-user-title" className="text-lg font-bold">
                  Cập nhật hồ sơ
                </h2>
                <p className="text-xs text-gray-200">{editingUser.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                disabled={editForm.formState.isSubmitting}
                aria-label="Đóng biểu mẫu"
                className="p-1 rounded-md text-gray-200 hover:bg-zoo-green-dark"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <form
              onSubmit={editForm.handleSubmit(onSubmitEdit)}
              noValidate
              className="p-6 space-y-4"
            >
              {editError && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800 flex items-start gap-2"
                >
                  <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{editError}</span>
                </div>
              )}

              <div>
                <label htmlFor="eu-name" className="block text-xs font-semibold text-gray-700 mb-1">
                  Họ và tên <span className="text-red-500">*</span>
                </label>
                <input
                  id="eu-name"
                  type="text"
                  {...editForm.register('fullName')}
                  className={`w-full px-3 py-2 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                    editForm.formState.errors.fullName
                      ? 'border-red-400 focus:ring-red-200'
                      : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                  }`}
                />
                {editForm.formState.errors.fullName && (
                  <p className="mt-1 text-xs text-red-600">
                    {editForm.formState.errors.fullName.message}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="eu-phone" className="block text-xs font-semibold text-gray-700 mb-1">
                  Số điện thoại
                </label>
                <input
                  id="eu-phone"
                  type="tel"
                  {...editForm.register('phone')}
                  className={`w-full px-3 py-2 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                    editForm.formState.errors.phone
                      ? 'border-red-400 focus:ring-red-200'
                      : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                  }`}
                />
                {editForm.formState.errors.phone && (
                  <p className="mt-1 text-xs text-red-600">
                    {editForm.formState.errors.phone.message}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="eu-dob" className="block text-xs font-semibold text-gray-700 mb-1">
                  Ngày sinh
                </label>
                <input
                  id="eu-dob"
                  type="date"
                  max={today}
                  {...editForm.register('dateOfBirth')}
                  className={`w-full px-3 py-2 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                    editForm.formState.errors.dateOfBirth
                      ? 'border-red-400 focus:ring-red-200'
                      : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                  }`}
                />
                {editForm.formState.errors.dateOfBirth && (
                  <p className="mt-1 text-xs text-red-600">
                    {editForm.formState.errors.dateOfBirth.message}
                  </p>
                )}
              </div>

              <div className="pt-3 border-t border-gray-100 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  disabled={editForm.formState.isSubmitting}
                  className="px-4 py-2 rounded-lg border border-gray-300 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={editForm.formState.isSubmitting}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-zoo-green text-white text-sm font-semibold hover:bg-zoo-green-dark disabled:opacity-60"
                >
                  {editForm.formState.isSubmitting && (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  )}
                  <span>Lưu thay đổi</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Dialog 1: Khóa / Mở khóa tài khoản */}
      <ConfirmDialog
        open={Boolean(statusTarget)}
        title={statusTarget?.active ? 'Vô hiệu hóa tài khoản?' : 'Mở khóa tài khoản?'}
        description={
          statusTarget
            ? statusTarget.active
              ? `Tài khoản ${statusTarget.email} sẽ bị khóa (Soft Delete) và không thể đăng nhập cho đến khi được mở lại.`
              : `Khôi phục quyền đăng nhập cho tài khoản ${statusTarget.email}?`
            : ''
        }
        confirmLabel={statusTarget?.active ? 'Xác nhận khóa' : 'Xác nhận mở khóa'}
        variant={statusTarget?.active ? 'danger' : 'primary'}
        isLoading={isActionLoading}
        onConfirm={() => void handleConfirmStatusChange()}
        onCancel={() => setStatusTarget(null)}
      />

      {/* Confirm Dialog 2: Thay đổi vai trò */}
      <ConfirmDialog
        open={Boolean(roleTarget)}
        title="Thay đổi vai trò người dùng?"
        description={
          roleTarget
            ? `Đổi vai trò của ${roleTarget.user.email} từ ${roleTarget.user.role} sang ${roleTarget.nextRole}? Thao tác này sẽ được ghi nhận vào Audit Log.`
            : ''
        }
        confirmLabel="Xác nhận đổi vai trò"
        variant="primary"
        isLoading={isActionLoading}
        onConfirm={() => void handleConfirmRoleChange()}
        onCancel={() => setRoleTarget(null)}
      />
    </div>
  );
}
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  AlertCircle,
  CheckCircle2,
  Edit2,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { z } from 'zod';
import { catalogApi } from '../../api/catalogApi';
import { getApiError } from '../../api/client';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { EmptyState } from '../../components/ui/EmptyState';
import { HighlightText } from '../../components/ui/HighlightText';
import { Pagination } from '../../components/ui/Pagination';
import type { PageResponse } from '../../types/api';
import type { Combo, ComboRequest } from '../../types/catalog';
import { formatDateTime, formatVnd } from '../../utils/format';

const isOptionalIntInRange = (val: string, min: number, max: number): boolean => {
  const trimmed = val.trim();
  if (trimmed === '') return true;
  if (!/^\d+$/.test(trimmed)) return false;
  const num = Number(trimmed);
  return num >= min && num <= max;
};

const isRequiredIntInRange = (val: string, min: number, max: number): boolean => {
  const trimmed = val.trim();
  if (!/^\d+$/.test(trimmed)) return false;
  const num = Number(trimmed);
  return num >= min && num <= max;
};

const comboFormSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(1, 'Vui lòng nhập mã combo.')
      .regex(/^[A-Za-z0-9_]{2,40}$/, 'Mã gồm 2–40 ký tự chữ, số hoặc dấu gạch dưới.'),
    name: z
      .string()
      .trim()
      .min(1, 'Vui lòng nhập tên combo.')
      .max(150, 'Tên tối đa 150 ký tự.'),
    description: z.string().trim().max(2000, 'Mô tả tối đa 2000 ký tự.'),
    price: z
      .string()
      .trim()
      .min(1, 'Vui lòng nhập giá gói.')
      .refine((v) => /^\d+(\.\d{1,2})?$/.test(v) && Number(v) >= 0, 'Giá phải là số không âm hợp lệ.'),
    durationMinutes: z
      .string()
      .refine((v) => isRequiredIntInRange(v, 15, 720), 'Thời lượng từ 15 đến 720 phút.'),
    minParticipants: z
      .string()
      .refine((v) => isRequiredIntInRange(v, 1, 500), 'Số người tối thiểu từ 1 đến 500.'),
    maxParticipants: z
      .string()
      .refine((v) => isOptionalIntInRange(v, 1, 500), 'Số người tối đa từ 1 đến 500.'),
    minAge: z
      .string()
      .refine((v) => isOptionalIntInRange(v, 0, 100), 'Độ tuổi tối thiểu từ 0 đến 100.'),
    imageUrl: z
      .string()
      .trim()
      .max(500, 'Đường dẫn tối đa 500 ký tự.')
      .refine(
        (v) => v === '' || /^https?:\/\/\S+$/.test(v),
        'Đường dẫn ảnh phải bắt đầu bằng http:// hoặc https://'
      ),
  })
  .refine(
    (data) => {
      if (data.maxParticipants.trim() === '' || data.minParticipants.trim() === '') return true;
      return Number(data.maxParticipants) >= Number(data.minParticipants);
    },
    {
      message: 'Số người tối đa phải lớn hơn hoặc bằng số người tối thiểu.',
      path: ['maxParticipants'],
    }
  );

type ComboFormValues = z.infer<typeof comboFormSchema>;

interface FiltersState {
  q: string;
  active: '' | 'true' | 'false';
  minPrice: string;
  maxPrice: string;
  maxDuration: string;
  sort: string;
}

const INITIAL_FILTERS: FiltersState = {
  q: '',
  active: '',
  minPrice: '',
  maxPrice: '',
  maxDuration: '',
  sort: '',
};

const EMPTY_FORM_VALUES: ComboFormValues = {
  code: '',
  name: '',
  description: '',
  price: '0',
  durationMinutes: '90',
  minParticipants: '1',
  maxParticipants: '',
  minAge: '',
  imageUrl: '',
};

function parseOptionalNum(raw: string): number | undefined {
  const t = raw.trim();
  if (!t) return undefined;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

export function AdminCombosPage() {
  const [filters, setFilters] = useState<FiltersState>(INITIAL_FILTERS);
  const [debouncedFilters, setDebouncedFilters] = useState<FiltersState>(INITIAL_FILTERS);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(10);

  const [data, setData] = useState<PageResponse<Combo> | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCombo, setEditingCombo] = useState<Combo | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<Combo | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [restoringId, setRestoringId] = useState<number | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    setError: setFieldError,
    formState: { errors, isSubmitting },
  } = useForm<ComboFormValues>({
    resolver: zodResolver(comboFormSchema),
    mode: 'onTouched',
    defaultValues: EMPTY_FORM_VALUES,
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
        const res = await catalogApi.getCombos(
          {
            q: debouncedFilters.q,
            active:
              debouncedFilters.active === '' ? undefined : debouncedFilters.active === 'true',
            minPrice: parseOptionalNum(debouncedFilters.minPrice),
            maxPrice: parseOptionalNum(debouncedFilters.maxPrice),
            maxDuration: parseOptionalNum(debouncedFilters.maxDuration),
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
        setError(apiErr?.message || 'Không thể tải danh sách combo.');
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
    setEditingCombo(null);
    setModalError(null);
    reset(EMPTY_FORM_VALUES);
    setIsModalOpen(true);
  };

  const openEditModal = (combo: Combo) => {
    setEditingCombo(combo);
    setModalError(null);
    reset({
      code: combo.code,
      name: combo.name,
      description: combo.description ?? '',
      price: String(combo.price),
      durationMinutes: String(combo.durationMinutes),
      minParticipants: String(combo.minParticipants),
      maxParticipants: combo.maxParticipants !== null ? String(combo.maxParticipants) : '',
      minAge: combo.minAge !== null ? String(combo.minAge) : '',
      imageUrl: combo.imageUrl ?? '',
    });
    setIsModalOpen(true);
  };

  const closeModal = () => {
    if (isSubmitting) return;
    setIsModalOpen(false);
    setEditingCombo(null);
    setModalError(null);
  };

  const onSubmitForm = async (values: ComboFormValues) => {
    setModalError(null);
    const payload: ComboRequest = {
      code: values.code.trim(),
      name: values.name.trim(),
      description: values.description.trim() || null,
      price: Number(values.price.trim()),
      durationMinutes: Number(values.durationMinutes.trim()),
      minParticipants: Number(values.minParticipants.trim()),
      maxParticipants: values.maxParticipants.trim() ? Number(values.maxParticipants.trim()) : null,
      minAge: values.minAge.trim() ? Number(values.minAge.trim()) : null,
      imageUrl: values.imageUrl.trim() || null,
    };

    try {
      if (editingCombo) {
        await catalogApi.updateCombo(editingCombo.id, payload);
        setFeedback({ type: 'success', text: `Đã cập nhật combo "${payload.name}".` });
      } else {
        await catalogApi.createCombo(payload);
        setFeedback({ type: 'success', text: `Đã thêm combo mới "${payload.name}".` });
      }
      setIsModalOpen(false);
      setEditingCombo(null);
      reload();
    } catch (err) {
      const apiErr = getApiError(err);
      if (!apiErr) {
        setModalError('Không thể kết nối đến máy chủ. Vui lòng thử lại.');
        return;
      }

      if (apiErr.code === 'CONFLICT') {
        setFieldError('code', { type: 'server', message: apiErr.message || 'Mã combo đã tồn tại.' });
        setModalError(apiErr.message || 'Mã combo bị trùng lặp.');
        return;
      }

      if (apiErr.code === 'VALIDATION_FAILED' && apiErr.errors?.length) {
        apiErr.errors.forEach((item) => {
          const targetField = item.field === 'participantRange' ? 'maxParticipants' : item.field;
          if (targetField in EMPTY_FORM_VALUES) {
            setFieldError(targetField as keyof ComboFormValues, {
              type: 'server',
              message: item.message,
            });
          }
        });
      }
      setModalError(apiErr.message || 'Dữ liệu không hợp lệ.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    setFeedback(null);
    try {
      await catalogApi.deleteCombo(deleteTarget.id);
      setFeedback({
        type: 'success',
        text: `Đã ẩn combo "${deleteTarget.name}" (Soft Delete).`,
      });
      setDeleteTarget(null);
      reload();
    } catch (err) {
      const apiErr = getApiError(err);
      setFeedback({
        type: 'error',
        text: apiErr?.message || 'Không thể ẩn combo này.',
      });
      setDeleteTarget(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleRestore = async (combo: Combo) => {
    setRestoringId(combo.id);
    setFeedback(null);
    try {
      await catalogApi.restoreCombo(combo.id);
      setFeedback({ type: 'success', text: `Đã khôi phục combo "${combo.name}".` });
      reload();
    } catch (err) {
      const apiErr = getApiError(err);
      setFeedback({
        type: 'error',
        text: apiErr?.message || 'Không thể khôi phục combo này.',
      });
    } finally {
      setRestoringId(null);
    }
  };

  const hasActiveFilters = Object.values(filters).some((v) => v !== '');

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Quản lý Combo trải nghiệm</h1>
          <p className="text-sm text-gray-600 mt-0.5">
            Quản lý thông tin, thời lượng, quy mô nhóm và trạng thái hiển thị của các gói combo.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-zoo-green text-white text-sm font-semibold hover:bg-zoo-green-dark transition-colors shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Thêm combo</span>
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

      {/* Filter Bar */}
      <section className="bg-white rounded-2xl border border-gray-200 shadow-sm p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-6 gap-3">
          <div className="relative sm:col-span-2">
            <Search
              className="h-4 w-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={filters.q}
              onChange={(e) => setFilters((prev) => ({ ...prev, q: e.target.value }))}
              placeholder="Tìm mã hoặc tên combo..."
              aria-label="Tìm mã hoặc tên combo"
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
            />
          </div>

          <select
            value={filters.active}
            onChange={(e) =>
              setFilters((prev) => ({ ...prev, active: e.target.value as '' | 'true' | 'false' }))
            }
            aria-label="Lọc trạng thái"
            className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
          >
            <option value="">Tất cả trạng thái</option>
            <option value="true">Đang hoạt động</option>
            <option value="false">Đã ẩn (Soft-deleted)</option>
          </select>

          <input
            type="number"
            min={15}
            step={15}
            value={filters.maxDuration}
            onChange={(e) => setFilters((prev) => ({ ...prev, maxDuration: e.target.value }))}
            placeholder="Tối đa (phút)"
            aria-label="Thời lượng tối đa (phút)"
            className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
          />

          <div className="grid grid-cols-2 gap-1.5">
            <input
              type="number"
              min={0}
              value={filters.minPrice}
              onChange={(e) => setFilters((prev) => ({ ...prev, minPrice: e.target.value }))}
              placeholder="Giá từ"
              aria-label="Giá tối thiểu"
              className="w-full px-2 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
            />
            <input
              type="number"
              min={0}
              value={filters.maxPrice}
              onChange={(e) => setFilters((prev) => ({ ...prev, maxPrice: e.target.value }))}
              placeholder="Đến"
              aria-label="Giá tối đa"
              className="w-full px-2 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
            />
          </div>

          <select
            value={filters.sort}
            onChange={(e) => setFilters((prev) => ({ ...prev, sort: e.target.value }))}
            aria-label="Sắp xếp combo"
            className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
          >
            <option value="">Sắp xếp mặc định</option>
            <option value="price:asc">Giá: Thấp → Cao</option>
            <option value="price:desc">Giá: Cao → Thấp</option>
            <option value="name:asc">Tên: A → Z</option>
            <option value="code:asc">Mã: A → Z</option>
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

      {/* Table */}
      <section className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
        {isLoading ? (
          <div className="py-16 flex flex-col items-center justify-center text-gray-500">
            <Loader2 className="h-7 w-7 animate-spin text-zoo-green" aria-hidden="true" />
            <p className="mt-2 text-sm">Đang tải danh sách combo...</p>
          </div>
        ) : !data || data.content.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<Sparkles className="h-6 w-6" aria-hidden="true" />}
              title="Chưa có combo nào khớp bộ lọc"
              description="Thử xóa bộ lọc hoặc tạo gói combo trải nghiệm mới."
              actionLabel={hasActiveFilters ? 'Xóa bộ lọc' : 'Thêm combo đầu tiên'}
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
                    <th className="py-3 px-3 font-semibold">Mã / Tên Combo</th>
                    <th className="py-3 px-3 font-semibold text-right">Giá gói</th>
                    <th className="py-3 px-3 font-semibold">Thời lượng &amp; Quy mô</th>
                    <th className="py-3 px-3 font-semibold">Trạng thái</th>
                    <th className="py-3 px-3 font-semibold">Cập nhật</th>
                    <th className="py-3 px-3 font-semibold text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {data.content.map((combo) => (
                    <tr
                      key={combo.id}
                      className={`hover:bg-gray-50/80 transition-colors ${
                        !combo.active ? 'bg-gray-50/60 opacity-75' : ''
                      }`}
                    >
                      <td className="py-3 px-3">
                        <p className="font-semibold text-gray-900">
                          <HighlightText text={combo.name} query={debouncedFilters.q} />
                        </p>
                        <p className="text-xs font-mono text-gray-500">
                          <HighlightText text={combo.code} query={debouncedFilters.q} />
                        </p>
                      </td>
                      <td className="py-3 px-3 text-right font-bold text-gray-900 whitespace-nowrap">
                        {formatVnd(combo.price)}
                      </td>
                      <td className="py-3 px-3 text-xs text-gray-600 space-y-0.5">
                        <div>{combo.durationMinutes} phút</div>
                        <div>
                          {combo.minParticipants}–{combo.maxParticipants ?? '∞'} khách
                          {combo.minAge !== null && combo.minAge > 0 ? ` · ≥ ${combo.minAge} tuổi` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                            combo.active
                              ? 'bg-green-100 text-green-800'
                              : 'bg-gray-200 text-gray-700'
                          }`}
                        >
                          {combo.active ? 'Hoạt động' : 'Đã ẩn'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-xs text-gray-500 whitespace-nowrap">
                        {formatDateTime(combo.updatedAt)}
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(combo)}
                            className="p-1.5 rounded-lg text-gray-600 hover:bg-gray-100 hover:text-zoo-green"
                            title="Chỉnh sửa"
                            aria-label={`Chỉnh sửa ${combo.name}`}
                          >
                            <Edit2 className="h-4 w-4" aria-hidden="true" />
                          </button>

                          {combo.active ? (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(combo)}
                              className="p-1.5 rounded-lg text-gray-600 hover:bg-red-50 hover:text-red-600"
                              title="Ẩn combo (Soft delete)"
                              aria-label={`Ẩn ${combo.name}`}
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void handleRestore(combo)}
                              disabled={restoringId === combo.id}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-100 text-amber-900 hover:bg-amber-200 text-xs font-semibold disabled:opacity-50"
                              title="Khôi phục combo"
                            >
                              {restoringId === combo.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                              ) : (
                                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                              <span>Khôi phục</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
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

      {/* Create / Edit Combo Modal */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="combo-modal-title"
          onClick={closeModal}
        >
          <div
            className="bg-white rounded-2xl shadow-xl border border-gray-200 max-w-2xl w-full my-8 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-zoo-green text-white flex items-center justify-between">
              <h2 id="combo-modal-title" className="text-lg font-bold">
                {editingCombo ? `Chỉnh sửa combo (${editingCombo.code})` : 'Thêm combo trải nghiệm mới'}
              </h2>
              <button
                type="button"
                onClick={closeModal}
                disabled={isSubmitting}
                aria-label="Đóng biểu mẫu"
                className="p-1 rounded-md text-gray-200 hover:bg-zoo-green-dark"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSubmit(onSubmitForm)} noValidate className="p-6 space-y-4">
              {modalError && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800 flex items-start gap-2"
                >
                  <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{modalError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="cb-code" className="block text-xs font-semibold text-gray-700 mb-1">
                    Mã combo <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="cb-code"
                    type="text"
                    placeholder="VD: COMBO_VIP_TOUR"
                    {...register('code')}
                    className={`w-full px-3 py-2 rounded-lg border text-sm font-mono focus:outline-none focus:ring-2 ${
                      errors.code
                        ? 'border-red-400 focus:ring-red-200'
                        : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                    }`}
                  />
                  {errors.code && <p className="mt-1 text-xs text-red-600">{errors.code.message}</p>}
                </div>

                <div>
                  <label htmlFor="cb-price" className="block text-xs font-semibold text-gray-700 mb-1">
                    Giá gói (VND) <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="cb-price"
                    type="number"
                    min={0}
                    step={10000}
                    {...register('price')}
                    className={`w-full px-3 py-2 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                      errors.price
                        ? 'border-red-400 focus:ring-red-200'
                        : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                    }`}
                  />
                  {errors.price && <p className="mt-1 text-xs text-red-600">{errors.price.message}</p>}
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="cb-name" className="block text-xs font-semibold text-gray-700 mb-1">
                    Tên combo <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="cb-name"
                    type="text"
                    placeholder="VD: Tour xe điện VIP cho thú ăn"
                    {...register('name')}
                    className={`w-full px-3 py-2 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                      errors.name
                        ? 'border-red-400 focus:ring-red-200'
                        : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                    }`}
                  />
                  {errors.name && <p className="mt-1 text-xs text-red-600">{errors.name.message}</p>}
                </div>

                <div>
                  <label htmlFor="cb-duration" className="block text-xs font-semibold text-gray-700 mb-1">
                    Thời lượng (phút, 15–720) <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="cb-duration"
                    type="number"
                    min={15}
                    max={720}
                    {...register('durationMinutes')}
                    className={`w-full px-3 py-2 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                      errors.durationMinutes
                        ? 'border-red-400 focus:ring-red-200'
                        : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                    }`}
                  />
                  {errors.durationMinutes && (
                    <p className="mt-1 text-xs text-red-600">{errors.durationMinutes.message}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="cb-age" className="block text-xs font-semibold text-gray-700 mb-1">
                    Độ tuổi tối thiểu
                  </label>
                  <input
                    id="cb-age"
                    type="number"
                    min={0}
                    max={100}
                    placeholder="Để trống nếu mọi lứa tuổi"
                    {...register('minAge')}
                    className={`w-full px-3 py-2 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                      errors.minAge
                        ? 'border-red-400 focus:ring-red-200'
                        : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                    }`}
                  />
                  {errors.minAge && (
                    <p className="mt-1 text-xs text-red-600">{errors.minAge.message}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="cb-min-p" className="block text-xs font-semibold text-gray-700 mb-1">
                    Số người tối thiểu <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="cb-min-p"
                    type="number"
                    min={1}
                    max={500}
                    {...register('minParticipants')}
                    className={`w-full px-3 py-2 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                      errors.minParticipants
                        ? 'border-red-400 focus:ring-red-200'
                        : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                    }`}
                  />
                  {errors.minParticipants && (
                    <p className="mt-1 text-xs text-red-600">{errors.minParticipants.message}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="cb-max-p" className="block text-xs font-semibold text-gray-700 mb-1">
                    Số người tối đa
                  </label>
                  <input
                    id="cb-max-p"
                    type="number"
                    min={1}
                    max={500}
                    placeholder="Để trống nếu không giới hạn"
                    {...register('maxParticipants')}
                    className={`w-full px-3 py-2 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                      errors.maxParticipants
                        ? 'border-red-400 focus:ring-red-200'
                        : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                    }`}
                  />
                  {errors.maxParticipants && (
                    <p className="mt-1 text-xs text-red-600">{errors.maxParticipants.message}</p>
                  )}
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="cb-image" className="block text-xs font-semibold text-gray-700 mb-1">
                    URL ảnh minh họa (http:// hoặc https://)
                  </label>
                  <input
                    id="cb-image"
                    type="url"
                    placeholder="https://example.com/combo.jpg"
                    {...register('imageUrl')}
                    className={`w-full px-3 py-2 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                      errors.imageUrl
                        ? 'border-red-400 focus:ring-red-200'
                        : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                    }`}
                  />
                  {errors.imageUrl && (
                    <p className="mt-1 text-xs text-red-600">{errors.imageUrl.message}</p>
                  )}
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="cb-desc" className="block text-xs font-semibold text-gray-700 mb-1">
                    Mô tả trải nghiệm
                  </label>
                  <textarea
                    id="cb-desc"
                    rows={3}
                    placeholder="Các hoạt động, quyền lợi kèm theo..."
                    {...register('description')}
                    className={`w-full px-3 py-2 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                      errors.description
                        ? 'border-red-400 focus:ring-red-200'
                        : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                    }`}
                  />
                  {errors.description && (
                    <p className="mt-1 text-xs text-red-600">{errors.description.message}</p>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-gray-100 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={isSubmitting}
                  className="px-4 py-2 rounded-lg border border-gray-300 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-zoo-green text-white text-sm font-semibold hover:bg-zoo-green-dark disabled:opacity-60"
                >
                  {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  <span>{editingCombo ? 'Lưu thay đổi' : 'Tạo combo'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Soft Delete Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Ẩn combo này?"
        description={
          deleteTarget
            ? `Combo "${deleteTarget.name}" (${deleteTarget.code}) sẽ bị ẩn khỏi trang khách hàng (Soft Delete) và có thể khôi phục bất cứ lúc nào.`
            : ''
        }
        confirmLabel="Xác nhận ẩn"
        isLoading={isDeleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
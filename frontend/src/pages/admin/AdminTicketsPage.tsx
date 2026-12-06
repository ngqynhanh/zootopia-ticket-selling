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
  Ticket,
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
import {
  TICKET_CATEGORY_LABELS,
  type TicketCategory,
  type TicketType,
  type TicketTypeRequest,
} from '../../types/catalog';
import { formatDateTime, formatVnd } from '../../utils/format';

const CATEGORIES: TicketCategory[] = ['GATE', 'TRAIN', 'TOUR', 'PASS', 'SERVICE'];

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

const ticketFormSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(1, 'Vui lòng nhập mã vé.')
      .regex(/^[A-Za-z0-9_]{2,40}$/, 'Mã gồm 2–40 ký tự chữ, số hoặc dấu gạch dưới.'),
    name: z
      .string()
      .trim()
      .min(1, 'Vui lòng nhập tên loại vé.')
      .max(120, 'Tên tối đa 120 ký tự.'),
    category: z.enum(['GATE', 'TRAIN', 'TOUR', 'PASS', 'SERVICE']),
    description: z.string().trim().max(2000, 'Mô tả tối đa 2000 ký tự.'),
    price: z
      .string()
      .trim()
      .min(1, 'Vui lòng nhập giá vé.')
      .refine((v) => /^\d+(\.\d{1,2})?$/.test(v) && Number(v) >= 0, 'Giá phải là số không âm hợp lệ.'),
    minHeightCm: z
      .string()
      .refine((v) => isOptionalIntInRange(v, 0, 250), 'Chiều cao tối thiểu từ 0 đến 250 cm.'),
    maxHeightCm: z
      .string()
      .refine((v) => isOptionalIntInRange(v, 1, 250), 'Chiều cao tối đa từ 1 đến 250 cm.'),
    minQuantity: z
      .string()
      .refine((v) => isRequiredIntInRange(v, 1, 100), 'Số lượng tối thiểu từ 1 đến 100.'),
    entriesPerUnit: z
      .string()
      .refine((v) => isRequiredIntInRange(v, 1, 100), 'Số lượt vào từ 1 đến 100.'),
    validityDays: z
      .string()
      .refine((v) => isRequiredIntInRange(v, 1, 366), 'Số ngày hiệu lực từ 1 đến 366.'),
    displayOrder: z
      .string()
      .refine((v) => isOptionalIntInRange(v, 0, 1000), 'Thứ tự hiển thị từ 0 đến 1000.'),
  })
  .refine(
    (data) => {
      if (data.minHeightCm.trim() === '' || data.maxHeightCm.trim() === '') return true;
      return Number(data.maxHeightCm) > Number(data.minHeightCm);
    },
    {
      message: 'Chiều cao tối đa phải lớn hơn chiều cao tối thiểu.',
      path: ['maxHeightCm'],
    }
  );

type TicketFormValues = z.infer<typeof ticketFormSchema>;

interface FiltersState {
  q: string;
  category: TicketCategory | '';
  active: '' | 'true' | 'false';
  minPrice: string;
  maxPrice: string;
  sort: string;
}

const INITIAL_FILTERS: FiltersState = {
  q: '',
  category: '',
  active: '',
  minPrice: '',
  maxPrice: '',
  sort: '',
};

const EMPTY_FORM_VALUES: TicketFormValues = {
  code: '',
  name: '',
  category: 'GATE',
  description: '',
  price: '0',
  minHeightCm: '',
  maxHeightCm: '',
  minQuantity: '1',
  entriesPerUnit: '1',
  validityDays: '30',
  displayOrder: '0',
};

function parseOptionalNum(raw: string): number | undefined {
  const t = raw.trim();
  if (!t) return undefined;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

export function AdminTicketsPage() {
  const [filters, setFilters] = useState<FiltersState>(INITIAL_FILTERS);
  const [debouncedFilters, setDebouncedFilters] = useState<FiltersState>(INITIAL_FILTERS);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(10);

  const [data, setData] = useState<PageResponse<TicketType> | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Modal Tạo / Sửa
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTicket, setEditingTicket] = useState<TicketType | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  // Hộp thoại xác nhận Xóa mềm / Khôi phục
  const [deleteTarget, setDeleteTarget] = useState<TicketType | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [restoringId, setRestoringId] = useState<number | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    setError: setFieldError,
    formState: { errors, isSubmitting },
  } = useForm<TicketFormValues>({
    resolver: zodResolver(ticketFormSchema),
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
        const res = await catalogApi.getTicketTypes(
          {
            q: debouncedFilters.q,
            category: debouncedFilters.category,
            active:
              debouncedFilters.active === '' ? undefined : debouncedFilters.active === 'true',
            minPrice: parseOptionalNum(debouncedFilters.minPrice),
            maxPrice: parseOptionalNum(debouncedFilters.maxPrice),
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
        setError(apiErr?.message || 'Không thể tải danh sách loại vé.');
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
    setEditingTicket(null);
    setModalError(null);
    reset(EMPTY_FORM_VALUES);
    setIsModalOpen(true);
  };

  const openEditModal = (ticket: TicketType) => {
    setEditingTicket(ticket);
    setModalError(null);
    reset({
      code: ticket.code,
      name: ticket.name,
      category: ticket.category,
      description: ticket.description ?? '',
      price: String(ticket.price),
      minHeightCm: ticket.minHeightCm !== null ? String(ticket.minHeightCm) : '',
      maxHeightCm: ticket.maxHeightCm !== null ? String(ticket.maxHeightCm) : '',
      minQuantity: String(ticket.minQuantity),
      entriesPerUnit: String(ticket.entriesPerUnit),
      validityDays: String(ticket.validityDays),
      displayOrder: String(ticket.displayOrder),
    });
    setIsModalOpen(true);
  };

  const closeModal = () => {
    if (isSubmitting) return;
    setIsModalOpen(false);
    setEditingTicket(null);
    setModalError(null);
  };

  const onSubmitForm = async (values: TicketFormValues) => {
    setModalError(null);
    const payload: TicketTypeRequest = {
      code: values.code.trim(),
      name: values.name.trim(),
      category: values.category,
      description: values.description.trim() || null,
      price: Number(values.price.trim()),
      minHeightCm: values.minHeightCm.trim() ? Number(values.minHeightCm.trim()) : null,
      maxHeightCm: values.maxHeightCm.trim() ? Number(values.maxHeightCm.trim()) : null,
      minQuantity: Number(values.minQuantity.trim()),
      entriesPerUnit: Number(values.entriesPerUnit.trim()),
      validityDays: Number(values.validityDays.trim()),
      displayOrder: values.displayOrder.trim() ? Number(values.displayOrder.trim()) : 0,
    };

    try {
      if (editingTicket) {
        await catalogApi.updateTicketType(editingTicket.id, payload);
        setFeedback({ type: 'success', text: `Đã cập nhật loại vé "${payload.name}".` });
      } else {
        await catalogApi.createTicketType(payload);
        setFeedback({ type: 'success', text: `Đã thêm loại vé mới "${payload.name}".` });
      }
      setIsModalOpen(false);
      setEditingTicket(null);
      reload();
    } catch (err) {
      const apiErr = getApiError(err);
      if (!apiErr) {
        setModalError('Không thể kết nối đến máy chủ. Vui lòng thử lại.');
        return;
      }

      if (apiErr.code === 'CONFLICT') {
        setFieldError('code', { type: 'server', message: apiErr.message || 'Mã loại vé đã tồn tại.' });
        setModalError(apiErr.message || 'Mã loại vé bị trùng lặp.');
        return;
      }

      if (apiErr.code === 'VALIDATION_FAILED' && apiErr.errors?.length) {
        apiErr.errors.forEach((item) => {
          const targetField = item.field === 'heightRange' ? 'maxHeightCm' : item.field;
          if (targetField in EMPTY_FORM_VALUES) {
            setFieldError(targetField as keyof TicketFormValues, {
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
      await catalogApi.deleteTicketType(deleteTarget.id);
      setFeedback({
        type: 'success',
        text: `Đã ẩn loại vé "${deleteTarget.name}" (Soft Delete). Bạn có thể khôi phục bất cứ lúc nào.`,
      });
      setDeleteTarget(null);
      reload();
    } catch (err) {
      const apiErr = getApiError(err);
      setFeedback({
        type: 'error',
        text: apiErr?.message || 'Không thể ẩn loại vé này. Vui lòng thử lại.',
      });
      setDeleteTarget(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleRestore = async (ticket: TicketType) => {
    setRestoringId(ticket.id);
    setFeedback(null);
    try {
      await catalogApi.restoreTicketType(ticket.id);
      setFeedback({ type: 'success', text: `Đã khôi phục loại vé "${ticket.name}".` });
      reload();
    } catch (err) {
      const apiErr = getApiError(err);
      setFeedback({
        type: 'error',
        text: apiErr?.message || 'Không thể khôi phục loại vé này.',
      });
    } finally {
      setRestoringId(null);
    }
  };

  const hasActiveFilters = Object.values(filters).some((v) => v !== '');

  return (
    <div className="space-y-5">
      {/* Page Title & Create Action */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Quản lý Loại vé</h1>
          <p className="text-sm text-gray-600 mt-0.5">
            Tạo mới, điều chỉnh giá, ẩn (soft delete) và khôi phục các loại vé cổng &amp; dịch vụ.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-zoo-green text-white text-sm font-semibold hover:bg-zoo-green-dark transition-colors shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Thêm loại vé</span>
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

      {/* Filter Bar (5+ filters + sort) */}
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
              placeholder="Tìm mã hoặc tên loại vé..."
              aria-label="Tìm mã hoặc tên loại vé"
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
            />
          </div>

          <select
            value={filters.category}
            onChange={(e) =>
              setFilters((prev) => ({ ...prev, category: e.target.value as TicketCategory | '' }))
            }
            aria-label="Lọc theo nhóm vé"
            className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
          >
            <option value="">Tất cả nhóm</option>
            {CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {TICKET_CATEGORY_LABELS[cat]}
              </option>
            ))}
          </select>

          <select
            value={filters.active}
            onChange={(e) =>
              setFilters((prev) => ({ ...prev, active: e.target.value as '' | 'true' | 'false' }))
            }
            aria-label="Lọc theo trạng thái"
            className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
          >
            <option value="">Tất cả trạng thái</option>
            <option value="true">Đang hoạt động</option>
            <option value="false">Đã ẩn (Soft-deleted)</option>
          </select>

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
            aria-label="Sắp xếp"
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

      {/* Table Section */}
      <section className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
        {isLoading ? (
          <div className="py-16 flex flex-col items-center justify-center text-gray-500">
            <Loader2 className="h-7 w-7 animate-spin text-zoo-green" aria-hidden="true" />
            <p className="mt-2 text-sm">Đang tải danh sách loại vé...</p>
          </div>
        ) : !data || data.content.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<Ticket className="h-6 w-6" aria-hidden="true" />}
              title="Chưa có loại vé nào khớp bộ lọc"
              description="Thử điều chỉnh bộ lọc hoặc thêm loại vé mới vào hệ thống."
              actionLabel={hasActiveFilters ? 'Xóa bộ lọc' : 'Thêm loại vé đầu tiên'}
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
                    <th className="py-3 px-3 font-semibold">Mã / Tên loại vé</th>
                    <th className="py-3 px-3 font-semibold">Nhóm</th>
                    <th className="py-3 px-3 font-semibold text-right">Đơn giá</th>
                    <th className="py-3 px-3 font-semibold">Quy định</th>
                    <th className="py-3 px-3 font-semibold">Trạng thái</th>
                    <th className="py-3 px-3 font-semibold">Cập nhật</th>
                    <th className="py-3 px-3 font-semibold text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {data.content.map((ticket) => (
                    <tr
                      key={ticket.id}
                      className={`hover:bg-gray-50/80 transition-colors ${
                        !ticket.active ? 'bg-gray-50/60 opacity-75' : ''
                      }`}
                    >
                      <td className="py-3 px-3">
                        <p className="font-semibold text-gray-900">
                          <HighlightText text={ticket.name} query={debouncedFilters.q} />
                        </p>
                        <p className="text-xs font-mono text-gray-500">
                          <HighlightText text={ticket.code} query={debouncedFilters.q} />
                        </p>
                      </td>
                      <td className="py-3 px-3">
                        <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-green-50 text-zoo-green border border-green-200">
                          {TICKET_CATEGORY_LABELS[ticket.category] ?? ticket.category}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right font-bold text-gray-900 whitespace-nowrap">
                        {formatVnd(ticket.price)}
                      </td>
                      <td className="py-3 px-3 text-xs text-gray-600 space-y-0.5">
                        <div>Tối thiểu: {ticket.minQuantity} · Hiệu lực: {ticket.validityDays}d</div>
                        {(ticket.minHeightCm !== null || ticket.maxHeightCm !== null) && (
                          <div>
                            Cao: {ticket.minHeightCm ?? 0}–{ticket.maxHeightCm ?? '∞'} cm
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                            ticket.active
                              ? 'bg-green-100 text-green-800'
                              : 'bg-gray-200 text-gray-700'
                          }`}
                        >
                          {ticket.active ? 'Hoạt động' : 'Đã ẩn'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-xs text-gray-500 whitespace-nowrap">
                        {formatDateTime(ticket.updatedAt)}
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(ticket)}
                            className="p-1.5 rounded-lg text-gray-600 hover:bg-gray-100 hover:text-zoo-green"
                            title="Chỉnh sửa"
                            aria-label={`Chỉnh sửa ${ticket.name}`}
                          >
                            <Edit2 className="h-4 w-4" aria-hidden="true" />
                          </button>

                          {ticket.active ? (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(ticket)}
                              className="p-1.5 rounded-lg text-gray-600 hover:bg-red-50 hover:text-red-600"
                              title="Ẩn loại vé (Soft delete)"
                              aria-label={`Ẩn ${ticket.name}`}
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void handleRestore(ticket)}
                              disabled={restoringId === ticket.id}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-100 text-amber-900 hover:bg-amber-200 text-xs font-semibold disabled:opacity-50"
                              title="Khôi phục loại vé"
                            >
                              {restoringId === ticket.id ? (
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

      {/* Create / Edit Ticket Type Modal */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ticket-modal-title"
          onClick={closeModal}
        >
          <div
            className="bg-white rounded-2xl shadow-xl border border-gray-200 max-w-2xl w-full my-8 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-zoo-green text-white flex items-center justify-between">
              <h2 id="ticket-modal-title" className="text-lg font-bold">
                {editingTicket ? `Chỉnh sửa loại vé (${editingTicket.code})` : 'Thêm loại vé mới'}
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
                  <label htmlFor="tt-code" className="block text-xs font-semibold text-gray-700 mb-1">
                    Mã loại vé <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="tt-code"
                    type="text"
                    placeholder="VD: GATE_ADULT"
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
                  <label htmlFor="tt-category" className="block text-xs font-semibold text-gray-700 mb-1">
                    Nhóm vé <span className="text-red-500">*</span>
                  </label>
                  <select
                    id="tt-category"
                    {...register('category')}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {TICKET_CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="tt-name" className="block text-xs font-semibold text-gray-700 mb-1">
                    Tên loại vé <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="tt-name"
                    type="text"
                    placeholder="VD: Vé cổng người lớn (từ 1,3m)"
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
                  <label htmlFor="tt-price" className="block text-xs font-semibold text-gray-700 mb-1">
                    Đơn giá (VND) <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="tt-price"
                    type="number"
                    min={0}
                    step={1000}
                    {...register('price')}
                    className={`w-full px-3 py-2 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                      errors.price
                        ? 'border-red-400 focus:ring-red-200'
                        : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                    }`}
                  />
                  {errors.price && <p className="mt-1 text-xs text-red-600">{errors.price.message}</p>}
                </div>

                <div>
                  <label htmlFor="tt-order" className="block text-xs font-semibold text-gray-700 mb-1">
                    Thứ tự hiển thị
                  </label>
                  <input
                    id="tt-order"
                    type="number"
                    min={0}
                    max={1000}
                    {...register('displayOrder')}
                    className={`w-full px-3 py-2 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                      errors.displayOrder
                        ? 'border-red-400 focus:ring-red-200'
                        : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                    }`}
                  />
                  {errors.displayOrder && (
                    <p className="mt-1 text-xs text-red-600">{errors.displayOrder.message}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="tt-min-height" className="block text-xs font-semibold text-gray-700 mb-1">
                    Chiều cao tối thiểu (cm)
                  </label>
                  <input
                    id="tt-min-height"
                    type="number"
                    min={0}
                    max={250}
                    placeholder="Để trống nếu không giới hạn"
                    {...register('minHeightCm')}
                    className={`w-full px-3 py-2 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                      errors.minHeightCm
                        ? 'border-red-400 focus:ring-red-200'
                        : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                    }`}
                  />
                  {errors.minHeightCm && (
                    <p className="mt-1 text-xs text-red-600">{errors.minHeightCm.message}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="tt-max-height" className="block text-xs font-semibold text-gray-700 mb-1">
                    Chiều cao tối đa (cm, không lấy bằng)
                  </label>
                  <input
                    id="tt-max-height"
                    type="number"
                    min={1}
                    max={250}
                    placeholder="Để trống nếu không giới hạn"
                    {...register('maxHeightCm')}
                    className={`w-full px-3 py-2 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                      errors.maxHeightCm
                        ? 'border-red-400 focus:ring-red-200'
                        : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                    }`}
                  />
                  {errors.maxHeightCm && (
                    <p className="mt-1 text-xs text-red-600">{errors.maxHeightCm.message}</p>
                  )}
                </div>

                <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="tt-min-qty" className="block text-xs font-semibold text-gray-700 mb-1">
                      SL tối thiểu <span className="text-red-500">*</span>
                    </label>
                    <input
                      id="tt-min-qty"
                      type="number"
                      min={1}
                      max={100}
                      {...register('minQuantity')}
                      className={`w-full px-3 py-2 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                        errors.minQuantity
                          ? 'border-red-400 focus:ring-red-200'
                          : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                      }`}
                    />
                    {errors.minQuantity && (
                      <p className="mt-1 text-xs text-red-600">{errors.minQuantity.message}</p>
                    )}
                  </div>

                  <div>
                    <label htmlFor="tt-entries" className="block text-xs font-semibold text-gray-700 mb-1">
                      Lượt vào / đơn vị <span className="text-red-500">*</span>
                    </label>
                    <input
                      id="tt-entries"
                      type="number"
                      min={1}
                      max={100}
                      {...register('entriesPerUnit')}
                      className={`w-full px-3 py-2 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                        errors.entriesPerUnit
                          ? 'border-red-400 focus:ring-red-200'
                          : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                      }`}
                    />
                    {errors.entriesPerUnit && (
                      <p className="mt-1 text-xs text-red-600">{errors.entriesPerUnit.message}</p>
                    )}
                  </div>

                  <div>
                    <label htmlFor="tt-validity" className="block text-xs font-semibold text-gray-700 mb-1">
                      Hiệu lực (ngày) <span className="text-red-500">*</span>
                    </label>
                    <input
                      id="tt-validity"
                      type="number"
                      min={1}
                      max={366}
                      {...register('validityDays')}
                      className={`w-full px-3 py-2 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                        errors.validityDays
                          ? 'border-red-400 focus:ring-red-200'
                          : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                      }`}
                    />
                    {errors.validityDays && (
                      <p className="mt-1 text-xs text-red-600">{errors.validityDays.message}</p>
                    )}
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="tt-desc" className="block text-xs font-semibold text-gray-700 mb-1">
                    Mô tả
                  </label>
                  <textarea
                    id="tt-desc"
                    rows={3}
                    placeholder="Ghi chú ngắn về điều kiện áp dụng..."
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
                  <span>{editingTicket ? 'Lưu thay đổi' : 'Tạo loại vé'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Soft Delete Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Ẩn loại vé này?"
        description={
          deleteTarget
            ? `Loại vé "${deleteTarget.name}" (${deleteTarget.code}) sẽ bị ẩn khỏi trang bảng giá khách hàng (Soft Delete) nhưng vẫn giữ lại cho các đơn hàng cũ và có thể khôi phục sau.`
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
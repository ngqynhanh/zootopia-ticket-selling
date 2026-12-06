import { useEffect, useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useLocation } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  FileText,
  Loader2,
  Minus,
  Plus,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { z } from 'zod';
import { catalogApi } from '../api/catalogApi';
import { getApiError } from '../api/client';
import { orderApi } from '../api/orderApi';
import { useAuth } from '../context/AuthContext';
import { TICKET_CATEGORY_LABELS, type TicketType } from '../types/catalog';
import {
  GROUP_CATEGORY_META,
  ORDER_STATUS_META,
  getGroupDiscountRate,
  type GroupCategory,
  type OrderResponse,
} from '../types/order';
import { formatVnd, todayLocal } from '../utils/format';

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5MB khớp OrderDocumentService.java
const ALLOWED_EXT_BY_MIME: Record<string, string[]> = {
  'application/pdf': ['pdf'],
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
};

const GROUP_CATEGORIES: GroupCategory[] = ['SCHOOL', 'TRAVEL_AGENCY', 'ENTERPRISE'];

const groupBookingSchema = z.object({
  visitDate: z
    .string()
    .min(1, 'Vui lòng chọn ngày tham quan dự kiến.')
    .refine((val) => val >= todayLocal(), 'Ngày tham quan không được ở trong quá khứ.'),
  category: z.enum(['SCHOOL', 'TRAVEL_AGENCY', 'ENTERPRISE']),
  organization: z
    .string()
    .trim()
    .min(2, 'Vui lòng nhập tên đơn vị / trường học / công ty.')
    .max(150, 'Tên đơn vị tối đa 150 ký tự.'),
});

type GroupBookingFormValues = z.infer<typeof groupBookingSchema>;

function validateProofFile(file: File): string | null {
  if (file.size === 0) return 'Tệp tin rỗng. Vui lòng chọn tệp hợp lệ.';
  if (file.size > MAX_FILE_BYTES) return 'Dung lượng tệp tối đa 5 MB.';

  const ext = file.name.includes('.')
    ? file.name.substring(file.name.lastIndexOf('.') + 1).toLowerCase()
    : '';
  const allowedExts = ALLOWED_EXT_BY_MIME[file.type];

  if (!allowedExts || !allowedExts.includes(ext)) {
    return 'Chỉ chấp nhận tệp định dạng PDF, JPG hoặc PNG (phần mở rộng khớp nội dung).';
  }
  return null;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function GroupBookingPage() {
  const [today] = useState(todayLocal);
  const { isAuthenticated } = useAuth();
  const location = useLocation();

  const [tickets, setTickets] = useState<TicketType[]>([]);
  const [minGroupSize, setMinGroupSize] = useState(10);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  // Map ticketId -> số lượng chọn
  const [quantities, setQuantities] = useState<Record<number, number>>({});

  // File minh chứng + URL xem trước (quản lý revoke bằng ref để không gọi setState trong effect)
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  // Kết quả gửi đơn
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [createdOrder, setCreatedOrder] = useState<OrderResponse | null>(null);
  const [uploadStatus, setUploadStatus] = useState<'idle' | 'uploading' | 'done' | 'error'>('idle');
  const [uploadErrorMsg, setUploadErrorMsg] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<GroupBookingFormValues>({
    resolver: zodResolver(groupBookingSchema),
    mode: 'onTouched',
    defaultValues: {
      visitDate: today,
      category: 'SCHOOL',
      organization: '',
    },
  });

  const selectedCategory = watch('category');

  const updateProofFile = (file: File | null) => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setProofFile(file);
    if (file) {
      const nextUrl = URL.createObjectURL(file);
      previewUrlRef.current = nextUrl;
      setPreviewUrl(nextUrl);
    } else {
      setPreviewUrl(null);
    }
  };

  // Dọn Object URL khi unmount trang
  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, []);

  // Tải danh sách vé đang hoạt động & cấu hình ngưỡng tối thiểu đoàn
  useEffect(() => {
    const controller = new AbortController();

    const loadData = async () => {
      setIsLoadingCatalog(true);
      setCatalogError(null);
      try {
        const [ticketsRes, settingsRes] = await Promise.all([
          catalogApi.getTicketTypes({ active: true, page: 0, size: 50 }, controller.signal),
          catalogApi.getPublicSettings().catch(() => null),
        ]);
        if (controller.signal.aborted) return;

        setTickets(ticketsRes.content);
        const configuredMin = Number(
          settingsRes?.group_min_size || settingsRes?.min_group_size
        );
        if (Number.isFinite(configuredMin) && configuredMin >= 2) {
          setMinGroupSize(configuredMin);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        const apiErr = getApiError(err);
        setCatalogError(apiErr?.message || 'Không thể tải danh sách loại vé.');
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingCatalog(false);
        }
      }
    };

    void loadData();
    return () => controller.abort();
  }, []);

  const selectedLines = useMemo(
    () =>
      tickets
        .filter((t) => (quantities[t.id] ?? 0) > 0)
        .map((t) => ({ ticket: t, quantity: quantities[t.id] })),
    [tickets, quantities]
  );

  const totalVisitors = useMemo(
    () => selectedLines.reduce((sum, line) => sum + line.quantity * line.ticket.entriesPerUnit, 0),
    [selectedLines]
  );

  const estimatedSubtotal = useMemo(
    () => selectedLines.reduce((sum, line) => sum + line.ticket.price * line.quantity, 0),
    [selectedLines]
  );

  const discountRate = getGroupDiscountRate(selectedCategory, totalVisitors);
  const estimatedDiscount = Math.round(estimatedSubtotal * discountRate);
  const estimatedTotal = estimatedSubtotal - estimatedDiscount;
  const estimatedDeposit = Math.round(estimatedTotal * 0.3);

  const adjustQty = (ticketId: number, delta: number) => {
    setQuantities((prev) => {
      const next = Math.max(0, (prev[ticketId] ?? 0) + delta);
      return { ...prev, [ticketId]: next };
    });
  };

  const setExactQty = (ticketId: number, raw: string) => {
    const parsed = raw === '' ? 0 : Math.max(0, Math.floor(Number(raw) || 0));
    setQuantities((prev) => ({ ...prev, [ticketId]: parsed }));
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setFileError(null);
    setUploadErrorMsg(null);

    if (!file) {
      updateProofFile(null);
      return;
    }

    const validationErr = validateProofFile(file);
    if (validationErr) {
      setFileError(validationErr);
      updateProofFile(null);
      e.target.value = '';
      return;
    }

    updateProofFile(file);
  };

  const uploadProofForOrder = async (orderId: number, file: File) => {
    setUploadStatus('uploading');
    setUploadErrorMsg(null);
    try {
      await orderApi.uploadDocument(orderId, file);
      setUploadStatus('done');
    } catch (err) {
      const apiErr = getApiError(err);
      setUploadStatus('error');
      setUploadErrorMsg(
        apiErr?.message || 'Tải lên tệp minh chứng thất bại. Bạn có thể chọn tệp khác và thử lại.'
      );
    }
  };

  const onSubmit = async (values: GroupBookingFormValues) => {
    setSubmitError(null);
    setFileError(null);

    if (selectedLines.length === 0 || totalVisitors < minGroupSize) {
      setSubmitError(`Đơn vé đoàn cần tối thiểu ${minGroupSize} lượt khách.`);
      return;
    }

    if (!proofFile) {
      setFileError('Vui lòng đính kèm giấy giới thiệu hoặc danh sách đoàn (PDF, JPG, PNG ≤ 5MB).');
      return;
    }

    try {
      const order = await orderApi.createOrder({
        visitDate: values.visitDate,
        items: selectedLines.map((line) => ({
          ticketTypeId: line.ticket.id,
          quantity: line.quantity,
        })),
        group: {
          category: values.category,
          organization: values.organization.trim(),
        },
      });
      setCreatedOrder(order);
      await uploadProofForOrder(order.id, proofFile);
    } catch (err) {
      const apiErr = getApiError(err);
      setSubmitError(
        apiErr?.message || 'Không thể gửi yêu cầu đặt vé đoàn lúc này. Vui lòng thử lại.'
      );
    }
  };

  // Màn hình kết quả sau khi tạo đơn đoàn
  if (createdOrder) {
    const statusMeta = ORDER_STATUS_META[createdOrder.status];
    return (
      <div className="max-w-2xl mx-auto py-4">
        <section className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6 sm:p-8 space-y-6">
          <div className="text-center space-y-2">
            <CheckCircle2 className="h-12 w-12 text-green-600 mx-auto" aria-hidden="true" />
            <h1 className="text-2xl font-bold text-gray-900">Đã tiếp nhận yêu cầu vé đoàn!</h1>
            <p className="text-sm text-gray-600">
              Mã đơn hàng:{' '}
              <span className="font-mono font-bold text-zoo-green">{createdOrder.code}</span>
            </p>
            <span
              className={`inline-flex px-3 py-1 rounded-full text-xs font-semibold ${statusMeta.badgeClass}`}
            >
              {statusMeta.label}
            </span>
          </div>

          {/* Trạng thái tải lên minh chứng */}
          {uploadStatus === 'uploading' && (
            <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 text-sm text-blue-800 flex items-center gap-2.5">
              <Loader2 className="h-5 w-5 animate-spin shrink-0" aria-hidden="true" />
              <span>Đang tải tệp minh chứng lên hệ thống...</span>
            </div>
          )}

          {uploadStatus === 'done' && (
            <div className="p-4 rounded-xl bg-green-50 border border-green-200 text-sm text-green-800 flex items-start gap-2.5">
              <CheckCircle2 className="h-5 w-5 text-green-600 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Tệp minh chứng đã được gửi thành công. Nhân viên sở thú sẽ xét duyệt trước khi mở
                bước đặt cọc 30%.
              </span>
            </div>
          )}

          {uploadStatus === 'error' && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 space-y-3 text-sm text-red-800">
              <div className="flex items-start gap-2">
                <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
                <p>
                  Đơn đoàn <strong>{createdOrder.code}</strong> đã được tạo, nhưng tải tệp minh
                  chứng chưa thành công: {uploadErrorMsg}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png"
                  onChange={handleFileChange}
                  className="text-xs"
                />
                {proofFile && (
                  <button
                    type="button"
                    onClick={() => void uploadProofForOrder(createdOrder.id, proofFile)}
                    className="px-3.5 py-1.5 rounded-lg bg-zoo-green text-white text-xs font-semibold hover:bg-zoo-green-dark"
                  >
                    Tải lại minh chứng
                  </button>
                )}
              </div>
              {fileError && <p className="text-xs font-semibold">{fileError}</p>}
            </div>
          )}

          {/* Bảng giá chính thức từ Backend */}
          <div className="rounded-xl bg-gray-50 border border-gray-200 p-4 space-y-2.5 text-sm">
            <div className="flex justify-between">
              <span className="text-gray-600">Đơn vị</span>
              <span className="font-semibold text-gray-900">
                {createdOrder.group?.organization}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">Ngày tham quan</span>
              <span className="font-semibold text-gray-900">{createdOrder.visitDate}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">Tạm tính</span>
              <span>{formatVnd(createdOrder.subtotal)}</span>
            </div>
            <div className="flex justify-between text-green-700 font-medium">
              <span>Chiết khấu đoàn</span>
              <span>− {formatVnd(createdOrder.discount)}</span>
            </div>
            <div className="border-t border-gray-200 pt-2.5 flex justify-between font-bold text-gray-900">
              <span>Tổng giá trị đơn</span>
              <span className="text-zoo-green text-base">{formatVnd(createdOrder.total)}</span>
            </div>
            {createdOrder.group && (
              <div className="flex justify-between text-xs text-gray-600">
                <span>Đặt cọc (sau khi duyệt) / Thanh toán còn lại</span>
                <span className="font-semibold">
                  {formatVnd(createdOrder.group.deposit)} / {formatVnd(createdOrder.group.balance)}
                </span>
              </div>
            )}
          </div>

          <div className="flex justify-center">
            <Link
              to="/orders"
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-zoo-green text-white text-sm font-semibold hover:bg-zoo-green-dark"
            >
              <span>Theo dõi trạng thái tại Vé của tôi</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Banner */}
      <section className="bg-zoo-green text-white rounded-2xl p-6 sm:p-8 shadow-sm">
        <div className="flex items-center gap-2 text-ticket-gold text-xs font-bold uppercase tracking-wider mb-2">
          <Users className="h-4 w-4" aria-hidden="true" />
          <span>Ưu đãi khách đoàn (≥ {minGroupSize} khách)</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold">
          Đăng ký Vé đoàn &amp; Nộp minh chứng trực tuyến
        </h1>
        <p className="mt-2 text-sm sm:text-base text-gray-100 max-w-2xl">
          Tự động áp dụng mức chiết khấu đến 20% cho đoàn trường học, công ty lữ hành và doanh
          nghiệp. Sau khi nhân viên duyệt minh chứng, đoàn chỉ cần đặt cọc 30% để giữ chỗ.
        </p>
      </section>

      <form
        onSubmit={handleSubmit(onSubmit)}
        noValidate
        className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start"
      >
        {/* Cột trái: 3 bước cấu hình */}
        <div className="lg:col-span-2 space-y-6">
          {/* Phần 1: Thông tin đoàn */}
          <section className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5 sm:p-6 space-y-4">
            <h2 className="text-lg font-bold text-gray-900">1. Thông tin đoàn tham quan</h2>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {GROUP_CATEGORIES.map((cat) => {
                const meta = GROUP_CATEGORY_META[cat];
                const isSelected = selectedCategory === cat;
                return (
                  <label
                    key={cat}
                    className={`rounded-xl border p-3.5 cursor-pointer transition-colors ${
                      isSelected
                        ? 'border-zoo-green bg-green-50 ring-2 ring-green-200'
                        : 'border-gray-200 hover:border-gray-300'
                    }`}
                  >
                    <input
                      type="radio"
                      value={cat}
                      {...register('category')}
                      className="sr-only"
                    />
                    <p className="text-sm font-bold text-gray-900">{meta.label}</p>
                    <p className="mt-1 text-xs text-gray-600 leading-relaxed">{meta.policyText}</p>
                  </label>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="gb-org" className="block text-sm font-medium text-gray-700 mb-1.5">
                  Tên đơn vị / Tổ chức <span className="text-red-500">*</span>
                </label>
                <input
                  id="gb-org"
                  type="text"
                  placeholder={GROUP_CATEGORY_META[selectedCategory].sampleOrg}
                  {...register('organization')}
                  className={`w-full px-3.5 py-2.5 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                    errors.organization
                      ? 'border-red-400 focus:ring-red-200'
                      : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                  }`}
                />
                {errors.organization && (
                  <p className="mt-1 text-xs text-red-600">{errors.organization.message}</p>
                )}
              </div>

              <div>
                <label htmlFor="gb-date" className="block text-sm font-medium text-gray-700 mb-1.5">
                  Ngày tham quan <span className="text-red-500">*</span>
                </label>
                <input
                  id="gb-date"
                  type="date"
                  min={today}
                  {...register('visitDate')}
                  className={`w-full px-3.5 py-2.5 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                    errors.visitDate
                      ? 'border-red-400 focus:ring-red-200'
                      : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                  }`}
                />
                {errors.visitDate && (
                  <p className="mt-1 text-xs text-red-600">{errors.visitDate.message}</p>
                )}
              </div>
            </div>
          </section>

          {/* Phần 2: Chọn số lượng vé */}
          <section className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-gray-900">2. Chọn số lượng vé cho đoàn</h2>
              <span
                className={`px-3 py-1 rounded-full text-xs font-bold ${
                  totalVisitors >= minGroupSize
                    ? 'bg-green-100 text-green-800'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                Đã chọn: {totalVisitors} / tối thiểu {minGroupSize} khách
              </span>
            </div>

            {isLoadingCatalog ? (
              <div className="py-10 flex items-center justify-center text-gray-500 gap-2 text-sm">
                <Loader2 className="h-5 w-5 animate-spin text-zoo-green" aria-hidden="true" />
                <span>Đang tải bảng giá vé...</span>
              </div>
            ) : catalogError ? (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800"
              >
                {catalogError}
              </div>
            ) : (
              <div className="divide-y divide-gray-100">
                {tickets.map((ticket) => {
                  const qty = quantities[ticket.id] ?? 0;
                  return (
                    <div
                      key={ticket.id}
                      className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-green-100 text-zoo-green">
                            {TICKET_CATEGORY_LABELS[ticket.category] ?? ticket.category}
                          </span>
                          <span className="text-xs font-mono text-gray-400">{ticket.code}</span>
                        </div>
                        <p className="mt-1 text-sm font-bold text-gray-900">{ticket.name}</p>
                        <p className="text-xs font-semibold text-zoo-green">
                          {formatVnd(ticket.price)}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 self-end sm:self-center">
                        <button
                          type="button"
                          onClick={() => adjustQty(ticket.id, -5)}
                          disabled={qty === 0}
                          className="px-2 py-1.5 rounded-lg border border-gray-300 text-xs font-semibold text-gray-600 hover:bg-gray-100 disabled:opacity-40"
                        >
                          -5
                        </button>
                        <div className="inline-flex items-center rounded-lg border border-gray-300">
                          <button
                            type="button"
                            onClick={() => adjustQty(ticket.id, -1)}
                            disabled={qty === 0}
                            aria-label={`Giảm ${ticket.name}`}
                            className="p-2 text-gray-600 hover:bg-gray-100 disabled:opacity-40"
                          >
                            <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <input
                            type="number"
                            min={0}
                            value={qty === 0 ? '' : qty}
                            placeholder="0"
                            onChange={(e) => setExactQty(ticket.id, e.target.value)}
                            aria-label={`Số lượng ${ticket.name}`}
                            className="w-14 text-center text-sm font-bold text-gray-900 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => adjustQty(ticket.id, 1)}
                            aria-label={`Tăng ${ticket.name}`}
                            className="p-2 text-gray-600 hover:bg-gray-100"
                          >
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => adjustQty(ticket.id, 10)}
                          className="px-2 py-1.5 rounded-lg border border-gray-300 text-xs font-semibold text-zoo-green hover:bg-green-50"
                        >
                          +10
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Phần 3: Upload minh chứng có xem trước */}
          <section className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5 sm:p-6 space-y-4">
            <div>
              <h2 className="text-lg font-bold text-gray-900">
                3. Tải lên tài liệu minh chứng <span className="text-red-500">*</span>
              </h2>
              <p className="text-xs text-gray-600 mt-1">
                Đính kèm công văn, giấy giới thiệu hoặc danh sách đoàn. Hỗ trợ{' '}
                <strong>PDF, JPG, PNG</strong> dung lượng tối đa <strong>5 MB</strong>.
              </p>
            </div>

            {!proofFile ? (
              <label className="flex flex-col items-center justify-center border-2 border-dashed border-gray-300 hover:border-zoo-green rounded-2xl p-8 cursor-pointer bg-gray-50/70 transition-colors text-center">
                <Upload className="h-8 w-8 text-zoo-green mb-2" aria-hidden="true" />
                <span className="text-sm font-semibold text-gray-800">
                  Bấm để chọn tệp minh chứng từ máy tính
                </span>
                <span className="mt-1 text-xs text-gray-500">PDF, JPG, PNG — tối đa 5 MB</span>
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>
            ) : (
              <div className="rounded-2xl border border-green-200 bg-green-50/50 p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-10 w-10 rounded-xl bg-green-100 text-zoo-green flex items-center justify-center shrink-0">
                      <FileText className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-gray-900 truncate">
                        {proofFile.name}
                      </p>
                      <p className="text-xs text-gray-600">
                        {proofFile.type} · {formatFileSize(proofFile.size)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => updateProofFile(null)}
                    aria-label="Gỡ tệp minh chứng"
                    className="p-1.5 rounded-lg text-gray-500 hover:bg-red-50 hover:text-red-600"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                {/* Xem trước Ảnh hoặc PDF */}
                {previewUrl && proofFile.type.startsWith('image/') && (
                  <div className="rounded-xl overflow-hidden border border-gray-200 bg-white">
                    <img
                      src={previewUrl}
                      alt="Xem trước minh chứng"
                      className="max-h-64 w-full object-contain bg-gray-50"
                    />
                  </div>
                )}

                {previewUrl && proofFile.type === 'application/pdf' && (
                  <a
                    href={previewUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-zoo-green hover:underline"
                  >
                    <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Mở xem trước file PDF trong tab mới</span>
                  </a>
                )}
              </div>
            )}

            {fileError && (
              <p role="alert" className="text-xs text-red-600 font-medium">
                {fileError}
              </p>
            )}
          </section>
        </div>

        {/* Cột phải: Tóm tắt báo giá động */}
        <aside className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5 space-y-4 lg:sticky lg:top-20">
          <h2 className="text-lg font-bold text-gray-900">Báo giá đoàn tạm tính</h2>

          {submitError && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2"
            >
              <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{submitError}</span>
            </div>
          )}

          <div className="space-y-2 text-sm">
            <div className="flex justify-between text-gray-600">
              <span>Tổng số khách</span>
              <span className="font-semibold text-gray-900">{totalVisitors} khách</span>
            </div>
            <div className="flex justify-between text-gray-600">
              <span>Tạm tính</span>
              <span>{formatVnd(estimatedSubtotal)}</span>
            </div>
            <div className="flex justify-between text-green-700 font-medium">
              <span>Chiết khấu ({Math.round(discountRate * 100)}%)</span>
              <span>− {formatVnd(estimatedDiscount)}</span>
            </div>
            <div className="border-t border-gray-200 pt-2.5 flex justify-between items-center">
              <span className="font-bold text-gray-900">Tổng sau ưu đãi</span>
              <span className="text-xl font-extrabold text-zoo-green">
                {formatVnd(estimatedTotal)}
              </span>
            </div>
            <div className="rounded-xl bg-green-50 border border-green-200 p-3 text-xs space-y-1">
              <div className="flex justify-between text-green-900 font-semibold">
                <span>Đặt cọc dự kiến (30%)</span>
                <span>{formatVnd(estimatedDeposit)}</span>
              </div>
              <div className="flex justify-between text-green-800">
                <span>Thanh toán còn lại (70%)</span>
                <span>{formatVnd(estimatedTotal - estimatedDeposit)}</span>
              </div>
            </div>
          </div>

          {isAuthenticated ? (
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-zoo-green text-white text-sm font-semibold hover:bg-zoo-green-dark disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Đang gửi hồ sơ đoàn...</span>
                </>
              ) : (
                <span>Gửi yêu cầu đặt vé đoàn</span>
              )}
            </button>
          ) : (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-2.5 text-xs text-amber-900">
              <p>Vui lòng đăng nhập để gửi hồ sơ vé đoàn và tải lên tài liệu minh chứng.</p>
              <Link
                to="/login"
                state={{ from: location }}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-lg bg-zoo-green text-white font-semibold hover:bg-zoo-green-dark"
              >
                <span>Đăng nhập để tiếp tục</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          )}
        </aside>
      </form>
    </div>
  );
}
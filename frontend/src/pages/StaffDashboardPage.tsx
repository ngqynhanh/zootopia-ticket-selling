import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  History,
  Loader2,
  QrCode,
  RefreshCw,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { z } from 'zod';
import { getApiError } from '../api/client';
import { orderApi } from '../api/orderApi';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';
import { Pagination } from '../components/ui/Pagination';
import type { PageResponse } from '../types/api';
import {
  GROUP_CATEGORY_META,
  ORDER_STATUS_META,
  type OrderResponse,
  type TicketResponse,
} from '../types/order';
import { formatDateTime, formatVnd } from '../utils/format';

type StaffTab = 'review' | 'scan';

interface ReviewActionTarget {
  order: OrderResponse;
  action: 'approve' | 'reject';
}

interface ScanHistoryEntry {
  id: string;
  token: string;
  people: number;
  success: boolean;
  message: string;
  entriesRemaining?: number;
  totalEntries?: number;
  scannedAt: string;
}

const scanSchema = z.object({
  token: z.string().trim().min(1, 'Vui lòng nhập hoặc dán mã token vé điện tử.'),
  people: z
    .string()
    .trim()
    .refine(
      (val) => /^\d+$/.test(val) && Number(val) >= 1 && Number(val) <= 500,
      'Số khách vào cổng phải là số nguyên từ 1 đến 500.'
    ),
});

type ScanFormValues = z.infer<typeof scanSchema>;

export function StaffDashboardPage() {
  const [activeTab, setActiveTab] = useState<StaffTab>('review');

  // --- State Tab 1: Hàng đợi duyệt đơn đoàn ---
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(10);
  const [reloadKey, setReloadKey] = useState(0);
  const reloadQueue = () => setReloadKey((k) => k + 1);

  const [queueData, setQueueData] = useState<PageResponse<OrderResponse> | null>(null);
  const [isLoadingQueue, setIsLoadingQueue] = useState(true);
  const [queueError, setQueueError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const [reviewTarget, setReviewTarget] = useState<ReviewActionTarget | null>(null);
  const [isReviewing, setIsReviewing] = useState(false);

  // --- State Tab 2: Soát vé QR ---
  const [scanResult, setScanResult] = useState<TicketResponse | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanHistory, setScanHistory] = useState<ScanHistoryEntry[]>([]);

  const {
    register,
    handleSubmit,
    reset: resetScanForm,
    setValue,
    watch,
    formState: { errors: scanErrors, isSubmitting: isScanning },
  } = useForm<ScanFormValues>({
    resolver: zodResolver(scanSchema),
    mode: 'onTouched',
    defaultValues: {
      token: '',
      people: '1',
    },
  });

  const currentPeopleValue = watch('people');

  // Tải hàng đợi duyệt vé đoàn (có AbortController chống race condition)
  useEffect(() => {
    const controller = new AbortController();

    const loadQueue = async () => {
      setIsLoadingQueue(true);
      setQueueError(null);
      try {
        const res = await orderApi.getReviewQueue(
          { page, size, sort: 'createdAt:asc' },
          controller.signal
        );
        if (!controller.signal.aborted) {
          setQueueData(res);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        const apiErr = getApiError(err);
        setQueueError(
          apiErr?.message ||
            'Không thể tải danh sách đơn chờ duyệt. Vui lòng kiểm tra kết nối máy chủ.'
        );
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingQueue(false);
        }
      }
    };

    void loadQueue();
    return () => controller.abort();
  }, [page, size, reloadKey]);

  const handleConfirmReview = async () => {
    if (!reviewTarget) return;
    setIsReviewing(true);
    setFeedback(null);

    const { order, action } = reviewTarget;
    try {
      if (action === 'approve') {
        await orderApi.approveOrder(order.id);
        setFeedback({
          type: 'success',
          text: `Đã duyệt đơn đoàn ${order.code}. Khách có thể tiến hành đặt cọc 30%.`,
        });
      } else {
        await orderApi.rejectOrder(order.id);
        setFeedback({
          type: 'success',
          text: `Đã từ chối đơn đoàn ${order.code}.`,
        });
      }
      setReviewTarget(null);
      reloadQueue();
    } catch (err) {
      const apiErr = getApiError(err);
      setFeedback({
        type: 'error',
        text:
          apiErr?.message ||
          `Không thể ${action === 'approve' ? 'duyệt' : 'từ chối'} đơn ${order.code}.`,
      });
      setReviewTarget(null);
    } finally {
      setIsReviewing(false);
    }
  };

  const onSubmitScan = async (values: ScanFormValues) => {
    setScanError(null);
    setScanResult(null);

    const token = values.token.trim();
    const people = Number(values.people.trim());
    const nowIso = new Date().toISOString();

    try {
      const ticket = await orderApi.scanTicket({ token, people });
      setScanResult(ticket);
      setScanHistory((prev) =>
        [
          {
            id: `${nowIso}-${prev.length}`,
            token,
            people,
            success: true,
            message: `Hợp lệ — còn ${ticket.entriesRemaining}/${ticket.totalEntries} lượt`,
            entriesRemaining: ticket.entriesRemaining,
            totalEntries: ticket.totalEntries,
            scannedAt: nowIso,
          },
          ...prev,
        ].slice(0, 10)
      );
      resetScanForm({ token: '', people: '1' });
    } catch (err) {
      const apiErr = getApiError(err);
      const errMsg =
        apiErr?.message ||
        'Vé không hợp lệ, đã hết lượt sử dụng hoặc không tồn tại trên hệ thống.';
      setScanError(errMsg);
      setScanHistory((prev) =>
        [
          {
            id: `${nowIso}-${prev.length}`,
            token,
            people,
            success: false,
            message: errMsg,
            scannedAt: nowIso,
          },
          ...prev,
        ].slice(0, 10)
      );
    }
  };

  const pendingCount = queueData?.totalElements ?? 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="bg-zoo-green text-white rounded-2xl p-6 sm:p-7 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-ticket-gold">
              Quầy vé &amp; Kiểm soát vào cổng
            </h1>
            <p className="mt-1.5 text-sm text-gray-100">
              Xét duyệt hồ sơ đăng ký vé đoàn và thực hiện check-in vé điện tử QR cho khách tham
              quan.
            </p>
          </div>

          <button
            type="button"
            onClick={reloadQueue}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-white/10 border border-white/25 text-white text-xs font-semibold hover:bg-white/20 transition-colors self-start sm:self-auto"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Làm mới hàng đợi</span>
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="mt-5 flex flex-wrap gap-2" role="tablist" aria-label="Chức năng nhân viên">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'review'}
            onClick={() => setActiveTab('review')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
              activeTab === 'review'
                ? 'bg-ticket-gold text-zoo-green-dark shadow-sm'
                : 'bg-zoo-green-dark/60 text-gray-100 hover:bg-zoo-green-dark'
            }`}
          >
            <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
            <span>Duyệt vé đoàn</span>
            {pendingCount > 0 && (
              <span
                className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                  activeTab === 'review'
                    ? 'bg-zoo-green-dark text-ticket-gold'
                    : 'bg-ticket-gold text-zoo-green-dark'
                }`}
              >
                {pendingCount}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'scan'}
            onClick={() => setActiveTab('scan')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
              activeTab === 'scan'
                ? 'bg-ticket-gold text-zoo-green-dark shadow-sm'
                : 'bg-zoo-green-dark/60 text-gray-100 hover:bg-zoo-green-dark'
            }`}
          >
            <QrCode className="h-4 w-4" aria-hidden="true" />
            <span>Soát vé Check-in QR</span>
          </button>
        </div>
      </section>

      {/* TAB 1: HÀNG ĐỢI DUYỆT ĐƠN ĐOÀN */}
      {activeTab === 'review' && (
        <div className="space-y-4">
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
                  <CheckCircle2
                    className="h-5 w-5 text-green-600 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                ) : (
                  <AlertCircle
                    className="h-5 w-5 text-red-600 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                )}
                <p>{feedback.text}</p>
              </div>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                aria-label="Đóng thông báo"
                className="opacity-60 hover:opacity-100"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {queueError && (
            <div
              role="alert"
              className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
                <p>{queueError}</p>
              </div>
              <button
                type="button"
                onClick={reloadQueue}
                className="px-3.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 self-start sm:self-auto"
              >
                Thử lại
              </button>
            </div>
          )}

          {isLoadingQueue ? (
            <div className="bg-white rounded-2xl border border-gray-200 py-16 flex flex-col items-center justify-center text-gray-500">
              <Loader2 className="h-7 w-7 animate-spin text-zoo-green" aria-hidden="true" />
              <p className="mt-2 text-sm">Đang tải hàng đợi đơn vé đoàn...</p>
            </div>
          ) : !queueData || queueData.content.length === 0 ? (
            <EmptyState
              icon={<ClipboardCheck className="h-6 w-6" aria-hidden="true" />}
              title="Không có đơn vé đoàn nào đang chờ duyệt"
              description="Tất cả yêu cầu vé đoàn đã được xử lý. Bấm Làm mới hàng đợi để kiểm tra đơn mới."
              actionLabel="Làm mới hàng đợi"
              onAction={reloadQueue}
            />
          ) : (
            <>
              <div className="space-y-4">
                {queueData.content.map((order) => {
                  const statusMeta = ORDER_STATUS_META[order.status] ?? {
                    label: order.status,
                    badgeClass: 'bg-gray-100 text-gray-700',
                  };

                  return (
                    <article
                      key={order.id}
                      className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden"
                    >
                      {/* Header thẻ đơn */}
                      <div className="px-5 py-3.5 bg-gray-50 border-b border-gray-200 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="font-mono text-sm font-bold text-zoo-green">
                            {order.code}
                          </span>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${statusMeta.badgeClass}`}
                          >
                            {statusMeta.label}
                          </span>
                          <span className="text-xs text-gray-500">
                            User #{order.userId}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-4 text-xs text-gray-500">
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="h-3.5 w-3.5 text-zoo-green" aria-hidden="true" />
                            Ngày đi: <strong className="text-gray-800">{order.visitDate}</strong>
                          </span>
                          <span>Gửi lúc: {formatDateTime(order.createdAt)}</span>
                        </div>
                      </div>

                      {/* Nội dung đơn đoàn */}
                      <div className="p-5 space-y-4">
                        {order.group && (
                          <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                            <div>
                              <p className="text-amber-800">Đơn vị đăng ký</p>
                              <p className="font-bold text-gray-900 mt-0.5">
                                {order.group.organization}
                              </p>
                            </div>
                            <div>
                              <p className="text-amber-800">Phân loại đoàn</p>
                              <p className="font-semibold text-gray-900 mt-0.5">
                                {GROUP_CATEGORY_META[order.group.category]?.label ??
                                  order.group.category}
                              </p>
                            </div>
                            <div>
                              <p className="text-amber-800">Quy mô đoàn</p>
                              <p className="font-semibold text-gray-900 mt-0.5 inline-flex items-center gap-1">
                                <Users className="h-3.5 w-3.5 text-zoo-green" aria-hidden="true" />
                                <span>
                                  {order.group.visitors} khách
                                  {order.group.guides > 0 ? ` · ${order.group.guides} HDV` : ''}
                                </span>
                              </p>
                            </div>
                            <div>
                              <p className="text-amber-800">Đặt cọc / Còn lại</p>
                              <p className="font-semibold text-gray-900 mt-0.5">
                                {formatVnd(order.group.deposit)} / {formatVnd(order.group.balance)}
                              </p>
                            </div>
                          </div>
                        )}

                        {/* Bảng vé trong đơn */}
                        <div className="divide-y divide-gray-100 text-sm">
                          {order.items.map((item, idx) => (
                            <div
                              key={`${order.id}-${item.ticketCode}-${idx}`}
                              className="py-2 flex items-center justify-between gap-2"
                            >
                              <span className="text-gray-700">
                                {item.ticketName}{' '}
                                <span className="text-gray-500">× {item.quantity}</span>
                                <span className="ml-2 text-xs text-gray-400">
                                  ({item.entries} lượt)
                                </span>
                              </span>
                              <span className="font-semibold text-gray-900 whitespace-nowrap">
                                {formatVnd(item.lineTotal)}
                              </span>
                            </div>
                          ))}
                        </div>

                        {/* Chân thẻ: Tổng tiền + Nút Duyệt / Từ chối */}
                        <div className="pt-3 border-t border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div className="text-xs text-gray-600 space-y-0.5">
                            <div>
                              Tạm tính: <strong>{formatVnd(order.subtotal)}</strong> · Chiết khấu:{' '}
                              <strong className="text-green-700">
                                −{formatVnd(order.discount)}
                              </strong>
                            </div>
                            <div className="text-sm font-bold text-gray-900">
                              Tổng sau ưu đãi:{' '}
                              <span className="text-base font-extrabold text-zoo-green">
                                {formatVnd(order.total)}
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => setReviewTarget({ order, action: 'reject' })}
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-red-300 text-red-700 text-xs font-semibold hover:bg-red-50 transition-colors"
                            >
                              <XCircle className="h-4 w-4" aria-hidden="true" />
                              <span>Từ chối</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => setReviewTarget({ order, action: 'approve' })}
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-zoo-green text-white text-xs font-semibold hover:bg-zoo-green-dark transition-colors"
                            >
                              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                              <span>Duyệt đơn đoàn</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>

              <Pagination
                page={queueData.page}
                size={queueData.size}
                totalElements={queueData.totalElements}
                totalPages={queueData.totalPages}
                from={queueData.from}
                to={queueData.to}
                onPageChange={setPage}
                onSizeChange={(nextSize) => {
                  setSize(nextSize);
                  setPage(0);
                }}
              />
            </>
          )}
        </div>
      )}

      {/* TAB 2: SOÁT VÉ & CHECK-IN QR */}
      {activeTab === 'scan' && (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 items-start">
          {/* Form soát vé */}
          <section className="lg:col-span-3 bg-white rounded-2xl border border-gray-200 shadow-sm p-6 space-y-5">
            <div>
              <h2 className="text-lg font-bold text-gray-900">Kiểm tra &amp; Check-in vé QR</h2>
              <p className="text-xs text-gray-600 mt-1">
                Nhập hoặc quét chuỗi mã token từ vé điện tử của khách, chọn số người vào cổng và xác
                nhận trừ lượt.
              </p>
            </div>

            <form onSubmit={handleSubmit(onSubmitScan)} noValidate className="space-y-4">
              <div>
                <label
                  htmlFor="scan-token"
                  className="block text-sm font-medium text-gray-700 mb-1.5"
                >
                  Mã token vé điện tử <span className="text-red-500">*</span>
                </label>
                <input
                  id="scan-token"
                  type="text"
                  autoComplete="off"
                  placeholder="Dán mã token từ máy quét QR hoặc trang Vé của tôi..."
                  {...register('token')}
                  className={`w-full px-3.5 py-2.5 rounded-lg border font-mono text-sm focus:outline-none focus:ring-2 ${
                    scanErrors.token
                      ? 'border-red-400 focus:ring-red-200'
                      : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                  }`}
                />
                {scanErrors.token && (
                  <p className="mt-1 text-xs text-red-600">{scanErrors.token.message}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="scan-people"
                  className="block text-sm font-medium text-gray-700 mb-1.5"
                >
                  Số khách qua cổng lần này <span className="text-red-500">*</span>
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    id="scan-people"
                    type="number"
                    min={1}
                    max={500}
                    {...register('people')}
                    className={`w-28 px-3.5 py-2.5 rounded-lg border text-sm font-semibold focus:outline-none focus:ring-2 ${
                      scanErrors.people
                        ? 'border-red-400 focus:ring-red-200'
                        : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                    }`}
                  />
                  {[1, 2, 5, 10].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() =>
                        setValue('people', String(preset), { shouldValidate: true })
                      }
                      className={`px-3 py-2 rounded-lg border text-xs font-semibold transition-colors ${
                        currentPeopleValue === String(preset)
                          ? 'border-zoo-green bg-green-50 text-zoo-green'
                          : 'border-gray-300 text-gray-700 hover:bg-gray-50'
                      }`}
                    >
                      {preset} khách
                    </button>
                  ))}
                </div>
                {scanErrors.people && (
                  <p className="mt-1 text-xs text-red-600">{scanErrors.people.message}</p>
                )}
              </div>

              <button
                type="submit"
                disabled={isScanning}
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-zoo-green text-white text-sm font-semibold hover:bg-zoo-green-dark disabled:opacity-60"
              >
                {isScanning ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Đang xác thực vé...</span>
                  </>
                ) : (
                  <>
                    <QrCode className="h-4 w-4" aria-hidden="true" />
                    <span>Xác nhận Check-in</span>
                  </>
                )}
              </button>
            </form>

            {/* Kết quả Check-in thành công */}
            {scanResult && (
              <div
                role="status"
                className="p-4 rounded-xl bg-green-50 border border-green-200 space-y-2.5"
              >
                <div className="flex items-center gap-2 text-green-800 font-bold text-sm">
                  <CheckCircle2 className="h-5 w-5 text-green-600 shrink-0" aria-hidden="true" />
                  <span>Check-in hợp lệ — Mời khách qua cổng!</span>
                </div>
                <dl className="grid grid-cols-2 gap-3 text-xs pt-1">
                  <div>
                    <dt className="text-green-700">Lượt còn lại</dt>
                    <dd className="text-base font-extrabold text-zoo-green mt-0.5">
                      {scanResult.entriesRemaining} / {scanResult.totalEntries}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-green-700">Hạn sử dụng</dt>
                    <dd className="font-semibold text-gray-900 mt-0.5">
                      {formatDateTime(scanResult.expiresAt)}
                    </dd>
                  </div>
                </dl>
              </div>
            )}

            {/* Kết quả Check-in thất bại */}
            {scanError && (
              <div
                role="alert"
                className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 flex items-start gap-2.5"
              >
                <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-bold">Từ chối vào cổng</p>
                  <p className="text-xs mt-0.5">{scanError}</p>
                </div>
              </div>
            )}
          </section>

          {/* Lịch sử soát vé gần đây trong phiên làm việc */}
          <aside className="lg:col-span-2 bg-white rounded-2xl border border-gray-200 shadow-sm p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-zoo-green" aria-hidden="true" />
                <h2 className="text-sm font-bold text-gray-900">Lịch sử soát vé trong ca</h2>
              </div>
              {scanHistory.length > 0 && (
                <button
                  type="button"
                  onClick={() => setScanHistory([])}
                  className="text-xs font-semibold text-gray-500 hover:text-gray-700"
                >
                  Xóa tạm
                </button>
              )}
            </div>

            {scanHistory.length === 0 ? (
              <p className="text-xs text-gray-500 py-6 text-center border border-dashed border-gray-200 rounded-xl">
                Chưa có lượt soát vé nào trong phiên làm việc hiện tại.
              </p>
            ) : (
              <ul className="divide-y divide-gray-100 text-xs">
                {scanHistory.map((entry) => (
                  <li key={entry.id} className="py-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`font-semibold ${
                          entry.success ? 'text-green-700' : 'text-red-700'
                        }`}
                      >
                        {entry.success ? '✓ Hợp lệ' : '✕ Từ chối'} ({entry.people} khách)
                      </span>
                      <span className="text-[11px] text-gray-400">
                        {formatDateTime(entry.scannedAt)}
                      </span>
                    </div>
                    <p className="font-mono text-[11px] text-gray-600 truncate">{entry.token}</p>
                    <p className="text-gray-600">{entry.message}</p>
                  </li>
                ))}
              </ul>
            )}
          </aside>
        </div>
      )}

      {/* Hộp thoại xác nhận Duyệt / Từ chối đơn đoàn */}
      <ConfirmDialog
        open={Boolean(reviewTarget)}
        title={
          reviewTarget?.action === 'approve'
            ? 'Xác nhận duyệt đơn vé đoàn?'
            : 'Xác nhận từ chối đơn vé đoàn?'
        }
        description={
          reviewTarget
            ? reviewTarget.action === 'approve'
              ? `Đơn đoàn ${reviewTarget.order.code} (${reviewTarget.order.group?.organization ?? ''}) sẽ chuyển sang trạng thái Đã duyệt để khách thanh toán đặt cọc 30%.`
              : `Đơn đoàn ${reviewTarget.order.code} sẽ bị từ chối và chuyển sang trạng thái Đã hủy.`
            : ''
        }
        confirmLabel={reviewTarget?.action === 'approve' ? 'Xác nhận duyệt' : 'Xác nhận từ chối'}
        variant={reviewTarget?.action === 'approve' ? 'primary' : 'danger'}
        isLoading={isReviewing}
        onConfirm={() => void handleConfirmReview()}
        onCancel={() => setReviewTarget(null)}
      />
    </div>
  );
}
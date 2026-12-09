import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  FileText,
  Loader2,
  QrCode,
  Receipt,
  RotateCcw,
  Ticket,
  Trash2,
  Upload,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { getApiError } from '../api/client';
import { orderApi } from '../api/orderApi';
import { TicketQrModal } from '../components/order/TicketQrModal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';
import { Pagination } from '../components/ui/Pagination';
import type { PageResponse } from '../types/api';
import {
  DOCUMENT_TYPE_LABELS,
  ORDER_STATUS_META,
  VISITOR_GROUP_LABELS,
  getOrderStatusMeta,
  type DocumentType,
  type OrderResponse,
  type OrderStatus,
  type VerificationResponse,
} from '../types/order';
import { formatDateTime, formatVnd } from '../utils/format';

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_EXT_BY_MIME: Record<string, string[]> = {
  'application/pdf': ['pdf'],
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
  'image/webp': ['webp'],
};

const ALL_STATUSES = Object.keys(ORDER_STATUS_META) as OrderStatus[];
const ALL_DOC_TYPES = Object.keys(DOCUMENT_TYPE_LABELS) as DocumentType[];

// Phần còn lại của đơn đoàn đã cọc (CONFIRMED) được thanh toán tiền mặt tại quầy vào ngày tham quan,
// nhân viên ghi nhận trên trang Staff, nên khách không thanh toán online được.
const PAYABLE_STATUSES: OrderStatus[] = ['PENDING_PAYMENT', 'APPROVED', 'AWAITING_DEPOSIT'];
const CANCELLABLE_STATUSES: OrderStatus[] = [
  'PENDING_PAYMENT',
  'PENDING_VERIFICATION',
  'REJECTED',
  'APPROVED',
  'AWAITING_DEPOSIT',
  'CONFIRMED',
];
const QR_READY_STATUSES: OrderStatus[] = ['CONFIRMED', 'PAID', 'COMPLETED'];

function validateProofFile(file: File): string | null {
  if (file.size === 0) return 'Tệp tin rỗng.';
  if (file.size > MAX_FILE_BYTES) return 'Dung lượng tệp tối đa 5 MB.';
  const ext = file.name.includes('.')
    ? file.name.substring(file.name.lastIndexOf('.') + 1).toLowerCase()
    : '';
  const allowedExts = ALLOWED_EXT_BY_MIME[file.type];
  if (!allowedExts || !allowedExts.includes(ext)) {
    return 'Chỉ chấp nhận tệp JPG, PNG, WEBP hoặc PDF.';
  }
  return null;
}

function getPayActionLabel(order: OrderResponse): string {
  if (order.status === 'APPROVED' || order.status === 'AWAITING_DEPOSIT') {
    return `Đặt cọc (${formatVnd(order.nextPayment)})`;
  }
  return `Thanh toán (${formatVnd(order.nextPayment)})`;
}

export function MyOrdersPage() {
  const [statusFilter, setStatusFilter] = useState<OrderStatus | ''>('');
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(10);
  const [sort, setSort] = useState('createdAt:desc');
  const [reloadKey, setReloadKey] = useState(0);
  const reload = () => setReloadKey((k) => k + 1);

  const [data, setData] = useState<PageResponse<OrderResponse> | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Hành động thanh toán / hủy / gửi duyệt lại
  const [payingOrder, setPayingOrder] = useState<{ id: number; mode: 'vnpay' | 'mock' } | null>(
    null
  );
  const [resubmittingId, setResubmittingId] = useState<number | null>(null);
  const [cancelTarget, setCancelTarget] = useState<OrderResponse | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);

  // Modal xem QR
  const [qrOrder, setQrOrder] = useState<OrderResponse | null>(null);

  // Modal quản lý & bổ sung minh chứng cho đơn đoàn
  const [docTarget, setDocTarget] = useState<OrderResponse | null>(null);
  const [existingDocs, setExistingDocs] = useState<VerificationResponse[]>([]);
  const [isLoadingDocs, setIsLoadingDocs] = useState(false);
  const [deletingDocId, setDeletingDocId] = useState<number | null>(null);
  const [uploadDocType, setUploadDocType] = useState<DocumentType>('CONFIRMATION_LETTER');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    const loadOrders = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await orderApi.getMyOrders(
          { status: statusFilter, page, size, sort },
          controller.signal
        );
        if (!controller.signal.aborted) {
          setData(res);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        const apiErr = getApiError(err);
        setError(
          apiErr?.message ||
            'Không thể tải danh sách đơn hàng. Vui lòng kiểm tra kết nối máy chủ hoặc thử lại sau.'
        );
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    };

    void loadOrders();
    return () => controller.abort();
  }, [statusFilter, page, size, sort, reloadKey]);

  // Tải danh sách tệp minh chứng khi mở modal
  useEffect(() => {
    const groupBookingId = docTarget?.group?.id;
    if (!groupBookingId) return;

    const controller = new AbortController();
    const loadDocs = async () => {
      setIsLoadingDocs(true);
      try {
        const list = await orderApi.getGroupDocuments(groupBookingId, controller.signal);
        if (!controller.signal.aborted) {
          setExistingDocs(list);
        }
      } catch {
        if (!controller.signal.aborted) {
          setExistingDocs([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingDocs(false);
        }
      }
    };

    void loadDocs();
    return () => controller.abort();
  }, [docTarget]);

  const handlePayVnPay = async (order: OrderResponse) => {
    setPayingOrder({ id: order.id, mode: 'vnpay' });
    setFeedback(null);
    try {
      const link = await orderApi.createVnPayLink(order.id);
      window.location.href = link.paymentUrl;
    } catch (err) {
      const apiErr = getApiError(err);
      setFeedback({
        type: 'error',
        text: apiErr?.message || `Không thể khởi tạo cổng thanh toán VNPay cho đơn ${order.orderCode}.`,
      });
      setPayingOrder(null);
    }
  };

  const handlePayMock = async (order: OrderResponse) => {
    setPayingOrder({ id: order.id, mode: 'mock' });
    setFeedback(null);
    try {
      const updated = await orderApi.payOrderMock(order.id);
      const nextStatusLabel = getOrderStatusMeta(updated.status).label;
      setFeedback({
        type: 'success',
        text: `Đơn hàng ${updated.orderCode} đã cập nhật trạng thái: ${nextStatusLabel}.`,
      });
      reload();
    } catch (err) {
      const apiErr = getApiError(err);
      setFeedback({
        type: 'error',
        text: apiErr?.message || `Không thể thanh toán đơn ${order.orderCode}.`,
      });
    } finally {
      setPayingOrder(null);
    }
  };

  const handleResubmit = async (order: OrderResponse) => {
    setResubmittingId(order.id);
    setFeedback(null);
    try {
      const updated = await orderApi.resubmitOrder(order.id);
      setFeedback({
        type: 'success',
        text: `Đã gửi duyệt lại đơn đoàn ${updated.orderCode}. Nhân viên sẽ kiểm tra minh chứng mới của bạn.`,
      });
      reload();
    } catch (err) {
      const apiErr = getApiError(err);
      setFeedback({
        type: 'error',
        text:
          apiErr?.message ||
          `Không thể gửi duyệt lại đơn ${order.orderCode}. Hãy chắc chắn bạn đã tải lên ít nhất 1 tệp minh chứng mới.`,
      });
    } finally {
      setResubmittingId(null);
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    setIsCancelling(true);
    setFeedback(null);
    try {
      const cancelled = await orderApi.cancelOrder(cancelTarget.id);
      setFeedback({
        type: 'success',
        text: `Đã hủy đơn hàng ${cancelled.orderCode}.`,
      });
      setCancelTarget(null);
      reload();
    } catch (err) {
      const apiErr = getApiError(err);
      setFeedback({
        type: 'error',
        text: apiErr?.message || `Không thể hủy đơn ${cancelTarget.orderCode}.`,
      });
      setCancelTarget(null);
    } finally {
      setIsCancelling(false);
    }
  };

  const openDocModal = (order: OrderResponse) => {
    setDocTarget(order);
    setUploadFile(null);
    setUploadError(null);
    setUploadDocType('CONFIRMATION_LETTER');
  };

  const closeDocModal = () => {
    if (isUploading) return;
    setDocTarget(null);
    setExistingDocs([]);
    setUploadFile(null);
    setUploadError(null);
  };

  const handleProofFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setUploadError(null);
    if (!file) {
      setUploadFile(null);
      return;
    }
    const validationErr = validateProofFile(file);
    if (validationErr) {
      setUploadError(validationErr);
      setUploadFile(null);
      e.target.value = '';
      return;
    }
    setUploadFile(file);
  };

  const handleUploadSubmit = async () => {
    const groupBookingId = docTarget?.group?.id;
    if (!docTarget || !groupBookingId || !uploadFile) {
      setUploadError('Vui lòng chọn tệp minh chứng (JPG, PNG, WEBP hoặc PDF ≤ 5 MB).');
      return;
    }
    setIsUploading(true);
    setUploadError(null);
    try {
      const created = await orderApi.uploadGroupDocument(groupBookingId, uploadFile, uploadDocType);
      setExistingDocs((prev) => [created, ...prev]);
      setUploadFile(null);
      setFeedback({
        type: 'success',
        text: `Đã tải lên tệp "${created.originalFileName}" cho đơn đoàn ${docTarget.orderCode}.`,
      });
    } catch (err) {
      const apiErr = getApiError(err);
      setUploadError(apiErr?.message || 'Tải lên tệp minh chứng thất bại.');
    } finally {
      setIsUploading(false);
    }
  };

  const handleDeletePendingDoc = async (docId: number) => {
    setDeletingDocId(docId);
    setUploadError(null);
    try {
      await orderApi.deleteVerification(docId);
      setExistingDocs((prev) => prev.filter((d) => d.id !== docId));
    } catch (err) {
      const apiErr = getApiError(err);
      setUploadError(apiErr?.message || 'Không thể xóa tệp minh chứng này.');
    } finally {
      setDeletingDocId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Filters */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Vé của tôi &amp; Lịch sử đơn hàng</h1>
          <p className="text-sm text-gray-600 mt-0.5">
            Theo dõi đơn đặt vé lẻ, vé đoàn, thanh toán VNPay, bổ sung minh chứng và mở mã QR vào
            cổng.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as OrderStatus | '');
              setPage(0);
            }}
            aria-label="Lọc theo trạng thái đơn hàng"
            className="px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
          >
            <option value="">Tất cả trạng thái</option>
            {ALL_STATUSES.map((st) => (
              <option key={st} value={st}>
                {ORDER_STATUS_META[st].label}
              </option>
            ))}
          </select>

          <select
            value={sort}
            onChange={(e) => {
              setSort(e.target.value);
              setPage(0);
            }}
            aria-label="Sắp xếp đơn hàng"
            className="px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
          >
            <option value="createdAt:desc">Mới nhất trước</option>
            <option value="createdAt:asc">Cũ nhất trước</option>
            <option value="visitDate:desc">Ngày đi gần nhất</option>
            <option value="totalAmount:desc">Giá trị cao nhất</option>
          </select>

          <Link
            to="/tickets"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-zoo-green text-white text-sm font-semibold hover:bg-zoo-green-dark"
          >
            <Ticket className="h-4 w-4" aria-hidden="true" />
            <span>Đặt vé mới</span>
          </Link>
        </div>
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
            className="opacity-60 hover:opacity-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Error State */}
      {error && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
            <p>{error}</p>
          </div>
          <button
            type="button"
            onClick={reload}
            className="px-3.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 self-start sm:self-auto"
          >
            Thử lại
          </button>
        </div>
      )}

      {/* Loading State */}
      {isLoading && (
        <div className="space-y-4" aria-busy="true">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div
              key={idx}
              className="bg-white rounded-2xl border border-gray-200 p-5 space-y-3 animate-pulse"
            >
              <div className="flex justify-between">
                <div className="h-5 w-36 rounded bg-gray-200" />
                <div className="h-5 w-28 rounded bg-gray-200" />
              </div>
              <div className="h-14 w-full rounded bg-gray-100" />
              <div className="h-8 w-44 rounded bg-gray-200" />
            </div>
          ))}
        </div>
      )}

      {/* Empty State */}
      {!isLoading && !error && data && data.content.length === 0 && (
        <EmptyState
          icon={<Receipt className="h-6 w-6" aria-hidden="true" />}
          title={
            statusFilter
              ? 'Không có đơn hàng nào ở trạng thái này'
              : 'Bạn chưa có đơn đặt vé nào'
          }
          description={
            statusFilter
              ? 'Thử chọn trạng thái khác để xem toàn bộ lịch sử đơn hàng của bạn.'
              : 'Khám phá bảng giá vé, combo hoặc chính sách ưu đãi vé đoàn để tạo đơn hàng đầu tiên.'
          }
          actionLabel={statusFilter ? 'Xem tất cả trạng thái' : undefined}
          onAction={
            statusFilter
              ? () => {
                  setStatusFilter('');
                  setPage(0);
                }
              : undefined
          }
        />
      )}

      {/* Orders List */}
      {!isLoading && !error && data && data.content.length > 0 && (
        <>
          <div className="space-y-4">
            {data.content.map((order) => {
              const statusMeta = getOrderStatusMeta(order.status);
              const canPay =
                PAYABLE_STATUSES.includes(order.status) && order.nextPayment > 0;
              const canCancel = CANCELLABLE_STATUSES.includes(order.status);
              const canManageDocs =
                Boolean(order.group) &&
                (order.status === 'PENDING_VERIFICATION' || order.status === 'REJECTED');
              const canResubmit = Boolean(order.group) && order.status === 'REJECTED';
              const canViewQr = QR_READY_STATUSES.includes(order.status);
              const isThisPaying = payingOrder?.id === order.id;

              return (
                <article
                  key={order.id}
                  className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden"
                >
                  {/* Card Header */}
                  <div className="px-5 py-4 bg-gray-50 border-b border-gray-200 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono text-sm font-bold text-zoo-green">
                        {order.orderCode}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${statusMeta.badgeClass}`}
                      >
                        {statusMeta.label}
                      </span>
                      {order.type === 'GROUP' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-900">
                          <Users className="h-3 w-3" aria-hidden="true" />
                          <span>Vé đoàn</span>
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs text-gray-500">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5 text-zoo-green" aria-hidden="true" />
                        Ngày tham quan:{' '}
                        <strong className="text-gray-800">{order.visitDate}</strong>
                      </span>
                      <span>Tạo lúc: {formatDateTime(order.createdAt)}</span>
                    </div>
                  </div>

                  {/* Card Body */}
                  <div className="p-5 space-y-4">
                    {/* Lý do từ chối nếu đơn đoàn bị từ chối */}
                    {order.status === 'REJECTED' && order.group?.rejectReason && (
                      <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-start gap-2">
                        <AlertCircle
                          className="h-4 w-4 text-rose-600 shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <div>
                          <p className="font-bold">Lý do từ chối minh chứng:</p>
                          <p className="mt-0.5">{order.group.rejectReason}</p>
                          <p className="mt-1 text-rose-700">
                            Vui lòng bấm <strong>Bổ sung minh chứng</strong> để tải tệp mới, sau đó
                            bấm <strong>Gửi duyệt lại</strong>.
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Hạn thanh toán cho đơn lẻ đang chờ */}
                    {order.status === 'PENDING_PAYMENT' && order.paymentDeadline && (
                      <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                        Vui lòng hoàn tất thanh toán trước{' '}
                        <strong>{formatDateTime(order.paymentDeadline)}</strong> để tránh đơn tự
                        động hết hạn.
                      </p>
                    )}

                    {/* Thông tin đoàn */}
                    {order.group && (
                      <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-3.5 text-xs text-amber-950 grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div>
                          <span className="text-amber-800">Đơn vị: </span>
                          <strong>{order.group.organizationName}</strong>
                        </div>
                        <div>
                          <span className="text-amber-800">Chính sách: </span>
                          <strong>{order.group.policyName}</strong>
                        </div>
                        <div>
                          <span className="text-amber-800">Quy mô: </span>
                          <strong>
                            {order.group.totalVisitors} khách
                            {order.group.guideCount > 0
                              ? ` · ${order.group.guideCount} HDV (${order.group.guideLanguage})`
                              : ''}
                          </strong>
                        </div>
                      </div>
                    )}

                    {/* Chi tiết các dòng vé / combo */}
                    <div className="divide-y divide-gray-100 text-sm">
                      {order.items.map((item) => (
                        <div
                          key={item.id}
                          className="py-2 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-gray-900">
                              {item.name}{' '}
                              <span className="text-gray-500 font-normal">× {item.quantity}</span>
                              {item.visitorGroup && (
                                <span className="ml-2 text-xs text-gray-500">
                                  ({VISITOR_GROUP_LABELS[item.visitorGroup]})
                                </span>
                              )}
                            </p>
                            <p className="text-xs text-gray-500">
                              {item.code} · {formatVnd(item.unitPrice)} / suất
                              {item.discountPercent > 0 && (
                                <span className="ml-1.5 text-green-700 font-medium">
                                  Giảm {item.discountPercent}%
                                </span>
                              )}
                            </p>
                          </div>
                          <p className="font-semibold text-gray-900 whitespace-nowrap">
                            {formatVnd(item.lineTotal)}
                          </p>
                        </div>
                      ))}
                    </div>

                    {/* Tổng tiền & Actions */}
                    <div className="pt-3 border-t border-gray-200 flex flex-col md:flex-row md:items-end justify-between gap-4">
                      <div className="space-y-1 text-xs text-gray-600">
                        {order.discountAmount > 0 && (
                          <div className="flex flex-wrap items-center gap-3">
                            <span>Tạm tính: {formatVnd(order.subtotal)}</span>
                            <span className="text-green-700 font-semibold">
                              Chiết khấu: −{formatVnd(order.discountAmount)}
                            </span>
                          </div>
                        )}
                        <div className="flex items-baseline gap-2">
                          <span className="text-sm font-semibold text-gray-800">Tổng đơn:</span>
                          <span className="text-lg font-extrabold text-zoo-green">
                            {formatVnd(order.totalAmount)}
                          </span>
                        </div>
                        <p>
                          Đã thanh toán: <strong className="text-green-700">{formatVnd(order.paidAmount)}</strong>
                          {order.nextPayment > 0 && order.status === 'CONFIRMED' && (
                            <>
                              {' '}
                              · Còn lại thanh toán tại quầy ngày tham quan:{' '}
                              <strong className="text-amber-800">
                                {formatVnd(order.nextPayment)}
                              </strong>
                            </>
                          )}
                          {order.nextPayment > 0 && order.status !== 'CONFIRMED' && (
                            <>
                              {' '}
                              · Cần trả đợt này:{' '}
                              <strong className="text-amber-800">
                                {formatVnd(order.nextPayment)}
                              </strong>
                            </>
                          )}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {canViewQr && (
                          <button
                            type="button"
                            onClick={() => setQrOrder(order)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-zoo-green text-white text-xs font-semibold hover:bg-zoo-green-dark"
                          >
                            <QrCode className="h-4 w-4" aria-hidden="true" />
                            <span>Xem vé QR</span>
                          </button>
                        )}

                        {canManageDocs && (
                          <button
                            type="button"
                            onClick={() => openDocModal(order)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-blue-300 bg-blue-50 text-blue-800 text-xs font-semibold hover:bg-blue-100"
                          >
                            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Bổ sung minh chứng</span>
                          </button>
                        )}

                        {canResubmit && (
                          <button
                            type="button"
                            onClick={() => void handleResubmit(order)}
                            disabled={resubmittingId === order.id}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-60"
                          >
                            {resubmittingId === order.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            <span>Gửi duyệt lại</span>
                          </button>
                        )}

                        {canPay && (
                          <>
                            <button
                              type="button"
                              onClick={() => void handlePayVnPay(order)}
                              disabled={isThisPaying}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zoo-green text-white text-xs font-semibold hover:bg-zoo-green-dark disabled:opacity-60"
                            >
                              {isThisPaying && payingOrder?.mode === 'vnpay' ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                              ) : (
                                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                              <span>VNPay · {getPayActionLabel(order)}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => void handlePayMock(order)}
                              disabled={isThisPaying}
                              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-ticket-gold text-zoo-green-dark text-xs font-bold hover:bg-amber-400 disabled:opacity-60"
                            >
                              {isThisPaying && payingOrder?.mode === 'mock' ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                              ) : (
                                <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                              <span>Trả nhanh (Test)</span>
                            </button>
                          </>
                        )}

                        {canCancel && (
                          <button
                            type="button"
                            onClick={() => setCancelTarget(order)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-red-200 text-red-600 text-xs font-semibold hover:bg-red-50"
                          >
                            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Hủy đơn</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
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
        </>
      )}

      {/* Modal Xem Vé QR */}
      <TicketQrModal order={qrOrder} onClose={() => setQrOrder(null)} />

      {/* Modal Quản lý & Bổ sung minh chứng */}
      {docTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="upload-proof-title"
          onClick={closeDocModal}
        >
          <div
            className="bg-white rounded-2xl shadow-xl border border-gray-200 max-w-lg w-full overflow-hidden my-8"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-zoo-green text-white flex items-center justify-between">
              <div>
                <h2 id="upload-proof-title" className="text-base font-bold">
                  Tài liệu minh chứng vé đoàn
                </h2>
                <p className="text-xs font-mono text-ticket-gold">{docTarget.orderCode}</p>
              </div>
              <button
                type="button"
                onClick={closeDocModal}
                disabled={isUploading}
                aria-label="Đóng hộp thoại minh chứng"
                className="p-1 rounded-md text-gray-200 hover:bg-zoo-green-dark"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-6 space-y-5 text-sm">
              {/* Danh sách tệp đã nộp */}
              <div className="space-y-2">
                <p className="text-xs font-bold text-gray-700 uppercase tracking-wide">
                  Tệp đã tải lên ({existingDocs.length}/10)
                </p>
                {isLoadingDocs ? (
                  <div className="py-4 flex items-center gap-2 text-xs text-gray-500">
                    <Loader2 className="h-4 w-4 animate-spin text-zoo-green" aria-hidden="true" />
                    <span>Đang tải danh sách tài liệu...</span>
                  </div>
                ) : existingDocs.length === 0 ? (
                  <p className="text-xs text-gray-500 italic">Chưa có tệp minh chứng nào.</p>
                ) : (
                  <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 max-h-48 overflow-y-auto">
                    {existingDocs.map((doc) => (
                      <li
                        key={doc.id}
                        className="p-2.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-start gap-2 min-w-0">
                          <FileText
                            className="h-4 w-4 text-zoo-green shrink-0 mt-0.5"
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <p className="font-semibold text-gray-900 truncate">
                              {doc.originalFileName}
                            </p>
                            <p className="text-[11px] text-gray-500">
                              {DOCUMENT_TYPE_LABELS[doc.documentType]} ·{' '}
                              <span className="font-semibold">{doc.status}</span>
                            </p>
                            {doc.reviewerNote && (
                              <p className="text-[11px] text-rose-700 mt-0.5">
                                Ghi chú duyệt: {doc.reviewerNote}
                              </p>
                            )}
                          </div>
                        </div>

                        {doc.status === 'PENDING' && (
                          <button
                            type="button"
                            onClick={() => void handleDeletePendingDoc(doc.id)}
                            disabled={deletingDocId === doc.id}
                            aria-label={`Xóa tệp ${doc.originalFileName}`}
                            className="p-1.5 rounded-md text-gray-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-40 shrink-0"
                          >
                            {deletingDocId === doc.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Form tải thêm tệp mới */}
              <div className="space-y-3 pt-3 border-t border-gray-200">
                <p className="text-xs font-bold text-gray-700 uppercase tracking-wide">
                  Tải thêm tệp mới
                </p>

                <div>
                  <label
                    htmlFor="myorder-doc-type"
                    className="block text-xs font-medium text-gray-700 mb-1"
                  >
                    Loại tài liệu
                  </label>
                  <select
                    id="myorder-doc-type"
                    value={uploadDocType}
                    onChange={(e) => setUploadDocType(e.target.value as DocumentType)}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-xs"
                  >
                    {ALL_DOC_TYPES.map((dt) => (
                      <option key={dt} value={dt}>
                        {DOCUMENT_TYPE_LABELS[dt]}
                      </option>
                    ))}
                  </select>
                </div>

                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
                  onChange={handleProofFileSelect}
                  className="block w-full text-xs text-gray-600 file:mr-3 file:py-2 file:px-3.5 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-green-50 file:text-zoo-green hover:file:bg-green-100"
                />

                {uploadFile && (
                  <p className="text-xs text-green-700 font-medium">
                    Đã chọn: {uploadFile.name} ({(uploadFile.size / 1024).toFixed(1)} KB)
                  </p>
                )}

                {uploadError && (
                  <p role="alert" className="text-xs text-red-600 font-medium">
                    {uploadError}
                  </p>
                )}
              </div>

              <div className="pt-2 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={closeDocModal}
                  disabled={isUploading}
                  className="px-4 py-2 rounded-lg border border-gray-300 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  onClick={() => void handleUploadSubmit()}
                  disabled={isUploading || !uploadFile}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-zoo-green text-white text-sm font-semibold hover:bg-zoo-green-dark disabled:opacity-50"
                >
                  {isUploading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  <span>Tải lên</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Hộp thoại xác nhận Hủy đơn */}
      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Hủy đơn đặt vé này?"
        description={
          cancelTarget
            ? `Đơn hàng ${cancelTarget.orderCode} sẽ chuyển sang trạng thái Đã hủy và không thể tiếp tục thanh toán.`
            : ''
        }
        confirmLabel="Xác nhận hủy đơn"
        isLoading={isCancelling}
        onConfirm={() => void handleConfirmCancel()}
        onCancel={() => setCancelTarget(null)}
      />
    </div>
  );
}
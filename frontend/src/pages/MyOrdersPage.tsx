import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  CreditCard,
  Loader2,
  QrCode,
  Receipt,
  Ticket,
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
  GROUP_CATEGORY_META,
  ORDER_STATUS_META,
  type OrderResponse,
  type OrderStatus,
} from '../types/order';
import { formatDateTime, formatVnd } from '../utils/format';

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_EXT_BY_MIME: Record<string, string[]> = {
  'application/pdf': ['pdf'],
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
};

const PAYABLE_STATUSES: OrderStatus[] = ['PENDING_PAYMENT', 'APPROVED', 'DEPOSIT_PAID'];
const CANCELLABLE_STATUSES: OrderStatus[] = [
  'PENDING_PAYMENT',
  'PENDING_REVIEW',
  'APPROVED',
  'DEPOSIT_PAID',
];
const QR_READY_STATUSES: OrderStatus[] = ['PAID', 'COMPLETED'];

function validateProofFile(file: File): string | null {
  if (file.size === 0) return 'Tệp tin rỗng.';
  if (file.size > MAX_FILE_BYTES) return 'Dung lượng tệp tối đa 5 MB.';
  const ext = file.name.includes('.')
    ? file.name.substring(file.name.lastIndexOf('.') + 1).toLowerCase()
    : '';
  const allowedExts = ALLOWED_EXT_BY_MIME[file.type];
  if (!allowedExts || !allowedExts.includes(ext)) {
    return 'Chỉ chấp nhận tệp PDF, JPG hoặc PNG.';
  }
  return null;
}

function getPayActionLabel(order: OrderResponse): string {
  if (order.group && order.status === 'APPROVED') {
    return `Đặt cọc 30% (${formatVnd(order.group.deposit)})`;
  }
  if (order.group && order.status === 'DEPOSIT_PAID') {
    return `Thanh toán phần còn lại (${formatVnd(order.group.balance)})`;
  }
  return `Thanh toán (${formatVnd(order.total)})`;
}

export function MyOrdersPage() {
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

  // Hành động trên từng đơn
  const [payingOrderId, setPayingOrderId] = useState<number | null>(null);
  const [cancelTarget, setCancelTarget] = useState<OrderResponse | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);

  // Modal xem QR
  const [qrOrder, setQrOrder] = useState<OrderResponse | null>(null);

  // Modal bổ sung minh chứng cho đơn đoàn PENDING_REVIEW
  const [uploadTarget, setUploadTarget] = useState<OrderResponse | null>(null);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    const loadOrders = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await orderApi.getMyOrders({ page, size, sort }, controller.signal);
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
  }, [page, size, sort, reloadKey]);

  const handlePay = async (order: OrderResponse) => {
    setPayingOrderId(order.id);
    setFeedback(null);
    try {
      const updated = await orderApi.payOrder(order.id);
      const nextStatusLabel = ORDER_STATUS_META[updated.status]?.label ?? updated.status;
      setFeedback({
        type: 'success',
        text: `Đơn hàng ${updated.code} đã cập nhật trạng thái: ${nextStatusLabel}.`,
      });
      reload();
    } catch (err) {
      const apiErr = getApiError(err);
      setFeedback({
        type: 'error',
        text: apiErr?.message || `Không thể thanh toán đơn ${order.code}.`,
      });
    } finally {
      setPayingOrderId(null);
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
        text: `Đã hủy đơn hàng ${cancelled.code}.`,
      });
      setCancelTarget(null);
      reload();
    } catch (err) {
      const apiErr = getApiError(err);
      setFeedback({
        type: 'error',
        text: apiErr?.message || `Không thể hủy đơn ${cancelTarget.code}.`,
      });
      setCancelTarget(null);
    } finally {
      setIsCancelling(false);
    }
  };

  const openUploadModal = (order: OrderResponse) => {
    setUploadTarget(order);
    setUploadFile(null);
    setUploadError(null);
  };

  const closeUploadModal = () => {
    if (isUploading) return;
    setUploadTarget(null);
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
    if (!uploadTarget || !uploadFile) {
      setUploadError('Vui lòng chọn tệp minh chứng (PDF, JPG hoặc PNG ≤ 5MB).');
      return;
    }
    setIsUploading(true);
    setUploadError(null);
    try {
      await orderApi.uploadDocument(uploadTarget.id, uploadFile);
      setFeedback({
        type: 'success',
        text: `Đã tải lên tệp "${uploadFile.name}" cho đơn đoàn ${uploadTarget.code}.`,
      });
      setUploadTarget(null);
      setUploadFile(null);
    } catch (err) {
      const apiErr = getApiError(err);
      setUploadError(apiErr?.message || 'Tải lên tệp minh chứng thất bại.');
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Vé của tôi &amp; Lịch sử đơn hàng</h1>
          <p className="text-sm text-gray-600 mt-0.5">
            Theo dõi trạng thái đơn đặt vé lẻ, vé đoàn, thực hiện thanh toán và mở mã QR vào cổng.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
          title="Bạn chưa có đơn đặt vé nào"
          description="Khám phá bảng giá vé hoặc chính sách ưu đãi vé đoàn để tạo đơn hàng đầu tiên."
        />
      )}

      {/* Orders List */}
      {!isLoading && !error && data && data.content.length > 0 && (
        <>
          <div className="space-y-4">
            {data.content.map((order) => {
              const statusMeta = ORDER_STATUS_META[order.status] ?? {
                label: order.status,
                badgeClass: 'bg-gray-100 text-gray-700',
              };
              const canPay = PAYABLE_STATUSES.includes(order.status);
              const canCancel = CANCELLABLE_STATUSES.includes(order.status);
              const canUpload = Boolean(order.group) && order.status === 'PENDING_REVIEW';
              const canViewQr = QR_READY_STATUSES.includes(order.status);

              return (
                <article
                  key={order.id}
                  className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden"
                >
                  {/* Card Header */}
                  <div className="px-5 py-4 bg-gray-50 border-b border-gray-200 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono text-sm font-bold text-zoo-green">
                        {order.code}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${statusMeta.badgeClass}`}
                      >
                        {statusMeta.label}
                      </span>
                      {order.group && (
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
                    {/* Thông tin đoàn (nếu là đơn đoàn) */}
                    {order.group && (
                      <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-3.5 text-xs text-amber-950 grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div>
                          <span className="text-amber-800">Đơn vị: </span>
                          <strong>{order.group.organization}</strong>
                        </div>
                        <div>
                          <span className="text-amber-800">Loại đoàn: </span>
                          <strong>
                            {GROUP_CATEGORY_META[order.group.category]?.label ??
                              order.group.category}
                          </strong>
                        </div>
                        <div>
                          <span className="text-amber-800">Quy mô: </span>
                          <strong>
                            {order.group.visitors} khách
                            {order.group.guides > 0 ? ` · ${order.group.guides} HDV` : ''}
                          </strong>
                        </div>
                      </div>
                    )}

                    {/* Chi tiết dòng vé */}
                    <div className="divide-y divide-gray-100 text-sm">
                      {order.items.map((item, idx) => (
                        <div
                          key={`${order.id}-${item.ticketCode}-${idx}`}
                          className="py-2 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-gray-900">
                              {item.ticketName}{' '}
                              <span className="text-gray-500 font-normal">× {item.quantity}</span>
                            </p>
                            <p className="text-xs text-gray-500">
                              {formatVnd(item.unitPrice)} / vé · {item.entries} lượt vào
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
                        {order.discount > 0 && (
                          <div className="flex items-center gap-3">
                            <span>Tạm tính: {formatVnd(order.subtotal)}</span>
                            <span className="text-green-700 font-semibold">
                              Chiết khấu: −{formatVnd(order.discount)}
                            </span>
                          </div>
                        )}
                        <div className="flex items-baseline gap-2">
                          <span className="text-sm font-semibold text-gray-800">Tổng đơn:</span>
                          <span className="text-lg font-extrabold text-zoo-green">
                            {formatVnd(order.total)}
                          </span>
                        </div>
                        {order.group && (
                          <p>
                            Đặt cọc: <strong>{formatVnd(order.group.deposit)}</strong> · Còn lại:{' '}
                            <strong>{formatVnd(order.group.balance)}</strong>
                          </p>
                        )}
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

                        {canUpload && (
                          <button
                            type="button"
                            onClick={() => openUploadModal(order)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-blue-300 bg-blue-50 text-blue-800 text-xs font-semibold hover:bg-blue-100"
                          >
                            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Bổ sung minh chứng</span>
                          </button>
                        )}

                        {canPay && (
                          <button
                            type="button"
                            onClick={() => void handlePay(order)}
                            disabled={payingOrderId === order.id}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-ticket-gold text-zoo-green-dark text-xs font-bold hover:bg-amber-400 disabled:opacity-60"
                          >
                            {payingOrderId === order.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            <span>{getPayActionLabel(order)}</span>
                          </button>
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

      {/* Modal Bổ sung tệp minh chứng */}
      {uploadTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="upload-proof-title"
          onClick={closeUploadModal}
        >
          <div
            className="bg-white rounded-2xl shadow-xl border border-gray-200 max-w-md w-full overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-zoo-green text-white flex items-center justify-between">
              <div>
                <h2 id="upload-proof-title" className="text-base font-bold">
                  Tải lên minh chứng vé đoàn
                </h2>
                <p className="text-xs font-mono text-ticket-gold">{uploadTarget.code}</p>
              </div>
              <button
                type="button"
                onClick={closeUploadModal}
                disabled={isUploading}
                aria-label="Đóng hộp thoại tải tệp"
                className="p-1 rounded-md text-gray-200 hover:bg-zoo-green-dark"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-sm">
              <p className="text-xs text-gray-600">
                Chọn công văn, giấy giới thiệu hoặc danh sách đoàn định dạng{' '}
                <strong>PDF, JPG, PNG</strong> (tối đa 5 MB).
              </p>

              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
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

              <div className="pt-2 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={closeUploadModal}
                  disabled={isUploading}
                  className="px-4 py-2 rounded-lg border border-gray-300 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                >
                  Hủy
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
            ? `Đơn hàng ${cancelTarget.code} sẽ chuyển sang trạng thái Đã hủy và không thể tiếp tục thanh toán.`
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
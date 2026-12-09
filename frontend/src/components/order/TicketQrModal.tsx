import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Loader2,
  Mail,
  QrCode,
  X,
} from 'lucide-react';
import { getApiError } from '../../api/client';
import { orderApi } from '../../api/orderApi';
import {
  getTicketStatusMeta,
  type OrderResponse,
  type TicketResponse,
} from '../../types/order';
import { formatDateTime } from '../../utils/format';

interface TicketQrModalProps {
  order: OrderResponse | null;
  onClose: () => void;
}

export function TicketQrModal({ order, onClose }: TicketQrModalProps) {
  const [ticket, setTicket] = useState<TicketResponse | null>(null);
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [isResending, setIsResending] = useState(false);
  const [resendFeedback, setResendFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!order) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [order, onClose]);

  useEffect(() => {
    if (!order) return;

    const controller = new AbortController();
    let objectUrl: string | null = null;

    const loadTicket = async () => {
      setIsLoading(true);
      setError(null);
      setResendFeedback(null);
      setTicket(null);
      setQrUrl(null);

      try {
        const pageRes = await orderApi.getMyTickets(
          { orderId: order.id, page: 0, size: 10 },
          controller.signal
        );
        if (controller.signal.aborted) return;

        const found = pageRes.content[0];
        if (!found) {
          setError(
            'Chưa tìm thấy vé điện tử cho đơn hàng này. Nếu bạn vừa thanh toán, hãy bấm Thử lại sau vài giây.'
          );
          return;
        }

        const qrBlob = await orderApi.getTicketQrBlob(found.id, 300, controller.signal);
        if (controller.signal.aborted) return;

        objectUrl = URL.createObjectURL(qrBlob);
        setTicket(found);
        setQrUrl(objectUrl);
      } catch (err) {
        if (controller.signal.aborted) return;
        const apiErr = getApiError(err);
        setError(
          apiErr?.message || 'Không thể tải vé điện tử QR lúc này. Vui lòng thử lại sau.'
        );
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    };

    void loadTicket();

    return () => {
      controller.abort();
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [order, reloadKey]);

  if (!order) return null;

  const handleResendEmail = async () => {
    if (!ticket) return;
    setIsResending(true);
    setResendFeedback(null);
    try {
      await orderApi.resendTicketEmail(ticket.id);
      setResendFeedback({
        type: 'success',
        text: 'Đã gửi lại email chứa mã QR vé điện tử tới địa chỉ liên hệ của đơn hàng.',
      });
    } catch (err) {
      const apiErr = getApiError(err);
      setResendFeedback({
        type: 'error',
        text:
          apiErr?.message ||
          'Chưa thể gửi lại email lúc này (giới hạn 1 lần mỗi 5 phút cho mỗi vé).',
      });
    } finally {
      setIsResending(false);
    }
  };

  const statusMeta = ticket ? getTicketStatusMeta(ticket.status) : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ticket-qr-title"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-xl border border-gray-200 max-w-md w-full overflow-hidden my-8"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 bg-zoo-green text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <QrCode className="h-5 w-5 text-ticket-gold shrink-0" aria-hidden="true" />
            <div>
              <h2 id="ticket-qr-title" className="text-base font-bold">
                Vé điện tử QR
              </h2>
              <p className="text-xs font-mono text-ticket-gold">{order.orderCode}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng vé điện tử"
            className="p-1 rounded-md text-gray-200 hover:bg-zoo-green-dark"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          {isLoading && (
            <div className="py-12 flex flex-col items-center justify-center text-gray-500 gap-2">
              <Loader2 className="h-7 w-7 animate-spin text-zoo-green" aria-hidden="true" />
              <p className="text-sm">Đang tải mã QR vé điện tử...</p>
            </div>
          )}

          {!isLoading && error && (
            <div
              role="alert"
              className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 space-y-3"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
                <p>{error}</p>
              </div>
              <button
                type="button"
                onClick={() => setReloadKey((k) => k + 1)}
                className="px-3.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
              >
                Thử lại
              </button>
            </div>
          )}

          {!isLoading && !error && ticket && statusMeta && (
            <>
              <div className="flex flex-col items-center gap-3">
                <span
                  className={`px-3 py-0.5 rounded-full text-xs font-semibold ${statusMeta.badgeClass}`}
                >
                  {statusMeta.label}
                </span>

                {qrUrl && (
                  <div className="p-3 rounded-2xl border-2 border-dashed border-zoo-green/40 bg-white">
                    <img
                      src={qrUrl}
                      alt={`Mã QR đơn hàng ${order.orderCode}`}
                      className="h-56 w-56 object-contain"
                    />
                  </div>
                )}

                <p className="text-xs text-gray-500 text-center">
                  Xuất trình mã QR này tại cổng kiểm soát từ ngày{' '}
                  <strong className="text-gray-800">{ticket.validFrom}</strong> (tối đa{' '}
                  {ticket.maxPeoplePerScan} người mỗi lần quét).
                </p>
              </div>

              <dl className="grid grid-cols-2 gap-3 p-4 rounded-xl bg-gray-50 border border-gray-200 text-xs">
                <div className="col-span-2">
                  <dt className="text-gray-500">Chủ vé</dt>
                  <dd className="mt-0.5 text-sm font-bold text-gray-900">{ticket.holderName}</dd>
                </div>
                <div>
                  <dt className="text-gray-500">Lượt vào còn lại</dt>
                  <dd className="mt-0.5 text-base font-extrabold text-zoo-green">
                    {ticket.remainingEntries} / {ticket.totalEntries}
                  </dd>
                </div>
                <div>
                  <dt className="text-gray-500">Đã sử dụng</dt>
                  <dd className="mt-0.5 text-base font-bold text-gray-800">
                    {ticket.usedEntries} lượt
                  </dd>
                </div>
                <div>
                  <dt className="text-gray-500">Hiệu lực từ</dt>
                  <dd className="mt-0.5 font-semibold text-gray-900">{ticket.validFrom}</dd>
                </div>
                <div>
                  <dt className="text-gray-500">Hạn sử dụng</dt>
                  <dd className="mt-0.5 font-semibold text-gray-900">
                    {formatDateTime(ticket.expiresAt)}
                  </dd>
                </div>
              </dl>

              {resendFeedback && (
                <div
                  role={resendFeedback.type === 'error' ? 'alert' : 'status'}
                  className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                    resendFeedback.type === 'success'
                      ? 'bg-green-50 border-green-200 text-green-800'
                      : 'bg-red-50 border-red-200 text-red-800'
                  }`}
                >
                  {resendFeedback.type === 'success' ? (
                    <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0 mt-0.5" aria-hidden="true" />
                  ) : (
                    <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
                  )}
                  <span>{resendFeedback.text}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                {ticket.status === 'ACTIVE' && (
                  <button
                    type="button"
                    onClick={() => void handleResendEmail()}
                    disabled={isResending}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-gray-300 text-gray-700 text-xs font-semibold hover:bg-gray-50 disabled:opacity-50"
                  >
                    {isResending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>Gửi lại email</span>
                  </button>
                )}

                {qrUrl && (
                  <a
                    href={qrUrl}
                    download={`ZooPass-${order.orderCode}.png`}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zoo-green text-zoo-green text-xs font-semibold hover:bg-green-50"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Tải ảnh QR</span>
                  </a>
                )}

                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg bg-zoo-green text-white text-xs font-semibold hover:bg-zoo-green-dark"
                >
                  Đóng
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
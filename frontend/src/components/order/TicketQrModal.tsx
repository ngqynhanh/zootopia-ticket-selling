import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  Loader2,
  QrCode,
  X,
} from 'lucide-react';
import { getApiError } from '../../api/client';
import { orderApi } from '../../api/orderApi';
import type { OrderResponse, TicketResponse } from '../../types/order';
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
  const [copied, setCopied] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  // Đóng modal khi bấm Escape
  useEffect(() => {
    if (!order) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [order, onClose]);

  // Tải thông tin vé + ảnh QR PNG (Blob có JWT)
  useEffect(() => {
    if (!order) return;

    const controller = new AbortController();
    let objectUrl: string | null = null;

    const loadTicket = async () => {
      setIsLoading(true);
      setError(null);
      setTicket(null);
      setQrUrl(null);

      try {
        const [ticketRes, qrBlob] = await Promise.all([
          orderApi.getOrderTicket(order.id, controller.signal),
          orderApi.getOrderTicketQrBlob(order.id, controller.signal),
        ]);

        if (controller.signal.aborted) return;

        objectUrl = URL.createObjectURL(qrBlob);
        setTicket(ticketRes);
        setQrUrl(objectUrl);
      } catch (err) {
        if (controller.signal.aborted) return;
        const apiErr = getApiError(err);
        setError(
          apiErr?.message ||
            'Không thể tải vé điện tử QR lúc này. Vui lòng thử lại sau.'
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

  const handleCopyToken = async () => {
    if (!ticket?.token) return;
    try {
      await navigator.clipboard.writeText(ticket.token);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Bỏ qua nếu trình duyệt chặn clipboard
    }
  };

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
              <p className="text-xs font-mono text-ticket-gold">{order.code}</p>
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

          {!isLoading && !error && ticket && (
            <>
              {/* Ảnh QR */}
              <div className="flex flex-col items-center gap-3">
                {qrUrl && (
                  <div className="p-3 rounded-2xl border-2 border-dashed border-zoo-green/40 bg-white">
                    <img
                      src={qrUrl}
                      alt={`Mã QR đơn hàng ${order.code}`}
                      className="h-56 w-56 object-contain"
                    />
                  </div>
                )}
                <p className="text-xs text-gray-500 text-center">
                  Xuất trình mã QR này tại cổng kiểm soát vào ngày{' '}
                  <strong className="text-gray-800">{order.visitDate}</strong>.
                </p>
              </div>

              {/* Thông tin lượt vào & hạn dùng */}
              <dl className="grid grid-cols-2 gap-3 p-4 rounded-xl bg-gray-50 border border-gray-200 text-xs">
                <div>
                  <dt className="text-gray-500">Lượt vào còn lại</dt>
                  <dd className="mt-0.5 text-base font-extrabold text-zoo-green">
                    {ticket.entriesRemaining} / {ticket.totalEntries}
                  </dd>
                </div>
                <div>
                  <dt className="text-gray-500">Hạn sử dụng</dt>
                  <dd className="mt-0.5 font-semibold text-gray-900">
                    {formatDateTime(ticket.expiresAt)}
                  </dd>
                </div>
                <div className="col-span-2 pt-2 border-t border-gray-200">
                  <dt className="text-gray-500 mb-1">Mã soát vé (Token)</dt>
                  <dd className="flex items-center justify-between gap-2">
                    <code className="text-[11px] font-mono bg-white px-2 py-1 rounded border border-gray-200 text-gray-800 break-all">
                      {ticket.token}
                    </code>
                    <button
                      type="button"
                      onClick={() => void handleCopyToken()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-gray-300 bg-white text-xs font-medium text-gray-700 hover:bg-gray-100 shrink-0"
                    >
                      {copied ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-green-600" aria-hidden="true" />
                          <span>Đã chép</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Chép</span>
                        </>
                      )}
                    </button>
                  </dd>
                </div>
              </dl>

              {/* Tải ảnh QR */}
              <div className="flex items-center justify-end gap-2.5 pt-1">
                {qrUrl && (
                  <a
                    href={qrUrl}
                    download={`ZooPass-${order.code}.png`}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-zoo-green text-zoo-green text-sm font-semibold hover:bg-green-50"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    <span>Tải ảnh QR</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg bg-zoo-green text-white text-sm font-semibold hover:bg-zoo-green-dark"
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
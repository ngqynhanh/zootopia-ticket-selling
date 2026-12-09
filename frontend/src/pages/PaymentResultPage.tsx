import { useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Loader2,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { getApiError } from '../api/client';
import { orderApi } from '../api/orderApi';
import { useAuth } from '../context/AuthContext';
import {
  getOrderStatusMeta,
  type OrderResponse,
  type PaymentResponse,
} from '../types/order';
import { formatDateTime, formatVnd } from '../utils/format';

export function PaymentResultPage() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const { isAuthenticated, isInitializing } = useAuth();

  const rawStatus = (searchParams.get('status') || '').toUpperCase();
  const rawOrderId = searchParams.get('orderId');
  const orderId = rawOrderId && /^\d+$/.test(rawOrderId) ? Number(rawOrderId) : null;

  const [order, setOrder] = useState<OrderResponse | null>(null);
  const [payments, setPayments] = useState<PaymentResponse[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [isRetryingPay, setIsRetryingPay] = useState(false);

  useEffect(() => {
    if (!isAuthenticated || !orderId) return;

    const controller = new AbortController();

    const verifyOrder = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const [orderRes, paymentsRes] = await Promise.allSettled([
          orderApi.getOrderById(orderId, controller.signal),
          orderApi.getOrderPayments(orderId, controller.signal),
        ]);

        if (controller.signal.aborted) return;

        if (orderRes.status === 'fulfilled') {
          setOrder(orderRes.value);
        } else {
          const apiErr = getApiError(orderRes.reason);
          setError(
            apiErr?.message || 'Không thể tải trạng thái thực tế của đơn hàng từ máy chủ.'
          );
        }

        if (paymentsRes.status === 'fulfilled') {
          setPayments(paymentsRes.value);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    };

    void verifyOrder();
    return () => controller.abort();
  }, [isAuthenticated, orderId, reloadKey]);

  const handleRetryVnPay = async () => {
    if (!order) return;
    setIsRetryingPay(true);
    setError(null);
    try {
      const link = await orderApi.createVnPayLink(order.id);
      window.location.href = link.paymentUrl;
    } catch (err) {
      const apiErr = getApiError(err);
      setError(apiErr?.message || 'Không thể tạo liên kết thanh toán mới.');
      setIsRetryingPay(false);
    }
  };

  if (isInitializing || isLoading) {
    return (
      <div className="max-w-lg mx-auto py-12">
        <section className="bg-white rounded-2xl border border-gray-200 shadow-sm p-8 text-center space-y-3">
          <Loader2 className="h-9 w-9 animate-spin text-zoo-green mx-auto" aria-hidden="true" />
          <h1 className="text-lg font-bold text-gray-900">Đang xác thực kết quả thanh toán...</h1>
          <p className="text-sm text-gray-600">
            Hệ thống đang đối chiếu giao dịch trực tiếp với máy chủ.
          </p>
        </section>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="max-w-lg mx-auto py-10">
        <section className="bg-white rounded-2xl border border-gray-200 shadow-sm p-8 text-center space-y-4">
          <AlertCircle className="h-10 w-10 text-amber-500 mx-auto" aria-hidden="true" />
          <h1 className="text-xl font-bold text-gray-900">Cần đăng nhập để xem kết quả</h1>
          <p className="text-sm text-gray-600">
            Vui lòng đăng nhập lại tài khoản đặt vé để hệ thống xác nhận trạng thái đơn hàng.
          </p>
          <Link
            to="/login"
            state={{ from: location }}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-zoo-green text-white text-sm font-semibold hover:bg-zoo-green-dark"
          >
            <span>Đăng nhập ngay</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </section>
      </div>
    );
  }

  if (!orderId) {
    return (
      <div className="max-w-lg mx-auto py-10">
        <section className="bg-white rounded-2xl border border-gray-200 shadow-sm p-8 text-center space-y-4">
          <XCircle className="h-11 w-11 text-red-500 mx-auto" aria-hidden="true" />
          <h1 className="text-xl font-bold text-gray-900">Liên kết thanh toán không hợp lệ</h1>
          <p className="text-sm text-gray-600">
            Không tìm thấy mã đơn hàng hợp lệ trong đường dẫn phản hồi.
          </p>
          <Link
            to="/orders"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-zoo-green text-white text-sm font-semibold hover:bg-zoo-green-dark"
          >
            <span>Kiểm tra Vé của tôi</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </section>
      </div>
    );
  }

  // Xác định kết quả thật dựa trên dữ liệu máy chủ (order & payments), không chỉ dựa vào URL
  const latestPayment = payments[0] ?? null;
  const serverConfirmedPaid = Boolean(
    order && (order.status === 'PAID' || order.status === 'CONFIRMED' || order.status === 'COMPLETED')
  );
  const isSuccess = serverConfirmedPaid || (rawStatus === 'SUCCESS' && latestPayment?.status === 'SUCCESS');
  const statusMeta = order ? getOrderStatusMeta(order.status) : null;
  // Phần còn lại của đơn đoàn đã cọc (CONFIRMED) được trả tiền mặt tại quầy, không thanh toán lại online
  const canPayAgain = Boolean(order && order.nextPayment > 0 && order.status !== 'CONFIRMED');

  return (
    <div className="max-w-xl mx-auto py-6">
      <section className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6 sm:p-8 space-y-6">
        <div className="text-center space-y-2.5">
          {isSuccess ? (
            <CheckCircle2 className="h-14 w-14 text-green-600 mx-auto" aria-hidden="true" />
          ) : (
            <XCircle className="h-14 w-14 text-red-500 mx-auto" aria-hidden="true" />
          )}

          <h1 className="text-2xl font-bold text-gray-900">
            {isSuccess
              ? 'Giao dịch đã được xác nhận!'
              : rawStatus === 'INVALID'
                ? 'Chữ ký giao dịch không hợp lệ'
                : 'Thanh toán chưa hoàn tất'}
          </h1>

          {order && statusMeta && (
            <div className="flex flex-wrap items-center justify-center gap-2">
              <span className="font-mono text-sm font-bold text-zoo-green">
                {order.orderCode}
              </span>
              <span
                className={`px-3 py-0.5 rounded-full text-xs font-semibold ${statusMeta.badgeClass}`}
              >
                {statusMeta.label}
              </span>
            </div>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 flex items-start justify-between gap-3"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => setReloadKey((k) => k + 1)}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 shrink-0"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Kiểm tra lại</span>
            </button>
          </div>
        )}

        {order && (
          <dl className="rounded-xl bg-gray-50 border border-gray-200 p-4 space-y-2.5 text-sm">
            <div className="flex justify-between">
              <dt className="text-gray-600">Ngày tham quan</dt>
              <dd className="font-semibold text-gray-900">{order.visitDate}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-gray-600">Tổng giá trị đơn</dt>
              <dd className="font-semibold text-gray-900">{formatVnd(order.totalAmount)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-gray-600">Đã thanh toán</dt>
              <dd className="font-bold text-green-700">{formatVnd(order.paidAmount)}</dd>
            </div>
            {order.nextPayment > 0 && (
              <div className="flex justify-between">
                <dt className="text-gray-600">
                  {order.status === 'CONFIRMED'
                    ? 'Còn lại (thanh toán tại quầy ngày tham quan)'
                    : 'Số tiền còn cần thanh toán'}
                </dt>
                <dd className="font-bold text-amber-800">{formatVnd(order.nextPayment)}</dd>
              </div>
            )}
            {latestPayment && (
              <>
                <div className="border-t border-gray-200 pt-2.5 flex justify-between text-xs">
                  <dt className="text-gray-500">Mã tham chiếu giao dịch</dt>
                  <dd className="font-mono font-semibold text-gray-800">
                    {latestPayment.transactionRef}
                  </dd>
                </div>
                {latestPayment.gatewayTxnNo && (
                  <div className="flex justify-between text-xs">
                    <dt className="text-gray-500">Mã giao dịch VNPay</dt>
                    <dd className="font-mono text-gray-800">{latestPayment.gatewayTxnNo}</dd>
                  </div>
                )}
                {latestPayment.paidAt && (
                  <div className="flex justify-between text-xs">
                    <dt className="text-gray-500">Thời gian ghi nhận</dt>
                    <dd className="text-gray-800">{formatDateTime(latestPayment.paidAt)}</dd>
                  </div>
                )}
              </>
            )}
          </dl>
        )}

        <div className="flex flex-col sm:flex-row gap-3">
          {!isSuccess && canPayAgain && (
            <button
              type="button"
              onClick={() => void handleRetryVnPay()}
              disabled={isRetryingPay}
              className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-zoo-green text-white text-sm font-semibold hover:bg-zoo-green-dark disabled:opacity-60"
            >
              {isRetryingPay ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
              )}
              <span>Thanh toán lại qua VNPay</span>
            </button>
          )}

          <Link
            to="/orders"
            className={`flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-sm font-semibold ${
              isSuccess
                ? 'bg-zoo-green text-white hover:bg-zoo-green-dark'
                : 'border border-zoo-green text-zoo-green hover:bg-green-50'
            }`}
          >
            <span>{isSuccess ? 'Mở Vé của tôi & lấy mã QR' : 'Về trang Vé của tôi'}</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </section>
    </div>
  );
}
import { useEffect, useState } from 'react';
import { AlertCircle, Banknote, CheckCircle2, Loader2, Search } from 'lucide-react';
import { getApiError } from '../../api/client';
import { orderApi } from '../../api/orderApi';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import type { PageResponse } from '../../types/api';
import { getOrderStatusMeta, type OrderResponse } from '../../types/order';
import { formatVnd } from '../../utils/format';

interface CashBalancePanelProps {
  /** Mã đơn của vé vừa tra ở cổng: tự điền và tra luôn. */
  orderCode?: string;
}

/**
 * Đơn đoàn chỉ đặt cọc online; phần còn lại đoàn trả tiền mặt tại quầy vào ngày tham quan.
 * Nhân viên tra mã đơn rồi bấm "Đã thu tiền mặt" để ghi nhận (đơn chuyển sang Đã thanh toán).
 */
export function CashBalancePanel({ orderCode }: CashBalancePanelProps) {
  const [codeInput, setCodeInput] = useState('');
  const [order, setOrder] = useState<OrderResponse | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [isCollecting, setIsCollecting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const showResult = (code: string, page: PageResponse<OrderResponse>) => {
    const found = page.content.find((o) => o.orderCode.toUpperCase() === code) ?? null;
    setOrder(found);
    setError(found ? null : `Không tìm thấy đơn ${code}.`);
    setSuccess(null);
  };

  const search = async (raw: string) => {
    const code = raw.trim().toUpperCase();
    if (!code) {
      setError('Vui lòng nhập mã đơn hàng.');
      return;
    }
    setIsSearching(true);
    setError(null);
    setSuccess(null);
    try {
      showResult(code, await orderApi.searchOrdersForStaff(code));
    } catch (err) {
      setOrder(null);
      setError(getApiError(err)?.message || 'Không thể tra cứu đơn hàng.');
    } finally {
      setIsSearching(false);
    }
  };

  // Vé vừa tra ở cổng đổi → điền mã đơn của nó vào ô tra cứu
  const [prevOrderCode, setPrevOrderCode] = useState(orderCode);
  if (orderCode !== prevOrderCode) {
    setPrevOrderCode(orderCode);
    if (orderCode) setCodeInput(orderCode);
  }

  useEffect(() => {
    if (!orderCode) return;
    const code = orderCode.toUpperCase();
    const controller = new AbortController();
    orderApi
      .searchOrdersForStaff(code, controller.signal)
      .then((page) => showResult(code, page))
      .catch(() => {
        // Bỏ qua: nhân viên vẫn tra tay được bằng nút "Tra đơn"
      });
    return () => controller.abort();
  }, [orderCode]);

  const handleCollect = async () => {
    if (!order) return;
    setIsCollecting(true);
    setError(null);
    try {
      const updated = await orderApi.collectCashBalance(order.id);
      setOrder(updated);
      setSuccess(`Đã ghi nhận thu ${formatVnd(order.nextPayment)} tiền mặt cho đơn ${order.orderCode}.`);
    } catch (err) {
      setError(getApiError(err)?.message || 'Không thể ghi nhận thanh toán.');
    } finally {
      setIsCollecting(false);
      setConfirmOpen(false);
    }
  };

  const canCollect = order?.status === 'CONFIRMED' && order.nextPayment > 0;
  const statusMeta = order ? getOrderStatusMeta(order.status) : null;

  return (
    <section className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5 space-y-4">
      <div className="flex items-center gap-2">
        <Banknote className="h-5 w-5 text-zoo-green" aria-hidden="true" />
        <h2 className="text-base font-bold text-gray-900">Thu tiền còn lại của đơn đoàn</h2>
      </div>
      <p className="text-xs text-gray-500">
        Đoàn đã đặt cọc online, phần còn lại trả tiền mặt tại quầy. Tra mã đơn (tự điền khi tra vé ở trên).
      </p>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void search(codeInput);
        }}
        className="flex gap-2"
      >
        <input
          value={codeInput}
          onChange={(e) => setCodeInput(e.target.value)}
          placeholder="Mã đơn, ví dụ ZP2612001"
          aria-label="Mã đơn hàng"
          className="flex-1 min-w-0 rounded-lg border border-gray-300 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-zoo-green/40"
        />
        <button
          type="submit"
          disabled={isSearching}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-gray-300 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-60"
        >
          {isSearching ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Search className="h-4 w-4" aria-hidden="true" />
          )}
          <span>Tra đơn</span>
        </button>
      </form>

      {error && (
        <p role="alert" className="flex items-start gap-2 text-sm text-red-700 bg-red-50 rounded-lg px-3 py-2">
          <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}
      {success && (
        <p className="flex items-start gap-2 text-sm text-green-800 bg-green-50 rounded-lg px-3 py-2">
          <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
          <span>{success}</span>
        </p>
      )}

      {order && statusMeta && (
        <div className="rounded-xl border border-gray-200 p-4 space-y-2 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono font-bold text-gray-900">{order.orderCode}</span>
            <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${statusMeta.badgeClass}`}>
              {statusMeta.label}
            </span>
          </div>
          {order.group && (
            <p className="text-gray-700">
              {order.group.organizationName} · {order.group.totalVisitors} khách
            </p>
          )}
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1">
            <dt className="text-gray-500">Tổng đơn</dt>
            <dd className="text-right font-semibold">{formatVnd(order.totalAmount)}</dd>
            <dt className="text-gray-500">Đã thanh toán</dt>
            <dd className="text-right font-semibold text-green-700">{formatVnd(order.paidAmount)}</dd>
            <dt className="text-gray-500">Còn phải thu</dt>
            <dd className="text-right font-bold text-amber-800">
              {order.nextPayment > 0 ? formatVnd(order.nextPayment) : '0 ₫'}
            </dd>
          </dl>

          {canCollect ? (
            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              disabled={isCollecting}
              className="w-full mt-2 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-zoo-green text-white text-sm font-semibold hover:bg-zoo-green-dark disabled:opacity-60"
            >
              <Banknote className="h-4 w-4" aria-hidden="true" />
              <span>Đã thu {formatVnd(order.nextPayment)} tiền mặt</span>
            </button>
          ) : (
            <p className="text-xs text-gray-500 pt-1">
              {order.type !== 'GROUP'
                ? 'Đơn vé lẻ được thanh toán online, không thu tại quầy.'
                : order.status === 'PAID' || order.status === 'COMPLETED'
                  ? 'Đơn đã thanh toán đủ.'
                  : 'Chỉ thu tại quầy khi đơn đoàn đã đặt cọc.'}
            </p>
          )}
        </div>
      )}

      <ConfirmDialog
        open={confirmOpen}
        title="Xác nhận đã thu tiền mặt"
        description={
          order
            ? `Ghi nhận đã nhận ${formatVnd(order.nextPayment)} tiền mặt cho đơn ${order.orderCode}. Thao tác này không hoàn tác được.`
            : ''
        }
        confirmLabel="Đã thu tiền"
        variant="primary"
        isLoading={isCollecting}
        onConfirm={() => void handleCollect()}
        onCancel={() => setConfirmOpen(false)}
      />
    </section>
  );
}

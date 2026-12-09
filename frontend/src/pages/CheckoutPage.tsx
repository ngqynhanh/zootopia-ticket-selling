import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useLocation } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Loader2,
  Minus,
  Plus,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import { z } from 'zod';
import { getApiError } from '../api/client';
import { orderApi } from '../api/orderApi';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { getOrderStatusMeta, type OrderResponse } from '../types/order';
import { formatDateTime, formatVnd, todayLocal } from '../utils/format';

const VN_PHONE_REGEX = /^(0|\+84)[35789]\d{8}$/;

function addDaysLocal(baseYmd: string, days: number): string {
  const [y, m, d] = baseYmd.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  const yyyy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

const checkoutSchema = z.object({
  visitDate: z
    .string()
    .min(1, 'Vui lòng chọn ngày tham quan.')
    .refine((val) => val >= todayLocal(), 'Ngày tham quan không được ở trong quá khứ.'),
  contactEmail: z
    .string()
    .trim()
    .refine(
      (val) => val === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val),
      'Email nhận vé không đúng định dạng.'
    ),
  contactPhone: z
    .string()
    .trim()
    .refine(
      (val) => val === '' || VN_PHONE_REGEX.test(val),
      'Số điện thoại Việt Nam gồm 10 số (bắt đầu bằng 03, 05, 07, 08, 09).'
    ),
  note: z.string().trim().max(500, 'Ghi chú tối đa 500 ký tự.'),
  policyAccepted: z.boolean().refine((val) => val === true, {
    message: 'Vui lòng đồng ý với chính sách mua vé.',
  }),
});

type CheckoutFormValues = z.infer<typeof checkoutSchema>;

export function CheckoutPage() {
  const [today] = useState(todayLocal);
  const [maxDate] = useState(() => addDaysLocal(todayLocal(), 30));
  const { user, isAuthenticated } = useAuth();
  const { items, subtotal, updateQuantity, removeItem, clearCart } = useCart();
  const location = useLocation();

  const [serverError, setServerError] = useState<string | null>(null);
  const [createdOrder, setCreatedOrder] = useState<OrderResponse | null>(null);
  const [payingMode, setPayingMode] = useState<'vnpay' | 'mock' | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<CheckoutFormValues>({
    resolver: zodResolver(checkoutSchema),
    mode: 'onTouched',
    defaultValues: {
      visitDate: today,
      contactEmail: user?.email ?? '',
      contactPhone: user?.phone ?? '',
      note: '',
      policyAccepted: false,
    },
  });

  const onSubmit = async (values: CheckoutFormValues) => {
    if (items.length === 0) return;
    setServerError(null);

    try {
      const order = await orderApi.createOrder({
        visitDate: values.visitDate,
        items: items.map((item) =>
          item.kind === 'COMBO'
            ? { comboId: item.id, quantity: item.quantity }
            : { ticketTypeId: item.id, quantity: item.quantity }
        ),
        contactEmail: values.contactEmail.trim() || undefined,
        contactPhone: values.contactPhone.trim() || undefined,
        note: values.note.trim() || undefined,
        policyAccepted: true,
      });
      setCreatedOrder(order);
      clearCart();
    } catch (err) {
      const apiErr = getApiError(err);
      setServerError(
        apiErr?.message ||
          'Không thể tạo đơn đặt vé lúc này. Vui lòng kiểm tra thông tin và thử lại.'
      );
    }
  };

  const handlePayVnPay = async () => {
    if (!createdOrder) return;
    setPayingMode('vnpay');
    setServerError(null);
    try {
      const link = await orderApi.createVnPayLink(createdOrder.id);
      window.location.href = link.paymentUrl;
    } catch (err) {
      const apiErr = getApiError(err);
      setServerError(
        apiErr?.message ||
          'Không thể khởi tạo cổng thanh toán VNPay lúc này. Bạn có thể thử thanh toán giả lập hoặc thử lại sau.'
      );
      setPayingMode(null);
    }
  };

  const handlePayMock = async () => {
    if (!createdOrder) return;
    setPayingMode('mock');
    setServerError(null);
    try {
      const paid = await orderApi.payOrderMock(createdOrder.id);
      setCreatedOrder(paid);
    } catch (err) {
      const apiErr = getApiError(err);
      setServerError(apiErr?.message || 'Thanh toán thất bại. Vui lòng thử lại sau.');
    } finally {
      setPayingMode(null);
    }
  };

  // Trạng thái đã tạo đơn thành công
  if (createdOrder) {
    const statusMeta = getOrderStatusMeta(createdOrder.status);
    const canPay = createdOrder.status === 'PENDING_PAYMENT' && createdOrder.nextPayment > 0;

    return (
      <div className="max-w-2xl mx-auto py-4">
        <section className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6 sm:p-8 space-y-6">
          <div className="text-center space-y-2">
            <CheckCircle2 className="h-12 w-12 text-green-600 mx-auto" aria-hidden="true" />
            <h1 className="text-2xl font-bold text-gray-900">
              {canPay ? 'Đã tạo đơn đặt vé!' : 'Thanh toán thành công!'}
            </h1>
            <p className="text-sm text-gray-600">
              Mã đơn hàng:{' '}
              <span className="font-mono font-bold text-zoo-green">{createdOrder.orderCode}</span>
            </p>
            <span
              className={`inline-flex px-3 py-1 rounded-full text-xs font-semibold ${statusMeta.badgeClass}`}
            >
              {statusMeta.label}
            </span>
          </div>

          {serverError && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 flex items-start gap-2"
            >
              <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{serverError}</span>
            </div>
          )}

          <div className="rounded-xl bg-gray-50 border border-gray-200 p-4 space-y-3 text-sm">
            <div className="flex justify-between">
              <span className="text-gray-600">Ngày tham quan</span>
              <span className="font-semibold text-gray-900">{createdOrder.visitDate}</span>
            </div>

            {canPay && createdOrder.paymentDeadline && (
              <div className="flex justify-between text-xs text-amber-800">
                <span>Hạn thanh toán</span>
                <span className="font-semibold">
                  {formatDateTime(createdOrder.paymentDeadline)}
                </span>
              </div>
            )}

            <div className="border-t border-gray-200 pt-3 space-y-2">
              {createdOrder.items.map((line) => (
                <div key={line.id} className="flex justify-between gap-2 text-xs">
                  <span className="text-gray-700">
                    {line.name} × <strong>{line.quantity}</strong>
                  </span>
                  <span className="font-semibold text-gray-900">{formatVnd(line.lineTotal)}</span>
                </div>
              ))}
            </div>

            {createdOrder.discountAmount > 0 && (
              <div className="flex justify-between text-xs text-green-700">
                <span>Chiết khấu</span>
                <span>− {formatVnd(createdOrder.discountAmount)}</span>
              </div>
            )}

            <div className="border-t border-gray-200 pt-3 flex justify-between items-center">
              <span className="font-bold text-gray-900">Tổng thanh toán</span>
              <span className="text-lg font-extrabold text-zoo-green">
                {formatVnd(createdOrder.totalAmount)}
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-3">
            {canPay && (
              <div className="flex flex-col sm:flex-row gap-3">
                <button
                  type="button"
                  onClick={() => void handlePayVnPay()}
                  disabled={payingMode !== null}
                  className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-zoo-green text-white text-sm font-semibold hover:bg-zoo-green-dark disabled:opacity-60"
                >
                  {payingMode === 'vnpay' ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Đang chuyển tới VNPay...</span>
                    </>
                  ) : (
                    <>
                      <ExternalLink className="h-4 w-4" aria-hidden="true" />
                      <span>Thanh toán VNPay ({formatVnd(createdOrder.nextPayment)})</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => void handlePayMock()}
                  disabled={payingMode !== null}
                  className="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-ticket-gold text-zoo-green-dark text-sm font-bold hover:bg-amber-400 disabled:opacity-60"
                >
                  {payingMode === 'mock' ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <CreditCard className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>Thanh toán nhanh (Test)</span>
                </button>
              </div>
            )}

            <Link
              to="/orders"
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-zoo-green text-zoo-green text-sm font-semibold hover:bg-green-50"
            >
              <span>Xem Vé của tôi</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </section>
      </div>
    );
  }

  // Giỏ hàng rỗng
  if (items.length === 0) {
    return (
      <div className="max-w-lg mx-auto py-10">
        <section className="bg-white rounded-2xl border border-gray-200 shadow-sm p-8 text-center space-y-4">
          <div className="h-14 w-14 rounded-full bg-gray-100 text-gray-400 flex items-center justify-center mx-auto">
            <ShoppingCart className="h-7 w-7" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-bold text-gray-900">Giỏ vé của bạn đang trống</h1>
          <p className="text-sm text-gray-600">
            Chọn vé cổng hoặc combo trải nghiệm để tiến hành đặt online.
          </p>
          <div className="flex flex-col sm:flex-row justify-center gap-3 pt-2">
            <Link
              to="/tickets"
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-zoo-green text-white text-sm font-semibold hover:bg-zoo-green-dark"
            >
              <span>Xem Bảng giá vé</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              to="/combos"
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-gray-300 text-gray-700 text-sm font-semibold hover:bg-gray-50"
            >
              <span>Xem Combo</span>
            </Link>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Giỏ vé &amp; Thanh toán</h1>
        <p className="text-sm text-gray-600 mt-1">
          Kiểm tra số lượng vé/combo, chọn ngày tham quan và hoàn tất đơn hàng.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Danh sách vé/combo trong giỏ */}
        <section className="lg:col-span-2 bg-white rounded-2xl border border-gray-200 shadow-sm divide-y divide-gray-100">
          {items.map((item) => (
            <div
              key={`${item.kind}-${item.id}`}
              className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                      item.kind === 'COMBO'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-green-100 text-zoo-green'
                    }`}
                  >
                    {item.kind === 'COMBO' ? 'Combo' : 'Vé'}
                  </span>
                  <span className="text-xs font-mono text-gray-400">{item.code}</span>
                </div>
                <h2 className="mt-1 text-base font-bold text-gray-900">{item.name}</h2>
                <p className="text-sm font-semibold text-zoo-green mt-0.5">
                  {formatVnd(item.price)} / suất
                  {item.minQuantity > 1 && (
                    <span className="ml-2 text-xs font-normal text-gray-500">
                      (Tối thiểu {item.minQuantity})
                    </span>
                  )}
                </p>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-4">
                <div className="inline-flex items-center rounded-lg border border-gray-300 bg-white">
                  <button
                    type="button"
                    onClick={() => updateQuantity(item.kind, item.id, item.quantity - 1)}
                    disabled={item.quantity <= (item.minQuantity || 1)}
                    aria-label={`Giảm số lượng ${item.name}`}
                    className="p-2 text-gray-600 hover:bg-gray-100 disabled:opacity-40"
                  >
                    <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <span className="w-10 text-center text-sm font-bold text-gray-900">
                    {item.quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => updateQuantity(item.kind, item.id, item.quantity + 1)}
                    disabled={Boolean(item.maxQuantity && item.quantity >= item.maxQuantity)}
                    aria-label={`Tăng số lượng ${item.name}`}
                    className="p-2 text-gray-600 hover:bg-gray-100 disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>

                <div className="text-right min-w-[96px]">
                  <p className="text-sm font-extrabold text-gray-900">
                    {formatVnd(item.price * item.quantity)}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => removeItem(item.kind, item.id)}
                  aria-label={`Xóa ${item.name} khỏi giỏ`}
                  className="p-2 rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          ))}

          <div className="p-4 bg-gray-50 flex items-center justify-between rounded-b-2xl text-xs">
            <div className="flex items-center gap-4">
              <Link to="/tickets" className="font-semibold text-zoo-green hover:underline">
                ← Thêm vé
              </Link>
              <Link to="/combos" className="font-semibold text-zoo-green hover:underline">
                + Thêm combo
              </Link>
            </div>
            <button
              type="button"
              onClick={clearCart}
              className="font-semibold text-red-600 hover:underline"
            >
              Xóa toàn bộ giỏ vé
            </button>
          </div>
        </section>

        {/* Form chốt đơn */}
        <section className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5 space-y-5">
          <h2 className="text-lg font-bold text-gray-900">Thông tin đặt vé</h2>

          {serverError && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2"
            >
              <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{serverError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
            <div>
              <label
                htmlFor="checkout-visit-date"
                className="flex items-center gap-1.5 text-sm font-medium text-gray-700 mb-1.5"
              >
                <Calendar className="h-4 w-4 text-zoo-green" aria-hidden="true" />
                <span>
                  Ngày tham quan <span className="text-red-500">*</span>
                </span>
              </label>
              <input
                id="checkout-visit-date"
                type="date"
                min={today}
                max={maxDate}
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

            <div>
              <label
                htmlFor="checkout-email"
                className="block text-sm font-medium text-gray-700 mb-1"
              >
                Email nhận vé QR <span className="text-xs text-gray-400">(tùy chọn)</span>
              </label>
              <input
                id="checkout-email"
                type="email"
                placeholder={user?.email || 'Mặc định dùng email tài khoản'}
                {...register('contactEmail')}
                className="w-full px-3.5 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
              />
              {errors.contactEmail && (
                <p className="mt-1 text-xs text-red-600">{errors.contactEmail.message}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="checkout-phone"
                className="block text-sm font-medium text-gray-700 mb-1"
              >
                Số điện thoại liên hệ <span className="text-xs text-gray-400">(tùy chọn)</span>
              </label>
              <input
                id="checkout-phone"
                type="tel"
                placeholder="0901234567"
                {...register('contactPhone')}
                className="w-full px-3.5 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
              />
              {errors.contactPhone && (
                <p className="mt-1 text-xs text-red-600">{errors.contactPhone.message}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="checkout-note"
                className="block text-sm font-medium text-gray-700 mb-1"
              >
                Ghi chú <span className="text-xs text-gray-400">(tùy chọn)</span>
              </label>
              <textarea
                id="checkout-note"
                rows={2}
                placeholder="Yêu cầu hỗ trợ thêm nếu có..."
                {...register('note')}
                className="w-full px-3.5 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
              />
              {errors.note && <p className="mt-1 text-xs text-red-600">{errors.note.message}</p>}
            </div>

            <div className="border-t border-gray-100 pt-4 space-y-2 text-sm">
              <div className="flex justify-between text-gray-600">
                <span>Tạm tính</span>
                <span>{formatVnd(subtotal)}</span>
              </div>
              <div className="flex justify-between items-center pt-2 border-t border-gray-100">
                <span className="font-bold text-gray-900">Tổng dự kiến</span>
                <span className="text-xl font-extrabold text-zoo-green">
                  {formatVnd(subtotal)}
                </span>
              </div>
            </div>

            <div>
              <label className="flex items-start gap-2.5 text-xs text-gray-600 cursor-pointer">
                <input
                  type="checkbox"
                  {...register('policyAccepted')}
                  className="mt-0.5 rounded border-gray-300 text-zoo-green focus:ring-zoo-green"
                />
                <span>
                  Tôi đồng ý với chính sách mua vé, quy định chiều cao và điều khoản sử dụng vé điện
                  tử của Thảo Cầm Viên.
                </span>
              </label>
              {errors.policyAccepted && (
                <p className="mt-1 text-xs text-red-600">{errors.policyAccepted.message}</p>
              )}
            </div>

            {isAuthenticated && user?.role !== 'CUSTOMER' ? (
              <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-200 text-xs text-gray-700">
                Tài khoản nhân viên / quản lý không đặt vé. Vui lòng dùng tài khoản khách hàng.
              </div>
            ) : isAuthenticated ? (
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-zoo-green text-white text-sm font-semibold hover:bg-zoo-green-dark disabled:opacity-60"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Đang tạo đơn hàng...</span>
                  </>
                ) : (
                  <span>Xác nhận đặt vé</span>
                )}
              </button>
            ) : (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-2.5 text-xs text-amber-900">
                <p>
                  Vui lòng đăng nhập để tạo đơn và nhận mã vé điện tử QR. Giỏ vé của bạn sẽ được giữ
                  nguyên.
                </p>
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
          </form>
        </section>
      </div>
    </div>
  );
}
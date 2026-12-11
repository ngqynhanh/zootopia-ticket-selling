import { useEffect, useRef, useState } from 'react';
import Chart from 'chart.js/auto';
import {
  AlertCircle,
  BarChart3,
  Calendar,
  CreditCard,
  Download,
  Loader2,
  Receipt,
  RefreshCw,
  ShoppingBag,
  TrendingUp,
} from 'lucide-react';
import { getApiError } from '../../api/client';
import { reportApi } from '../../api/reportApi';
import { EmptyState } from '../../components/ui/EmptyState';
import {
  ORDER_TYPE_LABELS,
  PAYMENT_PURPOSE_LABELS,
  type ProductSalesItem,
  type RevenueBucket,
  type RevenueGranularity,
  type RevenuePoint,
  type RevenueReportResponse,
} from '../../types/report';
import { formatVnd, todayLocal } from '../../utils/format';

function shiftDaysLocal(baseYmd: string, deltaDays: number): string {
  const [y, m, d] = baseYmd.split('-').map(Number);
  const dt = new Date(y, m - 1, d + deltaDays);
  const yyyy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function firstDayOfMonthLocal(baseYmd: string): string {
  return `${baseYmd.slice(0, 7)}-01`;
}

function firstDayOfYearLocal(baseYmd: string): string {
  return `${baseYmd.slice(0, 4)}-01-01`;
}

function formatCompactVnd(value: number): string {
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(1)} tỷ`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)} tr`;
  if (value >= 1_000) return `${Math.round(value / 1_000)}k`;
  return String(value);
}

function RevenueSeriesChart({ series }: { series: RevenuePoint[] }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const chart = new Chart(canvas, {
      type: 'bar',
      data: {
        labels: series.map((p) => p.period),
        datasets: [
          {
            label: 'Doanh thu (VNĐ)',
            data: series.map((p) => p.revenue),
            backgroundColor: 'rgba(27, 94, 32, 0.82)',
            hoverBackgroundColor: '#1b5e20',
            borderRadius: 6,
            maxBarThickness: 38,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (ctx) => {
                const point = series[ctx.dataIndex];
                const rev = Number(ctx.parsed.y ?? 0);
                if (!point) return formatVnd(rev);
                return [
                  `Doanh thu: ${formatVnd(rev)}`,
                  `Đơn hàng: ${point.orders} · Giao dịch: ${point.payments}`,
                ];
              },
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { maxRotation: 45, autoSkip: true, maxTicksLimit: 12 },
          },
          y: {
            beginAtZero: true,
            ticks: {
              callback: (val) => formatCompactVnd(Number(val)),
            },
          },
        },
      },
    });

    return () => {
      chart.destroy();
    };
  }, [series]);

  return (
    <div className="relative h-72 w-full">
      <canvas ref={canvasRef} aria-label="Biểu đồ doanh thu theo thời gian" />
    </div>
  );
}

function BreakdownDoughnutChart({
  buckets,
  labelMap,
  colors,
}: {
  buckets: RevenueBucket[];
  labelMap: Record<string, string>;
  colors: string[];
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const nonZero = buckets.filter((b) => b.revenue > 0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || nonZero.length === 0) return;

    const chart = new Chart(canvas, {
      type: 'doughnut',
      data: {
        labels: nonZero.map((b) => labelMap[b.key] ?? b.key),
        datasets: [
          {
            data: nonZero.map((b) => b.revenue),
            backgroundColor: nonZero.map((_, idx) => colors[idx % colors.length]),
            borderWidth: 2,
            borderColor: '#ffffff',
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '64%',
        plugins: {
          legend: {
            position: 'bottom',
            labels: { boxWidth: 12, padding: 14, font: { size: 12 } },
          },
          tooltip: {
            callbacks: {
              label: (ctx) => {
                const bucket = nonZero[ctx.dataIndex];
                const val = Number(ctx.parsed ?? 0);
                return `${ctx.label}: ${formatVnd(val)} (${bucket?.payments ?? 0} GD)`;
              },
            },
          },
        },
      },
    });

    return () => {
      chart.destroy();
    };
  }, [nonZero, labelMap, colors]);

  if (nonZero.length === 0) {
    return (
      <div className="h-56 flex items-center justify-center text-xs text-gray-500 border border-dashed border-gray-200 rounded-xl">
        Chưa phát sinh doanh thu trong khoảng thời gian này.
      </div>
    );
  }

  return (
    <div className="relative h-56 w-full">
      <canvas ref={canvasRef} />
    </div>
  );
}

const ORDER_TYPE_COLORS = ['#1b5e20', '#f59e0b', '#0284c7', '#7c3aed'];
const PURPOSE_COLORS = ['#16a34a', '#2563eb', '#d97706', '#dc2626'];

export function AdminDashboardPage() {
  const [today] = useState(todayLocal);
  const [fromDate, setFromDate] = useState(() => shiftDaysLocal(todayLocal(), -29));
  const [toDate, setToDate] = useState(todayLocal);
  const [groupBy, setGroupBy] = useState<RevenueGranularity>('DAY');
  const [reloadKey, setReloadKey] = useState(0);

  const [report, setReport] = useState<RevenueReportResponse | null>(null);
  const [products, setProducts] = useState<ProductSalesItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const rangeInvalid = Boolean(fromDate && toDate && fromDate > toDate);

  useEffect(() => {
    if (rangeInvalid) return;
    const controller = new AbortController();

    const loadDashboard = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const [revRes, prodRes] = await Promise.all([
          reportApi.getRevenue({ from: fromDate, to: toDate, groupBy }, controller.signal),
          reportApi.getProductSales({ from: fromDate, to: toDate }, controller.signal),
        ]);
        if (!controller.signal.aborted) {
          setReport(revRes);
          setProducts(prodRes);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        const apiErr = getApiError(err);
        setError(
          apiErr?.message ||
            'Không thể tải dữ liệu báo cáo doanh thu. Vui lòng kiểm tra khoảng ngày (tối đa 366 ngày) hoặc kết nối máy chủ.'
        );
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    };

    void loadDashboard();
    return () => controller.abort();
  }, [fromDate, toDate, groupBy, rangeInvalid, reloadKey]);

  const applyPreset = (preset: '7d' | '30d' | 'month' | 'year') => {
    setToDate(today);
    if (preset === '7d') {
      setFromDate(shiftDaysLocal(today, -6));
      setGroupBy('DAY');
    } else if (preset === '30d') {
      setFromDate(shiftDaysLocal(today, -29));
      setGroupBy('DAY');
    } else if (preset === 'month') {
      setFromDate(firstDayOfMonthLocal(today));
      setGroupBy('DAY');
    } else {
      setFromDate(firstDayOfYearLocal(today));
      setGroupBy('MONTH');
    }
  };

  const handleExportCsv = async () => {
    if (rangeInvalid) return;
    setIsExporting(true);
    setExportError(null);
    try {
      const blob = await reportApi.exportRevenueCsvBlob({
        from: fromDate,
        to: toDate,
        groupBy,
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `zoopass-revenue-${fromDate}_${toDate}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      const apiErr = getApiError(err);
      setExportError(apiErr?.message || 'Xuất tệp CSV thất bại. Vui lòng thử lại.');
    } finally {
      setIsExporting(false);
    }
  };

  const summary = report?.summary;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Báo cáo &amp; Thống kê Doanh thu</h1>
          <p className="text-sm text-gray-600 mt-0.5">
            Tổng hợp doanh thu thực thu từ các giao dịch thành công và sản phẩm bán chạy theo khoảng
            thời gian (giờ Việt Nam).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            disabled={isLoading || rangeInvalid}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-gray-300 bg-white text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Làm mới</span>
          </button>

          <button
            type="button"
            onClick={() => void handleExportCsv()}
            disabled={isExporting || rangeInvalid}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-zoo-green text-white text-xs font-semibold hover:bg-zoo-green-dark disabled:opacity-50"
          >
            {isExporting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Xuất báo cáo CSV</span>
          </button>
        </div>
      </div>

      {/* Bộ lọc thời gian & nhóm kỳ */}
      <section className="bg-white rounded-2xl border border-gray-200 shadow-sm p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-gray-500 mr-1">Chọn nhanh:</span>
          {[
            { id: '7d' as const, label: '7 ngày qua' },
            { id: '30d' as const, label: '30 ngày qua' },
            { id: 'month' as const, label: 'Tháng này' },
            { id: 'year' as const, label: 'Từ đầu năm' },
          ].map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyPreset(preset.id)}
              className="px-3 py-1.5 rounded-lg border border-gray-200 bg-gray-50 hover:bg-green-50 hover:border-zoo-green hover:text-zoo-green text-xs font-medium text-gray-700 transition-colors"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div>
            <label
              htmlFor="rev-from"
              className="flex items-center gap-1 text-xs font-medium text-gray-700 mb-1"
            >
              <Calendar className="h-3.5 w-3.5 text-zoo-green" aria-hidden="true" />
              <span>Từ ngày</span>
            </label>
            <input
              id="rev-from"
              type="date"
              max={today}
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
            />
          </div>

          <div>
            <label
              htmlFor="rev-to"
              className="flex items-center gap-1 text-xs font-medium text-gray-700 mb-1"
            >
              <Calendar className="h-3.5 w-3.5 text-zoo-green" aria-hidden="true" />
              <span>Đến ngày</span>
            </label>
            <input
              id="rev-to"
              type="date"
              max={today}
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
            />
          </div>

          <div>
            <label htmlFor="rev-groupby" className="block text-xs font-medium text-gray-700 mb-1">
              Hiển thị biểu đồ theo
            </label>
            <select
              id="rev-groupby"
              value={groupBy}
              onChange={(e) => setGroupBy(e.target.value as RevenueGranularity)}
              className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
            >
              <option value="DAY">Theo ngày (DAY)</option>
              <option value="MONTH">Theo tháng (MONTH)</option>
            </select>
          </div>
        </div>

        {rangeInvalid && (
          <p role="alert" className="text-xs font-medium text-red-600">
            Ngày bắt đầu không được lớn hơn ngày kết thúc.
          </p>
        )}
      </section>

      {exportError && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 flex items-start gap-2"
        >
          <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{exportError}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
            <p>{error}</p>
          </div>
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="px-3.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 self-start sm:self-auto"
          >
            Thử lại
          </button>
        </div>
      )}

      {isLoading ? (
        <div className="bg-white rounded-2xl border border-gray-200 py-20 flex flex-col items-center justify-center text-gray-500">
          <Loader2 className="h-8 w-8 animate-spin text-zoo-green" aria-hidden="true" />
          <p className="mt-2.5 text-sm">Đang tổng hợp dữ liệu doanh thu...</p>
        </div>
      ) : (
        !error &&
        report &&
        summary && (
          <>
            {/* 4 Thẻ KPI Tổng quan */}
            <section
              aria-label="Chỉ số doanh thu tổng quan"
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
            >
              <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm">
                <div className="flex items-center justify-between text-xs font-semibold text-gray-500">
                  <span>Tổng doanh thu thực thu</span>
                  <TrendingUp className="h-4 w-4 text-zoo-green" aria-hidden="true" />
                </div>
                <p className="mt-2 text-2xl font-extrabold text-zoo-green">
                  {formatVnd(summary.totalRevenue)}
                </p>
              </div>

              <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm">
                <div className="flex items-center justify-between text-xs font-semibold text-gray-500">
                  <span>Số đơn có giao dịch</span>
                  <Receipt className="h-4 w-4 text-blue-600" aria-hidden="true" />
                </div>
                <p className="mt-2 text-2xl font-extrabold text-gray-900">
                  {summary.orders.toLocaleString('vi-VN')}
                </p>
              </div>

              <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm">
                <div className="flex items-center justify-between text-xs font-semibold text-gray-500">
                  <span>Giao dịch thành công</span>
                  <CreditCard className="h-4 w-4 text-amber-600" aria-hidden="true" />
                </div>
                <p className="mt-2 text-2xl font-extrabold text-gray-900">
                  {summary.payments.toLocaleString('vi-VN')}
                </p>
              </div>

              <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm">
                <div className="flex items-center justify-between text-xs font-semibold text-gray-500">
                  <span>Trung bình / đơn</span>
                  <BarChart3 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                </div>
                <p className="mt-2 text-2xl font-extrabold text-gray-900">
                  {formatVnd(summary.averagePerOrder)}
                </p>
              </div>
            </section>

            {/* Biểu đồ cột doanh thu theo kỳ */}
            <section className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-gray-900">
                    Biểu đồ doanh thu theo {report.groupBy === 'MONTH' ? 'tháng' : 'ngày'}
                  </h2>
                  <p className="text-xs text-gray-500">
                    Khoảng thời gian: {fromDate} → {toDate} ({report.series.length} kỳ)
                  </p>
                </div>
              </div>

              {report.series.length > 0 ? (
                <RevenueSeriesChart series={report.series} />
              ) : (
                <EmptyState
                  icon={<BarChart3 className="h-6 w-6" aria-hidden="true" />}
                  title="Chưa có dữ liệu biểu đồ"
                  description="Chưa có giao dịch thành công trong khoảng thời gian đã chọn."
                />
              )}
            </section>

            {/* 2 Biểu đồ tròn: Loại đơn & Mục đích thanh toán */}
            <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5 sm:p-6 space-y-4">
                <h2 className="text-base font-bold text-gray-900">
                  Cơ cấu doanh thu theo loại đơn
                </h2>
                <BreakdownDoughnutChart
                  buckets={summary.byOrderType}
                  labelMap={ORDER_TYPE_LABELS}
                  colors={ORDER_TYPE_COLORS}
                />
                {summary.byOrderType.length > 0 && (
                  <div className="pt-2 border-t border-gray-100 space-y-1.5 text-xs">
                    {summary.byOrderType.map((b) => (
                      <div key={b.key} className="flex justify-between text-gray-700">
                        <span>
                          {ORDER_TYPE_LABELS[b.key] ?? b.key} ({b.payments} GD)
                        </span>
                        <span className="font-bold text-gray-900">{formatVnd(b.revenue)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5 sm:p-6 space-y-4">
                <h2 className="text-base font-bold text-gray-900">
                  Cơ cấu theo mục đích thanh toán
                </h2>
                <BreakdownDoughnutChart
                  buckets={summary.byPurpose}
                  labelMap={PAYMENT_PURPOSE_LABELS}
                  colors={PURPOSE_COLORS}
                />
                {summary.byPurpose.length > 0 && (
                  <div className="pt-2 border-t border-gray-100 space-y-1.5 text-xs">
                    {summary.byPurpose.map((b) => (
                      <div key={b.key} className="flex justify-between text-gray-700">
                        <span>
                          {PAYMENT_PURPOSE_LABELS[b.key] ?? b.key} ({b.payments} GD)
                        </span>
                        <span className="font-bold text-gray-900">{formatVnd(b.revenue)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* Bảng Top sản phẩm (Vé & Combo) bán chạy */}
            <section className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-gray-200 flex items-center gap-2">
                <ShoppingBag className="h-4 w-4 text-zoo-green" aria-hidden="true" />
                <div>
                  <h2 className="text-base font-bold text-gray-900">
                    Doanh số theo từng loại vé &amp; combo
                  </h2>
                  <p className="text-xs text-gray-500">
                    Tính trên các đơn đã thanh toán đủ (PAID / COMPLETED) theo ngày tham quan.
                  </p>
                </div>
              </div>

              {products.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    icon={<ShoppingBag className="h-6 w-6" aria-hidden="true" />}
                    title="Chưa có dữ liệu sản phẩm bán ra"
                    description="Chưa có đơn hàng hoàn tất thanh toán có ngày tham quan trong khoảng này."
                  />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-gray-200 text-sm">
                    <thead className="bg-gray-50 text-xs font-semibold uppercase tracking-wide text-gray-500">
                      <tr>
                        <th className="px-5 py-3 text-left">Loại</th>
                        <th className="px-5 py-3 text-left">Mã</th>
                        <th className="px-5 py-3 text-left">Tên vé / Combo</th>
                        <th className="px-5 py-3 text-right">Số lượng bán</th>
                        <th className="px-5 py-3 text-right">Doanh số</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {products.map((item) => (
                        <tr key={`${item.kind}-${item.code}`} className="hover:bg-gray-50/70">
                          <td className="px-5 py-3 whitespace-nowrap">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                                item.kind === 'COMBO'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-green-100 text-zoo-green'
                              }`}
                            >
                              {item.kind === 'COMBO' ? 'Combo' : 'Vé'}
                            </span>
                          </td>
                          <td className="px-5 py-3 font-mono text-xs text-gray-500 whitespace-nowrap">
                            {item.code}
                          </td>
                          <td className="px-5 py-3 font-medium text-gray-900">{item.name}</td>
                          <td className="px-5 py-3 text-right font-semibold text-gray-800 whitespace-nowrap">
                            {item.quantity.toLocaleString('vi-VN')}
                          </td>
                          <td className="px-5 py-3 text-right font-bold text-zoo-green whitespace-nowrap">
                            {formatVnd(item.sales)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )
      )}
    </div>
  );
}
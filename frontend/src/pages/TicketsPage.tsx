import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Clock,
  Filter,
  RotateCcw,
  Ruler,
  Search,
  Ticket,
  Users,
  Check,
  ShoppingCart,
} from 'lucide-react';
import { catalogApi } from '../api/catalogApi';
import { getApiError } from '../api/client';
import { EmptyState } from '../components/ui/EmptyState';
import { HighlightText } from '../components/ui/HighlightText';
import { Pagination } from '../components/ui/Pagination';
import { useCart } from '../context/CartContext';
import type { PageResponse } from '../types/api';
import {
  TICKET_CATEGORY_LABELS,
  type PublicSettings,
  type TicketCategory,
  type TicketType,
} from '../types/catalog';
import { formatVnd } from '../utils/format';

interface TicketFiltersState {
  q: string;
  category: TicketCategory | '';
  minPrice: string;
  maxPrice: string;
  heightCm: string;
  sort: string;
}

const INITIAL_FILTERS: TicketFiltersState = {
  q: '',
  category: '',
  minPrice: '',
  maxPrice: '',
  heightCm: '',
  sort: '',
};

const CATEGORIES: TicketCategory[] = ['GATE', 'TRAIN', 'TOUR', 'PASS', 'SERVICE'];

function formatHeightRule(min: number | null, max: number | null): string | null {
  if (min === null && max === null) return null;
  if (min !== null && max === null) return `Từ ${min} cm trở lên`;
  if (min === null && max !== null) return `Dưới ${max} cm`;
  return `Từ ${min} cm đến dưới ${max} cm`;
}

function parseOptionalNumber(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const num = Number(trimmed);
  return Number.isFinite(num) && num >= 0 ? num : undefined;
}

export function TicketsPage() {
  const [filters, setFilters] = useState<TicketFiltersState>(INITIAL_FILTERS);
  const [debouncedFilters, setDebouncedFilters] = useState<TicketFiltersState>(INITIAL_FILTERS);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(10);

  const [data, setData] = useState<PageResponse<TicketType> | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState<PublicSettings | null>(null);

  const { items: cartItems, addTicket, canBuy } = useCart();
  const [justAddedId, setJustAddedId] = useState<number | null>(null);

  const handleAddToCart = (ticket: TicketType) => {
    addTicket(ticket, ticket.minQuantity);
    setJustAddedId(ticket.id);
    window.setTimeout(() => {
      setJustAddedId((curr) => (curr === ticket.id ? null : curr));
    }, 1400);
  };

  // Tải thông tin giờ mở cửa / ngưỡng vé đoàn từ GET /settings/public
  useEffect(() => {
    let active = true;
    catalogApi
      .getPublicSettings()
      .then((res) => {
        if (active) setSettings(res);
      })
      .catch(() => {
        // Dùng giá trị mặc định hiển thị nếu endpoint chưa sẵn sàng
      });
    return () => {
      active = false;
    };
  }, []);

  // Debounce 350ms cho bộ lọc để không gửi API liên tục khi đang gõ
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedFilters(filters);
      setPage(0);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [filters]);

  const [reloadKey, setReloadKey] = useState(0);
  const reload = () => setReloadKey((k) => k + 1);

  useEffect(() => {
    const controller = new AbortController();

    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await catalogApi.getTicketTypes(
          {
            q: debouncedFilters.q,
            category: debouncedFilters.category,
            active: true,
            minPrice: parseOptionalNumber(debouncedFilters.minPrice),
            maxPrice: parseOptionalNumber(debouncedFilters.maxPrice),
            heightCm: parseOptionalNumber(debouncedFilters.heightCm),
            sort: debouncedFilters.sort || undefined,
            page,
            size,
          },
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
            'Không thể tải danh sách vé lúc này. Vui lòng kiểm tra kết nối máy chủ.'
        );
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    };

    void load();
    return () => controller.abort();
  }, [debouncedFilters, page, size, reloadKey]);

  const hasActiveFilters =
    filters.q !== '' ||
    filters.category !== '' ||
    filters.minPrice !== '' ||
    filters.maxPrice !== '' ||
    filters.heightCm !== '' ||
    filters.sort !== '';

  const resetFilters = () => {
    setFilters(INITIAL_FILTERS);
    setPage(0);
  };

  const openTime = settings?.opening_time || settings?.open_time || '07:00';
  const closeTime = settings?.closing_time || settings?.close_time || '18:30';
  const cutoffTime = settings?.ticket_sales_cutoff || settings?.sales_cutoff_time || '17:30';
  const minGroupSize = settings?.group_min_size || settings?.min_group_size || '10';

  return (
    <div className="space-y-6">
      {/* Header & Public Info Banner */}
      <section className="bg-zoo-green text-white rounded-2xl p-6 sm:p-8 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-ticket-gold">
              Bảng giá vé &amp; Dịch vụ tham quan
            </h1>
            <p className="mt-2 text-sm sm:text-base text-gray-100 max-w-2xl">
              Tra cứu giá vé cổng, xe lửa – xe điện, tour riêng và các dịch vụ thuyết minh viên.
              Nhập chiều cao để xem nhanh loại vé phù hợp cho bé và gia đình.
            </p>
          </div>
          <Link
            to="/group-booking"
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-ticket-gold text-zoo-green-dark text-sm font-bold hover:bg-amber-400 transition-colors shrink-0"
          >
            <Users className="h-4 w-4" aria-hidden="true" />
            <span>Đặt vé đoàn (≥ {minGroupSize} khách)</span>
          </Link>
        </div>

        <div className="mt-5 pt-4 border-t border-green-700/70 flex flex-wrap gap-x-6 gap-y-2 text-xs sm:text-sm text-gray-200">
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-4 w-4 text-ticket-gold" aria-hidden="true" />
            Giờ mở cửa: <strong className="text-white">{openTime} – {closeTime}</strong>
          </span>
          <span>
            Ngưng bán vé online trong ngày lúc: <strong className="text-white">{cutoffTime}</strong>
          </span>
        </div>
      </section>

      {/* Filter Panel */}
      <section
        className="bg-white rounded-2xl shadow-sm border border-gray-200 p-4 sm:p-5 space-y-4"
        aria-label="Bộ lọc bảng giá vé"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-gray-800">
            <Filter className="h-4 w-4 text-zoo-green" aria-hidden="true" />
            <span>Tìm kiếm &amp; Lọc loại vé</span>
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-zoo-green hover:underline"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Xóa bộ lọc</span>
            </button>
          )}
        </div>

        {/* Category Quick Tabs */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setFilters((prev) => ({ ...prev, category: '' }))}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors ${
              filters.category === ''
                ? 'bg-zoo-green text-white'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            Tất cả nhóm
          </button>
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setFilters((prev) => ({ ...prev, category: cat }))}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                filters.category === cat
                  ? 'bg-zoo-green text-white'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              {TICKET_CATEGORY_LABELS[cat]}
            </button>
          ))}
        </div>

        {/* Filter Inputs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {/* Từ khóa */}
          <div className="relative lg:col-span-2">
            <label htmlFor="ticket-q" className="sr-only">
              Tìm theo tên hoặc mã vé
            </label>
            <Search
              className="h-4 w-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              id="ticket-q"
              type="search"
              value={filters.q}
              onChange={(e) => setFilters((prev) => ({ ...prev, q: e.target.value }))}
              placeholder="Tìm tên hoặc mã vé (VD: Người lớn, VIP...)"
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
            />
          </div>

          {/* Chiều cao */}
          <div className="relative">
            <label htmlFor="ticket-height" className="sr-only">
              Chiều cao khách (cm)
            </label>
            <Ruler
              className="h-4 w-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              id="ticket-height"
              type="number"
              min={0}
              max={250}
              value={filters.heightCm}
              onChange={(e) => setFilters((prev) => ({ ...prev, heightCm: e.target.value }))}
              placeholder="Chiều cao (cm)"
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
            />
          </div>

          {/* Khoảng giá */}
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              min={0}
              step={10000}
              value={filters.minPrice}
              onChange={(e) => setFilters((prev) => ({ ...prev, minPrice: e.target.value }))}
              placeholder="Giá từ"
              aria-label="Giá tối thiểu (VND)"
              className="w-full px-2.5 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
            />
            <input
              type="number"
              min={0}
              step={10000}
              value={filters.maxPrice}
              onChange={(e) => setFilters((prev) => ({ ...prev, maxPrice: e.target.value }))}
              placeholder="Giá đến"
              aria-label="Giá tối đa (VND)"
              className="w-full px-2.5 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
            />
          </div>

          {/* Sắp xếp */}
          <div>
            <label htmlFor="ticket-sort" className="sr-only">
              Sắp xếp
            </label>
            <select
              id="ticket-sort"
              value={filters.sort}
              onChange={(e) => setFilters((prev) => ({ ...prev, sort: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
            >
              <option value="">Sắp xếp: Mặc định</option>
              <option value="price:asc">Giá: Thấp → Cao</option>
              <option value="price:desc">Giá: Cao → Thấp</option>
              <option value="name:asc">Tên: A → Z</option>
            </select>
          </div>
        </div>
      </section>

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

      {/* Loading Skeleton */}
      {isLoading && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4" aria-busy="true">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="bg-white rounded-2xl border border-gray-200 p-5 space-y-3 animate-pulse"
            >
              <div className="flex justify-between">
                <div className="h-5 w-24 rounded bg-gray-200" />
                <div className="h-5 w-16 rounded bg-gray-200" />
              </div>
              <div className="h-6 w-3/4 rounded bg-gray-200" />
              <div className="h-12 w-full rounded bg-gray-100" />
              <div className="h-8 w-1/2 rounded bg-gray-200" />
            </div>
          ))}
        </div>
      )}

      {/* Empty State */}
      {!isLoading && !error && data && data.content.length === 0 && (
        <EmptyState
          icon={<Ticket className="h-6 w-6" aria-hidden="true" />}
          title="Không tìm thấy loại vé phù hợp"
          description="Thử thay đổi khoảng giá, chiều cao hoặc xóa bộ lọc để xem toàn bộ bảng giá vé."
          actionLabel={hasActiveFilters ? 'Xóa toàn bộ bộ lọc' : undefined}
          onAction={hasActiveFilters ? resetFilters : undefined}
        />
      )}

      {/* Ticket Cards Grid */}
      {!isLoading && !error && data && data.content.length > 0 && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {data.content.map((ticket) => {
              const heightRule = formatHeightRule(ticket.minHeightCm, ticket.maxHeightCm);
              return (
                <article
                  key={ticket.id}
                  className="bg-white rounded-2xl border border-gray-200 shadow-sm hover:shadow-md transition-shadow p-5 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2.5">
                      <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-green-100 text-zoo-green">
                        {TICKET_CATEGORY_LABELS[ticket.category] ?? ticket.category}
                      </span>
                      <span className="text-xs font-mono text-gray-400">
                        <HighlightText text={ticket.code} query={debouncedFilters.q} />
                      </span>
                    </div>

                    <h2 className="text-lg font-bold text-gray-900">
                      <HighlightText text={ticket.name} query={debouncedFilters.q} />
                    </h2>

                    {ticket.description && (
                      <p className="mt-2 text-sm text-gray-600 leading-relaxed line-clamp-3">
                        {ticket.description}
                      </p>
                    )}

                    <ul className="mt-4 space-y-1.5 text-xs text-gray-600">
                      {heightRule && (
                        <li className="flex items-center gap-1.5">
                          <Ruler className="h-3.5 w-3.5 text-zoo-green shrink-0" aria-hidden="true" />
                          <span>Chiều cao áp dụng: <strong>{heightRule}</strong></span>
                        </li>
                      )}
                      {ticket.minQuantity > 1 && (
                        <li>
                          • Đặt tối thiểu: <strong>{ticket.minQuantity} vé</strong>
                        </li>
                      )}
                      {ticket.entriesPerUnit > 1 && (
                        <li>
                          • Quy đổi: <strong>{ticket.entriesPerUnit} lượt vào cổng / đơn vị</strong>
                        </li>
                      )}
                      <li>
                        • Hiệu lực: <strong>{ticket.validityDays} ngày</strong> kể từ ngày xuất vé
                      </li>
                    </ul>
                  </div>

                  <div className="mt-5 pt-4 border-t border-gray-100 flex items-end justify-between gap-2">
                    <div>
                      <p className="text-[11px] uppercase tracking-wide text-gray-400 font-semibold">
                        Đơn giá
                      </p>
                      <p className="text-xl font-extrabold text-zoo-green">
                        {formatVnd(ticket.price)}
                      </p>
                    </div>
                    {canBuy && (() => {
                      const inCartQty = cartItems.find((i) => i.kind === 'TICKET' && i.id === ticket.id)?.quantity ?? 0
                      const isAdded = justAddedId === ticket.id;
                      return (
                        <button
                          type="button"
                          onClick={() => handleAddToCart(ticket)}
                          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                            isAdded
                              ? 'bg-green-100 text-green-800'
                              : 'bg-zoo-green text-white hover:bg-zoo-green-dark'
                          }`}
                        >
                          {isAdded ? (
                            <>
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Đã thêm</span>
                            </>
                          ) : (
                            <>
                              <ShoppingCart className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{inCartQty > 0 ? `Thêm (+${inCartQty})` : 'Thêm vào giỏ'}</span>
                            </>
                          )}
                        </button>
                      );
                    })()}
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
    </div>
  );
}
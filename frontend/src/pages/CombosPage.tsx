import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Clock,
  RotateCcw,
  Search,
  ShoppingCart,
  Sparkles,
  Users,
} from 'lucide-react';
import { catalogApi } from '../api/catalogApi';
import { getApiError } from '../api/client';
import { EmptyState } from '../components/ui/EmptyState';
import { HighlightText } from '../components/ui/HighlightText';
import { Pagination } from '../components/ui/Pagination';
import { useCart } from '../context/CartContext';
import { useDebounce } from '../hooks/useDebounce';
import type { PageResponse } from '../types/api';
import type { Combo } from '../types/catalog';
import { formatVnd } from '../utils/format';

interface ComboFiltersState {
  q: string;
  minPrice: string;
  maxPrice: string;
  maxDuration: string;
  groupSize: string;
  age: string;
  sort: string;
}

const INITIAL_FILTERS: ComboFiltersState = {
  q: '',
  minPrice: '',
  maxPrice: '',
  maxDuration: '',
  groupSize: '',
  age: '',
  sort: '',
};

function parseOptionalNumber(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : undefined;
}

function formatParticipantRange(min: number, max: number | null): string {
  if (max && max !== min) return `${min} – ${max} người`;
  if (max && max === min) return `${min} người`;
  return `Từ ${min} người`;
}

export function CombosPage() {
  const [filters, setFilters] = useState<ComboFiltersState>(INITIAL_FILTERS);
  const debouncedFilters = useDebounce(filters, 350);

  const [page, setPage] = useState(0);
  const [size, setSize] = useState(10);
  const [reloadKey, setReloadKey] = useState(0);
  const reload = () => setReloadKey((k) => k + 1);

  const [data, setData] = useState<PageResponse<Combo> | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const { items: cartItems, addCombo, canBuy } = useCart();
  const [justAddedId, setJustAddedId] = useState<number | null>(null);

  const updateFilter = <K extends keyof ComboFiltersState>(
    key: K,
    value: ComboFiltersState[K]
  ) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
    setPage(0);
  };

  const resetFilters = () => {
    setFilters(INITIAL_FILTERS);
    setPage(0);
  };

  const handleAddCombo = (combo: Combo) => {
    addCombo(combo, combo.minParticipants);
    setJustAddedId(combo.id);
    window.setTimeout(() => {
      setJustAddedId((curr) => (curr === combo.id ? null : curr));
    }, 1400);
  };

  useEffect(() => {
    const controller = new AbortController();

    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await catalogApi.getCombos(
          {
            q: debouncedFilters.q,
            active: true,
            minPrice: parseOptionalNumber(debouncedFilters.minPrice),
            maxPrice: parseOptionalNumber(debouncedFilters.maxPrice),
            maxDuration: parseOptionalNumber(debouncedFilters.maxDuration),
            groupSize: parseOptionalNumber(debouncedFilters.groupSize),
            age: parseOptionalNumber(debouncedFilters.age),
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
          apiErr?.message || 'Không thể tải danh sách combo trải nghiệm. Vui lòng thử lại sau.'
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

  const hasActiveFilter = Object.values(filters).some((v) => v !== '');

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <section className="bg-zoo-green text-white rounded-2xl p-6 sm:p-8 shadow-sm">
        <div className="flex items-center gap-2 text-ticket-gold text-xs font-bold uppercase tracking-wider mb-2">
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          <span>Trải nghiệm trọn gói</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold">Combo trải nghiệm &amp; Tour</h1>
        <p className="mt-2 text-sm sm:text-base text-gray-100 max-w-2xl">
          Khám phá các gói hoạt động tương tác cùng động vật, tham quan bằng xe điện và hướng dẫn
          viên chuyên nghiệp. Lọc nhanh theo thời lượng, số người và độ tuổi phù hợp.
        </p>
      </section>

      {/* Filters Panel */}
      <section
        aria-label="Bộ lọc tìm kiếm combo"
        className="bg-white rounded-2xl border border-gray-200 shadow-sm p-4 sm:p-5 space-y-4"
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5 relative">
            <label htmlFor="combo-q" className="sr-only">
              Tìm kiếm theo tên hoặc mã combo
            </label>
            <Search
              className="h-4 w-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="combo-q"
              type="text"
              value={filters.q}
              onChange={(e) => updateFilter('q', e.target.value)}
              placeholder="Tìm theo tên hoặc mã combo..."
              className="w-full pl-10 pr-3.5 py-2.5 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
            />
          </div>

          <div className="md:col-span-3">
            <label htmlFor="combo-sort" className="sr-only">
              Sắp xếp
            </label>
            <select
              id="combo-sort"
              value={filters.sort}
              onChange={(e) => updateFilter('sort', e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg border border-gray-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
            >
              <option value="">Sắp xếp mặc định</option>
              <option value="price:asc">Giá: Thấp đến cao</option>
              <option value="price:desc">Giá: Cao đến thấp</option>
              <option value="durationMinutes:asc">Thời lượng: Ngắn nhất</option>
              <option value="durationMinutes:desc">Thời lượng: Dài nhất</option>
              <option value="name:asc">Tên: A → Z</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <input
              type="number"
              min={15}
              value={filters.maxDuration}
              onChange={(e) => updateFilter('maxDuration', e.target.value)}
              placeholder="Tối đa (phút)"
              aria-label="Thời lượng tối đa (phút)"
              className="w-full px-3 py-2.5 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
            />
          </div>

          <div className="md:col-span-2">
            <input
              type="number"
              min={1}
              value={filters.groupSize}
              onChange={(e) => updateFilter('groupSize', e.target.value)}
              placeholder="Số người"
              aria-label="Số người tham gia"
              className="w-full px-3 py-2.5 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-gray-100">
          <input
            type="number"
            min={0}
            value={filters.minPrice}
            onChange={(e) => updateFilter('minPrice', e.target.value)}
            placeholder="Giá tối thiểu (₫)"
            aria-label="Giá tối thiểu"
            className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
          />
          <input
            type="number"
            min={0}
            value={filters.maxPrice}
            onChange={(e) => updateFilter('maxPrice', e.target.value)}
            placeholder="Giá tối đa (₫)"
            aria-label="Giá tối đa"
            className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
          />
          <input
            type="number"
            min={0}
            max={100}
            value={filters.age}
            onChange={(e) => updateFilter('age', e.target.value)}
            placeholder="Độ tuổi người tham gia"
            aria-label="Độ tuổi người tham gia"
            className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
          />
          {hasActiveFilter ? (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-gray-300 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Xóa bộ lọc</span>
            </button>
          ) : (
            <div className="hidden lg:block" />
          )}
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

      {/* Loading State */}
      {isLoading && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5" aria-busy="true">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="bg-white rounded-2xl border border-gray-200 overflow-hidden animate-pulse"
            >
              <div className="h-40 bg-gray-200" />
              <div className="p-5 space-y-3">
                <div className="h-5 w-3/4 bg-gray-200 rounded" />
                <div className="h-12 w-full bg-gray-100 rounded" />
                <div className="h-8 w-1/2 bg-gray-200 rounded" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Empty State */}
      {!isLoading && !error && data && data.content.length === 0 && (
        <EmptyState
          icon={<Sparkles className="h-6 w-6" aria-hidden="true" />}
          title="Không tìm thấy combo phù hợp"
          description="Thử mở rộng khoảng giá, thời lượng hoặc xóa bớt điều kiện lọc."
          actionLabel={hasActiveFilter ? 'Xóa toàn bộ bộ lọc' : undefined}
          onAction={hasActiveFilter ? resetFilters : undefined}
        />
      )}

      {/* Combos Grid */}
      {!isLoading && !error && data && data.content.length > 0 && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {data.content.map((combo) => {
              const inCartQty =
                cartItems.find((i) => i.kind === 'COMBO' && i.id === combo.id)?.quantity ?? 0;
              const isAdded = justAddedId === combo.id;

              return (
                <article
                  key={combo.id}
                  className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden flex flex-col justify-between hover:border-zoo-green/40 transition-colors"
                >
                  <div>
                    {combo.imageUrl ? (
                      <div className="h-44 w-full bg-gray-100 overflow-hidden">
                        <img
                          src={combo.imageUrl}
                          alt={combo.name}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      </div>
                    ) : (
                      <div className="h-32 w-full bg-gradient-to-r from-zoo-green to-zoo-green-dark flex items-center justify-center text-ticket-gold/80">
                        <Sparkles className="h-10 w-10" aria-hidden="true" />
                      </div>
                    )}

                    <div className="p-5 space-y-3">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono text-gray-400">
                          <HighlightText text={combo.code} query={debouncedFilters.q} />
                        </span>
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 font-semibold">
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          <span>{combo.durationMinutes} phút</span>
                        </span>
                      </div>

                      <h2 className="text-lg font-bold text-gray-900">
                        <HighlightText text={combo.name} query={debouncedFilters.q} />
                      </h2>

                      {combo.description && (
                        <p className="text-sm text-gray-600 line-clamp-3 leading-relaxed">
                          {combo.description}
                        </p>
                      )}

                      <div className="flex flex-wrap gap-2 pt-1 text-xs text-gray-600">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-gray-100">
                          <Users className="h-3.5 w-3.5 text-zoo-green" aria-hidden="true" />
                          <span>
                            {formatParticipantRange(combo.minParticipants, combo.maxParticipants)}
                          </span>
                        </span>
                        {combo.minAge !== null && combo.minAge > 0 && (
                          <span className="px-2.5 py-1 rounded-lg bg-gray-100">
                            Từ {combo.minAge} tuổi
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="px-5 py-4 border-t border-gray-100 bg-gray-50/50 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs text-gray-500">Giá mỗi suất</p>
                      <p className="text-lg font-extrabold text-zoo-green">
                        {formatVnd(combo.price)}
                      </p>
                    </div>

                    {canBuy && (
                      <button
                        type="button"
                        onClick={() => handleAddCombo(combo)}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors shrink-0 ${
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
                    )}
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
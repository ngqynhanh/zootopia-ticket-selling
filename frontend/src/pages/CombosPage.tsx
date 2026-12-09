import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Clock,
  Filter,
  RotateCcw,
  Search,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { catalogApi } from '../api/catalogApi';
import { getApiError } from '../api/client';
import { EmptyState } from '../components/ui/EmptyState';
import { HighlightText } from '../components/ui/HighlightText';
import { Pagination } from '../components/ui/Pagination';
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
  return Number.isFinite(num) && num >= 0 ? num : undefined;
}

function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} phút`;
  const hours = Math.floor(minutes / 60);
  const remain = minutes % 60;
  return remain === 0 ? `${hours} giờ` : `${hours} giờ ${remain} phút`;
}

function formatParticipants(min: number, max: number | null): string {
  if (max === null) return `Từ ${min} khách`;
  if (min === max) return `${min} khách`;
  return `${min} – ${max} khách`;
}

export function CombosPage() {
  const [filters, setFilters] = useState<ComboFiltersState>(INITIAL_FILTERS);
  const [debouncedFilters, setDebouncedFilters] = useState<ComboFiltersState>(INITIAL_FILTERS);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(10);

  const [data, setData] = useState<PageResponse<Combo> | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedCombo, setSelectedCombo] = useState<Combo | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedFilters(filters);
      setPage(0);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [filters]);

  // Đóng modal chi tiết khi bấm Escape
  useEffect(() => {
    if (!selectedCombo) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedCombo(null);
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [selectedCombo]);

  const [reloadKey, setReloadKey] = useState(0);
  const reload = () => setReloadKey((k) => k + 1);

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

  const hasActiveFilters = Object.values(filters).some((val) => val !== '');

  const resetFilters = () => {
    setFilters(INITIAL_FILTERS);
    setPage(0);
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <section className="bg-zoo-green text-white rounded-2xl p-6 sm:p-8 shadow-sm">
        <div className="flex items-center gap-2 text-ticket-gold text-xs font-bold uppercase tracking-wider mb-2">
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          <span>Trải nghiệm trọn gói</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
          Combo trải nghiệm tại sở thú
        </h1>
        <p className="mt-2 text-sm sm:text-base text-gray-100 max-w-2xl">
          Khám phá các gói tương tác động vật, tour xe điện VIP, hoạt động khoa học cho bé và
          hành trình tìm hiểu thiên nhiên có thuyết minh viên đồng hành.
        </p>
      </section>

      {/* Multi-Criteria Filter Panel (6 filters + sort) */}
      <section
        className="bg-white rounded-2xl shadow-sm border border-gray-200 p-4 sm:p-5 space-y-4"
        aria-label="Bộ lọc combo trải nghiệm"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-gray-800">
            <Filter className="h-4 w-4 text-zoo-green" aria-hidden="true" />
            <span>Tìm kiếm &amp; Lọc gói combo</span>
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

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Từ khóa */}
          <div className="relative sm:col-span-2">
            <Search
              className="h-4 w-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={filters.q}
              onChange={(e) => setFilters((prev) => ({ ...prev, q: e.target.value }))}
              placeholder="Tìm tên combo hoặc mã (VD: Tour đêm, VIP...)"
              aria-label="Tìm theo tên hoặc mã combo"
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
            />
          </div>

          {/* Giá từ - đến */}
          <input
            type="number"
            min={0}
            step={50000}
            value={filters.minPrice}
            onChange={(e) => setFilters((prev) => ({ ...prev, minPrice: e.target.value }))}
            placeholder="Giá từ (VND)"
            aria-label="Giá tối thiểu"
            className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
          />
          <input
            type="number"
            min={0}
            step={50000}
            value={filters.maxPrice}
            onChange={(e) => setFilters((prev) => ({ ...prev, maxPrice: e.target.value }))}
            placeholder="Giá đến (VND)"
            aria-label="Giá tối đa"
            className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
          />

          {/* Thời lượng tối đa */}
          <input
            type="number"
            min={15}
            step={15}
            value={filters.maxDuration}
            onChange={(e) => setFilters((prev) => ({ ...prev, maxDuration: e.target.value }))}
            placeholder="Thời lượng tối đa (phút)"
            aria-label="Thời lượng tối đa (phút)"
            className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
          />

          {/* Số người tham gia */}
          <input
            type="number"
            min={1}
            value={filters.groupSize}
            onChange={(e) => setFilters((prev) => ({ ...prev, groupSize: e.target.value }))}
            placeholder="Số khách trong nhóm"
            aria-label="Số người tham gia"
            className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
          />

          {/* Độ tuổi */}
          <input
            type="number"
            min={0}
            max={100}
            value={filters.age}
            onChange={(e) => setFilters((prev) => ({ ...prev, age: e.target.value }))}
            placeholder="Tuổi khách tham gia"
            aria-label="Tuổi khách tham gia"
            className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
          />

          {/* Sắp xếp */}
          <select
            value={filters.sort}
            onChange={(e) => setFilters((prev) => ({ ...prev, sort: e.target.value }))}
            aria-label="Sắp xếp combo"
            className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
          >
            <option value="">Sắp xếp: Mặc định</option>
            <option value="price:asc">Giá: Thấp → Cao</option>
            <option value="price:desc">Giá: Cao → Thấp</option>
            <option value="name:asc">Tên: A → Z</option>
          </select>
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
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5" aria-busy="true">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="bg-white rounded-2xl border border-gray-200 overflow-hidden animate-pulse"
            >
              <div className="h-36 bg-gray-200" />
              <div className="p-5 space-y-3">
                <div className="h-5 w-3/4 rounded bg-gray-200" />
                <div className="h-12 w-full rounded bg-gray-100" />
                <div className="h-8 w-1/2 rounded bg-gray-200" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Empty State */}
      {!isLoading && !error && data && data.content.length === 0 && (
        <EmptyState
          icon={<Sparkles className="h-6 w-6" aria-hidden="true" />}
          title="Không tìm thấy combo trải nghiệm nào"
          description="Thử nới rộng thời lượng, số khách hoặc xóa bộ lọc để xem tất cả các gói combo."
          actionLabel={hasActiveFilters ? 'Xóa toàn bộ bộ lọc' : undefined}
          onAction={hasActiveFilters ? resetFilters : undefined}
        />
      )}

      {/* Combos Grid */}
      {!isLoading && !error && data && data.content.length > 0 && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {data.content.map((combo) => (
              <article
                key={combo.id}
                className="bg-white rounded-2xl border border-gray-200 shadow-sm hover:shadow-md transition-shadow overflow-hidden flex flex-col"
              >
                {/* Cover Image or Brand Gradient */}
                {combo.imageUrl ? (
                  <img
                    src={combo.imageUrl}
                    alt={combo.name}
                    className="h-40 w-full object-cover"
                    loading="lazy"
                  />
                ) : (
                  <div className="h-36 bg-gradient-to-br from-zoo-green to-zoo-green-dark p-4 flex flex-col justify-between text-white">
                    <span className="text-[11px] font-mono text-ticket-gold/90">
                      <HighlightText text={combo.code} query={debouncedFilters.q} />
                    </span>
                    <Sparkles className="h-8 w-8 text-ticket-gold/80 self-end" aria-hidden="true" />
                  </div>
                )}

                <div className="p-5 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-lg font-bold text-gray-900">
                        <HighlightText text={combo.name} query={debouncedFilters.q} />
                      </h2>
                    </div>

                    {combo.description && (
                      <p className="mt-2 text-sm text-gray-600 leading-relaxed line-clamp-3">
                        {combo.description}
                      </p>
                    )}

                    <div className="mt-4 flex flex-wrap gap-2 text-xs text-gray-700">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-gray-100">
                        <Clock className="h-3.5 w-3.5 text-zoo-green" aria-hidden="true" />
                        {formatDuration(combo.durationMinutes)}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-gray-100">
                        <Users className="h-3.5 w-3.5 text-zoo-green" aria-hidden="true" />
                        {formatParticipants(combo.minParticipants, combo.maxParticipants)}
                      </span>
                      {combo.minAge !== null && combo.minAge > 0 && (
                        <span className="px-2.5 py-1 rounded-md bg-amber-50 text-amber-800 font-medium">
                          Từ {combo.minAge} tuổi
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-5 pt-4 border-t border-gray-100 flex items-center justify-between gap-2">
                    <div>
                      <p className="text-[11px] uppercase tracking-wide text-gray-400 font-semibold">
                        Giá gói
                      </p>
                      <p className="text-xl font-extrabold text-zoo-green">
                        {formatVnd(combo.price)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedCombo(combo)}
                      className="px-3.5 py-2 rounded-lg border border-zoo-green text-zoo-green text-xs font-semibold hover:bg-zoo-green hover:text-white transition-colors"
                    >
                      Xem chi tiết
                    </button>
                  </div>
                </div>
              </article>
            ))}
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

      {/* Combo Detail Modal */}
      {selectedCombo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="combo-detail-title"
          onClick={() => setSelectedCombo(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-xl border border-gray-200 max-w-lg w-full overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-zoo-green text-white px-6 py-4 flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-mono text-ticket-gold">{selectedCombo.code}</p>
                <h2 id="combo-detail-title" className="text-lg font-bold mt-0.5">
                  {selectedCombo.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCombo(null)}
                aria-label="Đóng chi tiết combo"
                className="p-1 rounded-md text-gray-200 hover:bg-zoo-green-dark"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-sm text-gray-700">
              <p className="leading-relaxed">
                {selectedCombo.description || 'Chưa có mô tả chi tiết cho gói combo này.'}
              </p>

              <dl className="grid grid-cols-2 gap-3 p-4 rounded-xl bg-gray-50 border border-gray-200 text-xs">
                <div>
                  <dt className="text-gray-500">Thời lượng</dt>
                  <dd className="font-semibold text-gray-900 mt-0.5">
                    {formatDuration(selectedCombo.durationMinutes)}
                  </dd>
                </div>
                <div>
                  <dt className="text-gray-500">Quy mô nhóm</dt>
                  <dd className="font-semibold text-gray-900 mt-0.5">
                    {formatParticipants(
                      selectedCombo.minParticipants,
                      selectedCombo.maxParticipants
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-gray-500">Độ tuổi khuyến nghị</dt>
                  <dd className="font-semibold text-gray-900 mt-0.5">
                    {selectedCombo.minAge && selectedCombo.minAge > 0
                      ? `Từ ${selectedCombo.minAge} tuổi trở lên`
                      : 'Phù hợp mọi lứa tuổi'}
                  </dd>
                </div>
                <div>
                  <dt className="text-gray-500">Giá gói</dt>
                  <dd className="font-extrabold text-zoo-green text-sm mt-0.5">
                    {formatVnd(selectedCombo.price)}
                  </dd>
                </div>
              </dl>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedCombo(null)}
                  className="px-4 py-2 rounded-lg bg-zoo-green text-white text-sm font-semibold hover:bg-zoo-green-dark"
                >
                  Đóng
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
import { useEffect, useState } from 'react';
import { ClipboardList, Eye, Loader2, RotateCcw, X } from 'lucide-react';
import { adminApi } from '../../api/adminApi';
import { getApiError } from '../../api/client';
import { EmptyState } from '../../components/ui/EmptyState';
import { Pagination } from '../../components/ui/Pagination';
import type { AuditLogItem } from '../../types/admin';
import type { PageResponse } from '../../types/api';
import { formatDateTime } from '../../utils/format';
import { todayLocal } from '../../utils/format';
interface FiltersState {
  actorId: string;
  action: string;
  entityType: string;
  entityId: string;
  from: string;
  to: string;
  sort: string;
}

const INITIAL_FILTERS: FiltersState = {
  actorId: '',
  action: '',
  entityType: '',
  entityId: '',
  from: '',
  to: '',
  sort: 'createdAt:desc',
};

function parsePositiveInt(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed || !/^\d+$/.test(trimmed)) return undefined;
  return Number(trimmed);
}

function toStartOfDayIso(dateStr: string): string | undefined {
  if (!dateStr) return undefined;
  const date = new Date(`${dateStr}T00:00:00`);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

function toNextDayIso(dateStr: string): string | undefined {
  if (!dateStr) return undefined;
  const date = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(date.getTime())) return undefined;
  date.setDate(date.getDate() + 1);
  return date.toISOString();
}

export function AdminAuditLogsPage() {
  const [today] = useState(todayLocal);
  const [filters, setFilters] = useState<FiltersState>(INITIAL_FILTERS);
  const [debouncedFilters, setDebouncedFilters] = useState<FiltersState>(INITIAL_FILTERS);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(20);

  const [data, setData] = useState<PageResponse<AuditLogItem> | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedLog, setSelectedLog] = useState<AuditLogItem | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedFilters(filters);
      setPage(0);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [filters]);

  useEffect(() => {
    if (!selectedLog) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedLog(null);
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [selectedLog]);

  const [reloadKey, setReloadKey] = useState(0);
  const reload = () => setReloadKey((k) => k + 1);

  useEffect(() => {
    const controller = new AbortController();

    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await adminApi.getAuditLogs(
          {
            actorId: parsePositiveInt(debouncedFilters.actorId),
            action: debouncedFilters.action,
            entityType: debouncedFilters.entityType,
            entityId: parsePositiveInt(debouncedFilters.entityId),
            from: toStartOfDayIso(debouncedFilters.from),
            to: toNextDayIso(debouncedFilters.to),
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
        setError(apiErr?.message || 'Không thể tải nhật ký hệ thống.');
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
    filters.actorId !== '' ||
    filters.action !== '' ||
    filters.entityType !== '' ||
    filters.entityId !== '' ||
    filters.from !== '' ||
    filters.to !== '' ||
    filters.sort !== 'createdAt:desc';

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Nhật ký hệ thống (Audit Logs)</h1>
        <p className="text-sm text-gray-600 mt-0.5">
          Tra cứu toàn bộ lịch sử thao tác quản trị và thay đổi dữ liệu (chỉ đọc).
        </p>
      </div>

      {/* Filter Bar (6 filters + sort) */}
      <section className="bg-white rounded-2xl border border-gray-200 shadow-sm p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <input
            type="text"
            value={filters.action}
            onChange={(e) => setFilters((prev) => ({ ...prev, action: e.target.value }))}
            placeholder="Hành động (VD: LOGIN, CREATE...)"
            aria-label="Lọc theo hành động"
            className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm uppercase placeholder:normal-case focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
          />

          <input
            type="text"
            value={filters.entityType}
            onChange={(e) => setFilters((prev) => ({ ...prev, entityType: e.target.value }))}
            placeholder="Loại đối tượng (VD: USER, COMBO...)"
            aria-label="Lọc theo loại đối tượng"
            className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm uppercase placeholder:normal-case focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
          />

          <input
            type="number"
            min={1}
            value={filters.actorId}
            onChange={(e) => setFilters((prev) => ({ ...prev, actorId: e.target.value }))}
            placeholder="Actor ID (người thực hiện)"
            aria-label="Lọc theo Actor ID"
            className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
          />

          <input
            type="number"
            min={1}
            value={filters.entityId}
            onChange={(e) => setFilters((prev) => ({ ...prev, entityId: e.target.value }))}
            placeholder="Entity ID (mã bản ghi)"
            aria-label="Lọc theo Entity ID"
            className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
          />

          <input
            type="date"
            max={today}
            value={filters.from}
            onChange={(e) => setFilters((prev) => ({ ...prev, from: e.target.value }))}
            title="Từ ngày"
            aria-label="Từ ngày"
            className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
          />

          <input
            type="date"
            max={today}
            value={filters.to}
            onChange={(e) => setFilters((prev) => ({ ...prev, to: e.target.value }))}
            title="Đến ngày"
            aria-label="Đến ngày"
            className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
          />

          <select
            value={filters.sort}
            onChange={(e) => setFilters((prev) => ({ ...prev, sort: e.target.value }))}
            aria-label="Sắp xếp nhật ký"
            className="w-full sm:col-span-2 px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
          >
            <option value="createdAt:desc">Thời gian: Mới nhất trước</option>
            <option value="createdAt:asc">Thời gian: Cũ nhất trước</option>
            <option value="action:asc">Hành động: A → Z</option>
            <option value="entityType:asc">Đối tượng: A → Z</option>
          </select>
        </div>

        {hasActiveFilters && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setFilters(INITIAL_FILTERS);
                setPage(0);
              }}
              className="inline-flex items-center gap-1 text-xs font-semibold text-zoo-green hover:underline"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Xóa bộ lọc</span>
            </button>
          </div>
        )}
      </section>

      {/* Error State */}
      {error && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 flex items-center justify-between gap-3"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={reload}
            className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
          >
            Thử lại
          </button>
        </div>
      )}

      {/* Table */}
      <section className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
        {isLoading ? (
          <div className="py-16 flex flex-col items-center justify-center text-gray-500">
            <Loader2 className="h-7 w-7 animate-spin text-zoo-green" aria-hidden="true" />
            <p className="mt-2 text-sm">Đang tải nhật ký hệ thống...</p>
          </div>
        ) : !data || data.content.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<ClipboardList className="h-6 w-6" aria-hidden="true" />}
              title="Không có bản ghi nhật ký nào"
              description="Thử nới rộng khoảng thời gian hoặc xóa bộ lọc để xem toàn bộ audit log."
              actionLabel={hasActiveFilters ? 'Xóa bộ lọc' : undefined}
              onAction={
                hasActiveFilters
                  ? () => {
                      setFilters(INITIAL_FILTERS);
                      setPage(0);
                    }
                  : undefined
              }
            />
          </div>
        ) : (
          <div className="p-4">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-gray-200 text-xs uppercase tracking-wide text-gray-500 bg-gray-50">
                    <th className="py-3 px-3 font-semibold">Thời gian</th>
                    <th className="py-3 px-3 font-semibold">Người thực hiện</th>
                    <th className="py-3 px-3 font-semibold">Hành động</th>
                    <th className="py-3 px-3 font-semibold">Đối tượng</th>
                    <th className="py-3 px-3 font-semibold">Địa chỉ IP</th>
                    <th className="py-3 px-3 font-semibold text-right">Chi tiết</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {data.content.map((log) => (
                    <tr key={log.id} className="hover:bg-gray-50/80 transition-colors">
                      <td className="py-3 px-3 text-xs text-gray-600 whitespace-nowrap">
                        {formatDateTime(log.createdAt)}
                      </td>
                      <td className="py-3 px-3">
                        <p className="text-xs font-medium text-gray-900">
                          {log.actorEmail || 'Hệ thống / Khách'}
                        </p>
                        {log.actorId !== null && (
                          <p className="text-[11px] font-mono text-gray-400">
                            Actor #{log.actorId}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded-md text-xs font-mono font-semibold bg-green-50 text-zoo-green border border-green-200">
                          {log.action}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-xs font-mono text-gray-700 whitespace-nowrap">
                        {log.entityType}
                        {log.entityId !== null ? ` #${log.entityId}` : ''}
                      </td>
                      <td className="py-3 px-3 text-xs font-mono text-gray-500 whitespace-nowrap">
                        {log.ipAddress || '—'}
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelectedLog(log)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-gray-300 text-xs font-medium text-gray-700 hover:bg-gray-100"
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Xem JSON</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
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
          </div>
        )}
      </section>

      {/* Audit Log Detail Modal */}
      {selectedLog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="audit-detail-title"
          onClick={() => setSelectedLog(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-xl border border-gray-200 max-w-3xl w-full my-8 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-zoo-green text-white flex items-center justify-between gap-3">
              <div>
                <h2 id="audit-detail-title" className="text-base font-bold">
                  Chi tiết Audit Log #{selectedLog.id} — {selectedLog.action}
                </h2>
                <p className="text-xs text-gray-200 mt-0.5">
                  {selectedLog.entityType}
                  {selectedLog.entityId !== null ? ` #${selectedLog.entityId}` : ''} ·{' '}
                  {formatDateTime(selectedLog.createdAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                aria-label="Đóng chi tiết nhật ký"
                className="p-1 rounded-md text-gray-200 hover:bg-zoo-green-dark"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs">
              <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-gray-50 border border-gray-200">
                <div>
                  <dt className="text-gray-500">Người thực hiện</dt>
                  <dd className="font-semibold text-gray-900 mt-0.5 break-all">
                    {selectedLog.actorEmail || 'Hệ thống'}
                    {selectedLog.actorId !== null ? ` (#${selectedLog.actorId})` : ''}
                  </dd>
                </div>
                <div>
                  <dt className="text-gray-500">IP Address</dt>
                  <dd className="font-mono text-gray-900 mt-0.5">
                    {selectedLog.ipAddress || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-gray-500">Request ID</dt>
                  <dd className="font-mono text-gray-900 mt-0.5 break-all">
                    {selectedLog.requestId || '—'}
                  </dd>
                </div>
              </dl>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <h3 className="font-bold text-gray-700 mb-1.5">Giá trị trước (oldValue)</h3>
                  <pre className="p-3 rounded-xl bg-gray-900 text-gray-100 text-[11px] overflow-x-auto max-h-64">
                    {selectedLog.oldValue
                      ? JSON.stringify(selectedLog.oldValue, null, 2)
                      : 'null'}
                  </pre>
                </div>
                <div>
                  <h3 className="font-bold text-gray-700 mb-1.5">Giá trị sau (newValue)</h3>
                  <pre className="p-3 rounded-xl bg-gray-900 text-green-300 text-[11px] overflow-x-auto max-h-64">
                    {selectedLog.newValue
                      ? JSON.stringify(selectedLog.newValue, null, 2)
                      : 'null'}
                  </pre>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedLog(null)}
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
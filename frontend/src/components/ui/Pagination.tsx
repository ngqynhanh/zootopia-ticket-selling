import { ChevronLeft, ChevronRight } from 'lucide-react';

interface PaginationProps {
  page: number; // zero-based từ Backend
  size: number;
  totalElements: number;
  totalPages: number;
  from: number;
  to: number;
  onPageChange: (nextPage: number) => void;
  onSizeChange?: (nextSize: number) => void;
  pageSizeOptions?: number[];
}

const DEFAULT_SIZES = [10, 20, 50, 100];

function buildPageNumbers(current: number, total: number): Array<number | 'ellipsis'> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i);
  }
  const pages: Array<number | 'ellipsis'> = [0];
  const start = Math.max(1, current - 1);
  const end = Math.min(total - 2, current + 1);

  if (start > 1) pages.push('ellipsis');
  for (let i = start; i <= end; i += 1) {
    pages.push(i);
  }
  if (end < total - 2) pages.push('ellipsis');
  pages.push(total - 1);
  return pages;
}

export function Pagination({
  page,
  size,
  totalElements,
  totalPages,
  from,
  to,
  onPageChange,
  onSizeChange,
  pageSizeOptions = DEFAULT_SIZES,
}: PaginationProps) {
  if (totalElements === 0) return null;

  const pageItems = buildPageNumbers(page, Math.max(totalPages, 1));

  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-4 border-t border-gray-200 text-sm text-gray-600">
      <div className="flex flex-wrap items-center gap-3">
        <p>
          Hiển thị{' '}
          <span className="font-semibold text-gray-900">
            {from}–{to}
          </span>{' '}
          trên <span className="font-semibold text-gray-900">{totalElements}</span> kết quả
        </p>

        {onSizeChange && (
          <label className="inline-flex items-center gap-1.5 text-xs">
            <span>Mỗi trang:</span>
            <select
              value={size}
              onChange={(e) => onSizeChange(Number(e.target.value))}
              aria-label="Số kết quả mỗi trang"
              className="rounded-md border border-gray-300 bg-white px-2 py-1 text-xs font-medium text-gray-800 focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
            >
              {pageSizeOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {totalPages > 1 && (
        <nav className="flex items-center gap-1" aria-label="Phân trang">
          <button
            type="button"
            onClick={() => onPageChange(page - 1)}
            disabled={page <= 0}
            aria-label="Trang trước"
            className="inline-flex items-center px-2.5 py-1.5 rounded-md border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>

          {pageItems.map((item, idx) =>
            item === 'ellipsis' ? (
              <span key={`ellipsis-${idx}`} className="px-2 text-gray-400">
                …
              </span>
            ) : (
              <button
                key={item}
                type="button"
                onClick={() => onPageChange(item)}
                aria-current={item === page ? 'page' : undefined}
                className={`min-w-[34px] px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                  item === page
                    ? 'bg-zoo-green text-white'
                    : 'border border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
                }`}
              >
                {item + 1}
              </button>
            )
          )}

          <button
            type="button"
            onClick={() => onPageChange(page + 1)}
            disabled={page >= totalPages - 1}
            aria-label="Trang sau"
            className="inline-flex items-center px-2.5 py-1.5 rounded-md border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </nav>
      )}
    </div>
  );
}
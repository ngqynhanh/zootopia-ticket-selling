const vndFormatter = new Intl.NumberFormat('vi-VN', {
  style: 'currency',
  currency: 'VND',
  maximumFractionDigits: 0,
});

const dateTimeFormatter = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short',
  timeStyle: 'short',
});

export function formatVnd(amount: number): string {
  if (amount === 0) return 'Miễn phí';
  return vndFormatter.format(amount);
}

export function formatDateTime(isoString?: string | null): string {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return dateTimeFormatter.format(date);
}

/**
 * Loại bỏ các trường undefined, null hoặc chuỗi rỗng trước khi gửi query params
 * để Spring Boot không báo lỗi ép kiểu (BigDecimal, Boolean, Instant...).
 */
export function cleanParams<T extends object>(params: T): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    if (typeof value === 'string' && value.trim() === '') continue;
    result[key] = typeof value === 'string' ? value.trim() : value;
  }
  return result;
}
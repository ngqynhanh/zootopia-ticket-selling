export type RevenueGranularity = 'DAY' | 'MONTH';

export interface RevenueBucket {
  key: string;
  payments: number;
  revenue: number;
}

export interface RevenueSummary {
  totalRevenue: number;
  payments: number;
  orders: number;
  averagePerOrder: number;
  byOrderType: RevenueBucket[];
  byPurpose: RevenueBucket[];
}

export interface RevenuePoint {
  period: string;
  orders: number;
  payments: number;
  revenue: number;
}

export interface RevenueReportResponse {
  summary: RevenueSummary;
  groupBy: RevenueGranularity;
  series: RevenuePoint[];
}

export interface ProductSalesItem {
  kind: 'TICKET' | 'COMBO';
  code: string;
  name: string;
  quantity: number;
  sales: number;
}

export interface RevenueQueryParams {
  from?: string;
  to?: string;
  groupBy?: RevenueGranularity;
}

export const ORDER_TYPE_LABELS: Record<string, string> = {
  INDIVIDUAL: 'Vé lẻ / Combo',
  GROUP: 'Vé đoàn',
};

export const PAYMENT_PURPOSE_LABELS: Record<string, string> = {
  FULL: 'Thanh toán đủ (Vé lẻ)',
  DEPOSIT: 'Đặt cọc vé đoàn',
  REMAINING: 'Thanh toán phần còn lại',
};
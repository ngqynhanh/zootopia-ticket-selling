import { apiClient } from './client';
import type {
  ProductSalesItem,
  RevenueQueryParams,
  RevenueReportResponse,
} from '../types/report';
import { cleanParams } from '../utils/format';

export const reportApi = {
  getRevenue: async (
    params: RevenueQueryParams = {},
    signal?: AbortSignal
  ): Promise<RevenueReportResponse> => {
    const res = await apiClient.get<RevenueReportResponse>('/reports/revenue', {
      params: cleanParams(params),
      signal,
    });
    return res.data;
  },

  getProductSales: async (
    params: Pick<RevenueQueryParams, 'from' | 'to'> = {},
    signal?: AbortSignal
  ): Promise<ProductSalesItem[]> => {
    const res = await apiClient.get<ProductSalesItem[]>('/reports/revenue/by-product', {
      params: cleanParams(params),
      signal,
    });
    return res.data;
  },

  exportRevenueCsvBlob: async (params: RevenueQueryParams = {}): Promise<Blob> => {
    const res = await apiClient.get<Blob>('/reports/revenue/export', {
      params: cleanParams(params),
      responseType: 'blob',
    });
    return res.data;
  },
};
import { apiClient } from './client';
import type { ListQueryParams, PageResponse } from '../types/api';
import type {
  CreateOrderRequest,
  OrderResponse,
  ScanTicketRequest,
  TicketResponse,
} from '../types/order';
import { cleanParams } from '../utils/format';

export const orderApi = {
  createOrder: async (payload: CreateOrderRequest): Promise<OrderResponse> => {
    const res = await apiClient.post<OrderResponse>('/orders', payload);
    return res.data;
  },

  uploadDocument: async (orderId: number, file: File): Promise<void> => {
    const formData = new FormData();
    formData.append('file', file);
    await apiClient.post(`/orders/${orderId}/documents`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },

  payOrder: async (orderId: number): Promise<OrderResponse> => {
    const res = await apiClient.post<OrderResponse>(`/orders/${orderId}/pay`);
    return res.data;
  },

  cancelOrder: async (orderId: number): Promise<OrderResponse> => {
    const res = await apiClient.post<OrderResponse>(`/orders/${orderId}/cancel`);
    return res.data;
  },

  getMyOrders: async (
    params: ListQueryParams = {},
    signal?: AbortSignal
  ): Promise<PageResponse<OrderResponse>> => {
    const res = await apiClient.get<PageResponse<OrderResponse>>('/orders', {
      params: cleanParams(params),
      signal,
    });
    return res.data;
  },

  getOrderTicket: async (orderId: number, signal?: AbortSignal): Promise<TicketResponse> => {
    const res = await apiClient.get<TicketResponse>(`/orders/${orderId}/ticket`, { signal });
    return res.data;
  },

  /** Trả về Blob PNG kèm JWT để render bằng URL.createObjectURL() */
  getOrderTicketQrBlob: async (orderId: number, signal?: AbortSignal): Promise<Blob> => {
    const res = await apiClient.get<Blob>(`/orders/${orderId}/ticket/qr`, {
      responseType: 'blob',
      signal,
    });
    return res.data;
  },

  // --- Staff / Manager ---
  getReviewQueue: async (
    params: ListQueryParams = {},
    signal?: AbortSignal
  ): Promise<PageResponse<OrderResponse>> => {
    const res = await apiClient.get<PageResponse<OrderResponse>>('/orders/review', {
      params: cleanParams(params),
      signal,
    });
    return res.data;
  },

  approveOrder: async (orderId: number): Promise<OrderResponse> => {
    const res = await apiClient.post<OrderResponse>(`/orders/${orderId}/approve`);
    return res.data;
  },

  rejectOrder: async (orderId: number): Promise<OrderResponse> => {
    const res = await apiClient.post<OrderResponse>(`/orders/${orderId}/reject`);
    return res.data;
  },

  scanTicket: async (payload: ScanTicketRequest): Promise<TicketResponse> => {
    const res = await apiClient.post<TicketResponse>('/tickets/scan', payload);
    return res.data;
  },
};
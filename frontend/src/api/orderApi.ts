import { apiClient } from './client';
import type { PageResponse } from '../types/api';
import type {
  CheckInResponse,
  CreateGroupBookingRequest,
  CreateOrderRequest,
  DocumentType,
  GateOption,
  GateTicketView,
  GroupPolicyResponse,
  MyOrdersSearchParams,
  MyTicketsParams,
  OrderResponse,
  PaymentResponse,
  QueueItem,
  ReviewDecisionRequest,
  ScanResult,
  ScanTicketRequest,
  TicketResponse,
  VerificationQueueParams,
  VerificationResponse,
  VnPayLinkResponse,
} from '../types/order';
import { cleanParams } from '../utils/format';

export const orderApi = {
  // ----- Individual & Group Orders ---------------------------------------------
  createOrder: async (payload: CreateOrderRequest): Promise<OrderResponse> => {
    const res = await apiClient.post<OrderResponse>('/orders', payload);
    return res.data;
  },

  createGroupBooking: async (payload: CreateGroupBookingRequest): Promise<OrderResponse> => {
    const res = await apiClient.post<OrderResponse>('/group-bookings', payload);
    return res.data;
  },

  getGroupPolicies: async (signal?: AbortSignal): Promise<GroupPolicyResponse[]> => {
    const res = await apiClient.get<GroupPolicyResponse[]>('/group-policies', { signal });
    return res.data;
  },

  getMyOrders: async (
    params: MyOrdersSearchParams = {},
    signal?: AbortSignal
  ): Promise<PageResponse<OrderResponse>> => {
    const res = await apiClient.get<PageResponse<OrderResponse>>('/orders/me', {
      params: cleanParams(params),
      signal,
    });
    return res.data;
  },

  getOrderById: async (orderId: number, signal?: AbortSignal): Promise<OrderResponse> => {
    const res = await apiClient.get<OrderResponse>(`/orders/${orderId}`, { signal });
    return res.data;
  },

  payOrderMock: async (orderId: number): Promise<OrderResponse> => {
    const res = await apiClient.post<OrderResponse>(`/orders/${orderId}/pay`);
    return res.data;
  },

  cancelOrder: async (orderId: number, reason?: string): Promise<OrderResponse> => {
    const body = reason?.trim() ? { reason: reason.trim() } : undefined;
    const res = await apiClient.post<OrderResponse>(`/orders/${orderId}/cancel`, body);
    return res.data;
  },

  resubmitOrder: async (orderId: number): Promise<OrderResponse> => {
    const res = await apiClient.post<OrderResponse>(`/orders/${orderId}/resubmit`);
    return res.data;
  },

  // ----- Staff: tìm đơn & thu tiền mặt phần còn lại tại quầy ---------------------
  searchOrdersForStaff: async (q: string, signal?: AbortSignal): Promise<PageResponse<OrderResponse>> => {
    const res = await apiClient.get<PageResponse<OrderResponse>>('/orders', {
      params: { q, size: 5 },
      signal,
    });
    return res.data;
  },

  /** Nhân viên ghi nhận đoàn đã trả phần còn lại bằng tiền mặt (đơn CONFIRMED → PAID). */
  collectCashBalance: async (orderId: number): Promise<OrderResponse> => {
    const res = await apiClient.post<OrderResponse>(`/orders/${orderId}/pay`);
    return res.data;
  },

  // ----- Payments (VNPay Sandbox) ----------------------------------------------
  createVnPayLink: async (orderId: number): Promise<VnPayLinkResponse> => {
    const res = await apiClient.post<VnPayLinkResponse>(`/orders/${orderId}/payments/vnpay`);
    return res.data;
  },

  getOrderPayments: async (
    orderId: number,
    signal?: AbortSignal
  ): Promise<PaymentResponse[]> => {
    const res = await apiClient.get<PaymentResponse[]>(`/orders/${orderId}/payments`, {
      signal,
    });
    return res.data;
  },

  // ----- Proof Documents & Staff Verification Queue ----------------------------
  uploadGroupDocument: async (
    groupBookingId: number,
    file: File,
    documentType: DocumentType
  ): Promise<VerificationResponse> => {
    const formData = new FormData();
    formData.append('file', file);
    const res = await apiClient.post<VerificationResponse>(
      `/group-bookings/${groupBookingId}/documents`,
      formData,
      {
        params: { documentType },
        headers: { 'Content-Type': 'multipart/form-data' },
      }
    );
    return res.data;
  },

  getGroupDocuments: async (
    groupBookingId: number,
    signal?: AbortSignal
  ): Promise<VerificationResponse[]> => {
    const res = await apiClient.get<VerificationResponse[]>(
      `/group-bookings/${groupBookingId}/documents`,
      { signal }
    );
    return res.data;
  },

  getVerificationFileBlob: async (
    verificationId: number,
    signal?: AbortSignal
  ): Promise<Blob> => {
    const res = await apiClient.get<Blob>(`/verifications/${verificationId}/file`, {
      responseType: 'blob',
      signal,
    });
    return res.data;
  },

  deleteVerification: async (verificationId: number): Promise<void> => {
    await apiClient.delete(`/verifications/${verificationId}`);
  },

  getVerificationQueue: async (
    params: VerificationQueueParams = {},
    signal?: AbortSignal
  ): Promise<PageResponse<QueueItem>> => {
    const res = await apiClient.get<PageResponse<QueueItem>>('/verifications', {
      params: cleanParams(params),
      signal,
    });
    return res.data;
  },

  reviewVerification: async (
    verificationId: number,
    payload: ReviewDecisionRequest
  ): Promise<VerificationResponse> => {
    const res = await apiClient.patch<VerificationResponse>(
      `/verifications/${verificationId}/review`,
      payload
    );
    return res.data;
  },

  // ----- E-Tickets -------------------------------------------------------------
  getMyTickets: async (
    params: MyTicketsParams = {},
    signal?: AbortSignal
  ): Promise<PageResponse<TicketResponse>> => {
    const res = await apiClient.get<PageResponse<TicketResponse>>('/tickets/me', {
      params: cleanParams(params),
      signal,
    });
    return res.data;
  },

  getTicketQrBlob: async (
    ticketId: number,
    size = 300,
    signal?: AbortSignal
  ): Promise<Blob> => {
    const res = await apiClient.get<Blob>(`/tickets/${ticketId}/qr`, {
      params: { size },
      responseType: 'blob',
      signal,
    });
    return res.data;
  },

  resendTicketEmail: async (ticketId: number): Promise<void> => {
    await apiClient.post(`/tickets/${ticketId}/resend-email`);
  },

  // ----- Gate Check-in (Staff+) ------------------------------------------------
  getCheckInGates: async (signal?: AbortSignal): Promise<GateOption[]> => {
    const res = await apiClient.get<GateOption[]>('/check-ins/gates', { signal });
    return res.data;
  },

  lookupGateTicket: async (code: string): Promise<GateTicketView> => {
    const res = await apiClient.post<GateTicketView>('/check-ins/lookup', { code });
    return res.data;
  },

  scanGateTicket: async (payload: ScanTicketRequest): Promise<ScanResult> => {
    const res = await apiClient.post<ScanResult>('/check-ins', payload);
    return res.data;
  },

  getTicketCheckIns: async (
    ticketId: number,
    signal?: AbortSignal
  ): Promise<CheckInResponse[]> => {
    const res = await apiClient.get<CheckInResponse[]>(`/tickets/${ticketId}/check-ins`, {
      signal,
    });
    return res.data;
  },
};
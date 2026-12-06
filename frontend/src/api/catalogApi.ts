import { apiClient } from './client';
import type { PageResponse } from '../types/api';
import type {
  Combo,
  ComboRequest,
  ComboSearchParams,
  PublicSettings,
  TicketType,
  TicketTypeRequest,
  TicketTypeSearchParams,
} from '../types/catalog';
import { cleanParams } from '../utils/format';

export const catalogApi = {
  // --- Ticket Types ---
  getTicketTypes: async (
    params: TicketTypeSearchParams = {},
    signal?: AbortSignal
  ): Promise<PageResponse<TicketType>> => {
    const res = await apiClient.get<PageResponse<TicketType>>('/ticket-types', {
      params: cleanParams(params),
      signal,
    });
    return res.data;
  },

  getTicketTypeById: async (id: number): Promise<TicketType> => {
    const res = await apiClient.get<TicketType>(`/ticket-types/${id}`);
    return res.data;
  },

  createTicketType: async (payload: TicketTypeRequest): Promise<TicketType> => {
    const res = await apiClient.post<TicketType>('/ticket-types', payload);
    return res.data;
  },

  updateTicketType: async (id: number, payload: TicketTypeRequest): Promise<TicketType> => {
    const res = await apiClient.put<TicketType>(`/ticket-types/${id}`, payload);
    return res.data;
  },

  deleteTicketType: async (id: number): Promise<void> => {
    await apiClient.delete(`/ticket-types/${id}`);
  },

  restoreTicketType: async (id: number): Promise<TicketType> => {
    const res = await apiClient.patch<TicketType>(`/ticket-types/${id}/restore`);
    return res.data;
  },

  // --- Combos ---
  getCombos: async (params: ComboSearchParams = {}, signal?: AbortSignal): Promise<PageResponse<Combo>> => {
    const res = await apiClient.get<PageResponse<Combo>>('/combos', {
      params: cleanParams(params),
      signal,
    });
    return res.data;
  },

  getComboById: async (id: number): Promise<Combo> => {
    const res = await apiClient.get<Combo>(`/combos/${id}`);
    return res.data;
  },

  createCombo: async (payload: ComboRequest): Promise<Combo> => {
    const res = await apiClient.post<Combo>('/combos', payload);
    return res.data;
  },

  updateCombo: async (id: number, payload: ComboRequest): Promise<Combo> => {
    const res = await apiClient.put<Combo>(`/combos/${id}`, payload);
    return res.data;
  },

  deleteCombo: async (id: number): Promise<void> => {
    await apiClient.delete(`/combos/${id}`);
  },

  restoreCombo: async (id: number): Promise<Combo> => {
    const res = await apiClient.patch<Combo>(`/combos/${id}/restore`);
    return res.data;
  },

  // --- Public Settings ---
  getPublicSettings: async (): Promise<PublicSettings> => {
    const res = await apiClient.get<PublicSettings>('/settings/public');
    return res.data;
  },
};
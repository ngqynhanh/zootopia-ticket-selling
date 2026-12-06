import { apiClient } from './client';
import type { PageResponse, Role } from '../types/api';
import type { UpdateProfileRequest } from '../types/auth';
import type {
  AdminCreateUserRequest,
  AdminUser,
  AdminUserSearchParams,
  AuditLogItem,
  AuditLogSearchParams,
} from '../types/admin';
import { cleanParams } from '../utils/format';

export const adminApi = {
  // --- Users (Admin) ---
  getUsers: async (params: AdminUserSearchParams = {}, signal?: AbortSignal): Promise<PageResponse<AdminUser>> => {
    const res = await apiClient.get<PageResponse<AdminUser>>('/users', {
      params: cleanParams(params),
      signal,
    });
    return res.data;
  },

  getUserById: async (id: number): Promise<AdminUser> => {
    const res = await apiClient.get<AdminUser>(`/users/${id}`);
    return res.data;
  },

  createUser: async (payload: AdminCreateUserRequest): Promise<AdminUser> => {
    const res = await apiClient.post<AdminUser>('/users', payload);
    return res.data;
  },

  updateUser: async (id: number, payload: UpdateProfileRequest): Promise<AdminUser> => {
    const res = await apiClient.put<AdminUser>(`/users/${id}`, payload);
    return res.data;
  },

  changeUserRole: async (id: number, role: Role): Promise<AdminUser> => {
    const res = await apiClient.patch<AdminUser>(`/users/${id}/role`, { role });
    return res.data;
  },

  changeUserStatus: async (id: number, active: boolean): Promise<AdminUser> => {
    const res = await apiClient.patch<AdminUser>(`/users/${id}/status`, { active });
    return res.data;
  },

  // --- Audit Logs (Admin) ---
  getAuditLogs: async (params: AuditLogSearchParams = {}, signal?: AbortSignal): Promise<PageResponse<AuditLogItem>> => {
    const res = await apiClient.get<PageResponse<AuditLogItem>>('/audit-logs', {
      params: cleanParams(params),
      signal,
    });
    return res.data;
  },
};
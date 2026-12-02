import { apiClient } from './client';
import type {
  AuthTokenResponse,
  ChangePasswordRequest,
  LoginRequest,
  RegisterRequest,
  UpdateProfileRequest,
  UserProfile,
} from '../types/auth';

export const authApi = {
  checkEmailAvailable: async (email: string): Promise<boolean> => {
    const res = await apiClient.get<{ available: boolean } | boolean>(
      '/auth/email-available',
      { params: { email } }
    );
    return typeof res.data === 'boolean' ? res.data : res.data.available;
  },

  register: async (payload: RegisterRequest): Promise<void> => {
    await apiClient.post('/auth/register', payload);
  },

  verifyEmail: async (token: string): Promise<void> => {
    await apiClient.post('/auth/verify-email', { token });
  },

  resendVerification: async (email: string): Promise<void> => {
    await apiClient.post('/auth/resend-verification', { email });
  },

  login: async (payload: LoginRequest): Promise<AuthTokenResponse> => {
    const res = await apiClient.post<AuthTokenResponse>('/auth/login', payload);
    return res.data;
  },

  logout: async (): Promise<void> => {
    await apiClient.post('/auth/logout', {});
  },

  forgotPassword: async (email: string): Promise<void> => {
    await apiClient.post('/auth/forgot-password', { email });
  },

  resetPassword: async (token: string, newPassword: string): Promise<void> => {
    await apiClient.post('/auth/reset-password', { token, newPassword });
  },

  getMe: async (): Promise<UserProfile> => {
    const res = await apiClient.get<UserProfile>('/users/me');
    return res.data;
  },

  updateMe: async (payload: UpdateProfileRequest): Promise<UserProfile> => {
    const res = await apiClient.put<UserProfile>('/users/me', payload);
    return res.data;
  },

  changePassword: async (payload: ChangePasswordRequest): Promise<void> => {
    await apiClient.put('/users/me/password', payload);
  },
};
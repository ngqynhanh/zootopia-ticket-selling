import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import type { ApiError } from '../types/api';

const BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api/v1';

// Lưu access token trong RAM (tránh rủi ro XSS so với localStorage)
let accessToken: string | null = null;
let onUnauthorizedCallback: (() => void) | null = null;
let onAccountDisabledCallback: (() => void) | null = null;

export const tokenStore = {
  get: () => accessToken,
  set: (token: string | null) => {
    accessToken = token;
  },
  setUnauthorizedHandler: (handler: () => void) => {
    onUnauthorizedCallback = handler;
  },
  // Admin khóa tài khoản trong lúc người dùng đang đăng nhập
  setAccountDisabledHandler: (handler: () => void) => {
    onAccountDisabledCallback = handler;
  },
};

export const apiClient = axios.create({
  baseURL: BASE_URL,
  withCredentials: true, // Gửi kèm HttpOnly cookie zoopass_refresh
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use((config) => {
  if (accessToken && config.headers) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

// Biến giữ Promise đang chạy để gộp các lời gọi /auth/refresh song song thành 1 request duy nhất
let refreshPromise: Promise<string | null> | null = null;

export async function refreshAccessToken(): Promise<string | null> {
  if (!refreshPromise) {
    refreshPromise = axios
      .post<{ accessToken: string }>(
        `${BASE_URL}/auth/refresh`,
        {},
        { withCredentials: true }
      )
      .then((res) => {
        const newToken = res.data.accessToken;
        accessToken = newToken;
        return newToken;
      })
      .catch(() => {
        accessToken = null;
        onUnauthorizedCallback?.();
        return null;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

interface RetryableRequest extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

const AUTH_SKIP_REFRESH_PATHS = [
  '/auth/login',
  '/auth/refresh',
  '/auth/logout',
  '/auth/register',
];

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<ApiError>) => {
    const originalRequest = error.config as RetryableRequest | undefined;
    const status = error.response?.status;
    const reqUrl = originalRequest?.url ?? '';

    const shouldSkip = AUTH_SKIP_REFRESH_PATHS.some((p) => reqUrl.includes(p));

    // Tài khoản vừa bị admin khóa: đăng xuất ngay và báo lý do (trang đăng nhập tự xử lý lỗi của chính nó)
    if (status === 403 && error.response?.data?.code === 'ACCOUNT_DISABLED' && !reqUrl.includes('/auth/login')) {
      accessToken = null;
      onAccountDisabledCallback?.();
      return Promise.reject(error);
    }

    if (status === 401 && originalRequest && !originalRequest._retry && !shouldSkip) {
      originalRequest._retry = true;
      const newToken = await refreshAccessToken();
      if (newToken) {
        originalRequest.headers.Authorization = `Bearer ${newToken}`;
        return apiClient(originalRequest);
      }
    }

    return Promise.reject(error);
  }
);

export function getApiError(error: unknown): ApiError | null {
  if (axios.isAxiosError<ApiError>(error) && error.response?.data) {
    return error.response.data;
  }
  return null;
}
/**
 * Thông báo lỗi để hiển thị cho người dùng: với lỗi VALIDATION_FAILED thì lấy lý do cụ thể
 * của từng trường (vd "Đơn cần ít nhất 1 vé vào cổng hoặc 1 combo") thay cho câu chung "Dữ liệu không hợp lệ".
 */
export function getApiErrorMessage(error: unknown, fallback: string): string {
  const apiErr = getApiError(error);
  if (!apiErr) return fallback;
  const details = apiErr.errors?.map((item) => item.message).filter(Boolean) ?? [];
  if (details.length > 0) return Array.from(new Set(details)).join('. ');
  return apiErr.message || fallback;
}

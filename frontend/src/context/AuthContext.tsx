import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { authApi } from '../api/authApi';
import { refreshAccessToken, tokenStore } from '../api/client';
import type { LoginRequest, UserProfile } from '../types/auth';

interface AuthContextValue {
  user: UserProfile | null;
  isAuthenticated: boolean;
  isInitializing: boolean;
  login: (credentials: LoginRequest) => Promise<UserProfile>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);

  const clearSession = useCallback(() => {
    tokenStore.set(null);
    setUser(null);
  }, []);

  // Tự khôi phục phiên từ HttpOnly cookie khi tải lại trang (silent login)
  useEffect(() => {
    tokenStore.setUnauthorizedHandler(clearSession);
    tokenStore.setAccountDisabledHandler(() => {
      clearSession();
      // Tải lại hẳn trang đăng nhập: xoá mọi state của phiên cũ và hiện lý do bị đăng xuất
      window.location.replace('/login?locked=1');
    });

    let isMounted = true;

    const restoreSession = async () => {
      try {
        const newToken = await refreshAccessToken();
        if (!isMounted) return;

        if (newToken) {
          const profile = await authApi.getMe();
          if (isMounted) setUser(profile);
        } else {
          clearSession();
        }
      } catch {
        if (isMounted) clearSession();
      } finally {
        if (isMounted) setIsInitializing(false);
      }
    };

    restoreSession();

    return () => {
      isMounted = false;
    };
  }, [clearSession]);

  const login = useCallback(async (credentials: LoginRequest) => {
    const tokenRes = await authApi.login(credentials);
    tokenStore.set(tokenRes.accessToken);
    const profile = tokenRes.user ?? (await authApi.getMe());
    setUser(profile);
    return profile;
  }, []);

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      clearSession();
    }
  }, [clearSession]);

  const refreshProfile = useCallback(async () => {
    const profile = await authApi.getMe();
    setUser(profile);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      isInitializing,
      login,
      logout,
      refreshProfile,
    }),
    [user, isInitializing, login, logout, refreshProfile]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
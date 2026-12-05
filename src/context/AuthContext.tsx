import React, { createContext, useContext, useState, useEffect, useRef, useCallback, ReactNode } from 'react';
import { useToast } from './ToastContext';
import {
  apiFetch,
  getAuthSessionEpoch,
  refreshAccessToken,
  resetAuthRequestState,
  setMemoryAccessToken,
} from '@/lib/apiClient';
import { uploadProfileAvatarFile, removeProfileAvatarRequest } from '@/lib/uploadClient';

export interface BackendUser {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  roles: string[];
  status?: string;
  avatarUrl?: string | null;
  isBlocked?: boolean;
  createdAt?: string;
  lastLoginAt?: string | null;
  totalOrders?: number;
  totalSpent?: number;
}

export type AuthModalMode = 'auth' | 'forgot' | 'reset';

export interface OpenAuthModalOptions {
  mode?: AuthModalMode;
  resetToken?: string;
}

interface AuthContextType {
  user: BackendUser | null;
  backendUser: BackendUser | null;
  loading: boolean;
  isAuthModalOpen: boolean;
  authModalMode: AuthModalMode;
  initialResetToken: string;
  openAuthModal: (options?: OpenAuthModalOptions) => void;
  closeAuthModal: () => void;
  requireAuth: (action: () => void) => void;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string, phone?: string, address?: string) => Promise<void>;
  updateProfile: (payload: { name?: string; phone?: string | null }) => Promise<BackendUser>;
  uploadAvatar: (file: File, onProgress?: (percent: number) => void) => Promise<BackendUser>;
  removeAvatar: () => Promise<BackendUser>;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
  isBlocked: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const { showToast } = useToast();
  const [backendUser, setBackendUser] = useState<BackendUser | null>(() => {
    try {
      const saved = localStorage.getItem('alpha_tech_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(true);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<AuthModalMode>('auth');
  const [initialResetToken, setInitialResetToken] = useState('');
  const [isBlocked, setIsBlocked] = useState(false);
  const pendingActionRef = useRef<(() => void) | null>(null);
  const initialSessionAttemptedRef = useRef<Promise<BackendUser | null> | null>(null);

  const persistUserSession = (usr: BackendUser | null) => {
    setBackendUser(usr);
    if (usr) {
      localStorage.setItem('alpha_tech_user', JSON.stringify(usr));
      setIsBlocked(Boolean(usr.isBlocked || usr.status === 'blocked'));
    } else {
      localStorage.removeItem('alpha_tech_user');
      setIsBlocked(false);
    }
  };

  const refreshUser = async () => {
    const epoch = getAuthSessionEpoch();
    const res = await apiFetch('/api/auth/me', { skipAuthRefresh: false });
    if (epoch !== getAuthSessionEpoch()) return;
    if (res?.success && res?.data?.user) {
      persistUserSession(res.data.user);
    }
  };

  useEffect(() => {
    let isMounted = true;
    const mountEpoch = getAuthSessionEpoch();
    async function checkBackendSession() {
      let hasSavedSession = false;
      try {
        hasSavedSession = Boolean(localStorage.getItem('alpha_tech_user'));
      } catch {
        hasSavedSession = false;
      }

      if (!hasSavedSession) {
        if (isMounted) {
          setMemoryAccessToken(null);
          setLoading(false);
        }
        return;
      }

      try {
        if (!initialSessionAttemptedRef.current) {
          initialSessionAttemptedRef.current = (async (): Promise<BackendUser | null> => {
            const newToken = await refreshAccessToken();
            if (!newToken) {
              return null;
            }
            const res = await apiFetch('/api/auth/me', { skipAuthRefresh: true });
            return res?.success && res?.data?.user ? (res.data.user as BackendUser) : null;
          })();
        }

        const usr = await initialSessionAttemptedRef.current;
        if (isMounted && mountEpoch === getAuthSessionEpoch()) {
          if (usr) {
            persistUserSession(usr);
          } else {
            setMemoryAccessToken(null);
            persistUserSession(null);
          }
        }
      } catch {
        if (isMounted && mountEpoch === getAuthSessionEpoch()) {
          setMemoryAccessToken(null);
          persistUserSession(null);
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }
    checkBackendSession();

    return () => {
      isMounted = false;
    };
  }, []);

  const login = async (email: string, password: string) => {
    try {
      const res = await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });

      if (res?.success && res?.data) {
        resetAuthRequestState();
        setMemoryAccessToken(res.data.accessToken);
        const usr = res.data.user;
        persistUserSession(usr);
        if (usr.isBlocked || usr.status === 'blocked') {
          showToast('Your account has been blocked.', 'error');
          return;
        }
        setIsAuthModalOpen(false);
        showToast('Login successful!', 'success');

        if (pendingActionRef.current) {
          const action = pendingActionRef.current;
          pendingActionRef.current = null;
          action();
        }
      } else {
        throw new Error(res?.error?.message || res?.message || 'Login failed');
      }
    } catch (err: any) {
      showToast(err?.message || 'Login failed', 'error');
      throw err;
    }
  };

  const register = async (name: string, email: string, password: string, phone?: string, address?: string) => {
    try {
      const res = await apiFetch('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ name, email, password, phone: phone || '', address: address || '' }),
      });

      if (res?.success && res?.data) {
        resetAuthRequestState();
        setMemoryAccessToken(res.data.accessToken);
        const usr = res.data.user;
        persistUserSession(usr);
        setIsAuthModalOpen(false);
        showToast('Account created successfully!', 'success');

        if (pendingActionRef.current) {
          const action = pendingActionRef.current;
          pendingActionRef.current = null;
          action();
        }
      } else {
        throw new Error(res?.error?.message || res?.message || 'Registration failed');
      }
    } catch (err: any) {
      showToast(err?.message || 'Registration failed', 'error');
      throw err;
    }
  };

  const updateProfile = async (payload: { name?: string; phone?: string | null }) => {
    const res = await apiFetch('/api/auth/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    if (res?.success && res?.data?.user) {
      persistUserSession(res.data.user);
      return res.data.user as BackendUser;
    }
    throw new Error(res?.error?.message || res?.message || 'Failed to update profile');
  };

  const uploadAvatar = async (file: File, onProgress?: (percent: number) => void) => {
    const res = await uploadProfileAvatarFile(file, onProgress);
    if (res?.success && res?.data?.user) {
      persistUserSession(res.data.user);
      return res.data.user as BackendUser;
    }
    throw new Error(res?.error?.message || res?.message || 'Failed to upload profile photo');
  };

  const removeAvatar = async () => {
    const res = await removeProfileAvatarRequest();
    if (res?.success && res?.data?.user) {
      persistUserSession(res.data.user);
      return res.data.user as BackendUser;
    }
    throw new Error(res?.error?.message || res?.message || 'Failed to remove profile photo');
  };

  const requireAuth = (action: () => void) => {
    if (backendUser) {
      if (isBlocked || backendUser.isBlocked) {
        showToast("Your account is blocked.", "error");
        return;
      }
      action();
    } else {
      pendingActionRef.current = action;
      setAuthModalMode('auth');
      setInitialResetToken('');
      setIsAuthModalOpen(true);
    }
  };

  const openAuthModal = useCallback((options?: OpenAuthModalOptions) => {
    if (options && typeof options === 'object' && ('mode' in options || 'resetToken' in options)) {
      setAuthModalMode(options.mode || 'auth');
      setInitialResetToken(options.resetToken || '');
    } else {
      setAuthModalMode('auth');
      setInitialResetToken('');
    }
    setIsAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setIsAuthModalOpen(false);
    setAuthModalMode('auth');
    setInitialResetToken('');
    pendingActionRef.current = null;
  }, []);

  const logout = async () => {
    resetAuthRequestState();
    setMemoryAccessToken(null);
    persistUserSession(null);
    try {
      await apiFetch('/api/auth/logout', { method: 'POST', skipAuthRefresh: true }).catch(() => {});
    } catch (error) {
      console.error("Logout error:", error);
    } finally {
      resetAuthRequestState();
      showToast('Logged out successfully.', 'success');
    }
  };

  return (
    <AuthContext.Provider value={{
      user: backendUser,
      backendUser,
      loading,
      isAuthModalOpen,
      authModalMode,
      initialResetToken,
      openAuthModal,
      closeAuthModal,
      requireAuth,
      login,
      register,
      updateProfile,
      uploadAvatar,
      removeAvatar,
      refreshUser,
      logout,
      isBlocked
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

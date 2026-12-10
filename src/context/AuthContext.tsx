import React, { createContext, useContext, useEffect, useState } from 'react';
import { getLazyFirebaseAuth } from '../firebase';
import { UserProfile, UserRole } from '../types';
import { apiRequest, getAuthToken, setAuthToken } from '../utils/api';

interface AuthContextValue {
  profile: UserProfile | null;
  authReady: boolean;
  authLoading: boolean;
  authError: string | null;
  needsAdminClaim: boolean;
  hasAdmin: boolean;
  effectiveRole: UserRole;
  canEditSite: boolean;
  previewRole: UserRole | null;
  setPreviewRole: (role: UserRole | null) => void;
  clearAuthError: () => void;
  claimAdmin: (payload: { phone: string; displayName: string; password: string }) => Promise<UserProfile>;
  loginWithPhone: (payload: { phone: string; displayName?: string; password: string }) => Promise<UserProfile>;
  registerWithPhone: (payload: {
    phone: string;
    displayName: string;
    password: string;
    role: 'student' | 'parent';
    gradeLevel: '7' | '8' | '9';
  }) => Promise<UserProfile>;
  signInWithGoogle: () => Promise<UserProfile | null>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  refreshBootstrapStatus: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [needsAdminClaim, setNeedsAdminClaim] = useState(false);
  const [hasAdmin, setHasAdmin] = useState(true);
  const [previewRole, setPreviewRole] = useState<UserRole | null>(null);

  async function refreshBootstrapStatus() {
    try {
      const status = await apiRequest<{
        needsAdminClaim: boolean;
        hasAdmin: boolean;
      }>('/api/auth/bootstrap-status');
      setNeedsAdminClaim(Boolean(status.needsAdminClaim));
      setHasAdmin(Boolean(status.hasAdmin));
    } catch {
      // Ignore network hiccup on bootstrap check
    }
  }

  useEffect(() => {
    let active = true;
    async function init() {
      await refreshBootstrapStatus();
      try {
        const res = await apiRequest<{ user: UserProfile; token?: string }>('/api/auth/me');
        if (active && res.user) {
          if (res.token) setAuthToken(res.token);
          setProfile(res.user);
        }
      } catch {
        setAuthToken(null);
      }
      if (active) setAuthReady(true);
    }
    init();
    return () => {
      active = false;
    };
  }, []);

  async function claimAdmin(payload: { phone: string; displayName: string; password: string }) {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/claim-admin', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setAuthToken(res.token);
      setProfile(res.user);
      setNeedsAdminClaim(false);
      setHasAdmin(true);
      setPreviewRole(null);
      return res.user;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'خطا در راه‌اندازی مدیر اصلی';
      setAuthError(msg);
      throw err;
    } finally {
      setAuthLoading(false);
    }
  }

  async function loginWithPhone(payload: { phone: string; displayName?: string; password: string }) {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setAuthToken(res.token);
      setProfile(res.user);
      setPreviewRole(null);
      return res.user;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ورود ناموفق بود.';
      setAuthError(msg);
      throw err;
    } finally {
      setAuthLoading(false);
    }
  }

  async function registerWithPhone(payload: {
    phone: string;
    displayName: string;
    password: string;
    role: 'student' | 'parent';
    gradeLevel: '7' | '8' | '9';
  }) {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setAuthToken(res.token);
      setProfile(res.user);
      setPreviewRole(null);
      return res.user;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ثبت‌نام ناموفق بود.';
      setAuthError(msg);
      throw err;
    } finally {
      setAuthLoading(false);
    }
  }

  async function signInWithGoogle() {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const { signInWithPopup } = await import('firebase/auth');
      const { auth, googleProvider } = getLazyFirebaseAuth();
      const cred = await signInWithPopup(auth, googleProvider);
      const idToken = await cred.user.getIdToken();
      const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/google-bridge', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
      });
      setAuthToken(res.token);
      setProfile(res.user);
      setPreviewRole(null);
      await refreshBootstrapStatus();
      return res.user;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ورود با حساب گوگل ناموفق بود.';
      setAuthError(
        msg.includes('popup-closed')
          ? 'پنجره ورود بسته شد. می‌توانید به‌راحتی با شماره موبایل وارد شوید.'
          : 'در شبکه ایران لطفاً از ورود با شماره موبایل استفاده کنید.'
      );
      return null;
    } finally {
      setAuthLoading(false);
    }
  }

  async function logout() {
    setPreviewRole(null);
    setAuthToken(null);
    setProfile(null);
    setAuthError(null);
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore logout network error
    }
    try {
      const { signOut } = await import('firebase/auth');
      const { auth } = getLazyFirebaseAuth();
      await signOut(auth);
    } catch {
      // Ignore if not signed in with Firebase Auth
    }
  }

  async function refreshProfile() {
    try {
      const res = await apiRequest<{ user: UserProfile; token?: string }>('/api/auth/me');
      if (res.token && !getAuthToken()) setAuthToken(res.token);
      setProfile(res.user);
    } catch {
      // Ignore refresh failure
    }
  }

  const realRole: UserRole = profile?.role || 'student';
  const effectiveRole: UserRole =
    realRole === 'admin' && previewRole ? previewRole : realRole;

  const canEditSite = Boolean(
    profile &&
      (effectiveRole === 'admin' ||
        effectiveRole === 'deputy' ||
        (previewRole === null && profile.canEditSite))
  );

  return (
    <AuthContext.Provider
      value={{
        profile,
        authReady,
        authLoading,
        authError,
        needsAdminClaim,
        hasAdmin,
        effectiveRole,
        canEditSite,
        previewRole,
        setPreviewRole,
        clearAuthError: () => setAuthError(null),
        claimAdmin,
        loginWithPhone,
        registerWithPhone,
        signInWithGoogle,
        logout,
        refreshProfile,
        refreshBootstrapStatus,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

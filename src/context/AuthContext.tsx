import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase.ts';
import { AttendanceSettings, SessionUser, StaffProfile } from '../types/index.ts';

interface AuthContextValue {
  token: string | null;
  user: SessionUser | null;
  staff: StaffProfile | null;
  settings: AttendanceSettings | null;
  loading: boolean;
  error: string | null;
  signInWithGoogle: () => Promise<void>;
  setPortalToken: (portalToken: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
  apiFetch: <T = any>(url: string, options?: RequestInit) => Promise<T>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [staff, setStaff] = useState<StaffProfile | null>(null);
  const [settings, setSettings] = useState<AttendanceSettings | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const tokenRef = useRef<string | null>(null);
  const lastActivityRef = useRef<number>(Date.now());

  useEffect(() => {
    tokenRef.current = token;
  }, [token]);

  const fetchSessionProfile = useCallback(async (activeToken: string) => {
    const res = await fetch('/api/auth/me', {
      headers: { Authorization: `Bearer ${activeToken}` },
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || 'Failed to verify session.');
    }
    const data = await res.json();
    setUser(data.user);
    setStaff(data.staff);
    setSettings(data.settings);
    setError(null);
  }, []);

  const logout = useCallback(async () => {
    try {
      await signOut(auth);
    } catch {
      // Ignore Firebase signOut error for portal-only sessions
    }
    tokenRef.current = null;
    setToken(null);
    setUser(null);
    setStaff(null);
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        try {
          const idToken = await fbUser.getIdToken();
          tokenRef.current = idToken;
          setToken(idToken);
          await fetchSessionProfile(idToken);
        } catch (err: any) {
          setError(err?.message || 'Unable to verify Google Sign-In session.');
          setToken(null);
          setUser(null);
          setStaff(null);
        } finally {
          setLoading(false);
        }
      } else {
        setLoading(false);
      }
    });
    return () => unsubscribe();
  }, [fetchSessionProfile]);

  // Activity-based Session Timeout enforcement
  useEffect(() => {
    if (!token) return;
    const timeoutMinutes = settings?.sessionTimeoutMinutes || 30;
    const updateActivity = () => {
      lastActivityRef.current = Date.now();
    };
    window.addEventListener('mousemove', updateActivity);
    window.addEventListener('keydown', updateActivity);
    window.addEventListener('click', updateActivity);

    const timer = window.setInterval(() => {
      const idleMs = Date.now() - lastActivityRef.current;
      if (idleMs > timeoutMinutes * 60 * 1000) {
        logout();
        setError(`Session timed out after ${timeoutMinutes} minutes of inactivity.`);
      }
    }, 30000);

    return () => {
      window.removeEventListener('mousemove', updateActivity);
      window.removeEventListener('keydown', updateActivity);
      window.removeEventListener('click', updateActivity);
      window.clearInterval(timer);
    };
  }, [token, settings?.sessionTimeoutMinutes, logout]);

  const signInWithGoogle = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await cred.user.getIdToken();
      tokenRef.current = idToken;
      setToken(idToken);
      await fetchSessionProfile(idToken);
    } catch (err: any) {
      setError(err?.message || 'Google Sign-In was cancelled or failed.');
      throw err;
    } finally {
      setLoading(false);
    }
  }, [fetchSessionProfile]);

  const setPortalToken = useCallback(
    async (portalToken: string) => {
      setLoading(true);
      try {
        tokenRef.current = portalToken;
        setToken(portalToken);
        await fetchSessionProfile(portalToken);
      } finally {
        setLoading(false);
      }
    },
    [fetchSessionProfile]
  );

  const refreshSession = useCallback(async () => {
    let activeToken = tokenRef.current;
    if (auth.currentUser && user?.authSource === 'firebase') {
      activeToken = await auth.currentUser.getIdToken(true);
      tokenRef.current = activeToken;
      setToken(activeToken);
    }
    if (activeToken) {
      await fetchSessionProfile(activeToken);
    }
  }, [fetchSessionProfile, user?.authSource]);

  const apiFetch = useCallback(
    async <T = any>(url: string, options: RequestInit = {}): Promise<T> => {
      let activeToken = tokenRef.current;
      if (auth.currentUser && user?.authSource === 'firebase') {
        activeToken = await auth.currentUser.getIdToken();
        tokenRef.current = activeToken;
      }
      if (!activeToken) {
        throw new Error('Authentication required.');
      }

      const headers = new Headers(options.headers || {});
      headers.set('Authorization', `Bearer ${activeToken}`);
      if (options.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }

      const res = await fetch(url, { ...options, headers });
      if (res.status === 401) {
        await logout();
        throw new Error('Your session has expired. Please sign in again.');
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Request failed (${res.status})`);
      }
      return data as T;
    },
    [logout, user?.authSource]
  );

  return (
    <AuthContext.Provider
      value={{
        token,
        user,
        staff,
        settings,
        loading,
        error,
        signInWithGoogle,
        setPortalToken,
        logout,
        refreshSession,
        apiFetch,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

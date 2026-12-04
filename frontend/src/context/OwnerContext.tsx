import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, SESSION_ENDED } from '@/services/api';
import { queryCache } from '@/services/queryCache';
import type { Admin, User } from '@/types';
import { removeLocal } from '@/utils/storage';

interface AuthState {
  user: User | null;
  admin: Admin | null;
  isAuthenticated: boolean;
  isOwner: boolean;
  /** False until the server has said whether this browser is signed in. */
  ready: boolean;
  signIn: (identifier: string, password: string, rememberMe?: boolean) => Promise<void>;
  register: (input: {
    email: string;
    username: string;
    name: string;
    password: string;
    confirmPassword: string;
    interests?: string[];
    requireFollowApproval?: boolean;
  }) => Promise<void>;
  googleSignIn: (credential: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshAuth: () => Promise<void>;
}

const OwnerContext = createContext<AuthState>(null!);
export const useOwner = () => useContext(OwnerContext);
export const useAuth = () => useContext(OwnerContext);

function clearClientSessionData() {
  queryCache.invalidate();
  for (const key of ['owner-key', 'saved', 'collections', 'target-board', 'following', 'notifications-seen']) {
    removeLocal(key);
  }
}

/** The session is an HttpOnly cookie, so this mirrors what the server reports. */
export function OwnerProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [admin, setAdmin] = useState<Admin | null>(null);
  const [ready, setReady] = useState(false);

  const refreshAuth = useCallback(async () => {
    try {
      const res = await api.me();
      setUser(res.user);
      setAdmin(res.admin);
    } catch {
      // keep existing state on transient network glitch
    }
  }, []);

  useEffect(() => {
    removeLocal('owner-key');
    api
      .me()
      .then((res) => {
        setUser(res.user);
        setAdmin(res.admin);
      })
      .catch(() => undefined)
      .finally(() => setReady(true));

    const onEnded = () => {
      setUser(null);
      setAdmin(null);
      clearClientSessionData();
    };
    addEventListener(SESSION_ENDED, onEnded);
    return () => removeEventListener(SESSION_ENDED, onEnded);
  }, []);

  const signIn = useCallback(async (identifier: string, password: string, rememberMe = true) => {
    const res = await api.login({ identifier, username: identifier, password, rememberMe });
    setUser(res.user);
    setAdmin(res.admin);
    queryCache.invalidate();
  }, []);

  const register = useCallback(
    async (input: {
      email: string;
      username: string;
      name: string;
      password: string;
      confirmPassword: string;
      interests?: string[];
      requireFollowApproval?: boolean;
    }) => {
      const res = await api.register(input);
      setUser(res.user);
      setAdmin(res.admin);
      queryCache.invalidate();
    },
    [],
  );

  const googleSignIn = useCallback(async (credential: string) => {
    const res = await api.googleLogin(credential);
    setUser(res.user);
    setAdmin(res.admin);
    queryCache.invalidate();
  }, []);

  const signOut = useCallback(async () => {
    await api.logout();
    setUser(null);
    setAdmin(null);
    clearClientSessionData();
  }, []);

  const isAuthenticated = Boolean(user || admin);
  const isOwner = Boolean(admin || user?.role === 'admin');

  return (
    <OwnerContext.Provider
      value={useMemo(
        () => ({
          user,
          admin,
          isAuthenticated,
          isOwner,
          ready,
          signIn,
          register,
          googleSignIn,
          signOut,
          refreshAuth,
        }),
        [user, admin, isAuthenticated, isOwner, ready, signIn, register, googleSignIn, signOut, refreshAuth],
      )}
    >
      {children}
    </OwnerContext.Provider>
  );
}

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, setUnauthorizedHandler } from '../lib/api';
import type { Me, Role } from '../lib/types';

interface AuthState {
  me: Me | null;
  loading: boolean;
  setMe: (m: Me | null) => void;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
  can: (min: 'MEMBER' | 'ADMIN' | 'OWNER') => boolean;
}

const RANK: Record<Role, number> = { MEMBER: 1, ADMIN: 2, OWNER: 3, INDIVIDUAL: 3 };
const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try { setMe((await api.get<Me>('/auth/me')).data); } catch { setMe(null); } finally { setLoading(false); }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => setMe(null));
    refresh();
  }, [refresh]);

  const logout = async () => {
    try { await api.post('/auth/logout'); } finally { setMe(null); }
  };
  const can = (min: 'MEMBER' | 'ADMIN' | 'OWNER') => !!me && RANK[me.role] >= RANK[min];

  return <Ctx.Provider value={{ me, loading, setMe, refresh, logout, can }}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth outside provider');
  return c;
}

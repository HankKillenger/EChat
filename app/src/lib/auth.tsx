import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api, TOKEN_KEY } from './api';
import { wsClient } from './ws';
import type { User } from '@yueju/shared';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (
    phone: string,
    code: string,
    nickname?: string,
  ) => Promise<{ isNew: boolean }>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  // Bootstrap: restore the session from the stored token.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const token = await AsyncStorage.getItem(TOKEN_KEY);
        if (!token) return;
        const me = await api.me();
        if (cancelled) return;
        setUser(me);
        wsClient.connect(token);
      } catch {
        await AsyncStorage.removeItem(TOKEN_KEY);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(
    async (phone: string, code: string, nickname?: string) => {
      const result = await api.login(phone, code, nickname);
      await AsyncStorage.setItem(TOKEN_KEY, result.token);
      setUser(result.user);
      wsClient.connect(result.token);
      return { isNew: result.isNew };
    },
    [],
  );

  const logout = useCallback(async () => {
    await AsyncStorage.removeItem(TOKEN_KEY);
    wsClient.disconnect();
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, loading, login, logout }),
    [user, loading, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}

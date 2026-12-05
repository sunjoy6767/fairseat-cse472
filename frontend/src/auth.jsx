import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, setToken, setUnauthorizedHandler } from './api.js';

const STORAGE_KEY = 'fairseat.session';
const AuthContext = createContext(null);

function loadSession() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(() => {
    const s = loadSession();
    setToken(s?.token ?? null);
    return s;
  });

  const logout = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    setToken(null);
    setSession(null);
  }, []);

  const login = useCallback(async (studentId, password) => {
    const { data } = await api('/auth/login', { method: 'POST', body: { studentId, password } });
    const next = { token: data.token, student: data.student };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    setToken(next.token);
    setSession(next);
    return next;
  }, []);

  // Any 401 (expired token, server restarted with a new secret...) signs the user out.
  useEffect(() => setUnauthorizedHandler(logout), [logout]);

  const value = useMemo(() => ({ session, student: session?.student ?? null, login, logout }), [session, login, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}

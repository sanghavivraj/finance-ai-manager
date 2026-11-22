import { createContext, useContext, useEffect, useState } from 'react';
import api from '../services/api.js';
import { queryClient } from '../lib/queryClient.js';
const Ctx = createContext();

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [welcomeName, setWelcomeName] = useState(null); // set right after a new account is created

  useEffect(() => {
    if (localStorage.getItem('token')) {
      api.get('/auth/me').then(r => setUser(r.data)).catch(() => localStorage.removeItem('token'))
        .finally(() => setLoading(false));
    } else setLoading(false);
  }, []);

  const login = async (email, password) => {
    const { data } = await api.post('/auth/login', { email, password });
    queryClient.clear();                    // never show the previous account's cached numbers
    localStorage.setItem('token', data.token);
    setUser(data.user);
  };
  const register = async (name, email, password) => {
    const { data } = await api.post('/auth/register', { name, email, password });
    queryClient.clear();
    localStorage.setItem('token', data.token);
    setUser(data.user);
    setWelcomeName(data.user?.name || name); // triggers the welcome animation
  };
  const clearWelcome = () => setWelcomeName(null);
  const logout = () => { localStorage.removeItem('token'); queryClient.clear(); setUser(null); };

  return <Ctx.Provider value={{ user, loading, login, register, logout, setUser, welcomeName, clearWelcome }}>
    {children}
  </Ctx.Provider>;
}
export const useAuth = () => useContext(Ctx);
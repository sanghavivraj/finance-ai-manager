import axios from 'axios';

const api = axios.create({ baseURL: '/api' });

api.interceptors.request.use(cfg => {
  const t = localStorage.getItem('token');
  if (t) cfg.headers.Authorization = `Bearer ${t}`;
  return cfg;
});

// Remove error toasts, just return the error silently to console
api.interceptors.response.use(
  response => response,
  error => {
    // Expired / invalid session: clear token and go to login (but not for failed login attempts)
    const url = error.config?.url || '';
    if (error.response?.status === 401 && !url.startsWith('/auth/login') && !url.startsWith('/auth/register')) {
      localStorage.removeItem('token');
      if (!window.location.pathname.startsWith('/login')) window.location.assign('/login');
    }
    console.error('API Error:', error);
    return Promise.reject(error);
  }
);

export default api;
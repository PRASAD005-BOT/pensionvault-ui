import axios, { AxiosInstance } from 'axios';

const api: AxiosInstance = axios.create({
  baseURL: process.env.REACT_APP_API_URL || 'http://localhost:7000',
});

api.interceptors.request.use(cfg => {
  const token = localStorage.getItem('pv_token');
  if (token && cfg.headers) cfg.headers.Authorization = `Bearer ${token}`;
  return cfg;
});

api.interceptors.response.use(
  r => r,
  err => {
    if (err.response?.status === 401) {
      localStorage.removeItem('pv_token');
      localStorage.removeItem('pv_user');
      window.location.href = '/login';
    }
    if (!err.response) {
      // No HTTP response at all (connection refused, CORS, service down) — axios's
      // generic "Network Error" gives no useful detail, so surface something actionable.
      err.friendlyMessage = 'Cannot reach the server. It may still be starting up — please try again in a few seconds.';
    }
    return Promise.reject(err);
  }
);

export default api;

export const formatINR = (n: number | null | undefined): string =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n ?? 0);

export const formatDate = (d: string | null | undefined): string => {
  if (!d) return '—';
  let dateStr = String(d);
  if (dateStr.includes('T') && !dateStr.endsWith('Z') && !dateStr.includes('+') && !/-\d{2}:\d{2}$/.test(dateStr)) {
    dateStr += 'Z';
  }
  return new Date(dateStr).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

export const formatDateTime = (d: string | null | undefined): string => {
  if (!d) return '—';
  let dateStr = String(d);
  if (dateStr.includes('T') && !dateStr.endsWith('Z') && !dateStr.includes('+') && !/-\d{2}:\d{2}$/.test(dateStr)) {
    dateStr += 'Z';
  }
  return new Date(dateStr).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true });
};

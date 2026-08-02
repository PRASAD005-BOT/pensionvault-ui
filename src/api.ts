import axios, { AxiosInstance, AxiosRequestConfig } from 'axios';

// Extend AxiosRequestConfig so callers can opt out of the global error toast
declare module 'axios' {
  interface AxiosRequestConfig {
    _skipErrorToast?: boolean;
  }
}

const api: AxiosInstance = axios.create({
  baseURL: process.env.REACT_APP_API_URL || 'http://localhost:7000',
  withCredentials: true, // Enables browser to send and receive HttpOnly cookies across origins
});

api.interceptors.request.use(cfg => {
  const token = localStorage.getItem('pv_token');
  if (token && cfg.headers) cfg.headers.Authorization = `Bearer ${token}`;
  return cfg;
});

api.interceptors.response.use(
  r => {
    const method = r.config.method?.toLowerCase();
    const url = r.config.url?.toLowerCase() || '';
    
    // Intercept database writes (POST, PUT, DELETE, PATCH)
    if (method && ['post', 'put', 'patch', 'delete'].includes(method)) {
      let msg = 'Action completed successfully!';
      
      if (url.includes('/auth/login')) {
        msg = 'Logged in successfully!';
      } else if (url.includes('/auth/register')) {
        msg = 'Registration completed successfully!';
      } else if (url.includes('/members/self-enroll')) {
        msg = 'Profile submitted successfully for verification!';
      } else if (url.includes('/members') && method === 'post') {
        msg = 'Member enrolled successfully!';
      } else if (url.includes('/members') && method === 'put') {
        msg = 'Member details updated successfully!';
      } else if (url.includes('/remittances') && method === 'post') {
        msg = 'Contribution remittance submitted successfully!';
      } else if (url.includes('/claims') && method === 'post') {
        msg = 'Pension claim submitted successfully!';
      } else if (url.includes('/claims') && method === 'put') {
        msg = 'Claim status updated successfully!';
      } else if (url.includes('/portfolios')) {
        msg = method === 'post' ? 'Investment added successfully!' : 'Portfolio allocations updated successfully!';
      } else if (url.includes('/corpus')) {
        msg = method === 'post' ? 'Corpus record created successfully!' : 'Corpus record updated successfully!';
      } else if (url.includes('/shortfall-requests') && url.includes('/resolve')) {
        msg = 'Shortfall resolved successfully!';
      } else if (url.includes('/shortfall-requests') && url.includes('/reject')) {
        msg = 'Shortfall rejected successfully!';
      } else if (url.includes('/shortfall-requests') && method === 'post') {
        msg = 'Shortfall request raised successfully!';
      } else if (url.includes('/notifications/read-all')) {
        msg = 'All notifications marked as read!';
      } else {
        if (method === 'post') msg = 'Record created successfully!';
        else if (method === 'put' || method === 'patch') msg = 'Changes saved successfully!';
        else if (method === 'delete') msg = 'Record deleted successfully!';
      }

      if (typeof window !== 'undefined' && (window as any).showToast) {
        (window as any).showToast(msg, 'success');
      }
    }
    return r;
  },
  err => {
    if (err.response?.status === 401) {
      localStorage.removeItem('pv_token');
      localStorage.removeItem('pv_user');
      window.location.href = '/login';
    }
    if (!err.response) {
      err.friendlyMessage = 'Cannot reach the server. It may still be starting up — please try again in a few seconds.';
    }

    // Suppress toast for:
    //  1. Requests that explicitly opted out via _skipErrorToast
    //  2. Expected 404s on member profile-check endpoints (new members have no Member row yet)
    const url = (err.config?.url || '').toLowerCase();
    const status = err.response?.status;
    const isExpected404 =
      status === 404 &&
      (url.includes('/members/me') ||
       url.includes('/members/by-user/') ||
       url.includes('/annuity/requests/my'));

    const skipToast = err.config?._skipErrorToast || isExpected404;

    if (!skipToast) {
      // Trigger error toast for unexpected request failures
      const errorMsg = err.response?.data?.error || err.response?.data?.message || err.friendlyMessage || err.message || 'An error occurred.';
      if (typeof window !== 'undefined' && (window as any).showToast) {
        (window as any).showToast(errorMsg, 'error');
      }
    }

    return Promise.reject(err);
  }
);

export default api;

export const formatINR = (n: number | null | undefined, decimals: number = 0): string =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(n ?? 0);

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

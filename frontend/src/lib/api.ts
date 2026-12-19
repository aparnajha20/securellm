import axios, { AxiosError } from 'axios';

export const api = axios.create({
  baseURL: '/api',
  withCredentials: true,
  headers: { 'X-Requested-With': 'SecureLLM' }, // CSRF guard header required by the backend
  timeout: 60000,
});

let onUnauthorized: (() => void) | null = null;
export const setUnauthorizedHandler = (fn: () => void) => { onUnauthorized = fn; };

api.interceptors.response.use(
  (r) => r,
  (err: AxiosError) => {
    if (err.response?.status === 401 && !String(err.config?.url).startsWith('/auth/')) onUnauthorized?.();
    return Promise.reject(err);
  },
);

export function errMsg(e: unknown, fallback = 'Something went wrong'): string {
  const ax = e as AxiosError<{ error?: string }>;
  return ax?.response?.data?.error || (ax?.message === 'Network Error' ? 'Cannot reach the server' : fallback);
}

export function isPaymentRequired(e: unknown) {
  return (e as AxiosError)?.response?.status === 402;
}

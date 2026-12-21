import axios from 'axios';
import cacheStore from './cacheStore.js';

const API_BASE_URL =
  import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const MUTATING_METHODS = new Set(['post', 'put', 'patch', 'delete']);

// Lightweight toast event bus so interceptors & contexts can trigger toasts cleanly
const toastListeners = new Set();

export const toastBus = {
  emit(toast) {
    toastListeners.forEach((cb) =>
      cb({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        type: 'info',
        duration: 4000,
        ...toast,
      })
    );
  },
  subscribe(cb) {
    toastListeners.add(cb);
    return () => toastListeners.delete(cb);
  },
};

export function getAccessSecret() {
  try {
    return (
      localStorage.getItem('devpath_access_secret') ||
      import.meta.env.VITE_APP_ACCESS_SECRET ||
      ''
    );
  } catch {
    return import.meta.env.VITE_APP_ACCESS_SECRET || '';
  }
}

export function setAccessSecret(secret) {
  try {
    if (secret) {
      localStorage.setItem('devpath_access_secret', secret);
    } else {
      localStorage.removeItem('devpath_access_secret');
    }
  } catch {
    // Ignore
  }
}

function getInvalidationPrefixesForUrl(url = '') {
  if (
    url.startsWith('/roadmaps') ||
    url.startsWith('/tasks') ||
    url.startsWith('/days')
  ) {
    return ['/workspace', '/roadmaps', '/planner', '/calendar', '/analytics'];
  }
  if (url.startsWith('/planner')) {
    return ['/planner', '/workspace', '/calendar', '/roadmaps', '/analytics'];
  }
  if (url.startsWith('/dsa')) {
    return ['/dsa', '/revisions', '/analytics', '/workspace'];
  }
  if (url.startsWith('/revisions')) {
    return ['/revisions', '/workspace', '/calendar', '/planner'];
  }
  if (url.startsWith('/notes')) {
    return ['/notes', '/planner', '/revisions', '/projects'];
  }
  if (url.startsWith('/projects')) {
    return ['/projects', '/workspace', '/notes'];
  }
  if (url.startsWith('/focus')) {
    return ['/focus', '/analytics', '/calendar', '/workspace'];
  }
  if (url.startsWith('/calendar')) {
    return ['/calendar', '/workspace'];
  }
  if (url.startsWith('/settings')) {
    return ['/settings', '/workspace', '/analytics'];
  }
  return ['/workspace'];
}

export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const method = (config.method || 'get').toLowerCase();
  if (MUTATING_METHODS.has(method)) {
    const secret = getAccessSecret();
    if (secret) {
      config.headers['x-app-access-secret'] = secret;
    }
  }
  return config;
});

api.interceptors.response.use(
  (response) => {
    const method = (response.config?.method || 'get').toLowerCase();
    if (MUTATING_METHODS.has(method)) {
      const url = response.config?.url || '';
      const prefixes = getInvalidationPrefixesForUrl(url);
      cacheStore.invalidatePrefixes(prefixes);
    }
    return response;
  },
  (error) => {
    const status = error.response?.status;
    const method = (error.config?.method || 'get').toLowerCase();

    if (MUTATING_METHODS.has(method) && (status === 401 || status === 403)) {
      toastBus.emit({
        type: 'error',
        title: 'Access Secret Required',
        message:
          'Authentication failed (401/403). Please verify your x-app-access-secret in Settings.',
        duration: 6000,
      });
    }

    return Promise.reject(error);
  }
);

export function extractErrorMessage(err, fallback = 'Something went wrong.') {
  return (
    err?.response?.data?.error?.message ||
    err?.message ||
    fallback
  );
}

export default api;

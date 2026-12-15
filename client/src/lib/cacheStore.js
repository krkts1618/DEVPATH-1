const STORAGE_PREFIX = 'devpath_v2_swr:';
const DEFAULT_TTL_MS = 10 * 60 * 1000;

const memoryMap = new Map();
const subscribers = new Map();
const invalidationListeners = new Set();

function loadFromStorage(key) {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + key);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return undefined;
    if (parsed.expiresAt && parsed.expiresAt < Date.now()) {
      localStorage.removeItem(STORAGE_PREFIX + key);
      return undefined;
    }
    return parsed;
  } catch {
    return undefined;
  }
}

function saveToStorage(key, entry) {
  try {
    localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(entry));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

function removeFromStorage(key) {
  try {
    localStorage.removeItem(STORAGE_PREFIX + key);
  } catch {
    // Ignore storage errors
  }
}

function notifyKey(key, data) {
  const subs = subscribers.get(key);
  if (subs) {
    subs.forEach((cb) => cb(data));
  }
}

export const cacheStore = {
  getSync(key) {
    if (!key) return undefined;
    const mem = memoryMap.get(key);
    if (mem) {
      if (mem.expiresAt <= Date.now()) {
        memoryMap.delete(key);
        removeFromStorage(key);
        return undefined;
      }
      return mem.data;
    }

    const stored = loadFromStorage(key);
    if (stored) {
      memoryMap.set(key, stored);
      return stored.data;
    }
    return undefined;
  },

  set(key, data, ttlMs = DEFAULT_TTL_MS) {
    if (!key) return data;
    const entry = {
      data,
      updatedAt: Date.now(),
      expiresAt: Date.now() + ttlMs,
    };
    memoryMap.set(key, entry);
    saveToStorage(key, entry);
    notifyKey(key, data);
    return data;
  },

  mutate(key, updater) {
    const current = this.getSync(key);
    const nextData =
      typeof updater === 'function' ? updater(current) : updater;
    return this.set(key, nextData);
  },

  invalidatePrefix(prefix) {
    for (const key of Array.from(memoryMap.keys())) {
      if (key.startsWith(prefix)) {
        memoryMap.delete(key);
      }
    }
    try {
      for (let i = localStorage.length - 1; i >= 0; i -= 1) {
        const storageKey = localStorage.key(i);
        if (storageKey && storageKey.startsWith(STORAGE_PREFIX + prefix)) {
          localStorage.removeItem(storageKey);
        }
      }
    } catch {
      // Ignore storage iteration issues
    }
    invalidationListeners.forEach((cb) => cb(prefix));
  },

  invalidatePrefixes(prefixes = []) {
    prefixes.forEach((prefix) => this.invalidatePrefix(prefix));
  },

  subscribe(key, callback) {
    if (!subscribers.has(key)) {
      subscribers.set(key, new Set());
    }
    subscribers.get(key).add(callback);
    return () => {
      const subs = subscribers.get(key);
      if (subs) {
        subs.delete(callback);
        if (subs.size === 0) subscribers.delete(key);
      }
    };
  },

  onInvalidate(callback) {
    invalidationListeners.add(callback);
    return () => invalidationListeners.delete(callback);
  },

  clearAll() {
    memoryMap.clear();
    try {
      for (let i = localStorage.length - 1; i >= 0; i -= 1) {
        const storageKey = localStorage.key(i);
        if (storageKey && storageKey.startsWith(STORAGE_PREFIX)) {
          localStorage.removeItem(storageKey);
        }
      }
    } catch {
      // Ignore
    }
  },
};

// Client-side IST (UTC+05:30) helpers immune to browser timezone
const IST_OFFSET_MS = 330 * 60 * 1000;

export function getClientISTDateString(date = new Date()) {
  const shifted = new Date(date.getTime() + IST_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addClientISTDays(istDateStr, days) {
  const [y, m, d] = istDateStr.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  utc.setUTCDate(utc.getUTCDate() + days);
  const yy = utc.getUTCFullYear();
  const mm = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(utc.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function getClientISTDayOfWeek(istDateStr) {
  const [y, m, d] = istDateStr.split('-').map(Number);
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return day === 0 ? 7 : day; // 1=Mon .. 7=Sun
}

export function getClientISTWeekKey(istDateStr) {
  if (!istDateStr) return '';
  const [y, m, d] = istDateStr.split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1, d));
  const dayNum = target.getUTCDay() || 7;
  target.setUTCDate(target.getUTCDate() + 4 - dayNum);
  const isoYear = target.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const weekNo = Math.ceil(((target.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${isoYear}-W${String(weekNo).padStart(2, '0')}`;
}

export function getClientISTGreeting(date = new Date()) {
  const shifted = new Date(date.getTime() + IST_OFFSET_MS);
  const hour = shifted.getUTCHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function formatISTDisplayDate(istDateStr) {
  if (!istDateStr) return '';
  const [y, m, d] = istDateStr.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  return utc.toLocaleDateString('en-IN', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export default cacheStore;

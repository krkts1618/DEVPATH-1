const DEFAULT_TTL_MS = 5 * 60 * 1000; // 5 minutes
const MAX_CACHE_ENTRIES = 1000;

class QueryCache {
  constructor() {
    this.store = new Map();
    this.hits = 0;
    this.misses = 0;
  }

  get(key) {
    const entry = this.store.get(key);
    if (!entry) {
      this.misses += 1;
      return undefined;
    }
    if (entry.expiresAt <= Date.now()) {
      this.store.delete(key);
      this.misses += 1;
      return undefined;
    }
    this.hits += 1;
    return entry.value;
  }

  set(key, value, ttlMs = DEFAULT_TTL_MS) {
    if (this.store.size >= MAX_CACHE_ENTRIES && !this.store.has(key)) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, {
      value,
      expiresAt: Date.now() + ttlMs,
    });
    return value;
  }

  del(key) {
    return this.store.delete(key);
  }

  invalidatePrefix(prefix) {
    let removed = 0;
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) {
        this.store.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  invalidatePrefixes(prefixes = []) {
    let removed = 0;
    for (const prefix of prefixes) {
      removed += this.invalidatePrefix(prefix);
    }
    return removed;
  }

  clear() {
    this.store.clear();
  }

  async getOrSet(key, fetcher, ttlMs = DEFAULT_TTL_MS) {
    const cached = this.get(key);
    if (cached !== undefined) {
      return cached;
    }
    const fresh = await fetcher();
    this.set(key, fresh, ttlMs);
    return fresh;
  }

  getStats() {
    return {
      size: this.store.size,
      hits: this.hits,
      misses: this.misses,
    };
  }
}

export const queryCache = new QueryCache();

export const CACHE_PREFIXES = {
  WORKSPACE: 'workspace:',
  ANALYTICS: 'analytics:',
  ROADMAPS: 'roadmaps:',
  PLANNER: 'planner:',
  DSA: 'dsa:',
  REVISIONS: 'revisions:',
  NOTES: 'notes:',
  PROJECTS: 'projects:',
  FOCUS: 'focus:',
  CALENDAR: 'calendar:',
  SETTINGS: 'settings:',
};

export function invalidateWorkspaceRelated() {
  queryCache.invalidatePrefixes([
    CACHE_PREFIXES.WORKSPACE,
    CACHE_PREFIXES.ANALYTICS,
    CACHE_PREFIXES.PLANNER,
    CACHE_PREFIXES.CALENDAR,
  ]);
}

export default queryCache;

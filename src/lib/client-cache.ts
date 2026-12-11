"use client";

interface CacheEntry<T> {
  data: T;
  updatedAt: number;
}

const memoryCache = new Map<string, CacheEntry<unknown>>();
const inflightRequests = new Map<string, Promise<unknown>>();

const DEFAULT_MAX_AGE_MS = 120_000;

export function getCachedApi<T>(
  key: string,
  maxAgeMs = DEFAULT_MAX_AGE_MS
): T | null {
  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.updatedAt > maxAgeMs) {
    memoryCache.delete(key);
    return null;
  }
  return entry.data as T;
}

export function setCachedApi<T>(key: string, data: T): void {
  memoryCache.set(key, { data, updatedAt: Date.now() });
}

export function clearApiCache(prefix?: string): void {
  if (!prefix) {
    memoryCache.clear();
    return;
  }
  for (const key of memoryCache.keys()) {
    if (key.startsWith(prefix)) {
      memoryCache.delete(key);
    }
  }
}

export async function fetchJsonCached<T>(
  url: string
): Promise<{ ok: boolean; status: number; data: T }> {
  const existing = inflightRequests.get(url);
  if (existing) {
    return existing as Promise<{ ok: boolean; status: number; data: T }>;
  }

  const reqPromise = (async () => {
    const res = await fetch(url, { cache: "no-store" });
    const data = (await res.json()) as T;
    if (res.ok) {
      setCachedApi(url, data);
    }
    return { ok: res.ok, status: res.status, data };
  })();

  inflightRequests.set(url, reqPromise);
  try {
    return await reqPromise;
  } finally {
    inflightRequests.delete(url);
  }
}

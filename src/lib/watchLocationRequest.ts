/**
 * Transient on-demand location request store (`watch:loc_req:{usersId}:{takecareId}`).
 * TTL = 60s so the watch polls and uploads immediately while a caregiver is
 * actively viewing `/location` or `/navigation`, then automatically reverts
 * to normal 3-state AFE rules when the page is closed.
 *
 * Priority: Upstash Redis -> ioredis (REDIS_URL) -> in-memory Map fallback.
 */
const REQUEST_TTL_SEC = 60;
const REQUEST_TTL_MS = REQUEST_TTL_SEC * 1000;

interface MemoryEntry {
  requestedAt: number;
  expiresAt: number;
}

export interface WatchLocationRequestStatus {
  requested: boolean;
  requestedAt: number | null;
}

interface GlobalStoreHolder {
  __watchLocReqMemory?: Map<string, MemoryEntry>;
  __watchLocReqUpstash?: import('@upstash/redis').Redis;
  __watchLocReqIoredis?: import('ioredis').default;
}

const globalHolder = globalThis as unknown as GlobalStoreHolder;

function keyFor(usersId: number, takecareId: number): string {
  return `watch:loc_req:${usersId}:${takecareId}`;
}

function getMemoryMap(): Map<string, MemoryEntry> {
  if (!globalHolder.__watchLocReqMemory) {
    globalHolder.__watchLocReqMemory = new Map<string, MemoryEntry>();
  }
  return globalHolder.__watchLocReqMemory;
}

function getUpstashClient(): import('@upstash/redis').Redis | null {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;

  if (!globalHolder.__watchLocReqUpstash) {
    const { Redis } = require('@upstash/redis') as typeof import('@upstash/redis');
    globalHolder.__watchLocReqUpstash = new Redis({ url, token });
  }
  return globalHolder.__watchLocReqUpstash;
}

function getIoredisClient(): import('ioredis').default | null {
  const redisUrl = process.env.REDIS_URL;
  if (!redisUrl) return null;

  if (!globalHolder.__watchLocReqIoredis) {
    const Redis = require('ioredis') as typeof import('ioredis').default;
    const client = new Redis(redisUrl, {
      family: 0,
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableReadyCheck: false,
    });
    client.on('error', (err) => {
      console.warn('[watchLocationRequest] ioredis error:', err.message);
    });
    globalHolder.__watchLocReqIoredis = client;
  }
  return globalHolder.__watchLocReqIoredis;
}

export async function markWatchLocationRequested(
  usersId: number,
  takecareId: number
): Promise<void> {
  if (!Number.isInteger(usersId) || usersId <= 0 || !Number.isInteger(takecareId) || takecareId <= 0) {
    return;
  }

  const key = keyFor(usersId, takecareId);
  const now = Date.now();
  const value = String(now);

  try {
    const upstash = getUpstashClient();
    if (upstash) {
      await upstash.set(key, value, { ex: REQUEST_TTL_SEC });
      return;
    }

    const ioredis = getIoredisClient();
    if (ioredis) {
      await ioredis.set(key, value, 'EX', REQUEST_TTL_SEC);
      return;
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn('[watchLocationRequest] mark failed, falling back to memory:', message);
  }

  getMemoryMap().set(key, {
    requestedAt: now,
    expiresAt: now + REQUEST_TTL_MS,
  });
}

export async function getWatchLocationRequest(
  usersId: number,
  takecareId: number
): Promise<WatchLocationRequestStatus> {
  if (!Number.isInteger(usersId) || usersId <= 0 || !Number.isInteger(takecareId) || takecareId <= 0) {
    return { requested: false, requestedAt: null };
  }

  const key = keyFor(usersId, takecareId);

  try {
    const upstash = getUpstashClient();
    if (upstash) {
      const raw = await upstash.get<string | number | null>(key);
      const parsed = raw !== null && raw !== undefined ? Number(raw) : NaN;
      return Number.isFinite(parsed)
        ? { requested: true, requestedAt: parsed }
        : { requested: false, requestedAt: null };
    }

    const ioredis = getIoredisClient();
    if (ioredis) {
      const raw = await ioredis.get(key);
      const parsed = raw !== null ? Number(raw) : NaN;
      return Number.isFinite(parsed)
        ? { requested: true, requestedAt: parsed }
        : { requested: false, requestedAt: null };
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn('[watchLocationRequest] get failed, checking memory:', message);
  }

  const map = getMemoryMap();
  const entry = map.get(key);
  if (!entry) {
    return { requested: false, requestedAt: null };
  }
  if (Date.now() > entry.expiresAt) {
    map.delete(key);
    return { requested: false, requestedAt: null };
  }
  return { requested: true, requestedAt: entry.requestedAt };
}

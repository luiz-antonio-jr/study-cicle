export const MAX_ENTITY_ID_LENGTH = 64;
export const EPOCH_ISO = '1970-01-01T00:00:00.000Z';

function generateFallbackToken(): string {
  const timePart = Date.now().toString(36);
  const randA = Math.random().toString(36).slice(2, 10);
  const randB = Math.random().toString(36).slice(2, 10);
  return `${timePart}-${randA}-${randB}`;
}

export function createEntityId(prefix?: string): string {
  const randomUuid =
    typeof globalThis !== 'undefined' && typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : null;

  const core = randomUuid ?? generateFallbackToken();
  const normalizedPrefix = prefix?.trim();
  const candidate = normalizedPrefix ? `${normalizedPrefix}-${core}` : core;
  return candidate.slice(0, MAX_ENTITY_ID_LENGTH);
}

export function isValidIsoTimestamp(value: unknown): value is string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return false;
  }
  const ms = Date.parse(value);
  return Number.isFinite(ms);
}

export function normalizeIsoTimestamp(value: unknown, fallback: string = EPOCH_ISO): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return fallback;
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return fallback;
  }
  return parsed.toISOString();
}

export function parseTimestampMs(value: string): number {
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : 0;
}

export function compareIsoTimestamps(a: string, b: string): number {
  const aMs = parseTimestampMs(a);
  const bMs = parseTimestampMs(b);
  if (aMs < bMs) {
    return -1;
  }
  if (aMs > bMs) {
    return 1;
  }
  return 0;
}

export function latestIsoTimestamp(a: string, b: string): string {
  return compareIsoTimestamps(a, b) >= 0 ? normalizeIsoTimestamp(a) : normalizeIsoTimestamp(b);
}

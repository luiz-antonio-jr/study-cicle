import { describe, expect, it, vi } from 'vitest';
import {
  compareIsoTimestamps,
  createEntityId,
  EPOCH_ISO,
  isValidIsoTimestamp,
  latestIsoTimestamp,
  MAX_ENTITY_ID_LENGTH,
  normalizeIsoTimestamp,
} from './ids';

describe('ids and timestamp helpers', () => {
  it('generates unique UUID-based ids with optional prefix within max length', () => {
    const bareA = createEntityId();
    const bareB = createEntityId();
    expect(bareA).not.toBe(bareB);
    expect(bareA.length).toBeGreaterThan(10);
    expect(bareA.length).toBeLessThanOrEqual(MAX_ENTITY_ID_LENGTH);

    const prefixed = createEntityId('subj');
    expect(prefixed).toMatch(/^subj-/);
    expect(prefixed.length).toBeLessThanOrEqual(MAX_ENTITY_ID_LENGTH);

    const longPrefix = createEntityId('x'.repeat(80));
    expect(longPrefix.length).toBe(MAX_ENTITY_ID_LENGTH);
  });

  it('falls back cleanly when crypto.randomUUID is unavailable', () => {
    const originalCrypto = globalThis.crypto;
    vi.stubGlobal('crypto', {});
    try {
      const id = createEntityId('prof');
      expect(id).toMatch(/^prof-/);
      expect(id.length).toBeLessThanOrEqual(MAX_ENTITY_ID_LENGTH);
    } finally {
      vi.stubGlobal('crypto', originalCrypto);
    }
  });

  it('validates, normalizes, and compares ISO timestamps deterministically', () => {
    expect(isValidIsoTimestamp('2026-05-01T12:00:00.000Z')).toBe(true);
    expect(isValidIsoTimestamp('2026-05-01')).toBe(true);
    expect(isValidIsoTimestamp('')).toBe(false);
    expect(isValidIsoTimestamp('not-a-date')).toBe(false);
    expect(isValidIsoTimestamp(123)).toBe(false);

    expect(normalizeIsoTimestamp('2026-05-01T12:00:00Z')).toBe('2026-05-01T12:00:00.000Z');
    expect(normalizeIsoTimestamp('invalid')).toBe(EPOCH_ISO);
    expect(normalizeIsoTimestamp(undefined, '2026-01-01T00:00:00.000Z')).toBe(
      '2026-01-01T00:00:00.000Z',
    );

    expect(compareIsoTimestamps('2026-05-01T10:00:00.000Z', '2026-05-01T12:00:00.000Z')).toBe(-1);
    expect(compareIsoTimestamps('2026-05-01T12:00:00.000Z', '2026-05-01T10:00:00.000Z')).toBe(1);
    expect(compareIsoTimestamps('2026-05-01T12:00:00.000Z', '2026-05-01T12:00:00Z')).toBe(0);
    expect(compareIsoTimestamps('invalid', '2026-05-01T12:00:00.000Z')).toBe(-1);

    expect(latestIsoTimestamp('2026-05-01T10:00:00.000Z', '2026-05-02T08:00:00.000Z')).toBe(
      '2026-05-02T08:00:00.000Z',
    );
  });
});

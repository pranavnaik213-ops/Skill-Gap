import { describe, expect, it } from 'vitest';
import {
  validateExternalUrl,
  validateProvenance,
  validateRecordBatch,
} from './validator.js';
import type { DataProvenance } from '../shared/types.js';

function makeValidProvenance(overrides: Partial<DataProvenance> = {}): DataProvenance {
  const now = new Date('2026-12-05T10:00:00.000Z').toISOString();
  return {
    source_name: 'ESCO',
    source_url: 'https://esco.ec.europa.eu/en/classification/occupation',
    retrieved_at: now,
    last_verified_at: now,
    data_category: 'occupation',
    region: 'EU',
    license_or_usage: 'European Commission ESCO Public API',
    verification_status: 'verified',
    ...overrides,
  };
}

describe('validateExternalUrl', () => {
  it('accepts valid https URLs', () => {
    expect(validateExternalUrl('https://www.freecodecamp.org/learn/')).toEqual({ valid: true });
  });

  it('rejects placeholder and local hosts', () => {
    expect(validateExternalUrl('https://example.com/course').valid).toBe(false);
    expect(validateExternalUrl('http://localhost:3000/api').valid).toBe(false);
    expect(validateExternalUrl('ftp://files.example.org/data').valid).toBe(false);
  });
});

describe('validateProvenance', () => {
  it('rejects hardcoded example timestamp', () => {
    const issues = validateProvenance(
      'rec-1',
      makeValidProvenance({ retrieved_at: 'actual_timestamp' }),
      Date.parse('2026-12-05T12:00:00.000Z'),
    );
    expect(issues.some((i) => i.field === 'provenance.retrieved_at' && i.severity === 'error')).toBe(
      true,
    );
  });

  it('flags stale records beyond maxFreshnessHours', () => {
    const oldTime = '2026-11-01T00:00:00.000Z';
    const issues = validateProvenance(
      'rec-2',
      makeValidProvenance({ retrieved_at: oldTime, last_verified_at: oldTime }),
      Date.parse('2026-12-05T12:00:00.000Z'),
      24 * 7,
    );
    expect(issues.some((i) => i.rule === 'freshness_check' && i.severity === 'error')).toBe(
      true,
    );
  });

  it('rejects expired records', () => {
    const issues = validateProvenance(
      'rec-3',
      makeValidProvenance({ verification_status: 'expired' }),
      Date.parse('2026-12-05T12:00:00.000Z'),
    );
    expect(issues.some((i) => i.rule === 'expired_listing' && i.severity === 'error')).toBe(true);
  });
});

describe('validateRecordBatch', () => {
  it('filters out duplicates and invalid URLs while keeping valid records', () => {
    const nowMs = Date.parse('2026-12-05T12:00:00.000Z');
    const records = [
      {
        id: '1',
        url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript',
        provenance: makeValidProvenance({
          source_name: 'MDN',
          source_url: 'https://developer.mozilla.org/',
        }),
      },
      {
        id: '2',
        url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript', // duplicate
        provenance: makeValidProvenance({
          source_name: 'MDN',
          source_url: 'https://developer.mozilla.org/',
        }),
      },
      {
        id: '3',
        url: 'https://example.com/fake-course', // placeholder domain
        provenance: makeValidProvenance(),
      },
    ];

    const { valid, report } = validateRecordBatch(records, {
      getCanonicalKey: (r) => r.url,
      getPrimaryUrl: (r) => r.url,
      nowMs,
    });

    expect(valid).toHaveLength(1);
    expect(valid[0]?.id).toBe('1');
    expect(report.rejected_records).toBe(2);
    expect(report.duplicate_count).toBe(1);
  });
});

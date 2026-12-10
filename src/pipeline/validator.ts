import { isIP } from 'node:net';
import type {
  DataProvenance,
  ValidationIssue,
  ValidationReport,
} from '../shared/types.js';

const FORBIDDEN_PLACEHOLDER_HOSTS = new Set([
  'example.com',
  'example.org',
  'example.net',
  'placeholder.com',
  'fake.com',
  'mock.com',
  'demo.com',
  'test.local',
  'localhost',
  '127.0.0.1',
  '0.0.0.0',
]);

const DEFAULT_MAX_FRESHNESS_HOURS = 24 * 7; // 7 days

export function isValidIsoTimestamp(value: string): boolean {
  if (!value || value === 'actual_timestamp') return false;
  const parsed = Date.parse(value);
  return !Number.isNaN(parsed) && /^\d{4}-\d{2}-\d{2}T/.test(value);
}

export function validateExternalUrl(rawUrl: string): { valid: boolean; reason?: string } {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { valid: false, reason: 'URL is empty or missing' };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { valid: false, reason: 'Malformed URL syntax' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { valid: false, reason: `Unsupported protocol: ${parsed.protocol}` };
  }

  const hostname = parsed.hostname.toLowerCase();
  if (isIP(hostname)) {
    return { valid: false, reason: 'IP-address URLs are not accepted as external sources' };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, reason: 'URLs containing embedded credentials are not accepted' };
  }
  if (FORBIDDEN_PLACEHOLDER_HOSTS.has(hostname) || hostname.endsWith('.example')) {
    return { valid: false, reason: `Disallowed placeholder/local host: ${hostname}` };
  }

  return { valid: true };
}

export function validateProvenance(
  recordId: string,
  provenance: DataProvenance | undefined,
  nowMs: number = Date.now(),
  maxFreshnessHours: number = DEFAULT_MAX_FRESHNESS_HOURS,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  if (!provenance) {
    issues.push({
      record_id: recordId,
      field: 'provenance',
      rule: 'schema_validation',
      severity: 'error',
      message: 'Missing provenance metadata',
    });
    return issues;
  }

  const requiredStrings: Array<keyof DataProvenance> = [
    'source_name',
    'source_url',
    'retrieved_at',
    'last_verified_at',
    'data_category',
    'region',
    'license_or_usage',
    'verification_status',
  ];

  for (const field of requiredStrings) {
    const val = provenance[field];
    if (typeof val !== 'string' || val.trim().length === 0) {
      issues.push({
        record_id: recordId,
        field: `provenance.${field}`,
        rule: 'source_attribution',
        severity: 'error',
        message: `Missing or empty provenance field: ${field}`,
      });
    }
  }

  const urlCheck = validateExternalUrl(provenance.source_url);
  if (!urlCheck.valid) {
    issues.push({
      record_id: recordId,
      field: 'provenance.source_url',
      rule: 'url_validation',
      severity: 'error',
      message: urlCheck.reason ?? 'Invalid source_url',
    });
  }

  if (!isValidIsoTimestamp(provenance.retrieved_at)) {
    issues.push({
      record_id: recordId,
      field: 'provenance.retrieved_at',
      rule: 'schema_validation',
      severity: 'error',
      message: 'retrieved_at must be a real ISO-8601 timestamp generated at ingestion',
    });
  }

  if (!isValidIsoTimestamp(provenance.last_verified_at)) {
    issues.push({
      record_id: recordId,
      field: 'provenance.last_verified_at',
      rule: 'schema_validation',
      severity: 'error',
      message: 'last_verified_at must be a real ISO-8601 timestamp',
    });
  } else {
    const verifiedMs = Date.parse(provenance.last_verified_at);
    const ageHours = (nowMs - verifiedMs) / (1000 * 60 * 60);
    if (verifiedMs > nowMs + 5 * 60 * 1000) {
      issues.push({
        record_id: recordId,
        field: 'provenance.last_verified_at',
        rule: 'schema_validation',
        severity: 'error',
        message: 'last_verified_at cannot be in the future',
      });
    } else if (ageHours > maxFreshnessHours) {
      issues.push({
        record_id: recordId,
        field: 'provenance.last_verified_at',
        rule: 'freshness_check',
        severity: 'error',
        message: `Record is stale (${Math.round(ageHours)}h since last verification; threshold ${maxFreshnessHours}h)`,
      });
    }
  }

  if (isValidIsoTimestamp(provenance.retrieved_at) && Date.parse(provenance.retrieved_at) > nowMs + 5 * 60 * 1000) {
    issues.push({
      record_id: recordId,
      field: 'provenance.retrieved_at',
      rule: 'schema_validation',
      severity: 'error',
      message: 'retrieved_at cannot be in the future',
    });
  }

  if (provenance.verification_status !== 'verified') {
    issues.push({
      record_id: recordId,
      field: 'provenance.verification_status',
      rule: 'source_attribution',
      severity: 'error',
      message: 'Only verified records may be displayed as verified data',
    });
  }

  if (provenance.verification_status === 'expired') {
    issues.push({
      record_id: recordId,
      field: 'provenance.verification_status',
      rule: 'expired_listing',
      severity: 'error',
      message: 'Record is marked expired and cannot be served as live',
    });
  }

  return issues;
}

export interface ProvenancedRecord {
  id: string;
  provenance: DataProvenance;
}

export function validateRecordBatch<T extends ProvenancedRecord>(
  records: T[],
  options: {
    getCanonicalKey: (record: T) => string;
    getPrimaryUrl?: (record: T) => string;
    maxFreshnessHours?: number;
    nowMs?: number;
  },
): { valid: T[]; report: ValidationReport } {
  const nowMs = options.nowMs ?? Date.now();
  const maxFreshnessHours = options.maxFreshnessHours ?? DEFAULT_MAX_FRESHNESS_HOURS;
  const seenKeys = new Set<string>();
  const issues: ValidationIssue[] = [];
  const valid: T[] = [];
  let staleCount = 0;
  let duplicateCount = 0;

  for (const record of records) {
    const recordIssues: ValidationIssue[] = [];

    if (typeof record.id !== 'string' || record.id.trim().length === 0) {
      recordIssues.push({
        record_id: '(unknown)',
        field: 'id',
        rule: 'schema_validation',
        severity: 'error',
        message: 'Record missing id',
      });
    }

    const rawCanonicalKey = options.getCanonicalKey(record);
    const canonicalKey = typeof rawCanonicalKey === 'string' ? rawCanonicalKey.trim().toLowerCase() : '';
    if (!canonicalKey) {
      recordIssues.push({
        record_id: record.id || '(unknown)',
        field: 'canonical_key',
        rule: 'schema_validation',
        severity: 'error',
        message: 'Record is missing its canonical identity field',
      });
    } else if (seenKeys.has(canonicalKey)) {
      duplicateCount += 1;
      recordIssues.push({
        record_id: record.id,
        field: 'canonical_key',
        rule: 'duplicate_detection',
        severity: 'error',
        message: `Duplicate record detected for key: ${canonicalKey}`,
      });
    } else if (canonicalKey) {
      seenKeys.add(canonicalKey);
    }

    if (options.getPrimaryUrl) {
      const primaryUrl = options.getPrimaryUrl(record);
      const primaryUrlCheck = validateExternalUrl(primaryUrl);
      if (!primaryUrlCheck.valid) {
        recordIssues.push({
          record_id: record.id,
          field: 'url',
          rule: 'url_validation',
          severity: 'error',
          message: primaryUrlCheck.reason ?? 'Invalid primary URL',
        });
      }
    }

    const provenanceIssues = validateProvenance(
      record.id,
      record.provenance,
      nowMs,
      maxFreshnessHours,
    );
    recordIssues.push(...provenanceIssues);

    if (recordIssues.some((i) => i.rule === 'freshness_check')) {
      staleCount += 1;
    }

    issues.push(...recordIssues);

    const hasBlockingError = recordIssues.some((i) => i.severity === 'error');
    if (!hasBlockingError) {
      valid.push(record);
    }
  }

  return {
    valid,
    report: {
      checked_at: new Date(nowMs).toISOString(),
      total_records: records.length,
      valid_records: valid.length,
      rejected_records: records.length - valid.length,
      stale_records: staleCount,
      duplicate_count: duplicateCount,
      issues,
    },
  };
}

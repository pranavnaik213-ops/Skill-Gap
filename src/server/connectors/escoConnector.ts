import { validateRecordBatch } from '../../pipeline/validator.js';
import type {
  ApiResult,
  OccupationRecord,
  SkillRecord,
} from '../../shared/types.js';

const ESCO_BASE = 'https://ec.europa.eu/esco/api';
const REQUEST_TIMEOUT_MS = 10000;

interface EscoSearchItem {
  uri?: string;
  title?: string;
  preferredLabel?: Record<string, string>;
  description?: Record<string, { literal?: string }>;
  _links?: {
    self?: { href?: string };
  };
}

interface EscoSearchResponse {
  _embedded?: {
    results?: EscoSearchItem[];
  };
}

export async function searchEscoOccupations(
  query: string,
  lastSuccessfulUpdate: string | null,
  fetchFn: typeof fetch = fetch,
): Promise<ApiResult<OccupationRecord>> {
  const trimmed = query.trim();
  const checkedAt = new Date().toISOString();

  if (!trimmed) {
    return {
      ok: true,
      data: [],
      provenance_summary: { total: 0, verified: 0, retrieved_at: checkedAt },
    };
  }

  const url = `${ESCO_BASE}/search?text=${encodeURIComponent(trimmed)}&type=occupation&language=en&limit=12`;

  try {
    const response = await fetchFn(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      return {
        ok: false,
        unavailable: {
          status: 'unavailable',
          source_name: 'ESCO',
          source_url: 'https://esco.ec.europa.eu/',
          data_category: 'occupation',
          reason: `ESCO API returned HTTP ${response.status} ${response.statusText}`,
          last_successful_update: lastSuccessfulUpdate,
          retryable: true,
          checked_at: checkedAt,
        },
      };
    }

    const payload = (await response.json()) as EscoSearchResponse;
    const rawItems = payload._embedded?.results ?? [];
    const retrievedAt = new Date().toISOString();

    const mapped: OccupationRecord[] = rawItems
      .filter((item): item is EscoSearchItem & { uri: string } =>
        typeof item.uri === 'string' &&
        Boolean(item.uri.trim()) &&
        Boolean(item.title?.trim() || item.preferredLabel?.en?.trim()),
      )
      .map((item) => {
        const title = item.title?.trim() || item.preferredLabel?.en?.trim() || '';
        const description = item.description?.en?.literal ?? '';
        const sourceUrl = item._links?.self?.href ?? item.uri;

        return {
          id: item.uri,
          uri: item.uri,
          title,
          description,
          alternative_labels: [],
          provenance: {
            source_name: 'ESCO',
            source_url: sourceUrl.startsWith('http') ? sourceUrl : 'https://esco.ec.europa.eu/',
            retrieved_at: retrievedAt,
            last_verified_at: retrievedAt,
            data_category: 'occupation',
            region: 'EU',
            license_or_usage: 'European Commission ESCO Public API',
            verification_status: 'verified',
          },
        };
      });

    const { valid } = validateRecordBatch(mapped, {
      getCanonicalKey: (r) => r.uri,
      getPrimaryUrl: (r) => r.provenance.source_url,
    });

    return {
      ok: true,
      data: valid,
      provenance_summary: {
        total: valid.length,
        verified: valid.filter((r) => r.provenance.verification_status === 'verified').length,
        retrieved_at: retrievedAt,
      },
    };
  } catch (err) {
    return {
      ok: false,
      unavailable: {
        status: 'unavailable',
        source_name: 'ESCO',
        source_url: 'https://esco.ec.europa.eu/',
        data_category: 'occupation',
        reason: err instanceof Error ? err.message : 'Failed to reach ESCO API',
        last_successful_update: lastSuccessfulUpdate,
        retryable: true,
        checked_at: checkedAt,
      },
    };
  }
}

export async function searchEscoSkills(
  query: string,
  lastSuccessfulUpdate: string | null,
  fetchFn: typeof fetch = fetch,
): Promise<ApiResult<SkillRecord>> {
  const trimmed = query.trim();
  const checkedAt = new Date().toISOString();

  if (!trimmed) {
    return {
      ok: true,
      data: [],
      provenance_summary: { total: 0, verified: 0, retrieved_at: checkedAt },
    };
  }

  const url = `${ESCO_BASE}/search?text=${encodeURIComponent(trimmed)}&type=skill&language=en&limit=12`;

  try {
    const response = await fetchFn(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      return {
        ok: false,
        unavailable: {
          status: 'unavailable',
          source_name: 'ESCO',
          source_url: 'https://esco.ec.europa.eu/',
          data_category: 'skill',
          reason: `ESCO API returned HTTP ${response.status} ${response.statusText}`,
          last_successful_update: lastSuccessfulUpdate,
          retryable: true,
          checked_at: checkedAt,
        },
      };
    }

    const payload = (await response.json()) as EscoSearchResponse;
    const rawItems = payload._embedded?.results ?? [];
    const retrievedAt = new Date().toISOString();

    const mapped: SkillRecord[] = rawItems
      .filter((item): item is EscoSearchItem & { uri: string } =>
        typeof item.uri === 'string' &&
        Boolean(item.uri.trim()) &&
        Boolean(item.title?.trim() || item.preferredLabel?.en?.trim()),
      )
      .map((item) => {
        const title = item.title?.trim() || item.preferredLabel?.en?.trim() || '';
        const description = item.description?.en?.literal ?? '';
        const sourceUrl = item._links?.self?.href ?? item.uri;

        return {
          id: item.uri,
          uri: item.uri,
          title,
          description,
          provenance: {
            source_name: 'ESCO',
            source_url: sourceUrl.startsWith('http') ? sourceUrl : 'https://esco.ec.europa.eu/',
            retrieved_at: retrievedAt,
            last_verified_at: retrievedAt,
            data_category: 'skill',
            region: 'EU',
            license_or_usage: 'European Commission ESCO Public API',
            verification_status: 'verified',
          },
        };
      });

    const { valid } = validateRecordBatch(mapped, {
      getCanonicalKey: (r) => r.uri,
      getPrimaryUrl: (r) => r.provenance.source_url,
    });

    return {
      ok: true,
      data: valid,
      provenance_summary: {
        total: valid.length,
        verified: valid.filter((r) => r.provenance.verification_status === 'verified').length,
        retrieved_at: retrievedAt,
      },
    };
  } catch (err) {
    return {
      ok: false,
      unavailable: {
        status: 'unavailable',
        source_name: 'ESCO',
        source_url: 'https://esco.ec.europa.eu/',
        data_category: 'skill',
        reason: err instanceof Error ? err.message : 'Failed to reach ESCO API',
        last_successful_update: lastSuccessfulUpdate,
        retryable: true,
        checked_at: checkedAt,
      },
    };
  }
}

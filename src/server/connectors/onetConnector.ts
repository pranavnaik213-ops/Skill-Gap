import { validateRecordBatch } from '../../pipeline/validator.js';
import type { ApiResult, OccupationRecord, SkillRecord, UnavailableState } from '../../shared/types.js';

const ONET_BASE = 'https://api-v2.onetcenter.org';
const ONET_DOCS = 'https://services.onetcenter.org/';
const REQUEST_TIMEOUT_MS = 10000;

function unavailable(category: 'occupation' | 'skill', lastSuccessfulUpdate: string | null, reason: string): ApiResult<never> {
  const state: UnavailableState = {
    status: 'unavailable', source_name: 'O*NET Web Services', source_url: ONET_DOCS,
    data_category: category, reason, last_successful_update: lastSuccessfulUpdate,
    retryable: true, checked_at: new Date().toISOString(),
  };
  return { ok: false, unavailable: state };
}

async function getJson<T>(url: string, fetchFn: typeof fetch): Promise<T> {
  const key = process.env.ONET_API_KEY?.trim();
  if (!key) throw new Error('ONET_API_KEY is not configured');
  const response = await fetchFn(url, {
    headers: { Accept: 'application/json', 'X-API-Key': key },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`O*NET API returned HTTP ${response.status} ${response.statusText}`);
  return response.json() as Promise<T>;
}

interface OnetSearch { occupation?: Array<{ code?: string; title?: string; href?: string }> }
interface OnetSkill { id?: string; name?: string; description?: string; href?: string; child?: OnetSkill[] }

function flattenSkills(items: OnetSkill[], output: OnetSkill[] = []): OnetSkill[] {
  for (const item of items) {
    output.push(item);
    if (Array.isArray(item.child)) flattenSkills(item.child, output);
  }
  return output;
}

export async function searchOnetOccupations(query: string, lastSuccessfulUpdate: string | null, fetchFn: typeof fetch = fetch): Promise<ApiResult<OccupationRecord>> {
  const q = query.trim();
  const retrievedAt = new Date().toISOString();
  if (!q) return { ok: true, data: [], provenance_summary: { total: 0, verified: 0, retrieved_at: retrievedAt } };
  try {
    const payload = await getJson<OnetSearch>(`${ONET_BASE}/online/search?keyword=${encodeURIComponent(q)}&end=20`, fetchFn);
    if (!Array.isArray(payload.occupation)) throw new Error('O*NET API returned an invalid occupation response');
    const records: OccupationRecord[] = payload.occupation.flatMap((item) => {
      if (!item.code?.trim() || !item.title?.trim()) return [];
      const uri = `${ONET_BASE}/online/occupations/${encodeURIComponent(item.code)}/`;
      return [{
        id: `onet:${item.code}`, uri, title: item.title.trim(), description: '', alternative_labels: [],
        provenance: { source_name: 'O*NET Web Services', source_url: uri, retrieved_at: retrievedAt,
          last_verified_at: retrievedAt, data_category: 'occupation', region: 'United States',
          license_or_usage: 'O*NET Web Services; free use with attribution', verification_status: 'verified' },
      }];
    });
    const { valid } = validateRecordBatch(records, { getCanonicalKey: r => r.uri, getPrimaryUrl: r => r.provenance.source_url });
    return { ok: true, data: valid, provenance_summary: { total: valid.length, verified: valid.length, retrieved_at: retrievedAt } };
  } catch (err) {
    return unavailable('occupation', lastSuccessfulUpdate, err instanceof Error ? err.message : 'Failed to reach O*NET API');
  }
}

export async function searchOnetSkills(query: string, lastSuccessfulUpdate: string | null, fetchFn: typeof fetch = fetch): Promise<ApiResult<SkillRecord>> {
  const q = query.trim().toLocaleLowerCase();
  const retrievedAt = new Date().toISOString();
  if (!q) return { ok: true, data: [], provenance_summary: { total: 0, verified: 0, retrieved_at: retrievedAt } };
  try {
    const payload = await getJson<OnetSkill[]>(`${ONET_BASE}/online/onet_data/skills_basic/`, fetchFn);
    if (!Array.isArray(payload)) throw new Error('O*NET API returned an invalid skills response');
    const records: SkillRecord[] = flattenSkills(payload)
      .filter((item): item is OnetSkill & { id: string; name: string } =>
        typeof item.id === 'string' && Boolean(item.id.trim()) && typeof item.name === 'string' &&
        Boolean(item.name.trim()) && `${item.name} ${item.description ?? ''}`.toLocaleLowerCase().includes(q))
      .map((item) => {
        const uri = `${ONET_BASE}/online/onet_data/skills_basic/${encodeURIComponent(item.id)}`;
        return { id: `onet:${item.id}`, uri, title: item.name!.trim(), description: item.description?.trim() ?? '',
          provenance: { source_name: 'O*NET Web Services', source_url: uri, retrieved_at: retrievedAt,
            last_verified_at: retrievedAt, data_category: 'skill', region: 'United States',
            license_or_usage: 'O*NET Web Services; free use with attribution', verification_status: 'verified' } };
      });
    const { valid } = validateRecordBatch(records, { getCanonicalKey: r => r.uri, getPrimaryUrl: r => r.provenance.source_url });
    return { ok: true, data: valid, provenance_summary: { total: valid.length, verified: valid.length, retrieved_at: retrievedAt } };
  } catch (err) {
    return unavailable('skill', lastSuccessfulUpdate, err instanceof Error ? err.message : 'Failed to reach O*NET API');
  }
}

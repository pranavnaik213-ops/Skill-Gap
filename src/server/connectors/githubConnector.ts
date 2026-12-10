import { validateRecordBatch } from '../../pipeline/validator.js';
import type { ApiResult, GitHubRepoRecord } from '../../shared/types.js';

const GITHUB_API = 'https://api.github.com/search/repositories';
const REQUEST_TIMEOUT_MS = 10000;

interface GitHubApiRepo {
  id: number;
  full_name: string;
  html_url: string;
  description: string | null;
  language: string | null;
  stargazers_count: number;
  forks_count: number;
  license?: { spdx_id?: string; name?: string } | null;
  updated_at: string;
  topics?: string[];
}

interface GitHubSearchResponse {
  items?: GitHubApiRepo[];
}

export async function searchGitHubRepos(
  query: string,
  lastSuccessfulUpdate: string | null,
  fetchFn: typeof fetch = fetch,
): Promise<ApiResult<GitHubRepoRecord>> {
  const trimmed = query.trim();
  const checkedAt = new Date().toISOString();

  if (!trimmed) {
    return {
      ok: true,
      data: [],
      provenance_summary: { total: 0, verified: 0, retrieved_at: checkedAt },
    };
  }

  const url = `${GITHUB_API}?q=${encodeURIComponent(trimmed)}&sort=stars&order=desc&per_page=10`;
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'SkillPath-Verified-Client/1.0',
    'X-GitHub-Api-Version': '2026-03-10',
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }

  try {
    const response = await fetchFn(url, {
      headers,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      return {
        ok: false,
        unavailable: {
          status: 'unavailable',
          source_name: 'GitHub REST API',
          source_url: 'https://docs.github.com/en/rest',
          data_category: 'github_project',
          reason: `GitHub API returned HTTP ${response.status} ${response.statusText}`,
          last_successful_update: lastSuccessfulUpdate,
          retryable: true,
          checked_at: checkedAt,
        },
      };
    }

    const payload = (await response.json()) as GitHubSearchResponse;
    const items = payload.items ?? [];
    const retrievedAt = new Date().toISOString();

    const mapped: GitHubRepoRecord[] = items
      .filter((repo) =>
        Number.isSafeInteger(repo.id) &&
        typeof repo.full_name === 'string' && repo.full_name.trim().length > 0 &&
        typeof repo.html_url === 'string' && /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/?$/.test(repo.html_url) &&
        typeof repo.stargazers_count === 'number' && Number.isFinite(repo.stargazers_count) &&
        typeof repo.forks_count === 'number' && Number.isFinite(repo.forks_count) &&
        typeof repo.updated_at === 'string' && !Number.isNaN(Date.parse(repo.updated_at)),
      )
      .map((repo) => ({
      id: String(repo.id),
      full_name: repo.full_name,
      html_url: repo.html_url,
      description: repo.description ?? '',
      language: repo.language,
      stargazers_count: repo.stargazers_count,
      forks_count: repo.forks_count,
      license_name: repo.license?.spdx_id ?? repo.license?.name ?? null,
      updated_at: repo.updated_at,
      topics: Array.isArray(repo.topics) ? repo.topics : [],
      provenance: {
        source_name: 'GitHub REST API',
        source_url: repo.html_url,
        retrieved_at: retrievedAt,
        last_verified_at: retrievedAt,
        data_category: 'github_project',
        region: 'Global',
        license_or_usage: repo.license?.spdx_id ?? 'See repository LICENSE',
        verification_status: 'verified',
      },
      }));

    const { valid } = validateRecordBatch(mapped, {
      getCanonicalKey: (r) => r.html_url,
      getPrimaryUrl: (r) => r.html_url,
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
        source_name: 'GitHub REST API',
        source_url: 'https://docs.github.com/en/rest',
        data_category: 'github_project',
        reason: err instanceof Error ? err.message : 'Failed to reach GitHub REST API',
        last_successful_update: lastSuccessfulUpdate,
        retryable: true,
        checked_at: checkedAt,
      },
    };
  }
}

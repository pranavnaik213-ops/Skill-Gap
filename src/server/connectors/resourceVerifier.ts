import crypto from 'node:crypto';
import { validateExternalUrl } from '../../pipeline/validator.js';
import type {
  LearningResourceRecord,
  ResourceDifficulty,
  ResourcePricing,
} from '../../shared/types.js';

const REQUEST_TIMEOUT_MS = 10000;
const TRUSTED_RESOURCE_HOSTS = [
  'freecodecamp.org',
  'developer.mozilla.org',
  'w3schools.com',
  'khanacademy.org',
  'coursera.org',
  'edx.org',
  'udemy.com',
  'github.com',
];

function isTrustedResourceHost(url: string): boolean {
  const host = new URL(url).hostname.toLowerCase();
  return TRUSTED_RESOURCE_HOSTS.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

interface PlatformMetadata {
  platform_name: string;
  default_pricing: ResourcePricing;
  license_or_usage: string;
}

const KNOWN_PLATFORMS: Array<{ match: (host: string) => boolean; meta: PlatformMetadata }> = [
  {
    match: (h) => h === 'freecodecamp.org' || h.endsWith('.freecodecamp.org'),
    meta: { platform_name: 'freeCodeCamp', default_pricing: 'free', license_or_usage: 'freeCodeCamp Public Resource' },
  },
  {
    match: (h) => h === 'developer.mozilla.org',
    meta: { platform_name: 'MDN Web Docs', default_pricing: 'free', license_or_usage: 'CC-BY-SA 2.5 / MDN' },
  },
  {
    match: (h) => h === 'w3schools.com' || h.endsWith('.w3schools.com'),
    meta: { platform_name: 'W3Schools', default_pricing: 'free', license_or_usage: 'W3Schools Public Docs' },
  },
  {
    match: (h) => h === 'khanacademy.org' || h.endsWith('.khanacademy.org'),
    meta: { platform_name: 'Khan Academy', default_pricing: 'free', license_or_usage: 'Khan Academy Public Resource' },
  },
  {
    match: (h) => h === 'coursera.org' || h.endsWith('.coursera.org'),
    meta: { platform_name: 'Coursera', default_pricing: 'freemium', license_or_usage: 'Coursera Terms of Use' },
  },
  {
    match: (h) => h === 'edx.org' || h.endsWith('.edx.org'),
    meta: { platform_name: 'edX', default_pricing: 'freemium', license_or_usage: 'edX Terms of Service' },
  },
  {
    match: (h) => h === 'udemy.com' || h.endsWith('.udemy.com'),
    meta: { platform_name: 'Udemy', default_pricing: 'paid', license_or_usage: 'Udemy Terms of Use' },
  },
  {
    match: (h) => h === 'github.com' || h.endsWith('.github.com'),
    meta: { platform_name: 'GitHub', default_pricing: 'free', license_or_usage: 'Repository License' },
  },
];

export function detectPlatform(url: string): PlatformMetadata {
  const host = new URL(url).hostname.toLowerCase();
  const found = KNOWN_PLATFORMS.find((p) => p.match(host));
  if (found) return found.meta;

  return {
    platform_name: host.replace(/^www\./, ''),
    default_pricing: 'unknown',
    license_or_usage: 'External Publisher Terms',
  };
}

export interface VerifyResourceInput {
  url: string;
  title?: string;
  pricing?: ResourcePricing;
  difficulty?: ResourceDifficulty;
}

export type VerifyResourceResult =
  | { ok: true; record: LearningResourceRecord }
  | { ok: false; error: string };

export async function verifyLearningResource(
  input: VerifyResourceInput,
  fetchFn: typeof fetch = fetch,
): Promise<VerifyResourceResult> {
  const urlCheck = validateExternalUrl(input.url);
  if (!urlCheck.valid) {
    return { ok: false, error: urlCheck.reason ?? 'Invalid URL' };
  }
  if (!isTrustedResourceHost(input.url)) {
    return { ok: false, error: 'This domain is not in SkillPath’s supported learning resource sources.' };
  }

  try {
    const response = await fetchFn(input.url, {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      return {
        ok: false,
        error: `Resource URL returned HTTP ${response.status} ${response.statusText}; cannot mark as verified`,
      };
    }

    const finalUrl = response.url || input.url;
    const finalUrlCheck = validateExternalUrl(finalUrl);
    if (!finalUrlCheck.valid) {
      return { ok: false, error: finalUrlCheck.reason ?? 'Redirected to an invalid URL' };
    }
    if (!isTrustedResourceHost(finalUrl)) {
      return { ok: false, error: 'The resource redirected outside SkillPath’s supported sources; it was not saved.' };
    }
    const platform = detectPlatform(finalUrl);
    const html = await response.text();
    const titleMatch = html.match(/<title(?:\s[^>]*)?>([\s\S]*?)<\/title\s*>/i);
    const resolvedTitle = titleMatch?.[1]
      ?.replace(/&amp;/gi, '&')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/\s+/g, ' ')
      .trim();
    if (!resolvedTitle) {
      return { ok: false, error: 'The live page did not provide a verifiable title; it was not saved.' };
    }
    const now = new Date().toISOString();

    const record: LearningResourceRecord = {
      id: crypto.createHash('sha256').update(finalUrl).digest('hex').slice(0, 16),
      title: resolvedTitle,
      url: finalUrl,
      platform_name: platform.platform_name,
      pricing: 'unknown',
      difficulty: 'unspecified',
      http_status: response.status,
      provenance: {
        source_name: platform.platform_name,
        source_url: finalUrl,
        retrieved_at: now,
        last_verified_at: now,
        data_category: 'course',
        region: 'Global',
        license_or_usage: platform.license_or_usage,
        verification_status: 'verified',
      },
    };

    return { ok: true, record };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to verify resource URL',
    };
  }
}

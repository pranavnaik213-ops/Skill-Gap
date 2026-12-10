import type { SourceRegistryEntry } from '../../shared/types.js';
import type { SkillPathStoreData } from '../store.js';

export function buildSourceRegistry(store: SkillPathStoreData): SourceRegistryEntry[] {
  return [
    {
      data_category: 'Occupations',
      category_key: 'occupation',
      source: 'ESCO (European Commission)',
      source_url: 'https://esco.ec.europa.eu/en/use-esco/use-esco-services-api',
      verification_required: true,
      status: 'active',
      last_checked_at: store.last_successful_updates.occupation ?? null,
      notes: 'Uses the existing ESCO web-service endpoint. ESCO announced an API migration that will require API-key access; requests fail closed if this endpoint changes. O*NET is not connected.',
    },
    {
      data_category: 'Skills',
      category_key: 'skill',
      source: 'ESCO Skills Taxonomy API',
      source_url: 'https://ec.europa.eu/esco/api',
      verification_required: true,
      status: 'active',
      last_checked_at: store.last_successful_updates.skill ?? null,
      notes: 'Uses the existing ESCO REST API. ESCO announced an API migration that will require API-key access; requests fail closed if this endpoint changes.',
    },
    {
      data_category: 'Job listings',
      category_key: 'job_listing',
      source: 'Authorized Job APIs & Official Company Career Pages (Live URL Check)',
      source_url: 'https://www.ncs.gov.in/',
      verification_required: true,
      status: 'unavailable',
      last_checked_at: store.last_successful_updates.job_listing ?? null,
      notes: 'No unauthenticated public job feed configured; only live-verified official posting URLs are accepted.',
    },
    {
      data_category: 'Courses',
      category_key: 'course',
      source: 'freeCodeCamp, Coursera, edX, Udemy, Khan Academy, MDN, W3Schools, GitHub',
      source_url: 'https://www.freecodecamp.org/',
      verification_required: true,
      status: 'active',
      last_checked_at: store.last_successful_updates.course ?? null,
      notes: 'Every course/resource URL is HTTP-verified live before display.',
    },
    {
      data_category: 'GitHub projects',
      category_key: 'github_project',
      source: 'GitHub REST API v3',
      source_url: 'https://docs.github.com/en/rest',
      verification_required: true,
      status: 'active',
      last_checked_at: store.last_successful_updates.github_project ?? null,
      notes: process.env.GITHUB_TOKEN
        ? 'Authenticated GitHub REST API active.'
        : 'Public GitHub REST API active (unauthenticated rate limit applies).',
    },
    {
      data_category: 'Datasets',
      category_key: 'dataset',
      source: 'MoSPI / Periodic Labour Force Survey (PLFS)',
      source_url: 'https://api.mospi.gov.in/plfs',
      verification_required: true,
      status: 'credentials_required',
      last_checked_at: store.last_successful_updates.dataset ?? null,
      notes: 'The official PLFS API requires an authorized account token for full data access. SkillPath has no credentials configured, so dataset records are not displayed.',
    },
    {
      data_category: 'Salary statistics',
      category_key: 'salary_statistic',
      source: 'MoSPI PLFS / Ministry of Labour & Employment',
      source_url: 'https://api.mospi.gov.in/plfs',
      verification_required: true,
      status: 'credentials_required',
      last_checked_at: store.last_successful_updates.salary_statistic ?? null,
      notes: 'PLFS reports sourced wage statistics; full API access requires authorized credentials. No token or verified import is configured, so salary values remain unavailable.',
    },
    {
      data_category: 'Dashboard metrics',
      category_key: 'dashboard_metric',
      source: 'Actual User Activity Log',
      source_url: null,
      verification_required: true,
      status: 'active',
      last_checked_at: store.last_successful_updates.dashboard_metric ?? null,
      notes: 'Computed from activity entries users record in SkillPath; assessment scores are self-reported.',
    },
  ];
}

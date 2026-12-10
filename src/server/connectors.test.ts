import { describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { verifyStoredResources } from './app.js';
import { searchEscoOccupations } from './connectors/escoConnector.js';
import { searchGitHubRepos } from './connectors/githubConnector.js';
import { verifyLearningResource } from './connectors/resourceVerifier.js';
import { JsonStore } from './store.js';

describe('escoConnector', () => {
  it('maps real ESCO response and attaches verified provenance', async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          _embedded: {
            results: [
              {
                uri: 'http://data.europa.eu/esco/occupation/1234',
                title: 'Software developer',
                description: { en: { literal: 'Develops software systems.' } },
                _links: {
                  self: {
                    href: 'https://ec.europa.eu/esco/api/resource/occupation?uri=http://data.europa.eu/esco/occupation/1234',
                  },
                },
              },
            ],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );

    const result = await searchEscoOccupations('software', null, mockFetch);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data).toHaveLength(1);
      expect(result.data[0]?.title).toBe('Software developer');
      expect(result.data[0]?.provenance.source_name).toBe('ESCO');
      expect(result.data[0]?.provenance.verification_status).toBe('verified');
    }
  });

  it('returns honest unavailable state when ESCO API returns 503', async () => {
    const mockFetch: typeof fetch = async () =>
      new Response('Service Unavailable', { status: 503, statusText: 'Service Unavailable' });

    const result = await searchEscoOccupations('software', '2026-12-01T00:00:00.000Z', mockFetch);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.unavailable.status).toBe('unavailable');
      expect(result.unavailable.last_successful_update).toBe('2026-12-01T00:00:00.000Z');
      expect(result.unavailable.retryable).toBe(true);
    }
  });
});

describe('githubConnector', () => {
  it('returns honest unavailable state when GitHub API rejects request', async () => {
    const mockFetch: typeof fetch = async () =>
      new Response('Rate limit exceeded', { status: 403, statusText: 'Forbidden' });

    const result = await searchGitHubRepos('typescript', null, mockFetch);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.unavailable.source_name).toBe('GitHub REST API');
    }
  });
});

describe('resourceVerifier', () => {
  it('rejects placeholder domains without making network requests', async () => {
    const result = await verifyLearningResource({ url: 'https://example.com/fake-course' });
    expect(result.ok).toBe(false);
  });

  it('rejects 404 resources', async () => {
    const mockFetch: typeof fetch = async () =>
      new Response('Not Found', { status: 404, statusText: 'Not Found' });

    const result = await verifyLearningResource(
      { url: 'https://www.freecodecamp.org/nonexistent-page' },
      mockFetch,
    );
    expect(result.ok).toBe(false);
  });

  it('verifies live 200 resource and detects platform metadata', async () => {
    const mockFetch: typeof fetch = async () =>
      new Response('<html><head><title>freeCodeCamp Curriculum</title></head></html>', {
        status: 200,
        statusText: 'OK',
      });

    const result = await verifyLearningResource(
      {
        url: 'https://www.freecodecamp.org/learn/',
        difficulty: 'beginner',
      },
      mockFetch,
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.record.platform_name).toBe('freeCodeCamp');
      expect(result.record.pricing).toBe('unknown');
      expect(result.record.difficulty).toBe('unspecified');
      expect(result.record.title).toBe('freeCodeCamp Curriculum');
      expect(result.record.provenance.verification_status).toBe('verified');
    }
  });

  it('retains resources after a failed scheduled check and restores them after recovery', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'skillpath-resource-check-'));
    try {
      const store = new JsonStore(path.join(tmpDir, 'store.json'));
      const firstCheck = new Date().toISOString();
      const resource = {
        id: 'stored-resource',
        title: 'freeCodeCamp Curriculum',
        url: 'https://www.freecodecamp.org/learn/',
        platform_name: 'freeCodeCamp',
        pricing: 'unknown' as const,
        difficulty: 'unspecified' as const,
        http_status: 200,
        provenance: {
          source_name: 'freeCodeCamp',
          source_url: 'https://www.freecodecamp.org/learn/',
          retrieved_at: firstCheck,
          last_verified_at: firstCheck,
          data_category: 'course' as const,
          region: 'Global',
          license_or_usage: 'freeCodeCamp Public Resource',
          verification_status: 'verified' as const,
        },
      };
      await store.update((current) => ({ ...current, verified_resources: [resource] }));

      const unavailableFetch: typeof fetch = async () =>
        new Response('Unavailable', { status: 503, statusText: 'Service Unavailable' });
      const failedCheck = await verifyStoredResources(store, unavailableFetch);
      expect(failedCheck.unavailable).toBe(1);
      const retained = (await store.read()).verified_resources;
      expect(retained).toHaveLength(1);
      expect(retained[0]?.provenance.verification_status).toBe('unavailable');

      const recoveredFetch: typeof fetch = async () =>
        new Response('<html><title>freeCodeCamp Curriculum</title></html>', { status: 200 });
      const recoveredCheck = await verifyStoredResources(store, recoveredFetch);
      expect(recoveredCheck.verified).toBe(1);
      const recovered = (await store.read()).verified_resources;
      expect(recovered).toHaveLength(1);
      expect(recovered[0]?.provenance.verification_status).toBe('verified');
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});

import { describe, expect, it } from 'vitest';
import { calculateDashboardMetrics } from './dashboardCalculator.js';
import type { UserActivityEvent, UserProfile } from '../shared/types.js';

const sampleProfile: UserProfile = {
  id: 'user-1',
  display_name: 'Aarav',
  target_occupation_uri: null,
  target_occupation_title: null,
  created_at: '2026-12-01T10:00:00.000Z',
  updated_at: '2026-12-01T10:00:00.000Z',
};

describe('calculateDashboardMetrics', () => {
  it('returns genuine onboarding state when no profile exists', () => {
    const metrics = calculateDashboardMetrics(null, [], new Date('2026-12-05T12:00:00.000Z'));
    expect(metrics.onboarding_required).toBe(true);
    expect(metrics.completed_assessments).toBe(0);
    expect(metrics.average_assessment_score).toBeNull();
    expect(metrics.active_streak_days).toBe(0);
  });

  it('returns genuine onboarding state when profile has zero activities', () => {
    const metrics = calculateDashboardMetrics(
      sampleProfile,
      [],
      new Date('2026-12-05T12:00:00.000Z'),
    );
    expect(metrics.onboarding_required).toBe(true);
    expect(metrics.onboarding_message).toContain('Complete your first skill assessment');
  });

  it('computes real metrics strictly from logged user activities', () => {
    const activities: UserActivityEvent[] = [
      {
        id: 'a1',
        type: 'study_session_logged',
        label: 'TypeScript Generics',
        detail: 'Studied docs',
        duration_minutes: 45,
        occurred_at: '2026-12-04T09:00:00.000Z',
      },
      {
        id: 'a2',
        type: 'assessment_completed',
        label: 'JS Fundamentals',
        detail: 'Quiz',
        score_percent: 80,
        occurred_at: '2026-12-05T09:00:00.000Z',
      },
      {
        id: 'a3',
        type: 'assessment_completed',
        label: 'HTTP Basics',
        detail: 'Quiz',
        score_percent: 90,
        occurred_at: '2026-12-05T10:00:00.000Z',
      },
    ];

    const metrics = calculateDashboardMetrics(
      sampleProfile,
      activities,
      new Date('2026-12-05T12:00:00.000Z'),
    );

    expect(metrics.onboarding_required).toBe(false);
    expect(metrics.completed_assessments).toBe(2);
    expect(metrics.average_assessment_score).toBe(85);
    expect(metrics.total_study_minutes).toBe(45);
    expect(metrics.active_streak_days).toBe(2);
  });

  it('does not count unverified course or occupation events as verified completions', () => {
    const metrics = calculateDashboardMetrics(
      sampleProfile,
      [
        {
          id: 'fake-resource',
          type: 'resource_completed',
          label: 'Course',
          detail: '',
          occurred_at: '2026-12-05T10:00:00.000Z',
        },
        {
          id: 'fake-occupation',
          type: 'occupation_saved',
          label: 'Career',
          detail: '',
          verified_source_url: 'https://example.com/career',
          occurred_at: '2026-12-05T10:00:00.000Z',
        },
      ],
      new Date('2026-12-05T12:00:00.000Z'),
    );
    expect(metrics.verified_resources_completed).toBe(0);
    expect(metrics.saved_occupations_count).toBe(0);
  });
});

import type {
  DashboardMetrics,
  UserActivityEvent,
  UserProfile,
} from '../shared/types.js';

const VERIFIED_RESOURCE_DOMAINS = [
  'freecodecamp.org',
  'developer.mozilla.org',
  'w3schools.com',
  'khanacademy.org',
  'coursera.org',
  'edx.org',
  'udemy.com',
  'github.com',
];

function hasVerifiedHost(rawUrl: string | undefined, domains: string[]): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' &&
      domains.some((domain) => parsed.hostname === domain || parsed.hostname.endsWith(`.${domain}`));
  } catch {
    return false;
  }
}

/**
 * Computes dashboard metrics strictly from actual user profile & activity events.
 * For new accounts or accounts with no activity, returns a genuine onboarding state
 * with zero fabricated scores, streaks, or percentages (Policy Section 6).
 */
export function calculateDashboardMetrics(
  profile: UserProfile | null,
  activities: UserActivityEvent[],
  now: Date = new Date(),
): DashboardMetrics {
  const calculatedAt = now.toISOString();

  if (!profile || activities.length === 0) {
    return {
      onboarding_required: true,
      onboarding_message: !profile
        ? 'Create your profile and log real assessments or verified learning activities before personalized metrics can be calculated.'
        : 'Profile created. Complete your first skill assessment or log a verified learning activity to calculate personalized metrics.',
      profile,
      completed_assessments: 0,
      total_study_minutes: 0,
      verified_resources_completed: 0,
      saved_occupations_count: 0,
      active_streak_days: 0,
      average_assessment_score: null,
      recent_activities: [],
      calculated_at: calculatedAt,
    };
  }

  const assessments = activities.filter((a) => a.type === 'assessment_completed');
  const studySessions = activities.filter((a) => a.type === 'study_session_logged');
  const resourcesCompleted = activities.filter(
    (a) => a.type === 'resource_completed' &&
      hasVerifiedHost(a.verified_source_url, VERIFIED_RESOURCE_DOMAINS),
  );
  const savedOccupations = activities.filter(
    (a) => a.type === 'occupation_saved' &&
      hasVerifiedHost(a.verified_source_url, ['europa.eu']),
  );

  const totalStudyMinutes = studySessions.reduce(
    (sum, item) => sum + (
      typeof item.duration_minutes === 'number' &&
      Number.isFinite(item.duration_minutes) &&
      item.duration_minutes > 0 &&
      item.duration_minutes <= 1440
        ? item.duration_minutes
        : 0
    ),
    0,
  );

  const scoredAssessments = assessments.filter(
    (a) => typeof a.score_percent === 'number' && a.score_percent >= 0 && a.score_percent <= 100,
  );
  const averageAssessmentScore =
    scoredAssessments.length > 0
      ? Math.round(
          (scoredAssessments.reduce((sum, a) => sum + (a.score_percent ?? 0), 0) /
            scoredAssessments.length) *
            10,
        ) / 10
      : null;

  const activeStreakDays = computeConsecutiveActivityDays(activities, now);

  const recentActivities = [...activities]
    .sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at))
    .slice(0, 15);

  return {
    onboarding_required: false,
    onboarding_message: null,
    profile,
    completed_assessments: assessments.length,
    total_study_minutes: totalStudyMinutes,
    verified_resources_completed: resourcesCompleted.length,
    saved_occupations_count: savedOccupations.length,
    active_streak_days: activeStreakDays,
    average_assessment_score: averageAssessmentScore,
    recent_activities: recentActivities,
    calculated_at: calculatedAt,
  };
}

function computeConsecutiveActivityDays(activities: UserActivityEvent[], now: Date): number {
  const uniqueDays = new Set<string>();
  for (const act of activities) {
    const ms = Date.parse(act.occurred_at);
    if (!Number.isNaN(ms)) {
      uniqueDays.add(new Date(ms).toISOString().slice(0, 10));
    }
  }

  if (uniqueDays.size === 0) return 0;

  let streak = 0;
  const cursor = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

  // Allow streak to start from today or yesterday if user hasn't logged yet today
  const todayKey = cursor.toISOString().slice(0, 10);
  if (!uniqueDays.has(todayKey)) {
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }

  while (uniqueDays.has(cursor.toISOString().slice(0, 10))) {
    streak += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }

  return streak;
}

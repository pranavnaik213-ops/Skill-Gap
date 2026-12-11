export type DataCategory =
  | 'occupation'
  | 'skill'
  | 'job_listing'
  | 'course'
  | 'github_project'
  | 'dataset'
  | 'salary_statistic'
  | 'dashboard_metric';

export type VerificationStatus =
  | 'verified'
  | 'unverified'
  | 'expired'
  | 'unavailable';

export interface DataProvenance {
  source_name: string;
  source_url: string;
  retrieved_at: string;
  last_verified_at: string;
  data_category: DataCategory;
  region: string;
  license_or_usage: string;
  verification_status: VerificationStatus;
}

export interface OccupationRecord {
  id: string;
  uri: string;
  title: string;
  description: string;
  isco_group?: string;
  alternative_labels: string[];
  essential_skills?: string[];
  optional_skills?: string[];
  provenance: DataProvenance;
}

export interface SkillRecord {
  id: string;
  uri: string;
  title: string;
  description: string;
  skill_type?: string;
  reuse_level?: string;
  provenance: DataProvenance;
}

export type ResourcePricing = 'free' | 'paid' | 'freemium' | 'unknown';
export type ResourceDifficulty = 'beginner' | 'intermediate' | 'advanced' | 'unspecified';

export interface LearningResourceRecord {
  id: string;
  title: string;
  url: string;
  platform_name: string;
  pricing: ResourcePricing;
  difficulty: ResourceDifficulty;
  http_status: number;
  provenance: DataProvenance;
}

export interface GitHubRepoRecord {
  id: string;
  full_name: string;
  html_url: string;
  description: string;
  language: string | null;
  stargazers_count: number;
  forks_count: number;
  license_name: string | null;
  updated_at: string;
  topics: string[];
  provenance: DataProvenance;
}

export interface JobListingRecord {
  id: string;
  title: string;
  company_name: string;
  posting_url: string;
  location: string;
  posted_at: string | null;
  required_skills: string[];
  experience_requirements: string | null;
  salary?: {
    min?: number;
    max?: number;
    currency: string;
    period: string;
  };
  is_active: boolean;
  provenance: DataProvenance;
}

export interface SalaryStatisticRecord {
  id: string;
  occupation: string;
  region: string;
  reporting_period: string;
  currency: string;
  methodology: string | null;
  observation_type: 'historical' | 'current' | 'forecast';
  min_value: number | null;
  median_value: number | null;
  max_value: number | null;
  provenance: DataProvenance;
}

export interface UnavailableState {
  status: 'unavailable';
  source_name: string;
  source_url: string | null;
  data_category: DataCategory;
  reason: string;
  last_successful_update: string | null;
  retryable: boolean;
  checked_at: string;
}

export type ApiResult<T> =
  | { ok: true; data: T[]; provenance_summary: { total: number; verified: number; retrieved_at: string } }
  | { ok: false; unavailable: UnavailableState };

export interface UserProfile {
  id: string;
  display_name: string;
  target_occupation_uri: string | null;
  target_occupation_title: string | null;
  created_at: string;
  updated_at: string;
}

export interface UserActivityEvent {
  id: string;
  user_id?: string;
  type: 'assessment_completed' | 'study_session_logged' | 'resource_completed' | 'occupation_saved';
  label: string;
  detail: string;
  duration_minutes?: number;
  score_percent?: number;
  verified_source_url?: string;
  occurred_at: string;
}

export interface LearningProgramSkill {
  id: string;
  name: string;
  starting_level: number;
  target_level: number;
  related_week_numbers?: number[];
}

export interface SkillWeeklyAssessment {
  week_number: number;
  ratings: Array<{ skill_id: string; level: number }>;
  reflection: string;
  test_score_percent?: number;
  assessed_at: string;
}

export interface LearningProgramWeek {
  week_number: number;
  title: string;
  focus: string[];
  resource_url: string;
  video_url?: string;
  notes_url?: string;
  study_notes?: string[];
}

export interface LearningProgramStudySession {
  id: string;
  minutes: number;
  logged_at: string;
}

export interface LearningProgramEvidence {
  id: string;
  title: string;
  url?: string;
  notes: string;
  created_at: string;
}

export interface LearningProgramWeekProgress {
  week_number: number;
  completed_focus: string[];
  study_sessions: LearningProgramStudySession[];
  evidence?: LearningProgramEvidence[];
  test_score_percent?: number;
  test_passed?: boolean;
  updated_at: string;
}

export interface LearningProgramSchedule {
  started_on: string;
  start_week_number: number;
  target_completion_date: string;
  hours_per_week: number;
}

export interface LearningProgram {
  id: string;
  user_id: string;
  title: string;
  target_role: string;
  duration_weeks: number;
  skills: LearningProgramSkill[];
  assessments: SkillWeeklyAssessment[];
  certification_objectives?: string[];
  completed_certification_objectives?: string[];
  schedule?: LearningProgramSchedule;
  week_progress?: LearningProgramWeekProgress[];
  source_name?: string;
  source_url?: string;
  weekly_plan?: LearningProgramWeek[];
  created_at: string;
}

export interface DashboardMetrics {
  onboarding_required: boolean;
  onboarding_message: string | null;
  profile: UserProfile | null;
  completed_assessments: number;
  total_study_minutes: number;
  verified_resources_completed: number;
  saved_occupations_count: number;
  active_streak_days: number;
  average_assessment_score: number | null;
  recent_activities: UserActivityEvent[];
  calculated_at: string;
}

export interface ValidationIssue {
  record_id: string;
  field: string;
  rule:
    | 'url_validation'
    | 'source_attribution'
    | 'duplicate_detection'
    | 'schema_validation'
    | 'expired_listing'
    | 'freshness_check';
  severity: 'error' | 'warning';
  message: string;
}

export interface ValidationReport {
  checked_at: string;
  total_records: number;
  valid_records: number;
  rejected_records: number;
  stale_records: number;
  duplicate_count: number;
  issues: ValidationIssue[];
}

export interface SourceRegistryEntry {
  data_category: string;
  category_key: DataCategory;
  source: string;
  source_url: string | null;
  verification_required: boolean;
  status: 'active' | 'credentials_required' | 'manual_verification' | 'unavailable';
  last_checked_at: string | null;
  notes: string;
}

export type UserRole = 'user' | 'admin';
export type UserStatus = 'active' | 'disabled';

export interface AuthUser {
  id: string;
  email: string;
  display_name: string;
  role: UserRole;
  status: UserStatus;
  target_occupation_uri: string | null;
  target_occupation_title: string | null;
  created_at: string;
  updated_at: string;
  last_login_at: string | null;
}

export interface UserAccountRecord extends AuthUser {
  password_hash: string;
}

export interface SessionRecord {
  token: string;
  user_id: string;
  created_at: string;
  expires_at: string;
}

export type AuditEventType =
  | 'user_registered'
  | 'login_success'
  | 'login_failed'
  | 'admin_login_success'
  | 'admin_login_failed'
  | 'logout'
  | 'role_updated'
  | 'status_updated'
  | 'resource_deleted'
  | 'pipeline_run';

export interface AuditLogEntry {
  id: string;
  event_type: AuditEventType;
  actor_user_id: string | null;
  actor_email: string;
  target_id: string | null;
  detail: string;
  occurred_at: string;
}

export interface AdminOverview {
  total_users: number;
  active_users: number;
  admin_users: number;
  total_activities: number;
  verified_resources_count: number;
  verified_jobs_count: number;
  active_sessions_count: number;
  audit_logs: AuditLogEntry[];
  checked_at: string;
}

export interface AnalyticsEventRecord {
  id: string;
  event_name: 'page_view' | 'cta_click' | 'search_performed' | 'resource_verified';
  path: string;
  label?: string;
  occurred_at: string;
}

export interface AnalyticsSummary {
  total_events: number;
  page_views: number;
  cta_clicks: number;
  top_paths: Array<{ path: string; count: number }>;
  recent_events: AnalyticsEventRecord[];
}

export type GapSkillCategory = 'technical' | 'strategic' | 'leadership';
export type GapSkillPriority = 'critical' | 'important' | 'nice_to_have';

export interface GapAnalysisSkillEntry {
  id: string;
  name: string;
  category: GapSkillCategory;
  subcategory: string;
  source_name: string;
  source_url: string;
  required_level: number;
  current_level: number | null;
  priority: GapSkillPriority;
  evidence: string;
  demonstrated_how: string;
  feedback_received: string;
  estimated_time: string;
  difficulty: 'Low' | 'Moderate' | 'High';
  why_critical: string;
  how_to_develop: string;
  timeline_milestones: string;
  success_indicators: string;
  books_articles: string;
  practice_opportunities: string;
  projects_to_request: string;
  people_to_learn_from: string;
  stretch_assignments: string;
}

export interface RoleGapAnalysis {
  id: string;
  user_id: string;
  target_role_title: string;
  target_role_level: string;
  source_name: string;
  source_url: string;
  isco_group?: string;
  role_description: string;
  key_responsibilities: string;
  experience_expectations: string;
  career_path: string;
  skills: GapAnalysisSkillEntry[];
  quick_win_actions: Array<{ id: string; text: string; done: boolean }>;
  support_needed: {
    training_budget: string;
    stretch_assignments: string;
    mentorship_coaching: string;
    time_allocation: string;
    tools_access: string;
  };
  created_at: string;
  updated_at: string;
}

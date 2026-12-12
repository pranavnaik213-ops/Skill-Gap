import { useCallback, useEffect, useState } from 'react';
import type { LearningProgram, LearningProgramSkill } from '../../shared/types.ts';
import { apiFetch } from '../utils/api.ts';
import {
  CATALOG_CHECKED_AT,
  CURATED_LEARNING_PROGRAMS,
  type LearningProgramCategory,
  type CuratedLearningProgram,
} from '../data/learningPrograms.ts';
import { buildWeeklyStudyGuide, type WeeklyQuizQuestion } from '../data/weeklyGuideMaterials.ts';

interface SkillGapAnalyzerProps {
  token: string | null;
  initialProgramId: string | null;
  onRequestAuth: (programId?: string) => void;
  onProgramSelectionRestored: () => void;
}

interface SkillDraft {
  name: string;
  starting_level: string;
  target_level: string;
}

interface ScheduleDraft {
  target_completion_date: string;
  hours_per_week: string;
}

interface EvidenceDraft {
  title: string;
  url: string;
  notes: string;
}

const LEVEL_LABELS = ['No experience', 'Beginner', 'Developing', 'Proficient', 'Advanced'];
const CATALOG_FILTERS: Array<'All programs' | 'Credentials & certificates' | LearningProgramCategory> = [
  'All programs',
  'Credentials & certificates',
  'Frontend',
  'Programming',
  'Design & CSS',
  'Cloud & IT',
  'Data & Analytics',
  'Cybersecurity',
];

function currentLevel(program: LearningProgram, skill: LearningProgramSkill): number {
  const latest = program.assessments[program.assessments.length - 1];
  return latest?.ratings.find((rating) => rating.skill_id === skill.id)?.level ?? skill.starting_level;
}

function dateInputValue(date: Date): string {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return localDate.toISOString().slice(0, 10);
}

function defaultScheduleDraft(program: LearningProgram): ScheduleDraft {
  if (program.schedule) {
    return {
      target_completion_date: program.schedule.target_completion_date,
      hours_per_week: String(program.schedule.hours_per_week),
    };
  }
  const targetDate = new Date();
  targetDate.setDate(targetDate.getDate() + program.duration_weeks * 7);
  return { target_completion_date: dateInputValue(targetDate), hours_per_week: '5' };
}

function scheduleMilestones(program: LearningProgram): Array<{ week_number: number; date: string }> {
  const schedule = program.schedule;
  if (!schedule) return [];
  const start = Date.parse(`${schedule.started_on}T00:00:00Z`);
  const target = Date.parse(`${schedule.target_completion_date}T00:00:00Z`);
  const plannedWeeks = program.duration_weeks - schedule.start_week_number + 1;
  if (!Number.isFinite(start) || !Number.isFinite(target) || plannedWeeks < 1) return [];
  const firstRemainingWeek = Math.max(program.assessments.length + 1, schedule.start_week_number);
  return Array.from(
    { length: Math.min(3, Math.max(0, program.duration_weeks - firstRemainingWeek + 1)) },
    (_, index) => {
      const weekNumber = firstRemainingWeek + index;
      const milestone = weekNumber - schedule.start_week_number + 1;
      const daysFromStart = Math.ceil(((target - start) * milestone) / plannedWeeks / 86_400_000);
      return {
        week_number: weekNumber,
        date: new Date(start + daysFromStart * 86_400_000).toISOString().slice(0, 10),
      };
    },
  );
}

function downloadProgressCsv(programs: LearningProgram[]) {
  const headers = [
    'record_type', 'program_title', 'target_role', 'week_number', 'skill_name',
    'starting_level', 'target_level', 'self_assessed_level', 'completed_lessons',
    'study_minutes', 'logged_at', 'evidence_title', 'evidence_url', 'evidence_notes',
    'certification_objective', 'objective_completed', 'reflection',
    'target_completion_date', 'hours_per_week',
  ];
  const rows: Array<Array<string | number | boolean | undefined>> = [];
  for (const program of programs) {
    for (const skill of program.skills) {
      rows.push(['skill_baseline', program.title, program.target_role, undefined, skill.name,
        skill.starting_level, skill.target_level]);
    }
    for (const assessment of program.assessments) {
      for (const rating of assessment.ratings) {
        const skill = program.skills.find((item) => item.id === rating.skill_id);
        rows.push(['weekly_assessment', program.title, program.target_role, assessment.week_number,
          skill?.name, skill?.starting_level, skill?.target_level, rating.level,
          undefined, undefined, assessment.assessed_at, undefined, undefined, undefined,
          undefined, undefined, assessment.reflection]);
      }
    }
    for (const progress of program.week_progress ?? []) {
      const minutes = progress.study_sessions.reduce((total, session) => total + session.minutes, 0);
      rows.push(['weekly_progress', program.title, program.target_role, progress.week_number,
        undefined, undefined, undefined, undefined, progress.completed_focus.join(' | '), minutes]);
      for (const session of progress.study_sessions) {
        rows.push(['study_session', program.title, program.target_role, progress.week_number,
          undefined, undefined, undefined, undefined, undefined, session.minutes, session.logged_at]);
      }
      for (const evidence of progress.evidence ?? []) {
        rows.push(['project_evidence', program.title, program.target_role, progress.week_number,
          undefined, undefined, undefined, undefined, undefined, undefined, evidence.created_at,
          evidence.title, evidence.url, evidence.notes]);
      }
    }
    for (const objective of program.certification_objectives ?? []) {
      rows.push(['certification_objective', program.title, program.target_role, undefined,
        undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
        undefined, undefined, objective,
        (program.completed_certification_objectives ?? []).includes(objective)]);
    }
    if (program.schedule) {
      rows.push(['schedule', program.title, program.target_role, undefined, undefined,
        undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
        undefined, undefined, undefined, undefined, program.schedule.target_completion_date,
        program.schedule.hours_per_week]);
    }
  }
  const csvEscape = (value: string | number | boolean | undefined) =>
    `"${String(value ?? '').replace(/"/g, '""')}"`;
  const csv = [headers, ...rows].map((row) => row.map(csvEscape).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `skillpath-progress-${dateInputValue(new Date())}.csv`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function SkillGapAnalyzer({
  token,
  initialProgramId,
  onRequestAuth,
  onProgramSelectionRestored,
}: SkillGapAnalyzerProps) {
  const [programs, setPrograms] = useState<LearningProgram[]>([]);
  const [loading, setLoading] = useState(true);
  const [programsLoaded, setProgramsLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [openAssessmentId, setOpenAssessmentId] = useState<string | null>(null);
  const [studioTab, setStudioTab] = useState<'discover' | 'my-programs'>('discover');
  const [catalogFilter, setCatalogFilter] = useState<(typeof CATALOG_FILTERS)[number]>('All programs');
  const [catalogQuery, setCatalogQuery] = useState('');
  const [selectedCatalogProgram, setSelectedCatalogProgram] = useState<CuratedLearningProgram | null>(null);
  const [programTitle, setProgramTitle] = useState('');
  const [targetRole, setTargetRole] = useState('');
  const [durationWeeks, setDurationWeeks] = useState('8');
  const [skillDrafts, setSkillDrafts] = useState<SkillDraft[]>([
    { name: '', starting_level: '', target_level: '' },
  ]);
  const [ratings, setRatings] = useState<Record<string, string>>({});
  const [reflection, setReflection] = useState('');
  const [checklistDrafts, setChecklistDrafts] = useState<Record<string, string[]>>({});
  const [studyMinutesDrafts, setStudyMinutesDrafts] = useState<Record<string, string>>({});
  const [scheduleDrafts, setScheduleDrafts] = useState<Record<string, ScheduleDraft>>({});
  const [evidenceDrafts, setEvidenceDrafts] = useState<Record<string, EvidenceDraft>>({});
  const [objectiveDrafts, setObjectiveDrafts] = useState<Record<string, string[]>>({});
  const [selectedProgramId, setSelectedProgramId] = useState<string | null>(null);
  const [planViewMode, setPlanViewMode] = useState<'weekly-guide' | 'skills-overview' | 'schedule-history'>('weekly-guide');
  const [previewWeekNumber, setPreviewWeekNumber] = useState<number | null>(null);
  const [timerActiveKey, setTimerActiveKey] = useState<string | null>(null);
  const [timerPaused, setTimerPaused] = useState(false);
  const [timerSeconds, setTimerSeconds] = useState(0);
  const [quizOpenKey, setQuizOpenKey] = useState<string | null>(null);
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});
  const [quizResults, setQuizResults] = useState<
    Record<string, { scorePercent: number; correct: number; total: number; passed: boolean }>
  >({});

  useEffect(() => {
    if (!timerActiveKey || timerPaused) return;
    const interval = window.setInterval(() => {
      setTimerSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [timerActiveKey, timerPaused]);

  const loadPrograms = useCallback(async () => {
    if (!token) {
      setPrograms([]);
      setProgramsLoaded(true);
      setLoading(false);
      return;
    }
    setLoading(true);
    setProgramsLoaded(false);
    setError(null);
    try {
      const response = await apiFetch('/api/learning-programs', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await response.json()) as { programs?: LearningProgram[]; error?: string };
      if (!response.ok) throw new Error(data.error ?? 'Could not load learning programs.');
      setPrograms(data.programs ?? []);
      setProgramsLoaded(true);
    } catch (loadError) {
      setProgramsLoaded(false);
      setError(loadError instanceof Error ? loadError.message : 'Could not load learning programs.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadPrograms();
  }, [loadPrograms]);

  useEffect(() => {
    if (!token || !initialProgramId) return;
    const program = CURATED_LEARNING_PROGRAMS.find((item) => item.id === initialProgramId);
    if (!program) return;
    setSelectedCatalogProgram(program);
    setProgramTitle(program.title);
    setTargetRole(program.suggested_target_role);
    setDurationWeeks(String(program.duration_weeks));
    setSkillDrafts(program.skills.map((name) => ({
      name,
      starting_level: '',
      target_level: '',
    })));
    setShowCreateForm(true);
    setStudioTab('my-programs');
    onProgramSelectionRestored();
  }, [initialProgramId, onProgramSelectionRestored, token]);

  function updateSkill(index: number, field: keyof SkillDraft, value: string) {
    setSkillDrafts((existing) =>
      existing.map((skill, i) => (i === index ? { ...skill, [field]: value } : skill)),
    );
  }

  async function createProgram(event: React.FormEvent) {
    event.preventDefault();
    if (!token) {
      onRequestAuth();
      return;
    }
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      const response = await apiFetch('/api/learning-programs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          title: programTitle,
          target_role: targetRole,
          duration_weeks: Number(durationWeeks),
          source_name: selectedCatalogProgram?.provider,
          source_url: selectedCatalogProgram?.source_url,
          weekly_plan: selectedCatalogProgram?.weekly_plan,
          certification_objectives: selectedCatalogProgram?.certification_objectives,
          skills: skillDrafts.map((skill) => ({
            name: skill.name,
            starting_level: Number(skill.starting_level),
            target_level: Number(skill.target_level),
            related_week_numbers: selectedCatalogProgram?.skill_week_map[skill.name] ?? [],
          })),
        }),
      });
      const data = (await response.json()) as { program?: LearningProgram; error?: string };
      if (!response.ok || !data.program) throw new Error(data.error ?? 'Could not create this program.');
      setPrograms((existing) => [data.program!, ...existing]);
      setProgramTitle('');
      setTargetRole('');
      setDurationWeeks('8');
      setSkillDrafts([{ name: '', starting_level: '', target_level: '' }]);
      setSelectedCatalogProgram(null);
      setShowCreateForm(false);
      setNotice('Learning program created. Your first weekly assessment is ready.');
      setOpenAssessmentId(data.program.id);
      setStudioTab('my-programs');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not create this program.');
    } finally {
      setSaving(false);
    }
  }

  function prepareCatalogProgram(program: CuratedLearningProgram) {
    if (!token) {
      onRequestAuth(program.id);
      return;
    }
    setSelectedCatalogProgram(program);
    setProgramTitle(program.title);
    setTargetRole(program.suggested_target_role);
    setDurationWeeks(String(program.duration_weeks));
    setSkillDrafts(program.skills.map((name) => ({
      name,
      starting_level: '',
      target_level: '',
    })));
    setShowCreateForm(true);
    setStudioTab('my-programs');
    setError(null);
    setNotice(null);
  }

  const filteredCatalogPrograms = CURATED_LEARNING_PROGRAMS.filter((program) => {
    const matchesCategory = catalogFilter === 'All programs' ||
      (catalogFilter === 'Credentials & certificates'
        ? Boolean(program.credential_type)
        : program.category === catalogFilter);
    const query = catalogQuery.trim().toLocaleLowerCase();
    const matchesQuery = !query ||
      `${program.title} ${program.provider} ${program.description} ${program.credential_name ?? ''} ${program.credential_type ?? ''} ${program.skills.join(' ')}`
        .toLocaleLowerCase()
        .includes(query);
    return matchesCategory && matchesQuery;
  });
  const prerequisiteFoundation = selectedCatalogProgram?.recommended_foundation_program_id
    ? CURATED_LEARNING_PROGRAMS.find((program) =>
      program.id === selectedCatalogProgram.recommended_foundation_program_id,
    )
    : undefined;
  const foundationSuggested = Boolean(
    prerequisiteFoundation && skillDrafts.some((skill) => skill.starting_level === '0'),
  );
  const activeProgramCount = programs.filter(
    (program) => program.assessments.length < program.duration_weeks,
  ).length;
  const assessmentCount = programs.reduce(
    (total, program) => total + program.assessments.length,
    0,
  );
  const learningWeek = programs.find((program) => program.assessments.length < program.duration_weeks);
  const learningWeekNumber = learningWeek ? learningWeek.assessments.length + 1 : null;
  const learningWeekPlan = learningWeek?.weekly_plan?.find((week) => week.week_number === learningWeekNumber);
  const learningWeekProgress = learningWeek?.week_progress?.find((week) => week.week_number === learningWeekNumber);
  const remainingLessons = learningWeekPlan
    ? learningWeekPlan.focus.filter((topic) => !learningWeekProgress?.completed_focus.includes(topic)).length
    : null;
  const totalStudyMinutes = programs.reduce(
    (total, program) => total + (program.week_progress ?? []).reduce(
      (weekTotal, week) => weekTotal + week.study_sessions.reduce((sessionTotal, session) => sessionTotal + session.minutes, 0),
      0,
    ),
    0,
  );
  const largestSkillGap = programs.flatMap((program) =>
    program.skills.map((skill) => ({
      program,
      skill,
      gap: Math.max(0, skill.target_level - currentLevel(program, skill)),
    })),
  ).sort((a, b) => b.gap - a.gap)[0];

  async function submitAssessment(event: React.FormEvent, program: LearningProgram) {
    event.preventDefault();
    if (!token) {
      onRequestAuth();
      return;
    }
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      const response = await apiFetch(`/api/learning-programs/${program.id}/assessments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          week_number: program.assessments.length + 1,
          ratings: program.skills.map((skill) => ({
            skill_id: skill.id,
            level: Number(ratings[skill.id]),
          })),
          reflection,
        }),
      });
      const data = (await response.json()) as { program?: LearningProgram; error?: string };
      if (!response.ok || !data.program) throw new Error(data.error ?? 'Could not save this assessment.');
      setPrograms((existing) =>
        existing.map((item) => (item.id === data.program!.id ? data.program! : item)),
      );
      setRatings({});
      setReflection('');
      setOpenAssessmentId(null);
      setNotice(`Week ${data.program.assessments.length} assessment saved.`);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save this assessment.');
    } finally {
      setSaving(false);
    }
  }

  async function submitWeekProgress(
    event: React.FormEvent,
    program: LearningProgram,
    weekNumber: number,
  ) {
    event.preventDefault();
    if (!token) {
      onRequestAuth();
      return;
    }
    const key = `${program.id}:${weekNumber}`;
    const existing = program.week_progress?.find((week) => week.week_number === weekNumber);
    const focus = program.weekly_plan?.find((week) => week.week_number === weekNumber)?.focus ?? [];
    const completedFocus = checklistDrafts[key] ?? existing?.completed_focus ?? [];
    const minutes = studyMinutesDrafts[key];
    const evidenceDraft = evidenceDrafts[key];
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      const response = await apiFetch(`/api/learning-programs/${program.id}/weeks/${weekNumber}/progress`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          completed_focus: completedFocus.filter((topic) => focus.includes(topic)),
          study_minutes: minutes ? Number(minutes) : undefined,
          evidence_item: evidenceDraft?.title.trim()
            ? {
              title: evidenceDraft.title.trim(),
              url: evidenceDraft.url.trim() || undefined,
              notes: evidenceDraft.notes.trim(),
            }
            : undefined,
        }),
      });
      const data = (await response.json()) as { program?: LearningProgram; error?: string };
      if (!response.ok || !data.program) throw new Error(data.error ?? 'Could not save this week’s progress.');
      setPrograms((existingPrograms) =>
        existingPrograms.map((item) => (item.id === data.program!.id ? data.program! : item)),
      );
      setChecklistDrafts((existingDrafts) => ({ ...existingDrafts, [key]: completedFocus }));
      setStudyMinutesDrafts((existingDrafts) => ({ ...existingDrafts, [key]: '' }));
      setEvidenceDrafts((existingDrafts) => ({
        ...existingDrafts,
        [key]: { title: '', url: '', notes: '' },
      }));
      const addedMinutes = minutes ? ` Logged ${minutes} study minutes.` : '';
      const addedEvidence = evidenceDraft?.title.trim() ? ' Project evidence added.' : '';
      setNotice(`Week ${weekNumber} progress saved.${addedMinutes}${addedEvidence}`);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save this week’s progress.');
    } finally {
      setSaving(false);
    }
  }

  async function logTimedSession(program: LearningProgram, weekNumber: number) {
    if (!token) {
      onRequestAuth();
      return;
    }
    const elapsedMinutes = Math.max(1, Math.round(timerSeconds / 60));
    const key = `${program.id}:${weekNumber}`;
    const existing = program.week_progress?.find((week) => week.week_number === weekNumber);
    const focus = program.weekly_plan?.find((week) => week.week_number === weekNumber)?.focus ?? [];
    const completedFocus = checklistDrafts[key] ?? existing?.completed_focus ?? [];

    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      const response = await apiFetch(`/api/learning-programs/${program.id}/weeks/${weekNumber}/progress`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          completed_focus: completedFocus.filter((topic) => focus.includes(topic)),
          study_minutes: elapsedMinutes,
        }),
      });
      const data = (await response.json()) as { program?: LearningProgram; error?: string };
      if (!response.ok || !data.program) throw new Error(data.error ?? 'Could not log timed study session.');
      setPrograms((existingPrograms) =>
        existingPrograms.map((item) => (item.id === data.program!.id ? data.program! : item)),
      );
      setTimerActiveKey(null);
      setTimerPaused(false);
      setTimerSeconds(0);
      setNotice(`Logged ${elapsedMinutes} min of study time for Week ${weekNumber}.`);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not log timed study session.');
    } finally {
      setSaving(false);
    }
  }

  async function submitWeeklyQuiz(
    event: React.FormEvent,
    program: LearningProgram,
    weekNumber: number,
    questions: WeeklyQuizQuestion[],
  ) {
    event.preventDefault();
    if (!token) {
      onRequestAuth();
      return;
    }
    const key = `${program.id}:${weekNumber}`;
    let correct = 0;
    for (const q of questions) {
      if (quizAnswers[q.id] === q.correctIndex) {
        correct += 1;
      }
    }
    const scorePercent = Math.round((correct / questions.length) * 100);
    const passed = scorePercent >= 70;

    const existing = program.week_progress?.find((week) => week.week_number === weekNumber);
    const focus = program.weekly_plan?.find((week) => week.week_number === weekNumber)?.focus ?? [];
    const completedFocus = checklistDrafts[key] ?? existing?.completed_focus ?? [];

    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      const response = await apiFetch(`/api/learning-programs/${program.id}/weeks/${weekNumber}/progress`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          completed_focus: completedFocus.filter((topic) => focus.includes(topic)),
          test_score_percent: scorePercent,
        }),
      });
      const data = (await response.json()) as { program?: LearningProgram; error?: string };
      if (!response.ok || !data.program) throw new Error(data.error ?? 'Could not save test result.');
      setPrograms((existingPrograms) =>
        existingPrograms.map((item) => (item.id === data.program!.id ? data.program! : item)),
      );
      setQuizResults((prev) => ({
        ...prev,
        [key]: { scorePercent, correct, total: questions.length, passed },
      }));
      if (passed) {
        setNotice(`Passed Week ${weekNumber} test with ${scorePercent}%! You can now complete Week ${weekNumber}.`);
      } else {
        setError(`Scored ${scorePercent}% (${correct}/${questions.length}). At least 70% is required — review the notes and retry.`);
      }
    } catch (quizError) {
      setError(quizError instanceof Error ? quizError.message : 'Could not save test result.');
    } finally {
      setSaving(false);
    }
  }

  async function saveSchedule(event: React.FormEvent, program: LearningProgram) {
    event.preventDefault();
    if (!token) {
      onRequestAuth();
      return;
    }
    const draft = scheduleDrafts[program.id] ?? defaultScheduleDraft(program);
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      const response = await apiFetch(`/api/learning-programs/${program.id}/schedule`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          target_completion_date: draft.target_completion_date,
          hours_per_week: Number(draft.hours_per_week),
        }),
      });
      const data = (await response.json()) as { program?: LearningProgram; error?: string };
      if (!response.ok || !data.program) throw new Error(data.error ?? 'Could not save this schedule.');
      setPrograms((existing) => existing.map((item) => item.id === data.program!.id ? data.program! : item));
      setNotice('Schedule saved. Weekly milestones are based on your current progress.');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save this schedule.');
    } finally {
      setSaving(false);
    }
  }

  async function clearSchedule(program: LearningProgram) {
    if (!token) {
      onRequestAuth();
      return;
    }
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      const response = await apiFetch(`/api/learning-programs/${program.id}/schedule`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ target_completion_date: null, hours_per_week: null }),
      });
      const data = (await response.json()) as { program?: LearningProgram; error?: string };
      if (!response.ok || !data.program) throw new Error(data.error ?? 'Could not remove this schedule.');
      setPrograms((existing) => existing.map((item) => item.id === data.program!.id ? data.program! : item));
      setScheduleDrafts((existing) => {
        const next = { ...existing };
        delete next[program.id];
        return next;
      });
      setNotice('Personal schedule removed. Your weekly learning progress is unchanged.');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not remove this schedule.');
    } finally {
      setSaving(false);
    }
  }

  async function saveObjectives(event: React.FormEvent, program: LearningProgram) {
    event.preventDefault();
    if (!token) {
      onRequestAuth();
      return;
    }
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      const response = await apiFetch(`/api/learning-programs/${program.id}/objectives`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          completed_objectives: objectiveDrafts[program.id] ?? program.completed_certification_objectives ?? [],
        }),
      });
      const data = (await response.json()) as { program?: LearningProgram; error?: string };
      if (!response.ok || !data.program) throw new Error(data.error ?? 'Could not save certification objectives.');
      setPrograms((existing) => existing.map((item) => item.id === data.program!.id ? data.program! : item));
      setObjectiveDrafts((existing) => {
        const next = { ...existing };
        delete next[program.id];
        return next;
      });
      setNotice('Certification objective checklist saved. It is a study aid, not an exam-readiness score.');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save certification objectives.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="learning-studio">
      <header className="studio-hero">
        <div className="studio-hero-copy">
          <span className="studio-kicker">SKILL GAP ANALYSER · LEARNING STUDIO</span>
          <h2>Turn a career goal into a learning plan.</h2>
          <p>Choose a real course from trusted providers, set your own skill baseline, then check in each week as you learn.</p>
          <div className="studio-hero-actions">
            <button type="button" className="btn-primary" onClick={() => {
              setStudioTab('discover');
              setShowCreateForm(false);
            }}>Explore programs <span aria-hidden="true">↓</span></button>
            <button type="button" className="studio-quiet-action" onClick={() => {
              if (!token) {
                onRequestAuth();
                return;
              }
              setSelectedCatalogProgram(null);
              setShowCreateForm((open) => !open);
              setStudioTab('my-programs');
            }}>{showCreateForm ? 'Close custom plan' : '＋ Build a custom plan'}</button>
          </div>
        </div>
        <div className="studio-hero-aside" aria-label="Your learning at a glance">
          <div className="studio-ring" aria-hidden="true">
            <span>{token ? (loading || !programsLoaded ? '—' : programs.length.toString().padStart(2, '0')) : CURATED_LEARNING_PROGRAMS.length.toString().padStart(2, '0')}</span>
            <small>{token ? 'PLANS' : 'COURSES'}</small>
          </div>
          <div className="studio-hero-stat">
            <strong>{token ? (loading || !programsLoaded ? '—' : activeProgramCount) : 'Private'}</strong>
            <span>{token ? 'active programs' : 'progress tracking'}</span>
          </div>
          <div className="studio-hero-stat">
            <strong>{token ? (loading || !programsLoaded ? '—' : assessmentCount) : 'Free'}</strong>
            <span>{token ? 'weekly check-ins' : 'official course access'}</span>
          </div>
        </div>
      </header>

      {token && programsLoaded && programs.length > 0 && (
        <section className="learning-overview" aria-label="Learning overview">
          <div className="learning-overview-main">
            <span className="skill-gap-eyebrow">YOUR NEXT STEP</span>
            {learningWeek && learningWeekNumber ? (
              <>
                <strong>{learningWeek.title} · Week {learningWeekNumber}</strong>
                <span>
                  {remainingLessons === null
                    ? 'Weekly self-assessment ready'
                    : remainingLessons === 0
                      ? 'All lesson topics checked off'
                      : `${remainingLessons} lesson ${remainingLessons === 1 ? 'topic' : 'topics'} left`}
                </span>
                <button type="button" className="btn-secondary btn-sm" onClick={() => setStudioTab('my-programs')}>
                  Open weekly plan
                </button>
              </>
            ) : (
              <>
                <strong>All tracked programs complete</strong>
                <span>Choose another course to keep building your skills.</span>
                <button type="button" className="btn-secondary btn-sm" onClick={() => setStudioTab('discover')}>
                  Browse programs
                </button>
              </>
            )}
          </div>
          <div className="learning-overview-stat">
            <span>Study time logged</span>
            <strong>{totalStudyMinutes} min</strong>
            <small>Across your learning plans</small>
          </div>
          <div className="learning-overview-stat">
            <span>Largest current gap</span>
            {largestSkillGap && largestSkillGap.gap > 0 ? (
              <>
                <strong>{largestSkillGap.skill.name}</strong>
                <small>{largestSkillGap.gap} {largestSkillGap.gap === 1 ? 'level' : 'levels'} to target · {largestSkillGap.program.title}</small>
              </>
            ) : (
              <>
                <strong>No open gaps</strong>
                <small>Current self-ratings meet your targets</small>
              </>
            )}
          </div>
        </section>
      )}

      <div className="studio-toolbar">
        <div className="studio-switcher" role="group" aria-label="Learning studio sections">
          <button type="button" aria-pressed={studioTab === 'discover'} className={studioTab === 'discover' ? 'active' : ''} onClick={() => setStudioTab('discover')}>
            Discover programs <span>{CURATED_LEARNING_PROGRAMS.length}</span>
          </button>
          <button type="button" aria-pressed={studioTab === 'my-programs'} className={studioTab === 'my-programs' ? 'active' : ''} onClick={() => {
            if (!token) {
              onRequestAuth();
              return;
            }
            setStudioTab('my-programs');
          }}>
            My learning plans <span>{token ? (loading || !programsLoaded ? '—' : programs.length) : '→'}</span>
          </button>
        </div>
        <div className="studio-source-note"><span className="source-status-dot" /> Official provider links · self-assessments stay private</div>
      </div>

      {error && <div className="alert-error" role="alert">{error}</div>}
      {notice && <div className="alert-success" role="status">{notice}</div>}

      {showCreateForm && (
        <form className="card program-form" onSubmit={(event) => void createProgram(event)}>
          <div className="program-form-heading">
            <div>
              <span className="skill-gap-eyebrow">{selectedCatalogProgram ? `FROM ${selectedCatalogProgram.provider.toUpperCase()}` : 'START WITH A CLEAR BASELINE'}</span>
              <h3>{selectedCatalogProgram ? `Track ${selectedCatalogProgram.title}` : 'Create a custom learning plan'}</h3>
            </div>
            <span className="muted">Set your own current and target levels</span>
          </div>
          <div className="program-form-grid">
            <label className="field-group">
              Program name
              <input value={programTitle} onChange={(event) => setProgramTitle(event.target.value)} maxLength={100} required placeholder="e.g. Frontend foundations" />
            </label>
            <label className="field-group">
              Target role
              <input value={targetRole} onChange={(event) => setTargetRole(event.target.value)} maxLength={120} required placeholder="e.g. Frontend developer" />
            </label>
            <label className="field-group duration-field">
              Duration (weeks)
              <input type="number" min="2" max="52" value={durationWeeks} onChange={(event) => setDurationWeeks(event.target.value)} required readOnly={Boolean(selectedCatalogProgram)} />
            </label>
          </div>
          {selectedCatalogProgram && (
            <p className="source-pace-note">
              This is a SkillPath pacing suggestion; the provider's material is self-paced. The weekly topics link to the provider's official curriculum.
            </p>
          )}
          {selectedCatalogProgram?.prerequisite_note && (
            <div className="prerequisite-guidance">
              <strong>Suggested background</strong>
              <p>{selectedCatalogProgram.prerequisite_note}</p>
              {foundationSuggested && prerequisiteFoundation && (
                <div>
                  <p>
                    You marked at least one skill as “No experience.” You could start with {prerequisiteFoundation.title} first;
                    this is an optional SkillPath suggestion, not a formal prerequisite.
                  </p>
                  <button type="button" className="btn-secondary btn-sm" onClick={() => prepareCatalogProgram(prerequisiteFoundation)}>
                    Explore the foundation program
                  </button>
                </div>
              )}
            </div>
          )}
          <div className="program-skills-heading">
            <div>
              <h4>Set your starting point</h4>
              <p className="muted">Choose your current level and target goal for each skill.</p>
            </div>
            <div className="row">
              <button
                type="button"
                className="btn-ghost btn-sm"
                onClick={() =>
                  setSkillDrafts((existing) =>
                    existing.map((s) => ({ ...s, starting_level: '0', target_level: '2' })),
                  )
                }
              >
                Quick fill: 0 → 2
              </button>
              <button
                type="button"
                className="btn-ghost btn-sm"
                onClick={() =>
                  setSkillDrafts((existing) =>
                    existing.map((s) => ({ ...s, starting_level: '1', target_level: '3' })),
                  )
                }
              >
                Quick fill: 1 → 3
              </button>
              <button
                type="button"
                className="btn-secondary btn-sm"
                disabled={skillDrafts.length >= 20}
                onClick={() => setSkillDrafts((existing) => [...existing, { name: '', starting_level: '', target_level: '' }])}
              >
                + Add skill
              </button>
            </div>
          </div>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Skill</th>
                  <th>Starting Level</th>
                  <th>Target Level</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {skillDrafts.map((skill, index) => (
                  <tr key={index}>
                    <td>
                      <input
                        aria-label={`Skill ${index + 1}`}
                        value={skill.name}
                        onChange={(event) => updateSkill(index, 'name', event.target.value)}
                        maxLength={80}
                        required
                        placeholder="e.g. JavaScript"
                        style={{ width: '100%', padding: '7px 10px', borderRadius: 8, border: '1px solid var(--border)' }}
                      />
                    </td>
                    <td>
                      <select
                        aria-label={`Starting level for skill ${index + 1}`}
                        value={skill.starting_level}
                        onChange={(event) => {
                          const level = event.target.value;
                          updateSkill(index, 'starting_level', level);
                          if (skill.target_level && Number(skill.target_level) < Number(level)) {
                            updateSkill(index, 'target_level', '');
                          }
                        }}
                        required
                      >
                        <option value="">Select</option>
                        {LEVEL_LABELS.map((label, level) => <option key={label} value={level}>{level} · {label}</option>)}
                      </select>
                    </td>
                    <td>
                      <select
                        aria-label={`Target level for skill ${index + 1}`}
                        value={skill.target_level}
                        onChange={(event) => updateSkill(index, 'target_level', event.target.value)}
                        required
                      >
                        <option value="">Select</option>
                        {LEVEL_LABELS.slice(1).map((label, idx) => idx + 1 >= Number(skill.starting_level) && <option key={label} value={idx + 1}>{idx + 1} · {label}</option>)}
                      </select>
                    </td>
                    <td>
                      {skillDrafts.length > 1 && (
                        <button
                          type="button"
                          className="btn-ghost"
                          aria-label={`Remove skill ${index + 1}`}
                          onClick={() => setSkillDrafts((existing) => existing.filter((_, i) => i !== index))}
                        >
                          Remove
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="program-form-actions">
            <button type="button" className="btn-secondary" onClick={() => setShowCreateForm(false)}>Cancel</button>
            <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Creating…' : 'Create program'}</button>
          </div>
        </form>
      )}

      {studioTab === 'discover' ? (
        <div className="program-discovery" id="catalog-programs">
          <div className="discovery-heading">
            <div>
              <span className="skill-gap-eyebrow">CURATED FROM OFFICIAL CURRICULA</span>
              <h3>Find your next learning program</h3>
              <p>These are real courses and curricula. SkillPath adds an optional weekly pace and progress tracker; course content stays with its provider.</p>
            </div>
            <label className="catalog-search">
              <span className="sr-only">Search programs and skills</span>
              <span aria-hidden="true">⌕</span>
              <input type="search" value={catalogQuery} onChange={(event) => setCatalogQuery(event.target.value)} placeholder="Search courses or skills" />
            </label>
          </div>
          <div className="catalog-filters" aria-label="Filter by topic">
            {CATALOG_FILTERS.map((filter) => (
              <button type="button" className={catalogFilter === filter ? 'active' : ''} aria-pressed={catalogFilter === filter} key={filter} onClick={() => setCatalogFilter(filter)}>{filter}</button>
            ))}
          </div>
          {filteredCatalogPrograms.length > 0 ? (
            <div className="curated-program-grid">
              {filteredCatalogPrograms.map((program, index) => (
                <article className={`curated-program-card ${index === 0 ? 'curated-program-featured' : ''}`} key={program.id}>
                  <div className="curated-card-topline">
                    <span className="catalog-category">{program.category}</span>
                    <span className="catalog-free-tag">{program.credential_type ?? 'Course program'}</span>
                  </div>
                  <div className="catalog-provider">{program.provider}</div>
                  <h4>{program.title}</h4>
                  <p className="catalog-description">{program.description}</p>
                  {program.credential_name && (
                    <p className="catalog-credential">
                      <strong>Credential:</strong> {program.credential_name}
                    </p>
                  )}
                  {program.prerequisite_note && (
                    <p className="catalog-prerequisite"><strong>Suggested background:</strong> {program.prerequisite_note}</p>
                  )}
                  {program.certification_objectives && (
                    <p className="catalog-prerequisite">
                      Official objective checklist: {program.certification_objectives.length} exam areas
                    </p>
                  )}
                  <div className="catalog-meta">
                    <span>{program.level}</span><span>{program.duration_weeks} weeks</span><span>{program.format}</span>
                  </div>
                  <div className="catalog-skills">
                    {program.skills.slice(0, 4).map((skill) => <span key={skill}>{skill}</span>)}
                    {program.skills.length > 4 && <span>+{program.skills.length - 4} skills</span>}
                  </div>
                  <div className="catalog-pace-note">{program.pace}</div>
                  <p className="catalog-access-note">{program.access_note}</p>
                  <details className="catalog-plan-preview">
                    <summary>Preview the weekly plan</summary>
                    <ol>
                      {program.weekly_plan.map((week) => (
                        <li key={week.week_number}>
                          <span>W{week.week_number}</span>
                          <strong>{week.title}</strong>
                          <a href={week.resource_url} target="_blank" rel="noreferrer" aria-label={`Open ${week.title} course material`}>↗</a>
                        </li>
                      ))}
                    </ol>
                  </details>
                  <div className="curated-card-actions">
                    <a href={program.source_url} target="_blank" rel="noreferrer">View official course <span aria-hidden="true">↗</span></a>
                    <button type="button" className="btn-primary" onClick={() => prepareCatalogProgram(program)}>{token ? 'Track this program' : 'Sign in to track'}</button>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="catalog-no-results">
              <strong>No programs match that search.</strong>
              <span>Try a skill such as Python, Azure, Power BI, cybersecurity, or React.</span>
              <button type="button" className="btn-ghost" onClick={() => { setCatalogQuery(''); setCatalogFilter('All programs'); }}>Clear filters</button>
            </div>
          )}
          <p className="catalog-disclaimer">
            Official provider pages checked {new Date(`${CATALOG_CHECKED_AT}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}. Weekly pacing is a SkillPath suggestion, not a provider-issued syllabus. Certificate eligibility, subscription pricing, and vendor exam fees are set by providers and may vary by region.
          </p>
        </div>
      ) : loading ? (
        <div className="card"><p className="muted">Loading your learning programs…</p></div>
      ) : !programsLoaded ? (
        <div className="skill-gap-empty">
          <div className="skill-gap-empty-icon" aria-hidden="true">!</div>
          <h3>We couldn’t load your learning plans</h3>
          <p>Check your connection and try again. Your saved plans have not been changed.</p>
          <button type="button" className="btn-primary" onClick={() => void loadPrograms()}>Retry</button>
        </div>
      ) : programs.length === 0 && !showCreateForm ? (
        <div className="skill-gap-empty">
          <div className="skill-gap-empty-icon" aria-hidden="true">↗</div>
          <h3>Your learning plans will live here</h3>
          <p>Pick a real course from the program library, or build a custom plan. Your progress and weekly check-ins stay in your account.</p>
          <button type="button" className="btn-primary" onClick={() => setStudioTab('discover')}>Browse real programs</button>
        </div>
      ) : programs.length === 0 ? null : (
        <div className="my-programs-content">
          <div className="my-programs-heading">
            <div>
              <span className="skill-gap-eyebrow">GUIDED WEEKLY WORKSPACE</span>
              <h3>My Learning Plans</h3>
              <p className="muted">Study each week&apos;s video &amp; notes, track time automatically, and pass the 70% test to unlock the next week.</p>
            </div>
            <div className="my-program-actions">
              <button type="button" className="btn-secondary btn-sm" onClick={() => downloadProgressCsv(programs)}>
                Export CSV
              </button>
              <button type="button" className="btn-primary btn-sm" onClick={() => setStudioTab('discover')}>
                + Add Program
              </button>
            </div>
          </div>

          {programs.length > 1 && (
            <div className="plan-selector-bar" role="tablist" aria-label="Select learning plan">
              {programs.map((item) => {
                const isSelected = (selectedProgramId ?? programs[0]?.id) === item.id;
                const pct = Math.round((item.assessments.length / item.duration_weeks) * 100);
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    className={`plan-selector-pill ${isSelected ? 'active' : ''}`}
                    onClick={() => {
                      setSelectedProgramId(item.id);
                      setPreviewWeekNumber(null);
                      setOpenAssessmentId(null);
                    }}
                  >
                    <strong>{item.title}</strong>
                    <span>{item.target_role} · {pct}%</span>
                  </button>
                );
              })}
            </div>
          )}

          {(() => {
            const program = programs.find((p) => p.id === selectedProgramId) ?? programs[0];
            if (!program) return null;

            const completedWeeks = program.assessments.length;
            const nextWeek = completedWeeks + 1;
            const complete = completedWeeks >= program.duration_weeks;
            const isAssessmentOpen = openAssessmentId === program.id;
            const displayedWeekNumber = previewWeekNumber ?? (complete ? program.duration_weeks : nextWeek);
            const activeWeekPlan = program.weekly_plan?.find((week) => week.week_number === nextWeek);
            const displayedWeekPlan = program.weekly_plan?.find((week) => week.week_number === displayedWeekNumber);
            const activeWeekProgress = program.week_progress?.find((week) => week.week_number === nextWeek);
            const progressKey = `${program.id}:${nextWeek}`;
            const selectedFocus = checklistDrafts[progressKey] ?? activeWeekProgress?.completed_focus ?? [];
            const evidenceDraft = evidenceDrafts[progressKey] ?? { title: '', url: '', notes: '' };
            const evidenceDetailsStarted = Boolean(evidenceDraft.url.trim() || evidenceDraft.notes.trim());
            const evidenceEntries = (program.week_progress ?? []).flatMap((week) =>
              (week.evidence ?? []).map((evidence) => ({ ...evidence, week_number: week.week_number })),
            );
            const scheduleDraft = scheduleDrafts[program.id] ?? defaultScheduleDraft(program);
            const milestones = scheduleMilestones(program);
            const savedObjectives = program.completed_certification_objectives ?? [];
            const selectedObjectives = objectiveDrafts[program.id] ?? savedObjectives;
            const objectivesChanged = JSON.stringify([...selectedObjectives].sort()) !==
              JSON.stringify([...savedObjectives].sort());
            const checklistChanged = JSON.stringify([...selectedFocus].sort()) !==
              JSON.stringify([...(activeWeekProgress?.completed_focus ?? [])].sort());
            const activeWeekMinutes = (activeWeekProgress?.study_sessions ?? []).reduce(
              (total, session) => total + session.minutes,
              0,
            );
            const programStudyMinutes = (program.week_progress ?? []).reduce(
              (total, week) => total + week.study_sessions.reduce((sum, session) => sum + session.minutes, 0),
              0,
            );
            const percentDone = Math.round((completedWeeks / program.duration_weeks) * 100);
            const activeGuide = buildWeeklyStudyGuide(program, activeWeekPlan, nextWeek);
            const previewGuide = buildWeeklyStudyGuide(program, displayedWeekPlan, displayedWeekNumber);

            const isTimerForThisWeek = timerActiveKey === progressKey;
            const minsDisplay = String(Math.floor(timerSeconds / 60)).padStart(2, '0');
            const secsDisplay = String(timerSeconds % 60).padStart(2, '0');

            const latestQuiz = quizResults[progressKey];
            const testPassed =
              Boolean(activeWeekProgress?.test_passed) ||
              (typeof activeWeekProgress?.test_score_percent === 'number' &&
                activeWeekProgress.test_score_percent >= 70) ||
              Boolean(latestQuiz?.passed);
            const bestScore = latestQuiz?.scorePercent ?? activeWeekProgress?.test_score_percent;

            return (
              <article className="learning-program-card clean-plan-card" key={program.id}>
                <div className="learning-program-header">
                  <div>
                    <span className="program-target">{program.target_role}</span>
                    <h3>{program.title}</h3>
                    <p className="muted">
                      {program.skills.length} skills · {program.duration_weeks} weeks · {programStudyMinutes} min studied
                      {program.source_name && program.source_url && (
                        <>
                          {' · '}
                          <a className="program-source-link" href={program.source_url} target="_blank" rel="noreferrer">
                            {program.source_name} ↗
                          </a>
                        </>
                      )}
                    </p>
                  </div>
                  <div className={`program-status ${complete ? 'program-status-complete' : ''}`}>
                    {complete ? 'Completed ✓' : `Week ${nextWeek} of ${program.duration_weeks}`}
                  </div>
                </div>

                <div
                  className="program-progress-track"
                  role="progressbar"
                  aria-label={`${program.title} weekly progress`}
                  aria-valuenow={completedWeeks}
                  aria-valuemin={0}
                  aria-valuemax={program.duration_weeks}
                >
                  <span style={{ width: `${percentDone}%` }} />
                </div>
                <div className="program-progress-caption">
                  <span>{completedWeeks} of {program.duration_weeks} weeks completed</span>
                  <span>{percentDone}%</span>
                </div>

                <div className="plan-subtabs" role="tablist" aria-label="Plan sections">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={planViewMode === 'weekly-guide'}
                    className={`plan-subtab ${planViewMode === 'weekly-guide' ? 'active' : ''}`}
                    onClick={() => setPlanViewMode('weekly-guide')}
                  >
                    1. Week-by-Week Guide
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={planViewMode === 'skills-overview'}
                    className={`plan-subtab ${planViewMode === 'skills-overview' ? 'active' : ''}`}
                    onClick={() => setPlanViewMode('skills-overview')}
                  >
                    2. Skill Gaps ({program.skills.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={planViewMode === 'schedule-history'}
                    className={`plan-subtab ${planViewMode === 'schedule-history' ? 'active' : ''}`}
                    onClick={() => setPlanViewMode('schedule-history')}
                  >
                    3. Schedule &amp; History
                  </button>
                </div>

                {planViewMode === 'weekly-guide' && (
                  <div className="weekly-guide-workspace">
                    {program.weekly_plan && program.weekly_plan.length > 0 && (
                      <div className="week-roadmap-strip" aria-label="Week-by-week roadmap">
                        {program.weekly_plan.map((week) => {
                          const isDone = week.week_number <= completedWeeks;
                          const isCurrent = week.week_number === nextWeek && !complete;
                          const isViewing = week.week_number === displayedWeekNumber;
                          return (
                            <button
                              key={week.week_number}
                              type="button"
                              className={`week-chip ${isDone ? 'done' : ''} ${isCurrent ? 'current' : ''} ${isViewing ? 'viewing' : ''}`}
                              onClick={() => setPreviewWeekNumber(week.week_number)}
                            >
                              <span>{isDone ? `W${week.week_number} ✓` : `W${week.week_number}`}</span>
                              <small>{isCurrent ? 'Current' : isDone ? 'Done' : 'Locked'}</small>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {displayedWeekNumber !== nextWeek && displayedWeekPlan && (
                      <div className="week-preview-box">
                        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                          <div>
                            <span className="skill-gap-eyebrow">
                              {displayedWeekNumber <= completedWeeks ? `COMPLETED · WEEK ${displayedWeekNumber}` : `UPCOMING · WEEK ${displayedWeekNumber}`}
                            </span>
                            <h4 style={{ margin: '4px 0' }}>{displayedWeekPlan.title}</h4>
                          </div>
                          {!complete && (
                            <button type="button" className="btn-primary btn-sm" onClick={() => setPreviewWeekNumber(null)}>
                              Back to Current Week (W{nextWeek})
                            </button>
                          )}
                        </div>
                        <div className="study-materials-grid" style={{ marginTop: 12 }}>
                          <div className="material-box">
                            <strong>Video &amp; Lesson</strong>
                            <a href={previewGuide.videoUrl} target="_blank" rel="noreferrer">{previewGuide.videoLabel} ↗</a>
                          </div>
                          <div className="material-box">
                            <strong>Study Notes</strong>
                            <ul>{previewGuide.notes.map((n) => <li key={n}>{n}</li>)}</ul>
                          </div>
                          <div className="material-box">
                            <strong>Useful Material</strong>
                            <ul>
                              {previewGuide.usefulMaterials.map((m) => (
                                <li key={m.url}><a href={m.url} target="_blank" rel="noreferrer">{m.label} ↗</a></li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      </div>
                    )}

                    {!complete && displayedWeekNumber === nextWeek && (
                      <div className="active-week-card">
                        <div className="weekly-learning-heading">
                          <div>
                            <span className="skill-gap-eyebrow">WEEK {nextWeek} OF {program.duration_weeks}</span>
                            <h4>{activeWeekPlan?.title ?? `Week ${nextWeek} Study Plan`}</h4>
                          </div>
                          <span className="weekly-time-total">{activeWeekMinutes} min logged this week</span>
                        </div>

                        {/* 1. Lesson Video & Topics */}
                        <div className="material-box" style={{ marginBottom: 12 }}>
                          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                            <div>
                              <strong>Video Lecture &amp; Topics</strong>
                              <p className="muted" style={{ margin: '2px 0 0', fontSize: '0.84rem' }}>{activeGuide.videoLabel}</p>
                            </div>
                            <a href={activeGuide.videoUrl} target="_blank" rel="noreferrer" className="btn-primary btn-sm">
                              Watch Lecture ↗
                            </a>
                          </div>
                          {activeWeekPlan && activeWeekPlan.focus.length > 0 && (
                            <div className="topic-check-grid" style={{ marginTop: 8 }}>
                              {activeWeekPlan.focus.map((topic) => (
                                <div key={topic} className="topic-check-item">
                                  <span>• {topic}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        <details className="optional-evidence-drawer" style={{ marginBottom: 12 }}>
                          <summary>Study notes &amp; useful references ({activeGuide.notes.length} notes · {activeGuide.usefulMaterials.length} links)</summary>
                          <div className="study-materials-grid" style={{ marginTop: 10 }}>
                            <div className="material-box">
                              <strong>Study Notes</strong>
                              <ul>
                                {activeGuide.notes.map((note) => <li key={note}>{note}</li>)}
                              </ul>
                            </div>
                            <div className="material-box">
                              <strong>Useful Material</strong>
                              <ul>
                                {activeGuide.usefulMaterials.map((mat) => (
                                  <li key={mat.url}>
                                    <a href={mat.url} target="_blank" rel="noreferrer">{mat.label} ↗</a>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          </div>
                        </details>

                        {/* 2. Automatic Live Study Timer */}
                        <div className="study-timer-bar">
                          <div>
                            <strong>Study Timer</strong>
                            <p className="muted" style={{ margin: 0 }}>
                              Start the timer while studying to log minutes automatically.
                            </p>
                          </div>
                          <div className="row" style={{ alignItems: 'center' }}>
                            <span className="timer-readout" aria-live="polite">
                              {isTimerForThisWeek ? `${minsDisplay}:${secsDisplay}` : '00:00'}
                            </span>
                            {!isTimerForThisWeek ? (
                              <button
                                type="button"
                                className="btn-primary btn-sm"
                                onClick={() => {
                                  setTimerActiveKey(progressKey);
                                  setTimerPaused(false);
                                  setTimerSeconds(0);
                                }}
                              >
                                ▶ Start Studying
                              </button>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  className="btn-secondary btn-sm"
                                  onClick={() => setTimerPaused((p) => !p)}
                                >
                                  {timerPaused ? 'Resume' : 'Pause'}
                                </button>
                                <button
                                  type="button"
                                  className="btn-primary btn-sm"
                                  disabled={saving}
                                  onClick={() => void logTimedSession(program, nextWeek)}
                                >
                                  {saving ? 'Logging…' : 'Stop & Log Time'}
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        {/* Optional Evidence & Notes */}
                        <form
                          className="weekly-learning-checklist"
                          style={{ border: 'none', padding: 0, background: 'transparent', marginTop: 10 }}
                          onSubmit={(event) => void submitWeekProgress(event, program, nextWeek)}
                        >

                          <details className="optional-evidence-drawer">
                            <summary>Add project link or study note (optional)</summary>
                            <div className="evidence-entry" style={{ marginTop: 10 }}>
                              <label className="field-group">
                                Project / practice title
                                <input
                                  value={evidenceDraft.title}
                                  maxLength={120}
                                  required={Boolean(evidenceDraft.url.trim() || evidenceDraft.notes.trim())}
                                  disabled={saving}
                                  onChange={(event) => setEvidenceDrafts((existing) => ({
                                    ...existing,
                                    [progressKey]: { ...evidenceDraft, title: event.target.value },
                                  }))}
                                  placeholder="e.g. Built a responsive card layout"
                                />
                              </label>
                              <label className="field-group">
                                Public HTTPS link (optional)
                                <input
                                  type="url"
                                  value={evidenceDraft.url}
                                  disabled={saving}
                                  onChange={(event) => setEvidenceDrafts((existing) => ({
                                    ...existing,
                                    [progressKey]: { ...evidenceDraft, url: event.target.value },
                                  }))}
                                  placeholder="https://github.com/..."
                                />
                              </label>
                              <label className="field-group">
                                Notes (optional)
                                <textarea
                                  value={evidenceDraft.notes}
                                  maxLength={1000}
                                  rows={2}
                                  disabled={saving}
                                  onChange={(event) => setEvidenceDrafts((existing) => ({
                                    ...existing,
                                    [progressKey]: { ...evidenceDraft, notes: event.target.value },
                                  }))}
                                  placeholder="Key takeaways from this week..."
                                />
                              </label>
                            </div>
                          </details>

                          {(checklistChanged || evidenceDraft.title.trim() || evidenceDetailsStarted) && (
                            <div className="row" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
                              <button type="submit" className="btn-secondary btn-sm" disabled={saving}>
                                {saving ? 'Saving…' : 'Save Checklist / Note'}
                              </button>
                            </div>
                          )}
                        </form>

                        {/* 3. End-of-Week Mastery Test (70% Pass Required) */}
                        <div className="weekly-test-section">
                          <div className="checkin-cta-bar">
                            <div>
                              <strong>
                                Week {nextWeek} Mastery Test (70% to Pass)
                                {typeof bestScore === 'number' && ` — Latest: ${bestScore}%`}
                              </strong>
                              <p className="muted" style={{ margin: 0 }}>
                                {testPassed
                                  ? `Passed with ${bestScore}%! You can now complete Week ${nextWeek} and unlock Week ${nextWeek + 1}.`
                                  : 'Pass the 5-question check (70%+) to unlock the next week.'}
                              </p>
                            </div>
                            <div className="row">
                              <button
                                type="button"
                                className={testPassed ? 'btn-secondary btn-sm' : 'btn-primary'}
                                onClick={() => {
                                  setQuizOpenKey((cur) => (cur === progressKey ? null : progressKey));
                                  setQuizAnswers({});
                                }}
                              >
                                {quizOpenKey === progressKey
                                  ? 'Hide Test'
                                  : testPassed
                                    ? 'Retake Test'
                                    : latestQuiz && !latestQuiz.passed
                                      ? 'Retry Week Test'
                                      : `Take Week ${nextWeek} Test →`}
                              </button>
                              {testPassed && !isAssessmentOpen && (
                                <button
                                  type="button"
                                  className="btn-primary"
                                  onClick={() => {
                                    setRatings({});
                                    setReflection('');
                                    setOpenAssessmentId(program.id);
                                  }}
                                >
                                  Complete Week {nextWeek} →
                                </button>
                              )}
                            </div>
                          </div>

                          {quizOpenKey === progressKey && (
                            <form
                              className="weekly-quiz-form"
                              onSubmit={(event) => void submitWeeklyQuiz(event, program, nextWeek, activeGuide.questions)}
                            >
                              {activeGuide.questions.map((q, idx) => {
                                const chosen = quizAnswers[q.id];
                                const showFeedback = Boolean(latestQuiz);
                                const isCorrect = chosen === q.correctIndex;
                                return (
                                  <fieldset key={q.id} className="quiz-question-box">
                                    <legend>{idx + 1}. {q.prompt}</legend>
                                    <div className="quiz-options">
                                      {q.options.map((opt, optIdx) => (
                                        <label key={opt}>
                                          <input
                                            type="radio"
                                            name={`quiz-${progressKey}-${q.id}`}
                                            required
                                            checked={chosen === optIdx}
                                            onChange={() => setQuizAnswers((prev) => ({ ...prev, [q.id]: optIdx }))}
                                          />
                                          <span>{opt}</span>
                                        </label>
                                      ))}
                                    </div>
                                    {showFeedback && (
                                      <p className={isCorrect ? 'quiz-feedback-ok' : 'quiz-feedback-bad'}>
                                        {isCorrect ? '✓ Correct — ' : '✗ Review: '}{q.explanation}
                                      </p>
                                    )}
                                  </fieldset>
                                );
                              })}
                              <div className="row" style={{ justifyContent: 'flex-end' }}>
                                <button type="submit" className="btn-primary" disabled={saving}>
                                  {saving ? 'Grading…' : 'Submit Test Answers'}
                                </button>
                              </div>
                            </form>
                          )}

                          {testPassed && isAssessmentOpen && (
                            <form className="weekly-assessment-form" style={{ marginTop: 14 }} onSubmit={(event) => void submitAssessment(event, program)}>
                              <div>
                                <span className="skill-gap-eyebrow">UNLOCK WEEK {nextWeek + 1}</span>
                                <h4>Confirm your Week {nextWeek} skill confidence</h4>
                                <p className="muted">Rate your current skill levels to advance to the next week.</p>
                              </div>
                              <div className="weekly-rating-grid">
                                {program.skills.map((skill) => (
                                  <label className="weekly-rating" key={skill.id}>
                                    <span>{skill.name}</span>
                                    <select value={ratings[skill.id] ?? ''} required onChange={(event) => setRatings((existing) => ({ ...existing, [skill.id]: event.target.value }))}>
                                      <option value="">Choose current level</option>
                                      {LEVEL_LABELS.map((label, level) => <option key={label} value={level}>{level} · {label}</option>)}
                                    </select>
                                  </label>
                                ))}
                              </div>
                              <label className="field-group">
                                Weekly reflection <span className="muted">(optional)</span>
                                <textarea value={reflection} maxLength={1000} rows={2} onChange={(event) => setReflection(event.target.value)} placeholder="What clicked this week?" />
                              </label>
                              <div className="program-form-actions">
                                <button type="button" className="btn-secondary" onClick={() => setOpenAssessmentId(null)}>Cancel</button>
                                <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Saving…' : `Finish Week ${nextWeek}`}</button>
                              </div>
                            </form>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {planViewMode === 'skills-overview' && (
                  <div className="skills-overview-panel">
                    <div className="table-scroll">
                      <table className="data-table clean-skills-table">
                        <thead>
                          <tr>
                            <th>Skill</th>
                            <th>Current → Target</th>
                            <th>Status</th>
                            <th>Study Weeks</th>
                          </tr>
                        </thead>
                        <tbody>
                          {program.skills.map((skill) => {
                            const level = currentLevel(program, skill);
                            const gap = Math.max(0, skill.target_level - level);
                            const progress = Math.min(100, Math.round((level / skill.target_level) * 100));
                            const relatedWeeks = (program.weekly_plan ?? []).filter((week) =>
                              (skill.related_week_numbers ?? []).includes(week.week_number),
                            );
                            return (
                              <tr key={skill.id}>
                                <td><strong>{skill.name}</strong></td>
                                <td style={{ minWidth: 200 }}>
                                  <div className="skill-gap-bar" style={{ marginBottom: 4 }}>
                                    <span style={{ width: `${progress}%` }} />
                                  </div>
                                  <span className="muted" style={{ fontSize: '0.8rem' }}>
                                    {LEVEL_LABELS[level]} ({level}) → {LEVEL_LABELS[skill.target_level]} ({skill.target_level})
                                  </span>
                                </td>
                                <td>
                                  <span className={`status-badge ${gap === 0 ? 'status-active' : 'status-disabled'}`}>
                                    {gap > 0 ? `${gap} ${gap === 1 ? 'level' : 'levels'} gap` : 'Target met ✓'}
                                  </span>
                                </td>
                                <td>
                                  {relatedWeeks.length > 0 ? (
                                    <div className="row" style={{ gap: 6 }}>
                                      {relatedWeeks.map((week) => (
                                        <a
                                          key={week.week_number}
                                          href={week.resource_url}
                                          target="_blank"
                                          rel="noreferrer"
                                          className="week-link-chip"
                                          title={week.title}
                                        >
                                          W{week.week_number} ↗
                                        </a>
                                      ))}
                                    </div>
                                  ) : (
                                    <span className="muted">—</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {planViewMode === 'schedule-history' && (
                  <div className="schedule-history-grid">
                    <div className="material-box">
                      <h4 style={{ marginTop: 0, marginBottom: 8 }}>Study Schedule</h4>
                      {complete ? (
                        <p className="muted">All {program.duration_weeks} weeks completed!</p>
                      ) : (
                        <form onSubmit={(event) => void saveSchedule(event, program)}>
                          <div className="schedule-fields">
                            <label className="field-group">
                              Target completion date
                              <input
                                type="date"
                                min={new Date().toISOString().slice(0, 10)}
                                value={scheduleDraft.target_completion_date}
                                required
                                disabled={saving}
                                onChange={(event) => setScheduleDrafts((existing) => ({
                                  ...existing,
                                  [program.id]: { ...scheduleDraft, target_completion_date: event.target.value },
                                }))}
                              />
                            </label>
                            <label className="field-group">
                              Hours per week
                              <input
                                type="number"
                                min="0.5"
                                max="60"
                                step="0.5"
                                value={scheduleDraft.hours_per_week}
                                required
                                disabled={saving}
                                onChange={(event) => setScheduleDrafts((existing) => ({
                                  ...existing,
                                  [program.id]: { ...scheduleDraft, hours_per_week: event.target.value },
                                }))}
                              />
                            </label>
                          </div>
                          <div className="row" style={{ marginTop: 10 }}>
                            <button type="submit" className="btn-primary btn-sm" disabled={saving}>
                              {saving ? 'Saving…' : 'Save Schedule'}
                            </button>
                            {program.schedule && (
                              <button type="button" className="btn-ghost" disabled={saving} onClick={() => void clearSchedule(program)}>
                                Remove
                              </button>
                            )}
                          </div>
                          {program.schedule && milestones.length > 0 && (
                            <div className="schedule-milestones" style={{ marginTop: 12 }}>
                              <strong>Next Milestones ({program.schedule.hours_per_week} hrs/week)</strong>
                              <ol>
                                {milestones.map((milestone) => (
                                  <li key={milestone.week_number}>
                                    <span>Week {milestone.week_number}</span>
                                    <time dateTime={milestone.date}>{new Date(`${milestone.date}T00:00:00`).toLocaleDateString()}</time>
                                  </li>
                                ))}
                              </ol>
                            </div>
                          )}
                        </form>
                      )}
                    </div>

                    <div className="material-box">
                      <h4 style={{ marginTop: 0, marginBottom: 8 }}>Learning History</h4>
                      <div className="history-summary-pills">
                        <span><strong>{completedWeeks}</strong> / {program.duration_weeks} weeks</span>
                        <span><strong>{programStudyMinutes}</strong> min studied</span>
                        <span><strong>{evidenceEntries.length}</strong> notes/links</span>
                      </div>

                      {program.assessments.length === 0 && evidenceEntries.length === 0 ? (
                        <p className="muted" style={{ marginTop: 10 }}>
                          No completed weeks or project notes yet. Finish Week 1&apos;s test in the Week-by-Week Guide to record your first milestone.
                        </p>
                      ) : (
                        <>
                          {program.assessments.length > 0 && (
                            <div className="history-list" style={{ marginTop: 12 }}>
                              <strong>Completed Check-ins</strong>
                              <ul>
                                {program.assessments.map((assessment) => (
                                  <li key={assessment.week_number}>
                                    <span>Week {assessment.week_number} · {new Date(assessment.assessed_at).toLocaleDateString()}</span>
                                    {assessment.reflection && <p className="muted" style={{ margin: '2px 0 0' }}>{assessment.reflection}</p>}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                          {evidenceEntries.length > 0 && (
                            <div className="history-list" style={{ marginTop: 12 }}>
                              <strong>Saved Project Notes</strong>
                              <ul>
                                {evidenceEntries.map((ev) => (
                                  <li key={ev.id}>
                                    <span>Week {ev.week_number}: <strong>{ev.title}</strong></span>
                                    {ev.url && (
                                      <a href={ev.url} target="_blank" rel="noreferrer" style={{ marginLeft: 8 }}>
                                        Open ↗
                                      </a>
                                    )}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </>
                      )}

                      {program.certification_objectives && program.certification_objectives.length > 0 && (
                        <form className="certification-objectives" onSubmit={(event) => void saveObjectives(event, program)} style={{ marginTop: 14 }}>
                          <div className="certification-objectives-heading">
                            <strong>Official Exam Objectives ({selectedObjectives.length}/{program.certification_objectives.length})</strong>
                          </div>
                          <fieldset>
                            {program.certification_objectives.map((objective) => (
                              <label key={objective}>
                                <input
                                  type="checkbox"
                                  checked={selectedObjectives.includes(objective)}
                                  disabled={saving}
                                  onChange={(event) => setObjectiveDrafts((existing) => {
                                    const current = existing[program.id] ?? savedObjectives;
                                    return {
                                      ...existing,
                                      [program.id]: event.target.checked
                                        ? [...current, objective]
                                        : current.filter((item) => item !== objective),
                                    };
                                  })}
                                />
                                <span>{objective}</span>
                              </label>
                            ))}
                          </fieldset>
                          <button type="submit" className="btn-secondary btn-sm" disabled={saving || !objectivesChanged}>
                            Save Objectives
                          </button>
                        </form>
                      )}
                    </div>
                  </div>
                )}
              </article>
            );
          })()}
        </div>
      )}
    </section>
  );
}

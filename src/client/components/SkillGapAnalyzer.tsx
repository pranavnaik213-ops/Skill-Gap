import { useCallback, useEffect, useState } from 'react';
import type { LearningProgram, LearningProgramSkill } from '../../shared/types.ts';
import { apiFetch } from '../utils/api.ts';
import {
  CATALOG_CHECKED_AT,
  CURATED_LEARNING_PROGRAMS,
  type LearningProgramCategory,
  type CuratedLearningProgram,
} from '../data/learningPrograms.ts';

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
            <div><h4>Set your starting point</h4><p className="muted">The baseline is yours to assess. Select a current level and a goal for every skill.</p></div>
            <button type="button" className="btn-secondary btn-sm" disabled={skillDrafts.length >= 20} onClick={() => setSkillDrafts((existing) => [...existing, { name: '', starting_level: '', target_level: '' }])}>
              Add skill
            </button>
          </div>
          <div className="program-skill-drafts">
            {skillDrafts.map((skill, index) => (
              <div className="program-skill-draft" key={index}>
                <label className="field-group skill-name-field">
                  Skill
                  <input value={skill.name} onChange={(event) => updateSkill(index, 'name', event.target.value)} maxLength={80} required placeholder="e.g. JavaScript" />
                </label>
                <label className="field-group">
                  Starting level
                  <select value={skill.starting_level} onChange={(event) => {
                    const level = event.target.value;
                    updateSkill(index, 'starting_level', level);
                    if (skill.target_level && Number(skill.target_level) < Number(level)) {
                      updateSkill(index, 'target_level', '');
                    }
                  }} required>
                    <option value="">Select</option>
                    {LEVEL_LABELS.map((label, level) => <option key={label} value={level}>{level} · {label}</option>)}
                  </select>
                </label>
                <label className="field-group">
                  Target level
                  <select value={skill.target_level} onChange={(event) => updateSkill(index, 'target_level', event.target.value)} required>
                    <option value="">Select</option>
                    {LEVEL_LABELS.slice(1).map((label, index) => index + 1 >= Number(skill.starting_level) && <option key={label} value={index + 1}>{index + 1} · {label}</option>)}
                  </select>
                </label>
                {skillDrafts.length > 1 && (
                  <button type="button" className="btn-ghost remove-skill-button" aria-label={`Remove skill ${index + 1}`} onClick={() => setSkillDrafts((existing) => existing.filter((_, i) => i !== index))}>Remove</button>
                )}
              </div>
            ))}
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
              <span className="skill-gap-eyebrow">YOUR PRIVATE PROGRESS</span>
              <h3>My learning plans</h3>
              <p className="muted">Weekly ratings are self-reported, not graded by SkillPath.</p>
            </div>
            <div className="my-program-actions">
              <button type="button" className="btn-secondary" onClick={() => downloadProgressCsv(programs)}>
                Export progress CSV
              </button>
              <button type="button" className="btn-secondary" onClick={() => setStudioTab('discover')}>＋ Add a program</button>
            </div>
          </div>
          <div className="skill-gap-scale">
            <strong>Proficiency scale</strong>
            {LEVEL_LABELS.map((label, index) => <span key={label}><b>{index}</b> {label}</span>)}
          </div>
          <div className="learning-program-list">
            {programs.map((program) => {
            const completedWeeks = program.assessments.length;
            const nextWeek = completedWeeks + 1;
            const complete = completedWeeks >= program.duration_weeks;
            const isAssessmentOpen = openAssessmentId === program.id;
            const activeWeekPlan = program.weekly_plan?.find((week) => week.week_number === nextWeek);
            const activeWeekProgress = program.week_progress?.find((week) => week.week_number === nextWeek);
            const progressKey = `${program.id}:${nextWeek}`;
            const selectedFocus = checklistDrafts[progressKey] ?? activeWeekProgress?.completed_focus ?? [];
            const studyMinutes = studyMinutesDrafts[progressKey] ?? '';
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
            return (
              <article className="learning-program-card" key={program.id}>
                <div className="learning-program-header">
                  <div>
                    <span className="program-target">{program.target_role}</span>
                    <h3>{program.title}</h3>
                    <p className="muted">
                      {program.skills.length} skills <span aria-hidden="true">·</span> {program.duration_weeks} weeks
                      <span aria-hidden="true"> · </span>{programStudyMinutes} study minutes
                    </p>
                    {program.source_name && program.source_url && (
                      <a className="program-source-link" href={program.source_url} target="_blank" rel="noreferrer">
                        {program.source_name} <span aria-hidden="true">↗</span>
                      </a>
                    )}
                  </div>
                  <div className={`program-status ${complete ? 'program-status-complete' : ''}`}>
                    {complete ? 'Program complete' : `Week ${nextWeek} of ${program.duration_weeks}`}
                  </div>
                </div>
                <div className="program-progress-track" role="progressbar" aria-label={`${program.title} weekly assessments`} aria-valuenow={completedWeeks} aria-valuemin={0} aria-valuemax={program.duration_weeks}>
                  <span style={{ width: `${(completedWeeks / program.duration_weeks) * 100}%` }} />
                </div>
                <div className="program-progress-caption">
                  <span>{completedWeeks} of {program.duration_weeks} weekly assessments recorded</span>
                  <span>{Math.round((completedWeeks / program.duration_weeks) * 100)}%</span>
                </div>

                {!complete && (
                  <details className="program-schedule">
                    <summary>{program.schedule ? 'Adjust study schedule' : 'Set a target date & weekly study time'}</summary>
                    <form onSubmit={(event) => void saveSchedule(event, program)}>
                      <p className="muted">
                        Personal planning only: this schedule does not change the provider’s course or guarantee completion.
                        Saving again recalculates milestones from your current week.
                      </p>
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
                          Study time goal (hours/week)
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
                      <div className="schedule-actions">
                        <button type="submit" className="btn-primary btn-sm" disabled={saving}>
                          {saving ? 'Saving…' : 'Save schedule'}
                        </button>
                        {program.schedule && (
                          <button type="button" className="btn-ghost" disabled={saving} onClick={() => void clearSchedule(program)}>
                            Remove schedule
                          </button>
                        )}
                      </div>
                      {program.schedule && (
                        <div className="schedule-milestones">
                          <strong>
                            {program.schedule.hours_per_week} hours/week · target {new Date(`${program.schedule.target_completion_date}T00:00:00`).toLocaleDateString()}
                          </strong>
                          <span className="schedule-weekly-total">
                            Week {nextWeek}: {activeWeekMinutes} / {program.schedule.hours_per_week * 60} study minutes logged
                          </span>
                          {milestones.length > 0 ? (
                            <ol>
                              {milestones.map((milestone) => (
                                <li key={milestone.week_number}>
                                  <span>Week {milestone.week_number}</span>
                                  <time dateTime={milestone.date}>{new Date(`${milestone.date}T00:00:00`).toLocaleDateString()}</time>
                                </li>
                              ))}
                            </ol>
                          ) : <p className="muted">No remaining weekly milestones.</p>}
                        </div>
                      )}
                    </form>
                  </details>
                )}

                {program.certification_objectives && program.certification_objectives.length > 0 && (
                  <form className="certification-objectives" onSubmit={(event) => void saveObjectives(event, program)}>
                    <div className="certification-objectives-heading">
                      <div>
                        <strong>Official exam objectives</strong>
                        <p className="muted">Self-checklist only; checking every area does not certify exam readiness.</p>
                      </div>
                      {program.source_url && (
                        <a href={program.source_url} target="_blank" rel="noreferrer">Provider reference ↗</a>
                      )}
                    </div>
                    <fieldset>
                      <legend>{selectedObjectives.length} of {program.certification_objectives.length} reviewed</legend>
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
                      Save objective checklist
                    </button>
                  </form>
                )}

                {!complete && (
                  <form
                    className="weekly-learning-checklist"
                    onSubmit={(event) => void submitWeekProgress(event, program, nextWeek)}
                  >
                    <div className="weekly-learning-heading">
                      <div>
                        <span className="skill-gap-eyebrow">WEEK {nextWeek} LEARNING TRACKER</span>
                        <h4>{activeWeekPlan?.title ?? 'Track this week’s learning'}</h4>
                      </div>
                      <span className="weekly-time-total">{activeWeekMinutes} min logged</span>
                    </div>
                    {activeWeekPlan ? (
                      <fieldset className="weekly-task-checklist">
                        <legend>Lesson checklist</legend>
                        {activeWeekPlan.focus.map((topic) => (
                          <label key={topic}>
                            <input
                              type="checkbox"
                              checked={selectedFocus.includes(topic)}
                              disabled={saving}
                              onChange={(event) => setChecklistDrafts((drafts) => ({
                                ...drafts,
                                [progressKey]: event.target.checked
                                  ? [...selectedFocus, topic]
                                  : selectedFocus.filter((selected) => selected !== topic),
                              }))}
                            />
                            <span>{topic}</span>
                          </label>
                        ))}
                      </fieldset>
                    ) : (
                      <p className="muted">This custom program has no linked lesson checklist. You can still log study time.</p>
                    )}
                    <fieldset className="evidence-entry">
                      <legend>Project or practice evidence <span className="muted">(optional)</span></legend>
                      <label className="field-group">
                        Evidence title
                        <input
                          value={evidenceDraft.title}
                          maxLength={120}
                          required={Boolean(evidenceDraft.url.trim() || evidenceDraft.notes.trim())}
                          disabled={saving}
                          onChange={(event) => setEvidenceDrafts((existing) => ({
                            ...existing,
                            [progressKey]: { ...evidenceDraft, title: event.target.value },
                          }))}
                          placeholder="e.g. Built an accessible dashboard"
                        />
                      </label>
                      <label className="field-group">
                        Public HTTPS link <span className="muted">(optional)</span>
                        <input
                          type="url"
                          value={evidenceDraft.url}
                          disabled={saving}
                          onChange={(event) => setEvidenceDrafts((existing) => ({
                            ...existing,
                            [progressKey]: { ...evidenceDraft, url: event.target.value },
                          }))}
                          placeholder="https://…"
                        />
                      </label>
                      <label className="field-group">
                        Notes <span className="muted">(optional)</span>
                        <textarea
                          value={evidenceDraft.notes}
                          maxLength={1000}
                          rows={2}
                          disabled={saving}
                          onChange={(event) => setEvidenceDrafts((existing) => ({
                            ...existing,
                            [progressKey]: { ...evidenceDraft, notes: event.target.value },
                          }))}
                          placeholder="What did you make or practice?"
                        />
                      </label>
                    </fieldset>
                    <div className="weekly-study-entry">
                      <label className="field-group">
                        Log study time
                        <span className="study-minutes-input">
                          <input
                            type="number"
                            min="1"
                            max="600"
                            step="1"
                            value={studyMinutes}
                            disabled={saving}
                            onChange={(event) => setStudyMinutesDrafts((drafts) => ({
                              ...drafts,
                              [progressKey]: event.target.value,
                            }))}
                            placeholder="Minutes"
                            aria-label="Study session duration in minutes"
                          />
                          <span>minutes</span>
                        </span>
                      </label>
                      <button
                        type="submit"
                        className="btn-primary"
                        disabled={saving || (!checklistChanged && !studyMinutes && !evidenceDraft.title.trim() && !evidenceDetailsStarted)}
                      >
                        {saving ? 'Saving…' : 'Save weekly progress'}
                      </button>
                    </div>
                  </form>
                )}

                {evidenceEntries.length > 0 && (
                  <details className="evidence-history">
                    <summary>Project evidence ({evidenceEntries.length})</summary>
                    <ul>
                      {evidenceEntries.map((evidence) => (
                        <li key={evidence.id}>
                          <span>Week {evidence.week_number} · {new Date(evidence.created_at).toLocaleDateString()}</span>
                          <strong>{evidence.title}</strong>
                          {evidence.notes && <p>{evidence.notes}</p>}
                          {evidence.url && <a href={evidence.url} target="_blank" rel="noreferrer">Open evidence ↗</a>}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}

                {program.weekly_plan && (
                  <details className="course-weekly-plan">
                    <summary>View {program.weekly_plan.length}-week learning plan</summary>
                    <ol className="course-week-list">
                      {program.weekly_plan.map((week) => (
                        <li className={`${week.week_number === nextWeek && !complete ? 'course-week-current' : ''} ${week.week_number <= completedWeeks ? 'course-week-done' : ''}`} key={week.week_number}>
                          <span className="course-week-number">{week.week_number <= completedWeeks ? '✓' : `W${week.week_number}`}</span>
                          <div className="course-week-copy">
                            <strong>{week.title}</strong>
                            <span>{week.focus.join(' · ')}</span>
                          </div>
                          <a href={week.resource_url} target="_blank" rel="noreferrer" aria-label={`Open ${week.title} on the provider website`}>Study ↗</a>
                        </li>
                      ))}
                    </ol>
                  </details>
                )}

                <div className="skill-gap-list">
                  {program.skills.map((skill) => {
                    const level = currentLevel(program, skill);
                    const gap = Math.max(0, skill.target_level - level);
                    const progress = Math.min(100, Math.round((level / skill.target_level) * 100));
                    const relatedWeeks = (program.weekly_plan ?? []).filter((week) =>
                      (skill.related_week_numbers ?? []).includes(week.week_number),
                    );
                    const timeline = [
                      { week_number: 0, assessed_at: program.created_at, level: skill.starting_level },
                      ...program.assessments.flatMap((assessment) => {
                        const rating = assessment.ratings.find((item) => item.skill_id === skill.id);
                        return rating
                          ? [{ week_number: assessment.week_number, assessed_at: assessment.assessed_at, level: rating.level }]
                          : [];
                      }),
                    ];
                    return (
                      <div className="skill-gap-row" key={skill.id}>
                        <div className="skill-gap-row-top">
                          <strong>{skill.name}</strong>
                          <span className={gap > 0 ? 'gap-remaining' : 'gap-achieved'}>
                            {gap > 0 ? `${gap} level${gap === 1 ? '' : 's'} to target` : 'Target reached'}
                          </span>
                        </div>
                        <div className="skill-gap-bar" aria-label={`${skill.name}: ${progress}% of target level`}>
                          <span style={{ width: `${progress}%` }} />
                        </div>
                        <div className="skill-gap-level-caption">
                          <span>Current: {level} · {LEVEL_LABELS[level]}</span>
                          <span>Target: {skill.target_level} · {LEVEL_LABELS[skill.target_level]}</span>
                        </div>
                        {gap > 0 && (
                          <div className="skill-gap-course-links">
                            <span>Course lessons for this gap</span>
                            {relatedWeeks.length > 0 ? relatedWeeks.map((week) => (
                              <a href={week.resource_url} target="_blank" rel="noreferrer" key={week.week_number}>
                                Week {week.week_number}: {week.title} ↗
                              </a>
                            )) : <span className="muted">No matching course weeks are mapped.</span>}
                          </div>
                        )}
                        <details className="skill-progress-timeline">
                          <summary>Skill progress timeline ({timeline.length} {timeline.length === 1 ? 'point' : 'points'})</summary>
                          <ol>
                            {timeline.map((point) => (
                              <li key={point.week_number}>
                                <span>{point.week_number === 0 ? 'Baseline' : `Week ${point.week_number}`}</span>
                                <div
                                  className="timeline-level-track"
                                  role="img"
                                  aria-label={`${point.week_number === 0 ? 'Baseline' : `Week ${point.week_number}`}: ${point.level} of 4, ${LEVEL_LABELS[point.level]}`}
                                >
                                  <span style={{ width: `${(point.level / 4) * 100}%` }} />
                                </div>
                                <strong>{point.level}/4 · {LEVEL_LABELS[point.level]}</strong>
                                <time dateTime={point.assessed_at}>{new Date(point.assessed_at).toLocaleDateString()}</time>
                              </li>
                            ))}
                          </ol>
                        </details>
                      </div>
                    );
                  })}
                </div>

                {!complete && (
                  <div className="weekly-assessment-wrap">
                    {!isAssessmentOpen ? (
                      <button type="button" className="btn-secondary" onClick={() => {
                        setRatings({});
                        setReflection('');
                        setOpenAssessmentId(program.id);
                      }}>
                        Record week {nextWeek} assessment
                      </button>
                    ) : (
                      <form className="weekly-assessment-form" onSubmit={(event) => void submitAssessment(event, program)}>
                        <div>
                          <span className="skill-gap-eyebrow">WEEK {nextWeek} CHECK-IN</span>
                          <h4>{program.weekly_plan?.[nextWeek - 1]?.title ?? 'How are you progressing?'}</h4>
                          <p className="muted">Rate every skill based on what you can demonstrate today.</p>
                          {program.weekly_plan?.[nextWeek - 1] && (
                            <div className="current-week-focus">
                              <span>THIS WEEK'S FOCUS</span>
                              <p>{program.weekly_plan[nextWeek - 1]?.focus.join(' · ')}</p>
                              <a href={program.weekly_plan[nextWeek - 1]?.resource_url} target="_blank" rel="noreferrer">Open this week's course material ↗</a>
                            </div>
                          )}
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
                          <textarea value={reflection} maxLength={1000} rows={3} onChange={(event) => setReflection(event.target.value)} placeholder="What did you practice? What will you focus on next week?" />
                        </label>
                        <div className="program-form-actions">
                          <button type="button" className="btn-secondary" onClick={() => setOpenAssessmentId(null)}>Cancel</button>
                          <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save week assessment'}</button>
                        </div>
                      </form>
                    )}
                  </div>
                )}

                {program.assessments.length > 0 && (
                  <details className="assessment-history">
                    <summary>Weekly assessment history ({program.assessments.length})</summary>
                    <div className="assessment-history-list">
                      {program.assessments.map((assessment) => (
                        <div className="assessment-history-entry" key={assessment.week_number}>
                          <div className="assessment-history-heading">
                            <strong>Week {assessment.week_number}</strong>
                            <span>{new Date(assessment.assessed_at).toLocaleDateString()}</span>
                          </div>
                          <div className="assessment-history-ratings">
                            {program.skills.map((skill) => {
                              const rating = assessment.ratings.find((item) => item.skill_id === skill.id);
                              return <span key={skill.id}>{skill.name}: <strong>{rating ? `${rating.level} · ${LEVEL_LABELS[rating.level]}` : '—'}</strong></span>;
                            })}
                          </div>
                          {assessment.reflection && <p className="muted assessment-reflection">{assessment.reflection}</p>}
                        </div>
                      ))}
                    </div>
                  </details>
                )}
              </article>
            );
          })}
        </div>
        </div>
      )}
    </section>
  );
}

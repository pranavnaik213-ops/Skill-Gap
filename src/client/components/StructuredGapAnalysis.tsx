import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  ApiResult,
  GapAnalysisSkillEntry,
  GapSkillCategory,
  GapSkillPriority,
  GitHubRepoRecord,
  OccupationRecord,
  RoleGapAnalysis,
  SkillRecord,
} from '../../shared/types.ts';
import { CURATED_LEARNING_PROGRAMS, type CuratedLearningProgram } from '../data/learningPrograms.ts';
import { apiFetch } from '../utils/api.ts';
import { ProvenanceBadge } from './ProvenanceBadge.tsx';
import { UnavailablePanel } from './UnavailablePanel.tsx';

interface StructuredGapAnalysisProps {
  token: string | null;
  onRequestAuth: () => void;
}

const PROFICIENCY_LABELS: Record<number, string> = {
  0: 'No experience (0)',
  1: 'Beginner (1)',
  2: 'Intermediate (2)',
  3: 'Developing / Pro (3)',
  4: 'Expert (4)',
};

const REQUIRED_LABELS: Record<number, string> = {
  1: 'Beginner (1)',
  2: 'Intermediate (2)',
  3: 'Advanced (3)',
  4: 'Expert (4)',
};

const SUBCATEGORY_SUGGESTIONS: Record<GapSkillCategory, string[]> = {
  technical: [
    'Design tools and software',
    'Research methodologies',
    'Prototyping and testing',
    'Design systems and patterns',
    'Technical collaboration skills',
  ],
  strategic: [
    'Design thinking and strategy',
    'Product thinking',
    'Business acumen',
    'Stakeholder management',
    'Decision-making frameworks',
  ],
  leadership: [
    'Mentorship and coaching',
    'Design critique and feedback',
    'Cross-functional collaboration',
    'Communication and presentation',
    'Project and team leadership',
  ],
};

function computeGapInfo(skill: GapAnalysisSkillEntry): {
  delta: number | null;
  sizeLabel: 'Awaiting assessment' | 'Met / Exceeded' | 'Small' | 'Medium' | 'Large';
} {
  if (skill.current_level === null) {
    return { delta: null, sizeLabel: 'Awaiting assessment' };
  }
  const delta = Math.max(0, skill.required_level - skill.current_level);
  if (delta === 0) return { delta: 0, sizeLabel: 'Met / Exceeded' };
  if (delta === 1) return { delta: 1, sizeLabel: 'Small' };
  if (delta === 2) return { delta: 2, sizeLabel: 'Medium' };
  return { delta, sizeLabel: 'Large' };
}

function matchVerifiedPrograms(skillName: string, roleTitle: string): CuratedLearningProgram[] {
  const tokens = `${skillName} ${roleTitle}`
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3);
  if (tokens.length === 0) return [];

  return CURATED_LEARNING_PROGRAMS.map((program) => {
    const haystack = `${program.title} ${program.suggested_target_role} ${program.skills.join(' ')} ${program.description}`.toLowerCase();
    const score = tokens.reduce((acc, token) => (haystack.includes(token) ? acc + 1 : acc), 0);
    return { program, score };
  })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((item) => item.program);
}

function createEmptySkill(overrides: Partial<GapAnalysisSkillEntry> = {}): GapAnalysisSkillEntry {
  return {
    id: crypto.randomUUID(),
    name: '',
    category: 'technical',
    subcategory: '',
    source_name: 'User-defined',
    source_url: '',
    required_level: 3,
    current_level: null,
    priority: 'important',
    evidence: '',
    demonstrated_how: '',
    feedback_received: '',
    estimated_time: '',
    difficulty: 'Moderate',
    why_critical: '',
    how_to_develop: '',
    timeline_milestones: '',
    success_indicators: '',
    books_articles: '',
    practice_opportunities: '',
    projects_to_request: '',
    people_to_learn_from: '',
    stretch_assignments: '',
    ...overrides,
  };
}

function createEmptyAnalysis(): Omit<RoleGapAnalysis, 'id' | 'user_id' | 'created_at' | 'updated_at'> {
  return {
    target_role_title: '',
    target_role_level: 'Senior',
    source_name: 'ESCO / Verified Catalog',
    source_url: '',
    isco_group: undefined,
    role_description: '',
    key_responsibilities: '',
    experience_expectations: '',
    career_path: '',
    skills: [],
    quick_win_actions: [],
    support_needed: {
      training_budget: '',
      stretch_assignments: '',
      mentorship_coaching: '',
      time_allocation: '',
      tools_access: '',
    },
  };
}

export function StructuredGapAnalysis({ token, onRequestAuth }: StructuredGapAnalysisProps) {
  const [savedAnalyses, setSavedAnalyses] = useState<RoleGapAnalysis[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [draft, setDraft] = useState(createEmptyAnalysis);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // ESCO Occupation search state
  const [escoOccQuery, setEscoOccQuery] = useState('');
  const [escoOccLoading, setEscoOccLoading] = useState(false);
  const [escoOccResult, setEscoOccResult] = useState<ApiResult<OccupationRecord> | null>(null);

  // ESCO Skill search state
  const [escoSkillQuery, setEscoSkillQuery] = useState('');
  const [escoSkillCategory, setEscoSkillCategory] = useState<GapSkillCategory>('technical');
  const [escoSkillLoading, setEscoSkillLoading] = useState(false);
  const [escoSkillResult, setEscoSkillResult] = useState<ApiResult<SkillRecord> | null>(null);

  // Manual skill form state
  const [manualName, setManualName] = useState('');
  const [manualCategory, setManualCategory] = useState<GapSkillCategory>('technical');
  const [manualSubcategory, setManualSubcategory] = useState('');
  const [manualReqLevel, setManualReqLevel] = useState(3);
  const [manualPriority, setManualPriority] = useState<GapSkillPriority>('critical');

  // Live GitHub practice search
  const [ghQuery, setGhQuery] = useState('');
  const [ghLoading, setGhLoading] = useState(false);
  const [ghResult, setGhResult] = useState<ApiResult<GitHubRepoRecord> | null>(null);

  // Quick-win input
  const [quickWinText, setQuickWinText] = useState('');

  const loadSavedAnalyses = useCallback(async () => {
    if (!token) {
      setSavedAnalyses([]);
      return;
    }
    try {
      const res = await apiFetch('/api/gap-analyses', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const json = (await res.json()) as { ok: boolean; analyses: RoleGapAnalysis[] };
        setSavedAnalyses(json.analyses);
      }
    } catch {
      // Keep UI usable offline
    }
  }, [token]);

  useEffect(() => {
    void loadSavedAnalyses();
  }, [loadSavedAnalyses]);

  async function handleSearchOccupations(e: React.FormEvent) {
    e.preventDefault();
    if (!escoOccQuery.trim()) return;
    setEscoOccLoading(true);
    try {
      const res = await apiFetch(`/api/occupations?q=${encodeURIComponent(escoOccQuery.trim())}`);
      if (res.ok) {
        setEscoOccResult((await res.json()) as ApiResult<OccupationRecord>);
      }
    } finally {
      setEscoOccLoading(false);
    }
  }

  function applyEscoOccupation(occ: OccupationRecord) {
    setDraft((prev) => ({
      ...prev,
      target_role_title: occ.title,
      source_name: occ.provenance.source_name,
      source_url: occ.uri,
      isco_group: occ.isco_group,
      role_description: occ.description,
    }));
    setStatusMessage(`Loaded verified ESCO occupation "${occ.title}".`);
  }

  function applyCuratedProgramRole(program: CuratedLearningProgram) {
    const existingNames = new Set(draft.skills.map((s) => s.name.toLowerCase()));
    const importedSkills = program.skills
      .filter((skillName) => !existingNames.has(skillName.toLowerCase()))
      .map((skillName) =>
        createEmptySkill({
          name: skillName,
          category: 'technical',
          subcategory: program.category,
          source_name: `${program.provider} (${program.title})`,
          source_url: program.source_url,
          required_level: 3,
          priority: 'critical',
        }),
      );

    setDraft((prev) => ({
      ...prev,
      target_role_title: prev.target_role_title || program.suggested_target_role,
      source_name: program.provider,
      source_url: program.source_url,
      role_description: prev.role_description || program.description,
      skills: [...prev.skills, ...importedSkills],
    }));
    setStatusMessage(`Imported ${importedSkills.length} verified skills from "${program.title}".`);
  }

  async function handleSearchEscoSkills(e: React.FormEvent) {
    e.preventDefault();
    if (!escoSkillQuery.trim()) return;
    setEscoSkillLoading(true);
    try {
      const res = await apiFetch(`/api/skills?q=${encodeURIComponent(escoSkillQuery.trim())}`);
      if (res.ok) {
        setEscoSkillResult((await res.json()) as ApiResult<SkillRecord>);
      }
    } finally {
      setEscoSkillLoading(false);
    }
  }

  function addEscoSkill(skill: SkillRecord) {
    if (draft.skills.some((s) => s.name.toLowerCase() === skill.title.toLowerCase())) {
      setErrorMessage(`"${skill.title}" is already in your requirements breakdown.`);
      return;
    }
    setErrorMessage(null);
    setDraft((prev) => ({
      ...prev,
      skills: [
        ...prev.skills,
        createEmptySkill({
          name: skill.title,
          category: escoSkillCategory,
          subcategory: skill.skill_type ?? 'ESCO Competency',
          source_name: skill.provenance.source_name,
          source_url: skill.uri,
          required_level: 3,
          priority: 'important',
        }),
      ],
    }));
  }

  function handleAddManualSkill(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = manualName.trim();
    if (!trimmed) {
      setErrorMessage('Enter a real skill name before adding.');
      return;
    }
    if (draft.skills.some((s) => s.name.toLowerCase() === trimmed.toLowerCase())) {
      setErrorMessage(`"${trimmed}" is already in your requirements breakdown.`);
      return;
    }
    setErrorMessage(null);
    setDraft((prev) => ({
      ...prev,
      skills: [
        ...prev.skills,
        createEmptySkill({
          name: trimmed,
          category: manualCategory,
          subcategory: manualSubcategory.trim(),
          source_name: 'Self-specified competency',
          required_level: manualReqLevel,
          priority: manualPriority,
        }),
      ],
    }));
    setManualName('');
    setManualSubcategory('');
  }

  function updateSkill(skillId: string, patch: Partial<GapAnalysisSkillEntry>) {
    setDraft((prev) => ({
      ...prev,
      skills: prev.skills.map((s) => (s.id === skillId ? { ...s, ...patch } : s)),
    }));
  }

  function removeSkill(skillId: string) {
    setDraft((prev) => ({
      ...prev,
      skills: prev.skills.filter((s) => s.id !== skillId),
    }));
  }

  async function handleSearchGithub(e: React.FormEvent) {
    e.preventDefault();
    if (!ghQuery.trim()) return;
    setGhLoading(true);
    try {
      const res = await apiFetch(`/api/github?q=${encodeURIComponent(ghQuery.trim())}`);
      if (res.ok) {
        setGhResult((await res.json()) as ApiResult<GitHubRepoRecord>);
      }
    } finally {
      setGhLoading(false);
    }
  }

  async function handleSaveAnalysis() {
    setErrorMessage(null);
    setStatusMessage(null);
    if (!token) {
      onRequestAuth();
      return;
    }
    if (!draft.target_role_title.trim()) {
      setErrorMessage('Enter or select a Target Role Title in Section 1 before saving.');
      return;
    }
    if (draft.skills.length === 0) {
      setErrorMessage('Add at least one real required skill in Section 2 before saving.');
      return;
    }

    setSaving(true);
    try {
      const res = await apiFetch('/api/gap-analyses', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          ...(activeId ? { id: activeId } : {}),
          ...draft,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        analysis?: RoleGapAnalysis;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.analysis) {
        setErrorMessage(json.error ?? 'Could not save skills gap analysis.');
        return;
      }
      setActiveId(json.analysis.id);
      setStatusMessage('Skills gap analysis saved to MongoDB.');
      await loadSavedAnalyses();
    } catch {
      setErrorMessage('Network error while saving skills gap analysis.');
    } finally {
      setSaving(false);
    }
  }

  function loadAnalysisIntoDraft(analysis: RoleGapAnalysis) {
    setActiveId(analysis.id);
    setDraft({
      target_role_title: analysis.target_role_title,
      target_role_level: analysis.target_role_level,
      source_name: analysis.source_name,
      source_url: analysis.source_url,
      isco_group: analysis.isco_group,
      role_description: analysis.role_description,
      key_responsibilities: analysis.key_responsibilities,
      experience_expectations: analysis.experience_expectations,
      career_path: analysis.career_path,
      skills: analysis.skills,
      quick_win_actions: analysis.quick_win_actions,
      support_needed: analysis.support_needed,
    });
    setStatusMessage(`Loaded saved analysis for "${analysis.target_role_title}".`);
  }

  const gapRows = useMemo(
    () =>
      draft.skills.map((skill) => ({
        skill,
        ...computeGapInfo(skill),
      })),
    [draft.skills],
  );

  const priorityOrder: Record<GapSkillPriority, number> = {
    critical: 0,
    important: 1,
    nice_to_have: 2,
  };

  const topPriorityGapSkills = useMemo(
    () =>
      gapRows
        .filter((row) => row.delta === null || row.delta > 0)
        .sort((a, b) => {
          const pDiff = priorityOrder[a.skill.priority] - priorityOrder[b.skill.priority];
          if (pDiff !== 0) return pDiff;
          return (b.delta ?? 1) - (a.delta ?? 1);
        })
        .slice(0, 5),
    [gapRows],
  );

  const smallGapQuickWins = useMemo(
    () => gapRows.filter((row) => row.delta === 1),
    [gapRows],
  );

  function handleExportMarkdown() {
    const lines: string[] = [
      `# Skills Gap Analysis: ${draft.target_role_title || 'Target Role'} (${draft.target_role_level})`,
      '',
      `Source: ${draft.source_name}${draft.source_url ? ` (${draft.source_url})` : ''}`,
      '',
      '## 1. Target Role Analysis',
      `- **Role & Level:** ${draft.target_role_title} — ${draft.target_role_level}`,
      draft.isco_group ? `- **ESCO ISCO Group:** ${draft.isco_group}` : '',
      draft.role_description ? `- **Role Description:** ${draft.role_description}` : '',
      draft.key_responsibilities ? `- **Key Responsibilities:** ${draft.key_responsibilities}` : '',
      draft.experience_expectations ? `- **Experience Expectations:** ${draft.experience_expectations}` : '',
      draft.career_path ? `- **Common Career Path:** ${draft.career_path}` : '',
      '',
      '## 2–4. Requirements, Current Assessment & Gap Identification',
      '| Skill | Category | Subcategory | Source | Current | Required | Gap | Priority |',
      '|---|---|---|---|---|---|---|---|',
      ...gapRows.map(({ skill, sizeLabel }) => {
        const cur = skill.current_level === null ? 'Unassessed' : PROFICIENCY_LABELS[skill.current_level];
        const req = REQUIRED_LABELS[skill.required_level];
        return `| ${skill.name} | ${skill.category} | ${skill.subcategory || '-'} | ${skill.source_name} | ${cur} | ${req} | ${sizeLabel} | ${skill.priority} |`;
      }),
      '',
      '## 5. Prioritized Development Plan',
      ...(['critical', 'important', 'nice_to_have'] as const).flatMap((prio) => {
        const items = gapRows.filter((r) => r.skill.priority === prio && (r.delta === null || r.delta > 0));
        if (items.length === 0) return [];
        return [
          `### ${prio === 'critical' ? 'Critical Skills' : prio === 'important' ? 'Important Skills' : 'Nice-to-have Skills'}`,
          ...items.map(
            ({ skill }) =>
              `- **${skill.name}** (${skill.estimated_time || 'Timeline TBD'}, Difficulty: ${skill.difficulty})\n  - Why: ${skill.why_critical || 'Not specified'}\n  - How: ${skill.how_to_develop || 'Not specified'}\n  - Milestones: ${skill.timeline_milestones || 'Not specified'}\n  - Success: ${skill.success_indicators || 'Not specified'}`,
          ),
          '',
        ];
      }),
      '## 6. Learning Paths (Top Priority Skills)',
      ...topPriorityGapSkills.map(({ skill }) => {
        const matches = matchVerifiedPrograms(skill.name, draft.target_role_title);
        const courseList = matches.map((m) => `${m.title} (${m.source_url})`).join('; ') || 'None matched in catalog';
        return `- **${skill.name}**\n  - Verified Courses: ${courseList}\n  - Books/Articles: ${skill.books_articles || '-'}\n  - Practice: ${skill.practice_opportunities || '-'}\n  - Projects: ${skill.projects_to_request || '-'}\n  - Mentors: ${skill.people_to_learn_from || '-'}\n  - Stretch: ${skill.stretch_assignments || '-'}`;
      }),
      '',
      '## 7. Quick Wins (1–3 Months)',
      ...smallGapQuickWins.map(({ skill }) => `- Small Gap: ${skill.name}`),
      ...draft.quick_win_actions.map((a) => `- [${a.done ? 'x' : ' '}] ${a.text}`),
      '',
      '## 8. Support Needed',
      `- **Training Budget / Resources:** ${draft.support_needed.training_budget || '-'}`,
      `- **Stretch Assignments:** ${draft.support_needed.stretch_assignments || '-'}`,
      `- **Mentorship / Coaching:** ${draft.support_needed.mentorship_coaching || '-'}`,
      `- **Time Allocation:** ${draft.support_needed.time_allocation || '-'}`,
      `- **Tools / Access:** ${draft.support_needed.tools_access || '-'}`,
    ].filter((line) => line !== '');

    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(draft.target_role_title || 'skills-gap-analysis').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="gap-studio">
      <section className="card">
        <div className="admin-banner" style={{ border: 'none', padding: 0, background: 'transparent' }}>
          <div>
            <span className="integrity-pill">Real Sources Only — ESCO API, GitHub &amp; Verified Curricula</span>
            <h2 style={{ marginTop: 10, marginBottom: 4 }}>8-Section Skills Gap Analysis</h2>
            <p className="muted" style={{ margin: 0 }}>
              Build an evidence-based skills gap analysis comparing your real current skills against a
              verified target role. No fake scores, demo personas, or invented courses.
            </p>
          </div>
          <div className="row">
            <button type="button" className="btn-secondary" onClick={handleExportMarkdown}>
              Export Markdown (.md)
            </button>
            <button type="button" className="btn-primary" onClick={() => void handleSaveAnalysis()} disabled={saving}>
              {saving ? 'Saving...' : token ? 'Save Analysis' : 'Sign In to Save'}
            </button>
          </div>
        </div>

        {savedAnalyses.length > 0 && (
          <div style={{ marginTop: 14 }}>
            <span className="muted">Saved analyses: </span>
            <div className="row" style={{ marginTop: 6 }}>
              {savedAnalyses.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`btn-sm ${activeId === item.id ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => loadAnalysisIntoDraft(item)}
                >
                  {item.target_role_title} ({item.target_role_level})
                </button>
              ))}
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => {
                  setActiveId(null);
                  setDraft(createEmptyAnalysis());
                }}
              >
                + New Analysis
              </button>
            </div>
          </div>
        )}

        {errorMessage && (
          <div className="alert-error" role="alert" style={{ marginTop: 12 }}>
            {errorMessage}
          </div>
        )}
        {statusMessage && (
          <div className="alert-success" role="status" style={{ marginTop: 12 }}>
            {statusMessage}
          </div>
        )}
      </section>

      {/* SECTION 1: TARGET ROLE ANALYSIS */}
      <section className="card">
        <h3>1. Target Role Analysis</h3>
        <div className="grid-2">
          <div>
            <form onSubmit={handleSearchOccupations} className="row" style={{ marginBottom: 10 }}>
              <input
                type="text"
                placeholder="Search live ESCO occupations (e.g. UX designer, software developer)"
                value={escoOccQuery}
                onChange={(e) => setEscoOccQuery(e.target.value)}
                style={{ flex: 1, padding: '9px 12px', borderRadius: 8, border: '1px solid var(--border)' }}
              />
              <button type="submit" className="btn-secondary" disabled={escoOccLoading}>
                {escoOccLoading ? 'Searching...' : 'Search ESCO'}
              </button>
            </form>

            {escoOccResult && !escoOccResult.ok && <UnavailablePanel unavailable={escoOccResult.unavailable} />}
            {escoOccResult && escoOccResult.ok && (
              <div className="esco-results">
                {escoOccResult.data.slice(0, 5).map((occ) => (
                  <div key={occ.id} className="esco-item">
                    <div className="row" style={{ justifyContent: 'space-between' }}>
                      <strong>{occ.title}</strong>
                      <button type="button" className="btn-primary btn-sm" onClick={() => applyEscoOccupation(occ)}>
                        Use Role
                      </button>
                    </div>
                    <p className="muted" style={{ margin: '4px 0' }}>{occ.description}</p>
                    <ProvenanceBadge provenance={occ.provenance} />
                  </div>
                ))}
              </div>
            )}

            <div style={{ marginTop: 12 }}>
              <span className="muted">Or import verified skills from a curated program:</span>
              <div className="row" style={{ marginTop: 6 }}>
                {CURATED_LEARNING_PROGRAMS.slice(0, 6).map((prog) => (
                  <button
                    key={prog.id}
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={() => applyCuratedProgramRole(prog)}
                  >
                    {prog.suggested_target_role}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="auth-form">
            <div className="field-group">
              <label htmlFor="gap-role-title">Target Role Title</label>
              <input
                id="gap-role-title"
                type="text"
                placeholder="e.g. Senior UX Designer"
                value={draft.target_role_title}
                onChange={(e) => setDraft((p) => ({ ...p, target_role_title: e.target.value }))}
              />
            </div>
            <div className="field-group">
              <label htmlFor="gap-role-level">Target Level</label>
              <input
                id="gap-role-level"
                type="text"
                placeholder="e.g. Senior / Lead / Mid-Level"
                value={draft.target_role_level}
                onChange={(e) => setDraft((p) => ({ ...p, target_role_level: e.target.value }))}
              />
            </div>
            <div className="field-group">
              <label htmlFor="gap-role-resp">Key Responsibilities</label>
              <textarea
                id="gap-role-resp"
                rows={2}
                placeholder="Core responsibilities for this role..."
                value={draft.key_responsibilities}
                onChange={(e) => setDraft((p) => ({ ...p, key_responsibilities: e.target.value }))}
              />
            </div>
            <div className="field-group">
              <label htmlFor="gap-role-exp">Typical Experience Expectations &amp; Career Path</label>
              <textarea
                id="gap-role-exp"
                rows={2}
                placeholder="Expected years/scope and typical career progression..."
                value={draft.experience_expectations}
                onChange={(e) => setDraft((p) => ({ ...p, experience_expectations: e.target.value }))}
              />
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 2: ROLE REQUIREMENTS BREAKDOWN */}
      <section className="card">
        <h3>2. Role Requirements Breakdown (Technical · Strategic · Leadership)</h3>
        <div className="grid-2">
          <div>
            <form onSubmit={handleSearchEscoSkills} className="row" style={{ marginBottom: 10 }}>
              <input
                type="text"
                placeholder="Search live ESCO skills (e.g. user research, usability, leadership)"
                value={escoSkillQuery}
                onChange={(e) => setEscoSkillQuery(e.target.value)}
                style={{ flex: 1, padding: '9px 12px', borderRadius: 8, border: '1px solid var(--border)' }}
              />
              <select
                value={escoSkillCategory}
                onChange={(e) => setEscoSkillCategory(e.target.value as GapSkillCategory)}
                aria-label="Category for ESCO skill import"
              >
                <option value="technical">Technical</option>
                <option value="strategic">Strategic</option>
                <option value="leadership">Leadership</option>
              </select>
              <button type="submit" className="btn-secondary" disabled={escoSkillLoading}>
                {escoSkillLoading ? 'Searching...' : 'Search ESCO Skills'}
              </button>
            </form>

            {escoSkillResult && !escoSkillResult.ok && <UnavailablePanel unavailable={escoSkillResult.unavailable} />}
            {escoSkillResult && escoSkillResult.ok && (
              <div className="esco-results">
                {escoSkillResult.data.slice(0, 5).map((sk) => (
                  <div key={sk.id} className="esco-item">
                    <div className="row" style={{ justifyContent: 'space-between' }}>
                      <strong>{sk.title}</strong>
                      <button type="button" className="btn-primary btn-sm" onClick={() => addEscoSkill(sk)}>
                        + Add ({escoSkillCategory})
                      </button>
                    </div>
                    <p className="muted" style={{ margin: '4px 0' }}>{sk.description}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <form onSubmit={handleAddManualSkill} className="auth-form">
            <div className="field-group">
              <label htmlFor="manual-skill-name">Add Real Competency Manually</label>
              <input
                id="manual-skill-name"
                type="text"
                placeholder="e.g. Usability Testing, Stakeholder Alignment, Design Systems"
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
              />
            </div>
            <div className="row">
              <select
                value={manualCategory}
                onChange={(e) => setManualCategory(e.target.value as GapSkillCategory)}
                aria-label="Skill category"
              >
                <option value="technical">Technical</option>
                <option value="strategic">Strategic</option>
                <option value="leadership">Leadership</option>
              </select>
              <select
                value={manualSubcategory}
                onChange={(e) => setManualSubcategory(e.target.value)}
                aria-label="Skill subcategory"
              >
                <option value="">Subcategory (optional)</option>
                {SUBCATEGORY_SUGGESTIONS[manualCategory].map((sub) => (
                  <option key={sub} value={sub}>{sub}</option>
                ))}
              </select>
              <select
                value={manualReqLevel}
                onChange={(e) => setManualReqLevel(Number(e.target.value))}
                aria-label="Required proficiency level"
              >
                {[1, 2, 3, 4].map((lvl) => (
                  <option key={lvl} value={lvl}>Required: {REQUIRED_LABELS[lvl]}</option>
                ))}
              </select>
              <select
                value={manualPriority}
                onChange={(e) => setManualPriority(e.target.value as GapSkillPriority)}
                aria-label="Priority"
              >
                <option value="critical">Critical</option>
                <option value="important">Important</option>
                <option value="nice_to_have">Nice-to-have</option>
              </select>
              <button type="submit" className="btn-primary btn-sm">Add Skill</button>
            </div>
          </form>
        </div>
      </section>

      {/* SECTION 3: CURRENT SKILLS ASSESSMENT */}
      <section className="card">
        <h3>3. Current Skills Assessment ({draft.skills.length})</h3>
        {draft.skills.length === 0 ? (
          <p className="muted">No skills added yet. Search ESCO skills or add competencies in Section 2.</p>
        ) : (
          <div className="gap-skills-list">
            {draft.skills.map((skill) => (
              <div key={skill.id} className="esco-item">
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                  <div>
                    <strong>{skill.name}</strong>{' '}
                    <span className="role-badge role-user">{skill.category}</span>{' '}
                    {skill.subcategory && <span className="muted">({skill.subcategory})</span>}
                  </div>
                  <button type="button" className="btn-danger-outline btn-sm" onClick={() => removeSkill(skill.id)}>
                    Remove
                  </button>
                </div>
                <div className="row" style={{ marginBottom: 8 }}>
                  <label className="muted">
                    Current:
                    <select
                      value={skill.current_level === null ? '' : String(skill.current_level)}
                      onChange={(e) =>
                        updateSkill(skill.id, {
                          current_level: e.target.value === '' ? null : Number(e.target.value),
                        })
                      }
                      style={{ marginLeft: 6 }}
                    >
                      <option value="">Not yet assessed</option>
                      {[0, 1, 2, 3, 4].map((lvl) => (
                        <option key={lvl} value={lvl}>{PROFICIENCY_LABELS[lvl]}</option>
                      ))}
                    </select>
                  </label>
                  <label className="muted">
                    Required:
                    <select
                      value={skill.required_level}
                      onChange={(e) => updateSkill(skill.id, { required_level: Number(e.target.value) })}
                      style={{ marginLeft: 6 }}
                    >
                      {[1, 2, 3, 4].map((lvl) => (
                        <option key={lvl} value={lvl}>{REQUIRED_LABELS[lvl]}</option>
                      ))}
                    </select>
                  </label>
                  <label className="muted">
                    Priority:
                    <select
                      value={skill.priority}
                      onChange={(e) => updateSkill(skill.id, { priority: e.target.value as GapSkillPriority })}
                      style={{ marginLeft: 6 }}
                    >
                      <option value="critical">Critical</option>
                      <option value="important">Important</option>
                      <option value="nice_to_have">Nice-to-have</option>
                    </select>
                  </label>
                </div>
                <div className="grid-2">
                  <input
                    type="text"
                    placeholder="Real evidence or project example..."
                    value={skill.evidence}
                    onChange={(e) => updateSkill(skill.id, { evidence: e.target.value })}
                  />
                  <input
                    type="text"
                    placeholder="How demonstrated & feedback received..."
                    value={skill.demonstrated_how}
                    onChange={(e) => updateSkill(skill.id, { demonstrated_how: e.target.value })}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* SECTION 4: GAP IDENTIFICATION */}
      <section className="card">
        <h3>4. Gap Identification</h3>
        {gapRows.length === 0 ? (
          <p className="muted">Add skills in Section 2 and assess them in Section 3 to compute gaps.</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Skill Area</th>
                  <th>Category</th>
                  <th>Current → Required</th>
                  <th>Gap Size</th>
                  <th>Priority</th>
                  <th>Est. Time</th>
                  <th>Difficulty</th>
                </tr>
              </thead>
              <tbody>
                {gapRows.map(({ skill, sizeLabel }) => (
                  <tr key={skill.id}>
                    <td><strong>{skill.name}</strong></td>
                    <td>{skill.category}</td>
                    <td>
                      {skill.current_level === null ? 'Unassessed' : PROFICIENCY_LABELS[skill.current_level]} →{' '}
                      {REQUIRED_LABELS[skill.required_level]}
                    </td>
                    <td>
                      <span className={`status-badge ${sizeLabel === 'Met / Exceeded' ? 'status-active' : 'status-disabled'}`}>
                        {sizeLabel}
                      </span>
                    </td>
                    <td>{skill.priority.replace('_', ' ')}</td>
                    <td>
                      <input
                        type="text"
                        placeholder="e.g. 4–6 weeks"
                        value={skill.estimated_time}
                        onChange={(e) => updateSkill(skill.id, { estimated_time: e.target.value })}
                        style={{ width: 120 }}
                      />
                    </td>
                    <td>
                      <select
                        value={skill.difficulty}
                        onChange={(e) =>
                          updateSkill(skill.id, { difficulty: e.target.value as 'Low' | 'Moderate' | 'High' })
                        }
                      >
                        <option value="Low">Low</option>
                        <option value="Moderate">Moderate</option>
                        <option value="High">High</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* SECTION 5: PRIORITIZED DEVELOPMENT PLAN */}
      <section className="card">
        <h3>5. Prioritized Development Plan</h3>
        {(['critical', 'important', 'nice_to_have'] as const).map((prio) => {
          const items = gapRows.filter((r) => r.skill.priority === prio && (r.delta === null || r.delta > 0));
          return (
            <div key={prio} style={{ marginBottom: 16 }}>
              <h4>
                {prio === 'critical'
                  ? 'Critical Skills (Must Develop)'
                  : prio === 'important'
                    ? 'Important Skills (Should Develop)'
                    : 'Nice-to-Have Skills (Could Develop)'}{' '}
                ({items.length})
              </h4>
              {items.length === 0 ? (
                <p className="muted">No open gaps in this tier.</p>
              ) : (
                items.map(({ skill }) => (
                  <div key={skill.id} className="esco-item">
                    <strong>{skill.name}</strong>
                    <div className="grid-2" style={{ marginTop: 8 }}>
                      <input
                        type="text"
                        placeholder="Why it's critical for this role..."
                        value={skill.why_critical}
                        onChange={(e) => updateSkill(skill.id, { why_critical: e.target.value })}
                      />
                      <input
                        type="text"
                        placeholder="How to develop it..."
                        value={skill.how_to_develop}
                        onChange={(e) => updateSkill(skill.id, { how_to_develop: e.target.value })}
                      />
                      <input
                        type="text"
                        placeholder="Timeline & milestones..."
                        value={skill.timeline_milestones}
                        onChange={(e) => updateSkill(skill.id, { timeline_milestones: e.target.value })}
                      />
                      <input
                        type="text"
                        placeholder="Success indicators..."
                        value={skill.success_indicators}
                        onChange={(e) => updateSkill(skill.id, { success_indicators: e.target.value })}
                      />
                    </div>
                  </div>
                ))
              )}
            </div>
          );
        })}
      </section>

      {/* SECTION 6: LEARNING PATHS */}
      <section className="card">
        <h3>6. Learning Paths (Top {topPriorityGapSkills.length} Priority Skills)</h3>
        {topPriorityGapSkills.map(({ skill }) => {
          const matchedPrograms = matchVerifiedPrograms(skill.name, draft.target_role_title);
          return (
            <div key={skill.id} className="esco-item">
              <strong>{skill.name}</strong>
              <div style={{ margin: '6px 0' }}>
                <span className="muted">Matched Verified Courses: </span>
                {matchedPrograms.length === 0 ? (
                  <span className="muted">No direct match in curated catalog — add books/practice below.</span>
                ) : (
                  matchedPrograms.map((prog) => (
                    <span key={prog.id} style={{ marginRight: 10 }}>
                      <a href={prog.source_url} target="_blank" rel="noreferrer">
                        {prog.title} ({prog.provider})
                      </a>
                    </span>
                  ))
                )}
              </div>
              <div className="grid-2">
                <input
                  type="text"
                  placeholder="Verified books or articles to read..."
                  value={skill.books_articles}
                  onChange={(e) => updateSkill(skill.id, { books_articles: e.target.value })}
                />
                <input
                  type="text"
                  placeholder="Practice opportunities..."
                  value={skill.practice_opportunities}
                  onChange={(e) => updateSkill(skill.id, { practice_opportunities: e.target.value })}
                />
                <input
                  type="text"
                  placeholder="Projects to request & stretch assignments..."
                  value={skill.projects_to_request}
                  onChange={(e) => updateSkill(skill.id, { projects_to_request: e.target.value })}
                />
                <input
                  type="text"
                  placeholder="People to learn from..."
                  value={skill.people_to_learn_from}
                  onChange={(e) => updateSkill(skill.id, { people_to_learn_from: e.target.value })}
                />
              </div>
            </div>
          );
        })}

        <form onSubmit={handleSearchGithub} className="row" style={{ marginTop: 12 }}>
          <input
            type="text"
            placeholder="Find live GitHub open-source practice projects (e.g. design-system, accessibility)"
            value={ghQuery}
            onChange={(e) => setGhQuery(e.target.value)}
            style={{ flex: 1, padding: '9px 12px', borderRadius: 8, border: '1px solid var(--border)' }}
          />
          <button type="submit" className="btn-secondary" disabled={ghLoading}>
            {ghLoading ? 'Searching...' : 'Search GitHub'}
          </button>
        </form>
        {ghResult && !ghResult.ok && <UnavailablePanel unavailable={ghResult.unavailable} />}
        {ghResult && ghResult.ok && (
          <div className="esco-results" style={{ marginTop: 10 }}>
            {ghResult.data.slice(0, 3).map((repo) => (
              <div key={repo.id} className="esco-item">
                <a href={repo.html_url} target="_blank" rel="noreferrer">
                  <strong>{repo.full_name}</strong>
                </a>{' '}
                <span className="muted">★ {repo.stargazers_count}</span>
                <p className="muted" style={{ margin: '4px 0' }}>{repo.description}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* SECTION 7: QUICK WINS */}
      <section className="card">
        <h3>7. Quick Wins (1–3 Months)</h3>
        {smallGapQuickWins.length > 0 && (
          <p className="muted">
            Detected Small Gaps (1 level away):{' '}
            <strong>{smallGapQuickWins.map((r) => r.skill.name).join(', ')}</strong>
          </p>
        )}
        <div className="row" style={{ marginBottom: 10 }}>
          <input
            type="text"
            placeholder="Add an immediate high-impact, low-effort action..."
            value={quickWinText}
            onChange={(e) => setQuickWinText(e.target.value)}
            style={{ flex: 1, padding: '9px 12px', borderRadius: 8, border: '1px solid var(--border)' }}
          />
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              if (!quickWinText.trim()) return;
              setDraft((p) => ({
                ...p,
                quick_win_actions: [
                  ...p.quick_win_actions,
                  { id: crypto.randomUUID(), text: quickWinText.trim(), done: false },
                ],
              }));
              setQuickWinText('');
            }}
          >
            Add Action
          </button>
        </div>
        {draft.quick_win_actions.map((action) => (
          <label key={action.id} className="row" style={{ marginBottom: 6 }}>
            <input
              type="checkbox"
              checked={action.done}
              onChange={() =>
                setDraft((p) => ({
                  ...p,
                  quick_win_actions: p.quick_win_actions.map((a) =>
                    a.id === action.id ? { ...a, done: !a.done } : a,
                  ),
                }))
              }
            />
            <span style={{ textDecoration: action.done ? 'line-through' : 'none' }}>{action.text}</span>
          </label>
        ))}
      </section>

      {/* SECTION 8: SUPPORT NEEDED */}
      <section className="card">
        <h3>8. Support Needed</h3>
        <div className="grid-2">
          <div className="field-group">
            <label htmlFor="sup-budget">Training Budget or Resources</label>
            <input
              id="sup-budget"
              type="text"
              placeholder="e.g. Conference pass, certification fee, books"
              value={draft.support_needed.training_budget}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  support_needed: { ...p.support_needed, training_budget: e.target.value },
                }))
              }
            />
          </div>
          <div className="field-group">
            <label htmlFor="sup-stretch">Stretch Assignments to Request</label>
            <input
              id="sup-stretch"
              type="text"
              placeholder="e.g. Lead design critique for Q2 launch"
              value={draft.support_needed.stretch_assignments}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  support_needed: { ...p.support_needed, stretch_assignments: e.target.value },
                }))
              }
            />
          </div>
          <div className="field-group">
            <label htmlFor="sup-mentor">Mentorship or Coaching</label>
            <input
              id="sup-mentor"
              type="text"
              placeholder="e.g. Bi-weekly 1:1 with Staff Product Designer"
              value={draft.support_needed.mentorship_coaching}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  support_needed: { ...p.support_needed, mentorship_coaching: e.target.value },
                }))
              }
            />
          </div>
          <div className="field-group">
            <label htmlFor="sup-time">Time Allocation &amp; Tools / Access</label>
            <input
              id="sup-time"
              type="text"
              placeholder="e.g. 4 hrs/week dedicated learning; Figma Dev Mode"
              value={draft.support_needed.time_allocation}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  support_needed: { ...p.support_needed, time_allocation: e.target.value },
                }))
              }
            />
          </div>
        </div>
      </section>
    </div>
  );
}

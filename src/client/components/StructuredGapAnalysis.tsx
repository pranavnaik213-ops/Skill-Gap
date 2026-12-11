import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  ApiResult,
  GapAnalysisSkillEntry,
  GapSkillCategory,
  GapSkillPriority,
  OccupationRecord,
  RoleGapAnalysis,
  SkillRecord,
} from '../../shared/types.ts';
import { CURATED_LEARNING_PROGRAMS, type CuratedLearningProgram } from '../data/learningPrograms.ts';
import { apiFetch } from '../utils/api.ts';
import { UnavailablePanel } from './UnavailablePanel.tsx';

interface StructuredGapAnalysisProps {
  token: string | null;
  onRequestAuth: () => void;
}

const LEVELS = [
  { value: 0, label: 'None' },
  { value: 1, label: 'Beginner' },
  { value: 2, label: 'Intermediate' },
  { value: 3, label: 'Proficient' },
  { value: 4, label: 'Expert' },
] as const;

const CATEGORIES: { value: GapSkillCategory; label: string }[] = [
  { value: 'technical', label: 'Technical' },
  { value: 'strategic', label: 'Strategic' },
  { value: 'leadership', label: 'Leadership' },
];

const PRIORITY_RANK: Record<GapSkillPriority, number> = {
  critical: 0,
  important: 1,
  nice_to_have: 2,
};

const LEVEL_SUGGESTION: Record<string, number> = {
  Junior: 2,
  'Mid-Level': 3,
  Senior: 3,
  Lead: 4,
};

function matchVerifiedPrograms(skillName: string, roleTitle: string): CuratedLearningProgram[] {
  const tokens = `${skillName} ${roleTitle}`
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3);
  if (tokens.length === 0) return [];

  return CURATED_LEARNING_PROGRAMS.map((program) => {
    const haystack = `${program.title} ${program.suggested_target_role} ${program.skills.join(' ')}`.toLowerCase();
    const score = tokens.reduce((acc, token) => (haystack.includes(token) ? acc + 1 : acc), 0);
    return { program, score };
  })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 2)
    .map((item) => item.program);
}

function createSkill(overrides: Partial<GapAnalysisSkillEntry> = {}): GapAnalysisSkillEntry {
  return {
    id: crypto.randomUUID(),
    name: '',
    category: 'technical',
    subcategory: '',
    source_name: 'Verified Catalog',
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

export function StructuredGapAnalysis({ token, onRequestAuth }: StructuredGapAnalysisProps) {
  const [savedAnalyses, setSavedAnalyses] = useState<RoleGapAnalysis[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [roleTitle, setRoleTitle] = useState('');
  const [roleLevel, setRoleLevel] = useState('Mid-Level');
  const [roleDescription, setRoleDescription] = useState('');
  const [sourceName, setSourceName] = useState('Verified Catalog');
  const [sourceUrl, setSourceUrl] = useState('');
  const [skills, setSkills] = useState<GapAnalysisSkillEntry[]>([]);
  const [quickWinActions, setQuickWinActions] = useState<{ id: string; text: string; done: boolean }[]>([]);
  const [newActionText, setNewActionText] = useState('');

  // Skill composer state
  const [newSkillName, setNewSkillName] = useState('');
  const [newSkillCategory, setNewSkillCategory] = useState<GapSkillCategory>('technical');
  const [newSkillPriority, setNewSkillPriority] = useState<GapSkillPriority>('important');
  const [expandedSkillId, setExpandedSkillId] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<'all' | GapSkillCategory>('all');

  // Role filter & save/delete state
  const [roleFilter, setRoleFilter] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Optional live ESCO search drawer
  const [escoQuery, setEscoQuery] = useState('');
  const [escoLoading, setEscoLoading] = useState(false);
  const [escoOccResult, setEscoOccResult] = useState<ApiResult<OccupationRecord> | null>(null);
  const [escoSkillResult, setEscoSkillResult] = useState<ApiResult<SkillRecord> | null>(null);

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
      // Ignore offline fetch
    }
  }, [token]);

  useEffect(() => {
    void loadSavedAnalyses();
  }, [loadSavedAnalyses]);

  function resetEditor() {
    setActiveId(null);
    setRoleTitle('');
    setRoleLevel('Mid-Level');
    setRoleDescription('');
    setSourceName('Verified Catalog');
    setSourceUrl('');
    setSkills([]);
    setQuickWinActions([]);
    setExpandedSkillId(null);
    setStatusMessage(null);
    setErrorMessage(null);
  }

  function selectCuratedRole(program: CuratedLearningProgram) {
    const defaultReq = LEVEL_SUGGESTION[roleLevel] ?? 3;
    setActiveId(null);
    setRoleTitle(program.suggested_target_role);
    setRoleDescription(program.description);
    setSourceName(program.provider);
    setSourceUrl(program.source_url);
    setSkills(
      program.skills.map((name, idx) =>
        createSkill({
          name,
          category: 'technical',
          source_name: program.provider,
          source_url: program.source_url,
          required_level: defaultReq,
          priority: idx < 3 ? 'critical' : 'important',
        }),
      ),
    );
    setStatusMessage(`Loaded ${program.skills.length} verified skills for ${program.suggested_target_role}.`);
    setErrorMessage(null);
  }

  async function handleEscoSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!escoQuery.trim()) return;
    setEscoLoading(true);
    try {
      const [occRes, skillRes] = await Promise.all([
        apiFetch(`/api/occupations?q=${encodeURIComponent(escoQuery.trim())}`),
        apiFetch(`/api/skills?q=${encodeURIComponent(escoQuery.trim())}`),
      ]);
      if (occRes.ok) setEscoOccResult((await occRes.json()) as ApiResult<OccupationRecord>);
      if (skillRes.ok) setEscoSkillResult((await skillRes.json()) as ApiResult<SkillRecord>);
    } finally {
      setEscoLoading(false);
    }
  }

  function handleAddSkill(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newSkillName.trim();
    if (!trimmed) return;
    if (skills.some((s) => s.name.toLowerCase() === trimmed.toLowerCase())) {
      setErrorMessage(`"${trimmed}" is already in your skill matrix.`);
      return;
    }
    setErrorMessage(null);
    setSkills((prev) => [
      ...prev,
      createSkill({
        name: trimmed,
        category: newSkillCategory,
        priority: newSkillPriority,
        required_level: LEVEL_SUGGESTION[roleLevel] ?? 3,
        source_name: 'Self-specified',
      }),
    ]);
    setNewSkillName('');
  }

  function updateSkill(id: string, patch: Partial<GapAnalysisSkillEntry>) {
    setSkills((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }

  function handleAddQuickAction(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newActionText.trim();
    if (!trimmed) return;
    setQuickWinActions((prev) => [...prev, { id: crypto.randomUUID(), text: trimmed, done: false }]);
    setNewActionText('');
  }

  const filteredPrograms = useMemo(() => {
    const seen = new Set<string>();
    const unique = CURATED_LEARNING_PROGRAMS.filter((prog) => {
      const key = prog.suggested_target_role.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    const q = roleFilter.trim().toLowerCase();
    if (!q) return unique;
    return unique.filter(
      (p) =>
        p.suggested_target_role.toLowerCase().includes(q) ||
        p.title.toLowerCase().includes(q) ||
        p.skills.some((s) => s.toLowerCase().includes(q)),
    );
  }, [roleFilter]);

  const visibleSkills = useMemo(() => {
    if (categoryFilter === 'all') return skills;
    return skills.filter((s) => s.category === categoryFilter);
  }, [skills, categoryFilter]);

  const summary = useMemo(() => {
    const rated = skills.filter((s) => s.current_level !== null);
    const gaps = rated
      .map((s) => ({
        skill: s,
        gap: Math.max(0, s.required_level - (s.current_level ?? 0)),
      }))
      .filter((item) => item.gap > 0)
      .sort((a, b) => {
        const prioDiff = PRIORITY_RANK[a.skill.priority] - PRIORITY_RANK[b.skill.priority];
        if (prioDiff !== 0) return prioDiff;
        return b.gap - a.gap;
      });
    const met = rated.length - gaps.length;
    const quickWins = gaps.filter((g) => g.gap === 1);
    const priorityGaps = gaps.filter((g) => g.skill.priority === 'critical' || g.skill.priority === 'important');

    const totalRequired = rated.reduce((sum, s) => sum + s.required_level, 0);
    const totalAchieved = rated.reduce(
      (sum, s) => sum + Math.min(s.required_level, s.current_level ?? 0),
      0,
    );
    const readinessPercent =
      rated.length > 0 && totalRequired > 0 ? Math.round((totalAchieved / totalRequired) * 100) : null;

    const categoryStats = CATEGORIES.map((cat) => {
      const catRated = rated.filter((s) => s.category === cat.value);
      const catAll = skills.filter((s) => s.category === cat.value);
      const reqSum = catRated.reduce((sum, s) => sum + s.required_level, 0);
      const curSum = catRated.reduce((sum, s) => sum + Math.min(s.required_level, s.current_level ?? 0), 0);
      return {
        ...cat,
        total: catAll.length,
        rated: catRated.length,
        readiness: catRated.length > 0 && reqSum > 0 ? Math.round((curSum / reqSum) * 100) : null,
      };
    }).filter((c) => c.total > 0);

    return {
      ratedCount: rated.length,
      gaps,
      met,
      quickWins,
      priorityGaps,
      readinessPercent,
      categoryStats,
    };
  }, [skills]);

  async function handleSave() {
    setErrorMessage(null);
    setStatusMessage(null);
    if (!token) {
      onRequestAuth();
      return;
    }
    if (!roleTitle.trim() || skills.length === 0) {
      setErrorMessage('Select or enter a target role and at least one skill before saving.');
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
          target_role_title: roleTitle.trim(),
          target_role_level: roleLevel,
          role_description: roleDescription.trim(),
          source_name: sourceName,
          source_url: sourceUrl,
          skills,
          quick_win_actions: quickWinActions,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; analysis?: RoleGapAnalysis; error?: string };
      if (!res.ok || !json.ok || !json.analysis) {
        setErrorMessage(json.error ?? 'Could not save analysis.');
        return;
      }
      setActiveId(json.analysis.id);
      setStatusMessage('Role gap analysis saved to your account.');
      await loadSavedAnalyses();
    } catch {
      setErrorMessage('Network error while saving.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteActive() {
    if (!token || !activeId) return;
    setDeleting(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await apiFetch(`/api/gap-analyses/${activeId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        setErrorMessage(json.error ?? 'Could not delete saved analysis.');
        return;
      }
      resetEditor();
      setStatusMessage('Saved role gap analysis deleted.');
      await loadSavedAnalyses();
    } catch {
      setErrorMessage('Network error while deleting analysis.');
    } finally {
      setDeleting(false);
    }
  }

  function handleExportMarkdown() {
    const lines = [
      `# Role Skills Gap Analysis: ${roleTitle || 'Target Role'} (${roleLevel})`,
      ...(summary.readinessPercent !== null ? [`**Overall Readiness:** ${summary.readinessPercent}% (${summary.ratedCount}/${skills.length} skills rated)`] : []),
      ...(roleDescription ? ['', roleDescription] : []),
      '',
      '| Skill | Category | Current | Required | Gap | Priority |',
      '|---|---|---|---|---|---|',
      ...skills.map((s) => {
        const cur = s.current_level === null ? 'Not rated' : LEVELS[s.current_level]?.label ?? String(s.current_level);
        const req = LEVELS[s.required_level]?.label ?? String(s.required_level);
        const gap = s.current_level === null ? '—' : `${Math.max(0, s.required_level - s.current_level)} level(s)`;
        return `| ${s.name} | ${s.category} | ${cur} | ${req} | ${gap} | ${s.priority.replace('_', ' ')} |`;
      }),
      '',
      '## Prioritized Action Plan',
      ...summary.gaps.map(({ skill, gap }) => {
        const matches = matchVerifiedPrograms(skill.name, roleTitle);
        const links = matches.map((m) => `[${m.title}](${m.source_url})`).join(', ') || 'Self-directed study';
        return `- **${skill.name}** (${skill.priority.replace('_', ' ')}, ${gap} level gap): ${links}`;
      }),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(roleTitle || 'role-gap-analysis').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="gap-studio">
      {/* Header & Saved Analyses */}
      <section className="card">
        <div className="admin-banner" style={{ border: 'none', padding: 0, background: 'transparent' }}>
          <div>
            <span className="integrity-pill">Verified Roles &amp; Live ESCO Skills</span>
            <h2 style={{ marginTop: 10, marginBottom: 4 }}>Role Skills Gap Analysis</h2>
            <p className="muted" style={{ margin: 0 }}>
              Benchmark your current capabilities against a target role, measure readiness by category, and follow a prioritized closure plan.
            </p>
          </div>
          <div className="row">
            <button type="button" className="btn-secondary btn-sm" onClick={resetEditor}>
              New Analysis
            </button>
            <button type="button" className="btn-secondary btn-sm" onClick={handleExportMarkdown} disabled={skills.length === 0}>
              Export .md
            </button>
            {activeId && token && (
              <button type="button" className="btn-secondary btn-sm" onClick={() => void handleDeleteActive()} disabled={deleting}>
                {deleting ? 'Deleting...' : 'Delete'}
              </button>
            )}
            <button type="button" className="btn-primary btn-sm" onClick={() => void handleSave()} disabled={saving}>
              {saving ? 'Saving...' : token ? (activeId ? 'Update Saved' : 'Save Analysis') : 'Sign In to Save'}
            </button>
          </div>
        </div>

        {savedAnalyses.length > 0 && (
          <div className="row" style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
            <span className="muted" style={{ fontSize: '0.84rem', fontWeight: 600 }}>Saved Analyses:</span>
            {savedAnalyses.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`btn-sm ${activeId === item.id ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => {
                  setActiveId(item.id);
                  setRoleTitle(item.target_role_title);
                  setRoleLevel(item.target_role_level);
                  setRoleDescription(item.role_description ?? '');
                  setSourceName(item.source_name);
                  setSourceUrl(item.source_url);
                  setSkills(item.skills);
                  setQuickWinActions(item.quick_win_actions ?? []);
                  setStatusMessage(`Loaded "${item.target_role_title} (${item.target_role_level})".`);
                  setErrorMessage(null);
                }}
              >
                {item.target_role_title} · {item.target_role_level}
              </button>
            ))}
          </div>
        )}

        {errorMessage && <div className="alert-error" role="alert" style={{ marginTop: 12 }}>{errorMessage}</div>}
        {statusMessage && <div className="alert-success" role="status" style={{ marginTop: 12 }}>{statusMessage}</div>}
      </section>

      {/* 1. TARGET ROLE & BENCHMARK */}
      <section className="card">
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
          <div>
            <h3 style={{ margin: 0 }}>1. Target Role &amp; Benchmark</h3>
            <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.85rem' }}>
              Select a verified career track or search live ESCO occupations to load role requirements.
            </p>
          </div>
          <input
            type="search"
            aria-label="Filter verified roles"
            placeholder="Filter roles or skills..."
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="gap-filter-input"
          />
        </div>

        <div className="row" style={{ marginBottom: 14 }}>
          {filteredPrograms.slice(0, 10).map((prog) => (
            <button
              key={prog.id}
              type="button"
              className={`btn-sm ${roleTitle === prog.suggested_target_role ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => selectCuratedRole(prog)}
            >
              {prog.suggested_target_role}
            </button>
          ))}
        </div>

        <div className="grid-2">
          <label className="field-group">
            Target Role Title
            <input
              type="text"
              placeholder="e.g. Front-end developer or Data analyst"
              value={roleTitle}
              onChange={(e) => setRoleTitle(e.target.value)}
            />
          </label>
          <label className="field-group">
            Target Level
            <select value={roleLevel} onChange={(e) => setRoleLevel(e.target.value)}>
              <option value="Junior">Junior</option>
              <option value="Mid-Level">Mid-Level</option>
              <option value="Senior">Senior</option>
              <option value="Lead">Lead</option>
            </select>
          </label>
        </div>

        {sourceUrl && (
          <p className="muted" style={{ margin: '10px 0 0', fontSize: '0.82rem' }}>
            Benchmark source:{' '}
            <a href={sourceUrl} target="_blank" rel="noreferrer">
              {sourceName} ↗
            </a>
          </p>
        )}

        <details className="optional-evidence-drawer" style={{ marginTop: 12 }}>
          <summary>Search live ESCO occupations &amp; add role context (optional)</summary>
          <div style={{ marginTop: 10, display: 'grid', gap: 10 }}>
            <label className="field-group">
              Role Responsibilities / Target Scope (Optional)
              <textarea
                rows={2}
                placeholder="Summarize key responsibilities or team scope for this role..."
                value={roleDescription}
                onChange={(e) => setRoleDescription(e.target.value)}
              />
            </label>
            <form onSubmit={handleEscoSearch} className="row">
              <input
                type="text"
                placeholder="Search ESCO occupations or skills (e.g. UX designer, Python, SQL)"
                value={escoQuery}
                onChange={(e) => setEscoQuery(e.target.value)}
                style={{ flex: 1, padding: '8px 12px', borderRadius: 8, border: '1px solid var(--border)' }}
              />
              <button type="submit" className="btn-secondary btn-sm" disabled={escoLoading}>
                {escoLoading ? 'Searching...' : 'Search ESCO'}
              </button>
            </form>
            {escoOccResult && !escoOccResult.ok && <UnavailablePanel unavailable={escoOccResult.unavailable} />}
            {escoOccResult && escoOccResult.ok && escoOccResult.data.length > 0 && (
              <div className="row">
                {escoOccResult.data.slice(0, 4).map((occ) => (
                  <button
                    key={occ.id}
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={() => {
                      setRoleTitle(occ.title);
                      setRoleDescription(occ.description ?? '');
                      setSourceName(occ.provenance.source_name);
                      setSourceUrl(occ.provenance.source_url);
                      const essentialSkills = occ.essential_skills ?? [];
                      if (essentialSkills.length > 0) {
                        setSkills(
                          essentialSkills.map((name, index) =>
                            createSkill({
                              name,
                              source_name: occ.provenance.source_name,
                              source_url: occ.provenance.source_url,
                              required_level: LEVEL_SUGGESTION[roleLevel] ?? 3,
                              priority: index < 3 ? 'critical' : 'important',
                            }),
                          ),
                        );
                        const optionalCount = occ.optional_skills?.length ?? 0;
                        setStatusMessage(
                          `Loaded ${essentialSkills.length} ESCO essential skills for ${occ.title}` +
                            (optionalCount > 0 ? ` (${optionalCount} optional skills also listed in ESCO).` : '.'),
                        );
                      } else {
                        setStatusMessage(`Selected ${occ.title}. Add skills below to evaluate your readiness.`);
                      }
                    }}
                  >
                    Use ESCO role: {occ.title}
                  </button>
                ))}
              </div>
            )}
            {escoSkillResult && escoSkillResult.ok && escoSkillResult.data.length > 0 && (
              <div className="row">
                {escoSkillResult.data.slice(0, 5).map((sk) => (
                  <button
                    key={sk.id}
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={() => {
                      if (!skills.some((s) => s.name.toLowerCase() === sk.title.toLowerCase())) {
                        setSkills((prev) => [
                          ...prev,
                          createSkill({
                            name: sk.title,
                            source_name: sk.provenance.source_name,
                            source_url: sk.uri,
                            required_level: LEVEL_SUGGESTION[roleLevel] ?? 3,
                          }),
                        ]);
                      }
                    }}
                  >
                    + Skill: {sk.title}
                  </button>
                ))}
              </div>
            )}
          </div>
        </details>
      </section>

      {/* 2. SKILL PROFICIENCY MATRIX */}
      <section className="card">
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
          <div>
            <h3 style={{ margin: 0 }}>2. Skill Proficiency Matrix ({skills.length})</h3>
            <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.85rem' }}>
              Rate your current proficiency from 0 (None) to 4 (Expert) against each target requirement.
            </p>
          </div>
          {skills.length > 0 && (
            <div className="row" role="group" aria-label="Filter skills by category">
              <button
                type="button"
                className={`btn-sm ${categoryFilter === 'all' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setCategoryFilter('all')}
              >
                All ({skills.length})
              </button>
              {CATEGORIES.map((cat) => {
                const count = skills.filter((s) => s.category === cat.value).length;
                if (count === 0) return null;
                return (
                  <button
                    key={cat.value}
                    type="button"
                    className={`btn-sm ${categoryFilter === cat.value ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setCategoryFilter(cat.value)}
                  >
                    {cat.label} ({count})
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <form onSubmit={handleAddSkill} className="gap-add-bar">
          <input
            type="text"
            placeholder="Add a skill (e.g. React, System Design, Stakeholder Management)"
            value={newSkillName}
            onChange={(e) => setNewSkillName(e.target.value)}
          />
          <select
            aria-label="New skill category"
            value={newSkillCategory}
            onChange={(e) => setNewSkillCategory(e.target.value as GapSkillCategory)}
          >
            {CATEGORIES.map((cat) => (
              <option key={cat.value} value={cat.value}>{cat.label}</option>
            ))}
          </select>
          <select
            aria-label="New skill priority"
            value={newSkillPriority}
            onChange={(e) => setNewSkillPriority(e.target.value as GapSkillPriority)}
          >
            <option value="critical">Critical</option>
            <option value="important">Important</option>
            <option value="nice_to_have">Nice-to-have</option>
          </select>
          <button type="submit" className="btn-secondary btn-sm">+ Add Skill</button>
        </form>

        {skills.length === 0 ? (
          <p className="muted" style={{ marginTop: 12 }}>
            Pick a target role above to load its verified skills, or add your own skills using the bar above.
          </p>
        ) : (
          <div className="table-scroll" style={{ marginTop: 12 }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Skill &amp; Category</th>
                  <th>Current vs Target</th>
                  <th>My Current Level</th>
                  <th>Target Level</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {visibleSkills.map((skill) => {
                  const gap =
                    skill.current_level === null
                      ? null
                      : Math.max(0, skill.required_level - skill.current_level);
                  const currentPct = skill.current_level === null ? 0 : (skill.current_level / 4) * 100;
                  const targetPct = (skill.required_level / 4) * 100;
                  const isExpanded = expandedSkillId === skill.id;
                  return (
                    <>
                      <tr key={skill.id}>
                        <td>
                          <strong>{skill.name}</strong>
                          <div className="gap-skill-meta">
                            <span className={`gap-cat-pill gap-cat-${skill.category}`}>{skill.category}</span>
                            {skill.evidence && <span className="muted">· Has notes</span>}
                          </div>
                        </td>
                        <td style={{ minWidth: 130 }}>
                          <div className="gap-dual-bar" title={`Current: ${skill.current_level ?? 'Unrated'} / Target: ${skill.required_level}`}>
                            <div className="gap-dual-target" style={{ left: `${targetPct}%` }} />
                            <div
                              className={`gap-dual-fill ${gap === 0 ? 'is-met' : ''}`}
                              style={{ width: `${currentPct}%` }}
                            />
                          </div>
                          <span className="muted" style={{ fontSize: '0.72rem' }}>
                            {skill.current_level === null ? '—' : skill.current_level} / {skill.required_level} target
                          </span>
                        </td>
                        <td>
                          <select
                            aria-label={`Current level for ${skill.name}`}
                            value={skill.current_level === null ? '' : String(skill.current_level)}
                            onChange={(e) =>
                              updateSkill(skill.id, {
                                current_level: e.target.value === '' ? null : Number(e.target.value),
                              })
                            }
                          >
                            <option value="">Choose level</option>
                            {LEVELS.map((l) => (
                              <option key={l.value} value={l.value}>{l.value} · {l.label}</option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <select
                            aria-label={`Target level for ${skill.name}`}
                            value={skill.required_level}
                            onChange={(e) => updateSkill(skill.id, { required_level: Number(e.target.value) })}
                          >
                            {LEVELS.slice(1).map((l) => (
                              <option key={l.value} value={l.value}>{l.value} · {l.label}</option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <select
                            aria-label={`Priority for ${skill.name}`}
                            value={skill.priority}
                            onChange={(e) => updateSkill(skill.id, { priority: e.target.value as GapSkillPriority })}
                          >
                            <option value="critical">Critical</option>
                            <option value="important">Important</option>
                            <option value="nice_to_have">Nice-to-have</option>
                          </select>
                        </td>
                        <td>
                          {gap === null ? (
                            <span className="muted">Not rated</span>
                          ) : gap === 0 ? (
                            <span className="status-badge status-active">Ready ✓</span>
                          ) : gap === 1 ? (
                            <span className="gap-quickwin-badge">Quick Win · 1 lvl</span>
                          ) : (
                            <span className="status-badge status-disabled">{gap} levels gap</span>
                          )}
                        </td>
                        <td>
                          <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                            <button
                              type="button"
                              className="btn-ghost"
                              onClick={() => setExpandedSkillId(isExpanded ? null : skill.id)}
                            >
                              {isExpanded ? 'Hide Notes' : 'Notes'}
                            </button>
                            <button
                              type="button"
                              className="btn-ghost"
                              onClick={() => setSkills((prev) => prev.filter((s) => s.id !== skill.id))}
                            >
                              Remove
                            </button>
                          </div>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr key={`${skill.id}-notes`} className="gap-notes-row">
                          <td colSpan={7}>
                            <div className="grid-2">
                              <label className="field-group">
                                Category
                                <select
                                  value={skill.category}
                                  onChange={(e) => updateSkill(skill.id, { category: e.target.value as GapSkillCategory })}
                                >
                                  {CATEGORIES.map((cat) => (
                                    <option key={cat.value} value={cat.value}>{cat.label}</option>
                                  ))}
                                </select>
                              </label>
                              <label className="field-group">
                                Estimated Effort to Close
                                <input
                                  type="text"
                                  placeholder="e.g. 2–4 weeks"
                                  value={skill.estimated_time}
                                  onChange={(e) => updateSkill(skill.id, { estimated_time: e.target.value })}
                                />
                              </label>
                              <label className="field-group">
                                Evidence / Current Experience
                                <input
                                  type="text"
                                  placeholder="Projects, certifications, or real examples..."
                                  value={skill.evidence}
                                  onChange={(e) => updateSkill(skill.id, { evidence: e.target.value })}
                                />
                              </label>
                              <label className="field-group">
                                Development Approach
                                <input
                                  type="text"
                                  placeholder="Course, hands-on project, or mentorship..."
                                  value={skill.how_to_develop}
                                  onChange={(e) => updateSkill(skill.id, { how_to_develop: e.target.value })}
                                />
                              </label>
                            </div>
                          </td>
                        </tr>
                      )}
                    </>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 3. READINESS INTELLIGENCE & PRIORITIZED ACTION PLAN */}
      {summary.ratedCount > 0 && (
        <section className="card">
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
            <div>
              <h3 style={{ margin: 0 }}>3. Readiness Intelligence &amp; Action Plan</h3>
              <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.85rem' }}>
                Calculated strictly from your {summary.ratedCount} of {skills.length} rated skills.
              </p>
            </div>
            {summary.readinessPercent !== null && (
              <div className="gap-readiness-pill">
                Role Readiness: <strong>{summary.readinessPercent}%</strong>
              </div>
            )}
          </div>

          {summary.readinessPercent !== null && (
            <div className="skill-gap-bar" style={{ height: 10, marginBottom: 16 }}>
              <span style={{ width: `${summary.readinessPercent}%` }} />
            </div>
          )}

          <div className="metrics-grid" style={{ marginBottom: 16 }}>
            <div className="metric-box">
              <div className="metric-label">Role Readiness</div>
              <div className="metric-value">
                {summary.readinessPercent !== null ? `${summary.readinessPercent}%` : '—'}
              </div>
            </div>
            <div className="metric-box">
              <div className="metric-label">Skills Ready</div>
              <div className="metric-value">{summary.met} / {summary.ratedCount}</div>
            </div>
            <div className="metric-box">
              <div className="metric-label">Priority Gaps</div>
              <div className="metric-value">{summary.priorityGaps.length}</div>
            </div>
            <div className="metric-box">
              <div className="metric-label">Quick Wins (1 lvl)</div>
              <div className="metric-value">{summary.quickWins.length}</div>
            </div>
          </div>

          {summary.categoryStats.length > 1 && (
            <div className="gap-category-grid" style={{ marginBottom: 16 }}>
              {summary.categoryStats.map((cat) => (
                <div key={cat.value} className="metric-box" style={{ padding: '12px 14px' }}>
                  <div className="row" style={{ justifyContent: 'space-between' }}>
                    <span className="metric-label">{cat.label} ({cat.rated}/{cat.total} rated)</span>
                    <strong>{cat.readiness !== null ? `${cat.readiness}%` : '—'}</strong>
                  </div>
                  <div className="skill-gap-bar" style={{ marginTop: 8, marginBottom: 0 }}>
                    <span style={{ width: `${cat.readiness ?? 0}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}

          {summary.gaps.length === 0 ? (
            <p className="alert-success">All rated skills meet or exceed your target levels for {roleTitle || 'this role'}.</p>
          ) : (
            <div className="gap-skills-list">
              {summary.gaps.map(({ skill, gap }) => {
                const courses = matchVerifiedPrograms(skill.name, roleTitle);
                const curLabel = LEVELS[skill.current_level ?? 0]?.label ?? 'None';
                const reqLabel = LEVELS[skill.required_level]?.label ?? 'Proficient';
                return (
                  <div key={skill.id} className="esco-item">
                    <div className="row" style={{ justifyContent: 'space-between' }}>
                      <div className="row" style={{ gap: 8 }}>
                        <strong>{skill.name}</strong>
                        <span className={`gap-cat-pill gap-cat-${skill.category}`}>{skill.category}</span>
                        <span className={`gap-prio-pill gap-prio-${skill.priority}`}>
                          {skill.priority.replace('_', ' ')}
                        </span>
                      </div>
                      <span className="muted" style={{ fontSize: '0.84rem' }}>
                        {curLabel} ({skill.current_level}) → {reqLabel} ({skill.required_level}) ·{' '}
                        <strong>{gap} {gap === 1 ? 'level' : 'levels'} gap</strong>
                      </span>
                    </div>
                    {skill.how_to_develop && (
                      <p className="muted" style={{ margin: '6px 0 0', fontSize: '0.84rem' }}>
                        Plan: {skill.how_to_develop}
                        {skill.estimated_time ? ` (${skill.estimated_time})` : ''}
                      </p>
                    )}
                    <div style={{ marginTop: 8 }}>
                      <span className="muted" style={{ fontSize: '0.84rem' }}>Verified learning paths: </span>
                      {courses.length === 0 ? (
                        <span className="muted" style={{ fontSize: '0.84rem' }}>Self-directed practice &amp; documentation</span>
                      ) : (
                        courses.map((course) => (
                          <span key={course.id} style={{ marginRight: 12, fontSize: '0.84rem' }}>
                            <a href={course.source_url} target="_blank" rel="noreferrer">
                              {course.title} ({course.provider}) ↗
                            </a>
                          </span>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Quick-Win Action Checklist */}
          <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--border)' }}>
            <h4 style={{ margin: '0 0 8px' }}>Immediate Next Actions</h4>
            <form onSubmit={handleAddQuickAction} className="row" style={{ marginBottom: 10 }}>
              <input
                type="text"
                placeholder="Add a concrete next step (e.g. Build REST API project this week)..."
                value={newActionText}
                onChange={(e) => setNewActionText(e.target.value)}
                style={{ flex: 1, padding: '8px 12px', borderRadius: 8, border: '1px solid var(--border)' }}
              />
              <button type="submit" className="btn-secondary btn-sm">+ Add Action</button>
            </form>
            {quickWinActions.length > 0 && (
              <ul className="gap-action-checklist">
                {quickWinActions.map((action) => (
                  <li key={action.id} className="row" style={{ justifyContent: 'space-between' }}>
                    <label className="row" style={{ cursor: 'pointer', gap: 8 }}>
                      <input
                        type="checkbox"
                        checked={action.done}
                        onChange={(e) =>
                          setQuickWinActions((prev) =>
                            prev.map((a) => (a.id === action.id ? { ...a, done: e.target.checked } : a)),
                          )
                        }
                      />
                      <span style={{ textDecoration: action.done ? 'line-through' : 'none', opacity: action.done ? 0.65 : 1 }}>
                        {action.text}
                      </span>
                    </label>
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={() => setQuickWinActions((prev) => prev.filter((a) => a.id !== action.id))}
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

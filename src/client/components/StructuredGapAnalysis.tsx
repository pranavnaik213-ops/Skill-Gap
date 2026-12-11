import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  ApiResult,
  GapAnalysisSkillEntry,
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
  const [sourceName, setSourceName] = useState('Verified Catalog');
  const [sourceUrl, setSourceUrl] = useState('');
  const [skills, setSkills] = useState<GapAnalysisSkillEntry[]>([]);
  const [newSkillName, setNewSkillName] = useState('');
  const [saving, setSaving] = useState(false);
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

  function selectCuratedRole(program: CuratedLearningProgram) {
    setActiveId(null);
    setRoleTitle(program.suggested_target_role);
    setSourceName(program.provider);
    setSourceUrl(program.source_url);
    setSkills(
      program.skills.map((name, idx) =>
        createSkill({
          name,
          category: 'technical',
          source_name: program.provider,
          source_url: program.source_url,
          required_level: 3,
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
      setErrorMessage(`"${trimmed}" is already in your list.`);
      return;
    }
    setErrorMessage(null);
    setSkills((prev) => [...prev, createSkill({ name: trimmed, source_name: 'Self-specified' })]);
    setNewSkillName('');
  }

  function updateSkill(id: string, patch: Partial<GapAnalysisSkillEntry>) {
    setSkills((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }

  const summary = useMemo(() => {
    const rated = skills.filter((s) => s.current_level !== null);
    const gaps = rated
      .map((s) => ({
        skill: s,
        gap: Math.max(0, s.required_level - (s.current_level ?? 0)),
      }))
      .filter((item) => item.gap > 0)
      .sort((a, b) => b.gap - a.gap);
    const met = rated.length - gaps.length;
    const quickWins = gaps.filter((g) => g.gap === 1);
    return { ratedCount: rated.length, gaps, met, quickWins };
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
          source_name: sourceName,
          source_url: sourceUrl,
          skills,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; analysis?: RoleGapAnalysis; error?: string };
      if (!res.ok || !json.ok || !json.analysis) {
        setErrorMessage(json.error ?? 'Could not save analysis.');
        return;
      }
      setActiveId(json.analysis.id);
      setStatusMessage('Role gap analysis saved.');
      await loadSavedAnalyses();
    } catch {
      setErrorMessage('Network error while saving.');
    } finally {
      setSaving(false);
    }
  }

  function handleExportMarkdown() {
    const lines = [
      `# Role Skills Gap Analysis: ${roleTitle || 'Target Role'} (${roleLevel})`,
      '',
      '| Skill | Current | Required | Gap | Priority |',
      '|---|---|---|---|---|',
      ...skills.map((s) => {
        const cur = s.current_level === null ? 'Not rated' : LEVELS[s.current_level]?.label ?? String(s.current_level);
        const req = LEVELS[s.required_level]?.label ?? String(s.required_level);
        const gap = s.current_level === null ? '—' : `${Math.max(0, s.required_level - s.current_level)} level(s)`;
        return `| ${s.name} | ${cur} | ${req} | ${gap} | ${s.priority.replace('_', ' ')} |`;
      }),
      '',
      '## Recommended Verified Courses',
      ...summary.gaps.map(({ skill, gap }) => {
        const matches = matchVerifiedPrograms(skill.name, roleTitle);
        const links = matches.map((m) => `[${m.title}](${m.source_url})`).join(', ') || 'Self-directed study';
        return `- **${skill.name}** (${gap} level gap): ${links}`;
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
      {/* Clean Header */}
      <section className="card">
        <div className="admin-banner" style={{ border: 'none', padding: 0, background: 'transparent' }}>
          <div>
            <span className="integrity-pill">Verified Roles &amp; Live ESCO Skills</span>
            <h2 style={{ marginTop: 10, marginBottom: 4 }}>Role Skills Gap Analysis</h2>
            <p className="muted" style={{ margin: 0 }}>
              Pick a target role, rate your current skills, and instantly see what to learn next.
            </p>
          </div>
          <div className="row">
            <button type="button" className="btn-secondary btn-sm" onClick={handleExportMarkdown} disabled={skills.length === 0}>
              Export .md
            </button>
            <button type="button" className="btn-primary btn-sm" onClick={() => void handleSave()} disabled={saving}>
              {saving ? 'Saving...' : token ? 'Save' : 'Sign In to Save'}
            </button>
          </div>
        </div>

        {savedAnalyses.length > 0 && (
          <div className="row" style={{ marginTop: 12 }}>
            <span className="muted">Saved:</span>
            {savedAnalyses.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`btn-sm ${activeId === item.id ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => {
                  setActiveId(item.id);
                  setRoleTitle(item.target_role_title);
                  setRoleLevel(item.target_role_level);
                  setSourceName(item.source_name);
                  setSourceUrl(item.source_url);
                  setSkills(item.skills);
                  setStatusMessage(`Loaded "${item.target_role_title}".`);
                }}
              >
                {item.target_role_title}
              </button>
            ))}
          </div>
        )}

        {errorMessage && <div className="alert-error" role="alert" style={{ marginTop: 12 }}>{errorMessage}</div>}
        {statusMessage && <div className="alert-success" role="status" style={{ marginTop: 12 }}>{statusMessage}</div>}
      </section>

      {/* 1. PICK TARGET ROLE */}
      <section className="card">
        <h3>1. Choose Target Role</h3>
        <div className="row" style={{ marginBottom: 12 }}>
          {CURATED_LEARNING_PROGRAMS.slice(0, 6).map((prog) => (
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
              placeholder="e.g. Front-end developer or Senior UX Designer"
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

        <details className="optional-evidence-drawer" style={{ marginTop: 12 }}>
          <summary>Search live ESCO occupations &amp; skills (optional)</summary>
          <form onSubmit={handleEscoSearch} className="row" style={{ marginTop: 10 }}>
            <input
              type="text"
              placeholder="Search ESCO (e.g. UX designer, data analyst, Python)"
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
            <div className="row" style={{ marginTop: 8 }}>
              {escoOccResult.data.slice(0, 4).map((occ) => (
                <button
                  key={occ.id}
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() => {
                    setRoleTitle(occ.title);
                    setSourceName(occ.provenance.source_name);
                    setSourceUrl(occ.provenance.source_url);
                    const essentialSkills = occ.essential_skills ?? [];
                    if (essentialSkills.length > 0) {
                      setSkills(essentialSkills.map((name, index) =>
                        createSkill({
                          name,
                          source_name: occ.provenance.source_name,
                          source_url: occ.provenance.source_url,
                          priority: index < 3 ? 'critical' : 'important',
                        }),
                      ));
                      const optionalCount = occ.optional_skills?.length ?? 0;
                      setStatusMessage(
                        `Loaded ${essentialSkills.length} source-provided essential skills for ${occ.title}` +
                        (optionalCount > 0 ? `; ESCO also lists ${optionalCount} optional skills.` : '.'),
                      );
                    } else {
                      setStatusMessage(`Selected ${occ.title}. Add or search for the skills required for this role.`);
                    }
                  }}
                >
                  Use role: {occ.title}
                </button>
              ))}
            </div>
          )}
          {escoSkillResult && escoSkillResult.ok && escoSkillResult.data.length > 0 && (
            <div className="row" style={{ marginTop: 8 }}>
              {escoSkillResult.data.slice(0, 5).map((sk) => (
                <button
                  key={sk.id}
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() => {
                    if (!skills.some((s) => s.name.toLowerCase() === sk.title.toLowerCase())) {
                      setSkills((prev) => [
                        ...prev,
                        createSkill({ name: sk.title, source_name: sk.provenance.source_name, source_url: sk.uri }),
                      ]);
                    }
                  }}
                >
                  + Skill: {sk.title}
                </button>
              ))}
            </div>
          )}
        </details>
      </section>

      {/* 2. RATE YOUR SKILLS */}
      <section className="card">
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
          <h3 style={{ margin: 0 }}>2. Rate Your Skills ({skills.length})</h3>
          <form onSubmit={handleAddSkill} className="row">
            <input
              type="text"
              placeholder="Add another skill..."
              value={newSkillName}
              onChange={(e) => setNewSkillName(e.target.value)}
              style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid var(--border)' }}
            />
            <button type="submit" className="btn-secondary btn-sm">+ Add</button>
          </form>
        </div>

        {skills.length === 0 ? (
          <p className="muted">Pick a role button above to load its verified skills, or add a skill manually.</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Skill</th>
                  <th>My Current Level</th>
                  <th>Target Level</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {skills.map((skill) => {
                  const gap =
                    skill.current_level === null
                      ? null
                      : Math.max(0, skill.required_level - skill.current_level);
                  return (
                    <tr key={skill.id}>
                      <td><strong>{skill.name}</strong></td>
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
                        ) : (
                          <span className="status-badge status-disabled">
                            {gap} {gap === 1 ? 'level' : 'levels'} gap
                          </span>
                        )}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn-ghost"
                          onClick={() => setSkills((prev) => prev.filter((s) => s.id !== skill.id))}
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 3. INSTANT ACTION PLAN */}
      {summary.ratedCount > 0 && (
        <section className="card">
          <h3>3. Your Action Plan</h3>
          <div className="metrics-grid" style={{ marginBottom: 14 }}>
            <div className="metric-box">
              <div className="metric-label">Skills Rated</div>
              <div className="metric-value">{summary.ratedCount} / {skills.length}</div>
            </div>
            <div className="metric-box">
              <div className="metric-label">Ready</div>
              <div className="metric-value">{summary.met}</div>
            </div>
            <div className="metric-box">
              <div className="metric-label">Open Gaps</div>
              <div className="metric-value">{summary.gaps.length}</div>
            </div>
            <div className="metric-box">
              <div className="metric-label">Quick Wins (1 level)</div>
              <div className="metric-value">{summary.quickWins.length}</div>
            </div>
          </div>

          {summary.gaps.length === 0 ? (
            <p className="alert-success">All rated skills meet or exceed your target levels.</p>
          ) : (
            <div className="gap-skills-list">
              {summary.gaps.map(({ skill, gap }) => {
                const courses = matchVerifiedPrograms(skill.name, roleTitle);
                return (
                  <div key={skill.id} className="esco-item">
                    <div className="row" style={{ justifyContent: 'space-between' }}>
                      <strong>{skill.name}</strong>
                      <span className="muted">
                        {gap} {gap === 1 ? 'level' : 'levels'} to close · {skill.priority.replace('_', ' ')}
                      </span>
                    </div>
                    <div style={{ marginTop: 6 }}>
                      <span className="muted">Recommended verified courses: </span>
                      {courses.length === 0 ? (
                        <span className="muted">No direct match in catalog</span>
                      ) : (
                        courses.map((course) => (
                          <span key={course.id} style={{ marginRight: 12 }}>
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
        </section>
      )}
    </div>
  );
}

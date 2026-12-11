import { describe, expect, it } from 'vitest';
import { CURATED_LEARNING_PROGRAMS } from './learningPrograms.ts';

describe('curated learning programs', () => {
  it('has a current HTTPS source and a complete, sequential plan for every program', () => {
    expect(CURATED_LEARNING_PROGRAMS.length).toBeGreaterThanOrEqual(7);
    for (const program of CURATED_LEARNING_PROGRAMS) {
      expect(new URL(program.source_url).protocol).toBe('https:');
      expect(program.skills.length).toBeGreaterThan(0);
      expect(program.access_note.trim()).not.toBe('');
      expect(program.weekly_plan).toHaveLength(program.duration_weeks);
      expect(program.weekly_plan.map((week) => week.week_number)).toEqual(
        Array.from({ length: program.duration_weeks }, (_, index) => index + 1),
      );
      expect(program.weekly_plan.every((week) => week.focus.length > 0)).toBe(true);
      expect(program.weekly_plan.every((week) => new URL(week.resource_url).protocol === 'https:')).toBe(true);
      expect(Object.keys(program.skill_week_map).sort()).toEqual([...program.skills].sort());
      for (const [skill, weeks] of Object.entries(program.skill_week_map)) {
        expect(program.skills).toContain(skill);
        expect(new Set(weeks).size).toBe(weeks.length);
        expect(weeks.every((week) => Number.isInteger(week) && week >= 1 && week <= program.duration_weeks)).toBe(true);
      }
    }
  });

  it('distinguishes vendor certifications from provider-issued professional certificates', () => {
    const credentials = CURATED_LEARNING_PROGRAMS.filter((program) => program.credential_type);
    expect(credentials.map((program) => program.id).sort()).toEqual([
      'freecodecamp-javascript-algorithms',
      'freecodecamp-relational-database',
      'freecodecamp-responsive-web-design',
      'google-cybersecurity-certificate',
      'google-data-analytics-certificate',
      'microsoft-azure-fundamentals',
      'microsoft-power-bi-data-analyst',
    ]);
    expect(credentials.filter((program) => program.credential_type === 'Vendor certification')).toHaveLength(2);
    expect(credentials.filter((program) => program.credential_type === 'Professional certificate')).toHaveLength(5);
    expect(CURATED_LEARNING_PROGRAMS.find((program) => program.id === 'google-cybersecurity-certificate')?.access_note)
      .toContain('separate');
  });

  it('includes official objectives for exam tracks and labels preparation guidance separately', () => {
    const azure = CURATED_LEARNING_PROGRAMS.find((program) => program.id === 'microsoft-azure-fundamentals');
    const powerBi = CURATED_LEARNING_PROGRAMS.find((program) => program.id === 'microsoft-power-bi-data-analyst');
    expect(azure?.certification_objectives).toEqual([
      'Describe cloud concepts',
      'Describe Azure architecture and services',
      'Describe Azure management and governance',
    ]);
    expect(powerBi?.certification_objectives).toEqual([
      'Prepare the data',
      'Model the data',
      'Visualize and analyze the data',
      'Manage and secure Power BI',
    ]);
    expect(powerBi?.recommended_foundation_program_id).toBe('google-data-analytics-certificate');
    expect(powerBi?.prerequisite_note).toMatch(/familiarity with Power BI Desktop/);
    for (const program of CURATED_LEARNING_PROGRAMS) {
      if (program.certification_objectives) {
        expect(program.credential_type).toBe('Vendor certification');
        expect(new Set(program.certification_objectives).size).toBe(program.certification_objectives.length);
      }
      if (program.recommended_foundation_program_id) {
        expect(CURATED_LEARNING_PROGRAMS.some((item) => item.id === program.recommended_foundation_program_id)).toBe(true);
      }
    }
  });
});

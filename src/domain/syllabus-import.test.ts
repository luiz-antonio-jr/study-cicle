import { describe, expect, it } from 'vitest';
import { BACEN_SYLLABUS_JSON } from './__fixtures__/bacen-syllabus';
import { getDefaultCycleConfig } from './cycle';
import { EPOCH_ISO } from './ids';
import { DEFAULT_PROFILE_NAME } from './profiles';
import {
  addDraftTopic,
  applySyllabusImport,
  getDraftSummary,
  indentDraftTopic,
  outdentDraftTopic,
  parseSyllabusImport,
  removeDraftTopic,
  SYLLABUS_AI_PROMPT,
  setAllDraftSubjectsSelected,
  toggleDraftSubjectSelected,
  updateDraftName,
  updateDraftSubjectName,
  updateDraftTopicText,
} from './syllabus-import';
import type { AppState, StudyProfile } from './types';

function makeState(profileOverrides: Partial<StudyProfile> = {}): AppState {
  const profile: StudyProfile = {
    id: 'prof-1',
    name: DEFAULT_PROFILE_NAME,
    weeklyHours: 20,
    subjects: [],
    cycleConfig: getDefaultCycleConfig(),
    currentCycleId: 'cycle-1',
    cycleResetAt: EPOCH_ISO,
    subjectOrderUpdatedAt: EPOCH_ISO,
    updatedAt: EPOCH_ISO,
    isPristine: true,
    ...profileOverrides,
  };
  return {
    schemaVersion: 2,
    step: 'hours',
    activeProfileId: profile.id,
    profiles: [profile],
    studySessions: [],
    restDays: { weekdays: [], dates: [], excludedDates: [] },
    restDaysUpdatedAt: EPOCH_ISO,
    theme: null,
    themeUpdatedAt: EPOCH_ISO,
    pomodoroConfig: {
      focusMin: 25,
      shortBreakMin: 5,
      longBreakMin: 15,
      soundEnabled: true,
      notificationsEnabled: true,
    },
    pomodoroConfigUpdatedAt: EPOCH_ISO,
    tombstones: { profiles: [], subjects: [], checklistItems: [] },
  };
}

describe('syllabus import domain', () => {
  it('exposes the ready-to-copy Brazilian Portuguese AI prompt with required schema markers', () => {
    expect(SYLLABUS_AI_PROMPT).toContain('"format": "study-cycle-syllabus"');
    expect(SYLLABUS_AI_PROMPT).toContain('"version": 1');
    expect(SYLLABUS_AI_PROMPT).toContain('subtopics');
    expect(SYLLABUS_AI_PROMPT).toContain('300 caracteres');
    expect(SYLLABUS_AI_PROMPT).toContain('[COLE AQUI O TEXTO DO EDITAL OU ANEXE O PDF]');
  });

  it('parses clean JSON, Markdown fences, surrounding prose, typographic quotes, and trailing commas', () => {
    const clean = parseSyllabusImport(
      JSON.stringify({
        format: 'study-cycle-syllabus',
        version: 1,
        name: 'TRF — Analista',
        subjects: [{ name: 'Direito Constitucional', weight: 3, topics: ['1. Princípios'] }],
      }),
    );
    expect(clean.ok).toBe(true);
    if (!clean.ok) {
      return;
    }
    expect(clean.draft.name).toBe('TRF — Analista');
    expect(clean.draft.subjects).toHaveLength(1);
    expect(clean.draft.subjects[0]?.weight).toBe(3);

    const fencedWithProse = parseSyllabusImport(
      [
        'Aqui está o JSON estruturado conforme solicitado:',
        '```json',
        '{',
        '  “name”: “INSS — Técnico”,',
        '  “subjects”: [',
        '    {',
        '      “name”: “Direito Previdenciário”,',
        '      “topics”: [“1. Seguridade”,],',
        '    },',
        '  ],',
        '}',
        '```',
        'Espero que ajude!',
      ].join('\n'),
    );
    expect(fencedWithProse.ok).toBe(true);
    if (!fencedWithProse.ok) {
      return;
    }
    expect(fencedWithProse.draft.name).toBe('INSS — Técnico');
    expect(fencedWithProse.draft.subjects[0]?.topics.map((t) => t.text)).toEqual(['1. Seguridade']);
  });

  it('rejects empty, invalid, backup payloads, wrong format/version, missing name, and empty subjects', () => {
    expect(parseSyllabusImport('   ').ok).toBe(false);
    expect(parseSyllabusImport('texto sem json').ok).toBe(false);
    expect(parseSyllabusImport('{ inválido').ok).toBe(false);

    const backupErr = parseSyllabusImport(
      JSON.stringify({ format: 'study-cycle-backup', schemaVersion: 2, data: {} }),
    );
    expect(backupErr.ok).toBe(false);
    if (!backupErr.ok) {
      expect(backupErr.message).toContain('Backup');
    }

    expect(
      parseSyllabusImport(
        JSON.stringify({ format: 'other-format', name: 'X', subjects: [{ name: 'A' }] }),
      ).ok,
    ).toBe(false);

    expect(
      parseSyllabusImport(
        JSON.stringify({
          format: 'study-cycle-syllabus',
          version: 2,
          name: 'X',
          subjects: [{ name: 'A' }],
        }),
      ).ok,
    ).toBe(false);

    expect(parseSyllabusImport(JSON.stringify({ name: '   ', subjects: [{ name: 'A' }] })).ok).toBe(
      false,
    );

    expect(parseSyllabusImport(JSON.stringify({ name: 'X', subjects: [] })).ok).toBe(false);
    expect(parseSyllabusImport(JSON.stringify({ name: 'X', subjects: [{ name: '' }] })).ok).toBe(
      false,
    );
  });

  it('disambiguates duplicate subjects, clamps weights, handles missing topics, and warns on truncation', () => {
    const oversizedTopics = Array.from({ length: 210 }, (_, idx) => `Tópico ${idx + 1}`);
    const parsed = parseSyllabusImport(
      JSON.stringify({
        name: 'Teste Limites',
        subjects: [
          { name: 'Direito', weight: 99 },
          { name: 'direito', weight: 0, topics: oversizedTopics },
          { bad: true },
        ],
      }),
    );

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) {
      return;
    }
    expect(parsed.draft.subjects).toHaveLength(2);
    expect(parsed.draft.subjects[0]?.name).toBe('Direito');
    expect(parsed.draft.subjects[0]?.weight).toBe(5);
    expect(parsed.draft.subjects[0]?.topics).toEqual([]);
    expect(parsed.draft.subjects[1]?.name).toBe('direito (2)');
    expect(parsed.draft.subjects[1]?.weight).toBe(1);
    expect(parsed.draft.subjects[1]?.topics).toHaveLength(200);
    expect(parsed.warnings.length).toBeGreaterThanOrEqual(3);
  });

  it('parses the complete 12-subject BACEN reference fixture with expected hierarchy counts', () => {
    const parsed = parseSyllabusImport(
      `\`\`\`json\n${JSON.stringify(BACEN_SYLLABUS_JSON)}\n\`\`\``,
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) {
      return;
    }
    expect(parsed.warnings).toEqual([]);
    expect(parsed.draft.name).toBe('BACEN — Auditor (Segurança Cibernética)');
    expect(parsed.draft.subjects).toHaveLength(12);

    const portuguese = parsed.draft.subjects[0];
    expect(portuguese?.name).toBe('Língua Portuguesa');
    expect(portuguese?.topics).toHaveLength(20);
    expect(portuguese?.topics.filter((t) => t.indent === 0)).toHaveLength(6);
    expect(portuguese?.topics.filter((t) => t.indent === 1)).toHaveLength(14);

    const legislation = parsed.draft.subjects[3];
    expect(legislation?.name).toBe('Legislação e Ética');
    expect(legislation?.topics).toHaveLength(21);
    expect(legislation?.topics.filter((t) => t.indent === 0)).toHaveLength(5);
    expect(legislation?.topics.filter((t) => t.indent === 1)).toHaveLength(16);

    const summary = getDraftSummary(parsed.draft);
    expect(summary.totalSubjects).toBe(12);
    expect(summary.selectedSubjects).toBe(12);
    expect(summary.selectedTopics).toBe(142);
  });

  it('supports pure preview draft edits for subjects and topics', () => {
    const parsed = parseSyllabusImport(
      JSON.stringify({
        name: 'Edital Inicial',
        subjects: [
          { name: 'Português', topics: ['1. Leitura'] },
          { name: 'Inglês', topics: ['1. Grammar'] },
        ],
      }),
    );
    if (!parsed.ok) {
      throw new Error(parsed.message);
    }

    let draft = updateDraftName(parsed.draft, 'Edital Ajustado');
    expect(draft.name).toBe('Edital Ajustado');

    const ptId = draft.subjects[0]?.id ?? '';
    const enId = draft.subjects[1]?.id ?? '';

    draft = updateDraftSubjectName(draft, ptId, 'Língua Portuguesa');
    draft = toggleDraftSubjectSelected(draft, enId);
    expect(getDraftSummary(draft)).toEqual({
      totalSubjects: 2,
      selectedSubjects: 1,
      selectedTopics: 1,
    });

    draft = setAllDraftSubjectsSelected(draft, true);
    expect(getDraftSummary(draft).selectedSubjects).toBe(2);

    const withTopic = addDraftTopic(draft, ptId, '1.1 Interpretação', 0);
    expect(withTopic).not.toBeNull();
    draft = withTopic ?? draft;
    const secondTopicId = draft.subjects[0]?.topics[1]?.id ?? '';

    draft = updateDraftTopicText(draft, ptId, secondTopicId, '1.1 Interpretação textual');
    draft = indentDraftTopic(draft, ptId, secondTopicId);
    expect(draft.subjects[0]?.topics[1]?.indent).toBe(1);

    draft = outdentDraftTopic(draft, ptId, secondTopicId);
    expect(draft.subjects[0]?.topics[1]?.indent).toBe(0);

    draft = removeDraftTopic(draft, ptId, secondTopicId);
    expect(draft.subjects[0]?.topics).toHaveLength(1);
  });

  it('fills an empty pristine profile and renames it to the syllabus name', () => {
    const state = makeState({ isPristine: true, name: DEFAULT_PROFILE_NAME, subjects: [] });
    const parsed = parseSyllabusImport(JSON.stringify(BACEN_SYLLABUS_JSON));
    if (!parsed.ok) {
      throw new Error(parsed.message);
    }

    const result = applySyllabusImport(state, parsed.draft, 24, '2026-05-01T10:00:00.000Z');
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    expect(result.createdNewProfile).toBe(false);
    expect(result.targetProfileId).toBe(state.activeProfileId);
    expect(result.state.profiles).toHaveLength(1);
    expect(result.state.step).toBe('subjects');
    const active = result.state.profiles[0];
    expect(active?.name).toBe('BACEN — Auditor (Segurança Cibernética)');
    expect(active?.weeklyHours).toBe(24);
    expect(active?.isPristine).toBe(false);
    expect(active?.subjects).toHaveLength(12);
    expect(active?.subjects[0]?.difficulty).toBe('medium');
    expect(active?.subjects[0]?.checklist).toHaveLength(20);
    expect(active?.subjects[0]?.checklist[0]).not.toHaveProperty('indent');
    expect(active?.subjects[0]?.checklist[4]?.indent).toBe(1);
    expect(new Set(active?.subjects.map((s) => s.color)).size).toBe(12);
  });

  it('keeps custom name when filling an empty non-pristine profile', () => {
    const state = makeState({ isPristine: false, name: 'Meu Concurso', subjects: [] });
    const parsed = parseSyllabusImport(
      JSON.stringify({
        name: 'Outro Nome',
        subjects: [{ name: 'Matemática', topics: ['1. Conjuntos'] }],
      }),
    );
    if (!parsed.ok) {
      throw new Error(parsed.message);
    }

    const result = applySyllabusImport(state, parsed.draft, 15, '2026-05-01T10:00:00.000Z');
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.createdNewProfile).toBe(false);
    expect(result.state.profiles[0]?.name).toBe('Meu Concurso');
    expect(result.state.profiles[0]?.weeklyHours).toBe(15);
    expect(result.state.profiles[0]?.subjects).toHaveLength(1);
  });

  it('creates and activates a new profile without altering existing profiles when active profile has subjects', () => {
    const existingSubject = {
      id: 'subj-existing',
      name: 'Cálculo',
      difficulty: 'hard' as const,
      weight: 3,
      studiedSeconds: 1800,
      completedPomodoros: 1,
      color: '#4f46e5',
      checklist: [],
      updatedAt: EPOCH_ISO,
    };
    const state = makeState({
      isPristine: false,
      name: 'Faculdade',
      weeklyHours: 12,
      subjects: [existingSubject],
    });
    const parsed = parseSyllabusImport(
      JSON.stringify({
        name: 'PF — Agente',
        subjects: [
          { name: 'Contabilidade', weight: 4, topics: ['1. Patrimônio'] },
          { name: 'Informática', weight: 5, topics: ['1. Redes'] },
        ],
      }),
    );
    if (!parsed.ok) {
      throw new Error(parsed.message);
    }

    const result = applySyllabusImport(state, parsed.draft, 30, '2026-05-01T10:00:00.000Z');
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    expect(result.createdNewProfile).toBe(true);
    expect(result.state.profiles).toHaveLength(2);
    expect(result.state.activeProfileId).toBe(result.targetProfileId);
    expect(result.state.step).toBe('subjects');
    expect(result.state.profiles[0]).toEqual(state.profiles[0]);
    const created = result.state.profiles[1];
    expect(created?.name).toBe('PF — Agente');
    expect(created?.weeklyHours).toBe(30);
    expect(created?.subjects.map((s) => s.weight)).toEqual([4, 5]);
    expect(result.importedSubjectsCount).toBe(2);
    expect(result.importedTopicsCount).toBe(2);
  });
});

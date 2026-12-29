import {
  CHECKLIST_ITEM_MAX_LENGTH,
  flattenSyllabusTopics,
  MAX_CHECKLIST_INDENT,
  MAX_CHECKLIST_ITEMS,
  normalizeSyllabusTopicText,
} from './checklist';
import { pickNextColor, sanitizeWeight } from './cycle';
import { createEntityId, normalizeIsoTimestamp } from './ids';
import {
  createDefaultProfile,
  DEFAULT_PROFILE_NAME,
  getActiveProfile,
  MAX_PROFILE_NAME_LENGTH,
  MAX_STORED_PROFILES,
  validateProfileName,
} from './profiles';
import type {
  AppState,
  ChecklistIndent,
  ChecklistItem,
  Subject,
  SyllabusApplyResult,
  SyllabusParseResult,
  SyllabusPreviewDraft,
  SyllabusPreviewSubject,
  SyllabusPreviewTopic,
  SyllabusTopicNode,
} from './types';

export const SYLLABUS_IMPORT_FORMAT = 'study-cycle-syllabus';
export const SYLLABUS_IMPORT_VERSION = 1;
export const MAX_IMPORT_SUBJECTS = 100;
export const MAX_SUBJECT_NAME_LENGTH = 80;

export const SYLLABUS_AI_PROMPT = `Você é um assistente especializado em estruturar editais de concursos públicos em JSON.

Leia o conteúdo programático do edital fornecido abaixo (texto ou PDF) e retorne APENAS um JSON válido seguindo exatamente este formato:

{
  "format": "study-cycle-syllabus",
  "version": 1,
  "name": "Nome curto do concurso/cargo (máximo 60 caracteres)",
  "subjects": [
    {
      "name": "Nome da matéria (máximo 80 caracteres)",
      "weight": 1,
      "topics": [
        "1. Tópico sem subtópicos",
        {
          "text": "2. Tópico pai",
          "subtopics": [
            "2.1 Subtópico",
            "2.2 Outro subtópico"
          ]
        }
      ]
    }
  ]
}

Regras obrigatórias:
1. Retorne SOMENTE o JSON válido, sem explicações antes ou depois e sem comentários.
2. O campo "name" deve ser curto e objetivo (até 60 caracteres).
3. Divisão em matérias ("subjects"):
   - Cada disciplina de Conhecimentos Gerais deve virar uma matéria separada.
   - Cada grande eixo temático numerado dos Conhecimentos Específicos (ex.: "1. Gestão de ameaças...", "2. Defesa cibernética...", etc.) deve virar uma matéria separada, usando o título do eixo como nome da matéria (até 80 caracteres). Nesse caso, os itens filhos (1.1, 1.2, ...) entram diretamente como tópicos dessa matéria para evitar redundância.
4. Campo "weight": use 1 para todas as matérias por padrão. Só sugira outro número inteiro de 1 a 5 se o edital informar explicitamente pesos diferentes ou quantidade de questões por disciplina/bloco.
5. Campo "topics" — inclua TODOS os tópicos e subtópicos do edital, preservando a hierarquia:
   - Mantenha a numeração original (ex.: "1.", "4.", "4.1", "4.2").
   - Sempre que um tópico tiver subtópicos, use objeto com "text" e "subtopics" (até 3 níveis de profundidade).
   - Quando uma matéria vier em texto corrido sem numeração (ex.: frases separadas por ponto), separe cada frase em um tópico individual.
   - Não omita, não resuma e não agrupe itens.
6. Limpeza de texto de PDF:
   - Remova cabeçalhos, rodapés e números de página (ex.: "BANCO CENTRAL DO BRASIL | CONCURSO PÚBLICO").
   - Junte palavras hifenizadas quebradas entre linhas (ex.: "pós-\\nquântica" -> "pós-quântica").
   - Corrija erros óbvios de OCR ou digitação sem alterar termos técnicos nem números de leis.
7. Cada texto de tópico/subtópico deve ter no máximo 300 caracteres.

EDITAL / CONTEÚDO PROGRAMÁTICO:
[COLE AQUI O TEXTO DO EDITAL OU ANEXE O PDF]`;

function collapseWhitespace(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

function extractJsonCandidate(rawText: string): string | null {
  const withoutBom = rawText.replace(/^\uFEFF/, '').trim();
  if (!withoutBom) {
    return null;
  }

  // Prefer fenced Markdown JSON block when present
  const fenceMatch = withoutBom.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const fencedBody = fenceMatch?.[1]?.trim();
  const source = fencedBody?.includes('{') && fencedBody.includes('}') ? fencedBody : withoutBom;

  const firstBrace = source.indexOf('{');
  const lastBrace = source.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    return null;
  }
  return source.slice(firstBrace, lastBrace + 1);
}

function normalizeLooseJson(candidate: string): string {
  return candidate.replace(/[\u201C\u201D]/g, '"').replace(/,\s*([}\]])/g, '$1');
}

function parseJsonTolerantly(candidate: string): unknown | null {
  try {
    return JSON.parse(candidate);
  } catch {
    try {
      return JSON.parse(normalizeLooseJson(candidate));
    } catch {
      return null;
    }
  }
}

function disambiguateSubjectName(
  baseName: string,
  usedLower: Set<string>,
): { name: string; renamed: boolean } {
  const initialKey = baseName.toLowerCase();
  if (!usedLower.has(initialKey)) {
    usedLower.add(initialKey);
    return { name: baseName, renamed: false };
  }
  let suffix = 2;
  while (suffix < 1000) {
    const suffixText = ` (${suffix})`;
    const trimmedBase = baseName.slice(0, MAX_SUBJECT_NAME_LENGTH - suffixText.length).trimEnd();
    const candidate = `${trimmedBase}${suffixText}`;
    if (!usedLower.has(candidate.toLowerCase())) {
      usedLower.add(candidate.toLowerCase());
      return { name: candidate, renamed: true };
    }
    suffix += 1;
  }
  return { name: baseName, renamed: false };
}

export function parseSyllabusImport(rawText: string): SyllabusParseResult {
  if (!rawText.trim()) {
    return {
      ok: false,
      message: 'Cole o JSON gerado pela IA antes de analisar.',
    };
  }

  const candidate = extractJsonCandidate(rawText);
  if (!candidate) {
    return {
      ok: false,
      message:
        'Não foi possível encontrar um objeto JSON válido no texto colado. Copie a resposta da IA entre "{" e "}".',
    };
  }

  const parsed = parseJsonTolerantly(candidate);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      ok: false,
      message:
        'O conteúdo colado não é um JSON válido. Verifique se a resposta da IA não foi cortada pela metade.',
    };
  }

  const root = parsed as Record<string, unknown>;
  if (root.format === 'study-cycle-backup') {
    return {
      ok: false,
      message:
        'Este arquivo parece ser um backup completo do aplicativo. Use o botão "Backup" no menu superior para importá-lo.',
    };
  }
  if (root.format !== undefined && root.format !== SYLLABUS_IMPORT_FORMAT) {
    return {
      ok: false,
      message: `Formato não reconhecido ("${String(root.format)}"). Use o prompt acima para gerar o formato "${SYLLABUS_IMPORT_FORMAT}".`,
    };
  }
  if (root.version !== undefined && root.version !== SYLLABUS_IMPORT_VERSION) {
    return {
      ok: false,
      message: `Versão não suportada (${String(root.version)}). Esta versão aceita apenas "version": ${SYLLABUS_IMPORT_VERSION}.`,
    };
  }

  const rawName = typeof root.name === 'string' ? collapseWhitespace(root.name) : '';
  if (!rawName) {
    return {
      ok: false,
      message: 'O JSON precisa ter um campo "name" com o nome do concurso, curso ou edital.',
    };
  }
  const name = rawName.slice(0, MAX_PROFILE_NAME_LENGTH);

  if (!Array.isArray(root.subjects) || root.subjects.length === 0) {
    return {
      ok: false,
      message: 'O JSON precisa conter uma lista "subjects" com pelo menos uma matéria.',
    };
  }

  const warnings: string[] = [];
  const subjects: SyllabusPreviewSubject[] = [];
  const usedNamesLower = new Set<string>();
  let skippedInvalidCount = 0;

  if (root.subjects.length > MAX_IMPORT_SUBJECTS) {
    warnings.push(
      `A lista tinha mais de ${MAX_IMPORT_SUBJECTS} matérias e foi limitada às ${MAX_IMPORT_SUBJECTS} primeiras.`,
    );
  }

  const limit = Math.min(root.subjects.length, MAX_IMPORT_SUBJECTS);
  for (let i = 0; i < limit; i += 1) {
    const entry = root.subjects[i];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      skippedInvalidCount += 1;
      continue;
    }
    const record = entry as Record<string, unknown>;
    const cleanedName = typeof record.name === 'string' ? collapseWhitespace(record.name) : '';
    if (!cleanedName) {
      skippedInvalidCount += 1;
      continue;
    }

    const baseSubjectName = cleanedName.slice(0, MAX_SUBJECT_NAME_LENGTH);
    const { name: uniqueName, renamed } = disambiguateSubjectName(baseSubjectName, usedNamesLower);
    if (renamed) {
      warnings.push(`Matéria duplicada "${baseSubjectName}" foi renomeada para "${uniqueName}".`);
    }

    const weight = sanitizeWeight(record.weight);
    let topics: SyllabusPreviewTopic[] = [];
    if (Array.isArray(record.topics)) {
      const flattened = flattenSyllabusTopics(record.topics as SyllabusTopicNode[], {
        maxItems: MAX_CHECKLIST_ITEMS,
      });
      topics = flattened.topics;
      if (flattened.truncated) {
        warnings.push(
          `A matéria "${uniqueName}" tinha mais de ${MAX_CHECKLIST_ITEMS} tópicos e foi limitada aos ${MAX_CHECKLIST_ITEMS} primeiros.`,
        );
      }
    }

    subjects.push({
      id: createEntityId('imp-subj'),
      name: uniqueName,
      weight,
      selected: true,
      topics,
    });
  }

  if (skippedInvalidCount > 0) {
    warnings.push(
      skippedInvalidCount === 1
        ? '1 entrada inválida em "subjects" foi ignorada.'
        : `${skippedInvalidCount} entradas inválidas em "subjects" foram ignoradas.`,
    );
  }

  if (subjects.length === 0) {
    return {
      ok: false,
      message: 'Nenhuma matéria válida foi encontrada no JSON informado.',
    };
  }

  return {
    ok: true,
    draft: { name, subjects },
    warnings,
  };
}

export function getDraftSummary(draft: SyllabusPreviewDraft): {
  totalSubjects: number;
  selectedSubjects: number;
  selectedTopics: number;
} {
  let selectedSubjects = 0;
  let selectedTopics = 0;
  for (const subject of draft.subjects) {
    if (subject.selected) {
      selectedSubjects += 1;
      selectedTopics += subject.topics.length;
    }
  }
  return {
    totalSubjects: draft.subjects.length,
    selectedSubjects,
    selectedTopics,
  };
}

export function updateDraftName(draft: SyllabusPreviewDraft, name: string): SyllabusPreviewDraft {
  return { ...draft, name: name.slice(0, MAX_PROFILE_NAME_LENGTH) };
}

export function toggleDraftSubjectSelected(
  draft: SyllabusPreviewDraft,
  subjectId: string,
): SyllabusPreviewDraft {
  return {
    ...draft,
    subjects: draft.subjects.map((subject) =>
      subject.id === subjectId ? { ...subject, selected: !subject.selected } : subject,
    ),
  };
}

export function setAllDraftSubjectsSelected(
  draft: SyllabusPreviewDraft,
  selected: boolean,
): SyllabusPreviewDraft {
  return {
    ...draft,
    subjects: draft.subjects.map((subject) => ({ ...subject, selected })),
  };
}

export function updateDraftSubjectName(
  draft: SyllabusPreviewDraft,
  subjectId: string,
  name: string,
): SyllabusPreviewDraft {
  return {
    ...draft,
    subjects: draft.subjects.map((subject) =>
      subject.id === subjectId
        ? { ...subject, name: name.slice(0, MAX_SUBJECT_NAME_LENGTH) }
        : subject,
    ),
  };
}

export function addDraftTopic(
  draft: SyllabusPreviewDraft,
  subjectId: string,
  rawText: string,
  indent: ChecklistIndent = 0,
): SyllabusPreviewDraft | null {
  const text = normalizeSyllabusTopicText(rawText);
  if (!text) {
    return null;
  }
  const target = draft.subjects.find((subject) => subject.id === subjectId);
  if (!target || target.topics.length >= MAX_CHECKLIST_ITEMS) {
    return null;
  }
  const newTopic: SyllabusPreviewTopic = {
    id: createEntityId('top'),
    text,
    indent,
  };
  return {
    ...draft,
    subjects: draft.subjects.map((subject) =>
      subject.id === subjectId ? { ...subject, topics: [...subject.topics, newTopic] } : subject,
    ),
  };
}

export function updateDraftTopicText(
  draft: SyllabusPreviewDraft,
  subjectId: string,
  topicId: string,
  text: string,
): SyllabusPreviewDraft {
  return {
    ...draft,
    subjects: draft.subjects.map((subject) =>
      subject.id === subjectId
        ? {
            ...subject,
            topics: subject.topics.map((topic) =>
              topic.id === topicId
                ? { ...topic, text: text.slice(0, CHECKLIST_ITEM_MAX_LENGTH) }
                : topic,
            ),
          }
        : subject,
    ),
  };
}

export function removeDraftTopic(
  draft: SyllabusPreviewDraft,
  subjectId: string,
  topicId: string,
): SyllabusPreviewDraft {
  return {
    ...draft,
    subjects: draft.subjects.map((subject) =>
      subject.id === subjectId
        ? {
            ...subject,
            topics: subject.topics.filter((topic) => topic.id !== topicId),
          }
        : subject,
    ),
  };
}

export function indentDraftTopic(
  draft: SyllabusPreviewDraft,
  subjectId: string,
  topicId: string,
): SyllabusPreviewDraft {
  return {
    ...draft,
    subjects: draft.subjects.map((subject) => {
      if (subject.id !== subjectId) {
        return subject;
      }
      const index = subject.topics.findIndex((topic) => topic.id === topicId);
      const target = subject.topics[index];
      const prev = index > 0 ? subject.topics[index - 1] : undefined;
      if (!target || !prev) {
        return subject;
      }
      const maxAllowed = Math.min(MAX_CHECKLIST_INDENT, prev.indent + 1);
      if (target.indent >= maxAllowed) {
        return subject;
      }
      const nextIndent = (target.indent + 1) as ChecklistIndent;
      return {
        ...subject,
        topics: subject.topics.map((topic) =>
          topic.id === topicId ? { ...topic, indent: nextIndent } : topic,
        ),
      };
    }),
  };
}

export function outdentDraftTopic(
  draft: SyllabusPreviewDraft,
  subjectId: string,
  topicId: string,
): SyllabusPreviewDraft {
  return {
    ...draft,
    subjects: draft.subjects.map((subject) => {
      if (subject.id !== subjectId) {
        return subject;
      }
      return {
        ...subject,
        topics: subject.topics.map((topic) =>
          topic.id === topicId && topic.indent > 0
            ? { ...topic, indent: (topic.indent - 1) as ChecklistIndent }
            : topic,
        ),
      };
    }),
  };
}

export function applySyllabusImport(
  state: AppState,
  draft: SyllabusPreviewDraft,
  weeklyHours: number,
  nowIso: string = new Date().toISOString(),
): SyllabusApplyResult {
  const normalizedNow = normalizeIsoTimestamp(nowIso);
  const nameValidation = validateProfileName(draft.name);
  if (!nameValidation.valid) {
    return { ok: false, message: nameValidation.message };
  }

  const selected = draft.subjects.filter((subject) => subject.selected);
  if (selected.length === 0) {
    return {
      ok: false,
      message: 'Selecione pelo menos uma matéria para importar.',
    };
  }

  const seenNamesLower = new Set<string>();
  const createdSubjects: Subject[] = [];
  let importedTopicsCount = 0;

  for (const draftSubject of selected) {
    const cleanedName = collapseWhitespace(draftSubject.name).slice(0, MAX_SUBJECT_NAME_LENGTH);
    if (!cleanedName) {
      return {
        ok: false,
        message: 'Todas as matérias selecionadas precisam ter um nome.',
      };
    }
    const lowerKey = cleanedName.toLowerCase();
    if (seenNamesLower.has(lowerKey)) {
      return {
        ok: false,
        message: `Há duas matérias selecionadas com o mesmo nome: "${cleanedName}". Renomeie uma delas antes de importar.`,
      };
    }
    seenNamesLower.add(lowerKey);

    const checklist: ChecklistItem[] = [];
    for (const topic of draftSubject.topics) {
      if (checklist.length >= MAX_CHECKLIST_ITEMS) {
        break;
      }
      const text = normalizeSyllabusTopicText(topic.text);
      if (!text) {
        continue;
      }
      const item: ChecklistItem = {
        id: createEntityId('chk'),
        text,
        done: false,
        updatedAt: normalizedNow,
      };
      if (topic.indent === 1 || topic.indent === 2) {
        item.indent = topic.indent;
      }
      checklist.push(item);
    }
    importedTopicsCount += checklist.length;

    createdSubjects.push({
      id: createEntityId('subj'),
      name: cleanedName,
      difficulty: 'medium',
      weight: sanitizeWeight(draftSubject.weight),
      studiedSeconds: 0,
      completedPomodoros: 0,
      color: pickNextColor(createdSubjects),
      checklist,
      updatedAt: normalizedNow,
      legacyStudiedSeconds: 0,
      legacyCompletedPomodoros: 0,
    });
  }

  const active = getActiveProfile(state);
  const shouldPopulateActive = active.subjects.length === 0;

  if (shouldPopulateActive) {
    const shouldRenameActive = active.isPristine === true || active.name === DEFAULT_PROFILE_NAME;
    const updatedProfile = {
      ...active,
      name: shouldRenameActive ? nameValidation.name : active.name,
      weeklyHours,
      subjects: createdSubjects,
      subjectOrderUpdatedAt: normalizedNow,
      updatedAt: normalizedNow,
      isPristine: false,
    };
    const profiles = state.profiles.map((profile) =>
      profile.id === active.id ? updatedProfile : profile,
    );
    return {
      ok: true,
      state: {
        ...state,
        profiles,
        activeProfileId: updatedProfile.id,
        step: 'subjects',
      },
      targetProfileId: updatedProfile.id,
      createdNewProfile: false,
      importedSubjectsCount: createdSubjects.length,
      importedTopicsCount,
    };
  }

  if (state.profiles.length >= MAX_STORED_PROFILES) {
    return {
      ok: false,
      message: `Limite máximo de ${MAX_STORED_PROFILES} perfis atingido. Remova um perfil antes de importar outro edital.`,
    };
  }

  const newProfile = createDefaultProfile({
    name: nameValidation.name,
    weeklyHours,
    nowIso: normalizedNow,
    isPristine: false,
  });
  newProfile.subjects = createdSubjects;
  newProfile.subjectOrderUpdatedAt = normalizedNow;
  newProfile.updatedAt = normalizedNow;

  return {
    ok: true,
    state: {
      ...state,
      profiles: [...state.profiles, newProfile],
      activeProfileId: newProfile.id,
      step: 'subjects',
    },
    targetProfileId: newProfile.id,
    createdNewProfile: true,
    importedSubjectsCount: createdSubjects.length,
    importedTopicsCount,
  };
}

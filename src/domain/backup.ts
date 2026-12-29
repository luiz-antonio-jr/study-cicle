import {
  CHECKLIST_ITEM_MAX_LENGTH,
  getChecklistItemIndent,
  MAX_CHECKLIST_ID_LENGTH,
  MAX_CHECKLIST_ITEMS,
} from './checklist';
import { isDifficultyKey, isValidHexColor, MAX_MULTIPLIER, MIN_MULTIPLIER } from './cycle';
import { pad2 } from './formatters';
import {
  isValidDateKey,
  isWeekdayIndex,
  MAX_SESSION_COMPLETED_POMODOROS,
  MAX_SESSION_DURATION_SECONDS,
  MAX_SESSION_ID_LENGTH,
  MAX_STORED_REST_DATES,
  MAX_STORED_SESSIONS,
} from './history';
import {
  compareIsoTimestamps,
  isValidIsoTimestamp,
  MAX_ENTITY_ID_LENGTH,
  normalizeIsoTimestamp,
} from './ids';
import {
  createDefaultProfile,
  MAX_COMPLETED_POMODOROS,
  MAX_PROFILE_NAME_LENGTH,
  MAX_STORED_PROFILES,
  MAX_STUDIED_SECONDS,
  MAX_TOMBSTONES_PER_TYPE,
  syncAllProfilesProgress,
} from './profiles';
import type {
  AppState,
  BackupData,
  BackupMergeResult,
  BackupPayload,
  BackupValidationResult,
  ChecklistItem,
  CycleConfig,
  EntityTombstone,
  MergeSummary,
  PomodoroConfig,
  PomodoroMode,
  RestDaysConfig,
  SessionCompletionStatus,
  StepName,
  StudyProfile,
  StudySession,
  Subject,
  ThemePreference,
  TombstoneRegistry,
  WeekdayIndex,
  WeightValues,
} from './types';

export const BACKUP_FORMAT = 'study-cycle-backup';
export const BACKUP_SCHEMA_VERSION = 2;
export const MAX_BACKUP_BYTES = 5 * 1024 * 1024;
export const MAX_BACKUP_SUBJECTS_PER_PROFILE = 100;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isPomodoroMode(value: unknown): value is PomodoroMode {
  return value === 'focus' || value === 'shortBreak' || value === 'longBreak';
}

function isSessionCompletionStatus(value: unknown): value is SessionCompletionStatus {
  return value === 'completed' || value === 'partial' || value === 'overtime';
}

function isFiniteInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

function isNonEmptyString(value: unknown, maxLength: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= maxLength;
}

export function buildBackupFilename(date: Date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = pad2(date.getMonth() + 1);
  const dd = pad2(date.getDate());
  return `ciclo-de-estudos-backup-${yyyy}-${mm}-${dd}.json`;
}

export function createBackupPayload(
  state: AppState,
  exportedAt: string = new Date().toISOString(),
): BackupPayload {
  const syncedProfiles = syncAllProfilesProgress(state.profiles, state.studySessions);
  const data: BackupData = {
    activeProfileId: state.activeProfileId,
    profiles: structuredClone(syncedProfiles),
    studySessions: structuredClone(state.studySessions),
    restDays: structuredClone(state.restDays),
    restDaysUpdatedAt: state.restDaysUpdatedAt,
    theme: state.theme,
    themeUpdatedAt: state.themeUpdatedAt,
    pomodoroConfig: structuredClone(state.pomodoroConfig),
    pomodoroConfigUpdatedAt: state.pomodoroConfigUpdatedAt,
    tombstones: structuredClone(state.tombstones),
  };

  return {
    format: BACKUP_FORMAT,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: normalizeIsoTimestamp(exportedAt),
    data,
  };
}

export function serializeBackup(
  state: AppState,
  exportedAt: string = new Date().toISOString(),
): string {
  return JSON.stringify(createBackupPayload(state, exportedAt), null, 2);
}

function validateCycleConfig(
  raw: unknown,
  label: string,
): { valid: true; config: CycleConfig } | { valid: false; message: string } {
  if (!isRecord(raw)) {
    return { valid: false, message: `Configuração de pesos inválida no perfil "${label}".` };
  }
  const rawDiff = raw.difficultyMultipliers;
  if (!isRecord(rawDiff)) {
    return {
      valid: false,
      message: `Multiplicadores de dificuldade ausentes no perfil "${label}".`,
    };
  }
  const easy = rawDiff.easy;
  const medium = rawDiff.medium;
  const hard = rawDiff.hard;
  if (
    !isFiniteInRange(easy, MIN_MULTIPLIER, MAX_MULTIPLIER) ||
    !isFiniteInRange(medium, MIN_MULTIPLIER, MAX_MULTIPLIER) ||
    !isFiniteInRange(hard, MIN_MULTIPLIER, MAX_MULTIPLIER)
  ) {
    return {
      valid: false,
      message: `Multiplicadores de dificuldade fora do intervalo permitido (${MIN_MULTIPLIER} a ${MAX_MULTIPLIER}) no perfil "${label}".`,
    };
  }
  if (!Array.isArray(raw.weightValues) || raw.weightValues.length !== 5) {
    return {
      valid: false,
      message: `Lista de pesos inválida no perfil "${label}" (esperados 5 valores).`,
    };
  }
  const weights: number[] = [];
  for (let i = 0; i < 5; i += 1) {
    const val = raw.weightValues[i];
    if (!isFiniteInRange(val, MIN_MULTIPLIER, MAX_MULTIPLIER)) {
      return {
        valid: false,
        message: `Valor do peso ${i + 1} fora do intervalo permitido no perfil "${label}".`,
      };
    }
    weights.push(val);
  }

  return {
    valid: true,
    config: {
      difficultyMultipliers: { easy, medium, hard },
      weightValues: weights as WeightValues,
    },
  };
}

function validateChecklistItems(
  raw: unknown,
  subjectName: string,
): { valid: true; items: ChecklistItem[] } | { valid: false; message: string } {
  if (raw === undefined) {
    return { valid: true, items: [] };
  }
  if (!Array.isArray(raw)) {
    return { valid: false, message: `Checklist inválida na matéria "${subjectName}".` };
  }
  if (raw.length > MAX_CHECKLIST_ITEMS) {
    return {
      valid: false,
      message: `A matéria "${subjectName}" excede o limite de ${MAX_CHECKLIST_ITEMS} itens no checklist.`,
    };
  }
  const items: ChecklistItem[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < raw.length; i += 1) {
    const entry = raw[i];
    if (!isRecord(entry)) {
      return {
        valid: false,
        message: `Item de checklist inválido (#${i + 1}) na matéria "${subjectName}".`,
      };
    }
    if (!isNonEmptyString(entry.id, MAX_CHECKLIST_ID_LENGTH)) {
      return {
        valid: false,
        message: `ID inválido no item de checklist #${i + 1} da matéria "${subjectName}".`,
      };
    }
    if (!isNonEmptyString(entry.text, CHECKLIST_ITEM_MAX_LENGTH)) {
      return {
        valid: false,
        message: `Texto inválido no item de checklist #${i + 1} da matéria "${subjectName}".`,
      };
    }
    if (typeof entry.done !== 'boolean') {
      return {
        valid: false,
        message: `Campo "done" inválido no item de checklist #${i + 1} da matéria "${subjectName}".`,
      };
    }
    if (!isValidIsoTimestamp(entry.updatedAt)) {
      return {
        valid: false,
        message: `Data de atualização inválida no item de checklist #${i + 1} da matéria "${subjectName}".`,
      };
    }
    if (
      entry.indent !== undefined &&
      entry.indent !== 0 &&
      entry.indent !== 1 &&
      entry.indent !== 2
    ) {
      return {
        valid: false,
        message: `Nível de recuo inválido no item de checklist #${i + 1} da matéria "${subjectName}".`,
      };
    }
    const id = entry.id.trim();
    if (seen.has(id)) {
      return {
        valid: false,
        message: `ID de checklist duplicado ("${id}") na matéria "${subjectName}".`,
      };
    }
    seen.add(id);
    const item: ChecklistItem = {
      id,
      text: entry.text.trim(),
      done: entry.done,
      updatedAt: normalizeIsoTimestamp(entry.updatedAt),
    };
    if (entry.indent === 1 || entry.indent === 2) {
      item.indent = entry.indent;
    }
    items.push(item);
  }
  return { valid: true, items };
}

function validateSubject(
  raw: unknown,
  profileName: string,
  index: number,
): { valid: true; subject: Subject } | { valid: false; message: string } {
  if (!isRecord(raw)) {
    return {
      valid: false,
      message: `Matéria inválida (#${index + 1}) no perfil "${profileName}".`,
    };
  }
  if (!isNonEmptyString(raw.id, MAX_ENTITY_ID_LENGTH)) {
    return {
      valid: false,
      message: `ID de matéria inválido (#${index + 1}) no perfil "${profileName}".`,
    };
  }
  if (!isNonEmptyString(raw.name, 80)) {
    return {
      valid: false,
      message: `Nome de matéria inválido (#${index + 1}) no perfil "${profileName}".`,
    };
  }
  const name = raw.name.trim();
  if (!isDifficultyKey(raw.difficulty)) {
    return {
      valid: false,
      message: `Dificuldade inválida na matéria "${name}" (perfil "${profileName}").`,
    };
  }
  if (!isFiniteInRange(raw.weight, 1, 5) || !Number.isInteger(raw.weight)) {
    return {
      valid: false,
      message: `Peso inválido na matéria "${name}" (deve ser inteiro de 1 a 5).`,
    };
  }
  if (!isFiniteInRange(raw.studiedSeconds, 0, MAX_STUDIED_SECONDS)) {
    return {
      valid: false,
      message: `Tempo estudado inválido na matéria "${name}".`,
    };
  }
  if (!isFiniteInRange(raw.completedPomodoros, 0, MAX_COMPLETED_POMODOROS)) {
    return {
      valid: false,
      message: `Quantidade de pomodoros inválida na matéria "${name}".`,
    };
  }
  if (!isValidHexColor(raw.color)) {
    return {
      valid: false,
      message: `Cor inválida na matéria "${name}".`,
    };
  }
  if (!isValidIsoTimestamp(raw.updatedAt)) {
    return {
      valid: false,
      message: `Data de atualização inválida na matéria "${name}".`,
    };
  }
  const checklistResult = validateChecklistItems(raw.checklist, name);
  if (!checklistResult.valid) {
    return checklistResult;
  }

  const subject: Subject = {
    id: raw.id.trim(),
    name,
    difficulty: raw.difficulty,
    weight: raw.weight,
    studiedSeconds: Math.floor(raw.studiedSeconds),
    completedPomodoros: Math.floor(raw.completedPomodoros),
    color: raw.color.toLowerCase(),
    checklist: checklistResult.items,
    updatedAt: normalizeIsoTimestamp(raw.updatedAt),
  };

  if (raw.legacyStudiedSeconds !== undefined) {
    if (!isFiniteInRange(raw.legacyStudiedSeconds, 0, MAX_STUDIED_SECONDS)) {
      return {
        valid: false,
        message: `Tempo base legado inválido na matéria "${name}".`,
      };
    }
    subject.legacyStudiedSeconds = Math.floor(raw.legacyStudiedSeconds);
  }
  if (raw.legacyCompletedPomodoros !== undefined) {
    if (!isFiniteInRange(raw.legacyCompletedPomodoros, 0, MAX_COMPLETED_POMODOROS)) {
      return {
        valid: false,
        message: `Pomodoros base legados inválidos na matéria "${name}".`,
      };
    }
    subject.legacyCompletedPomodoros = Math.floor(raw.legacyCompletedPomodoros);
  }

  return { valid: true, subject };
}

function validateProfile(
  raw: unknown,
  index: number,
): { valid: true; profile: StudyProfile } | { valid: false; message: string } {
  if (!isRecord(raw)) {
    return { valid: false, message: `Perfil inválido na posição ${index + 1}.` };
  }
  if (!isNonEmptyString(raw.id, MAX_ENTITY_ID_LENGTH)) {
    return { valid: false, message: `ID inválido no perfil na posição ${index + 1}.` };
  }
  if (!isNonEmptyString(raw.name, MAX_PROFILE_NAME_LENGTH)) {
    return { valid: false, message: `Nome inválido no perfil na posição ${index + 1}.` };
  }
  const name = raw.name.trim();
  if (!isFiniteInRange(raw.weeklyHours, 0.5, 168)) {
    return {
      valid: false,
      message: `Meta semanal inválida no perfil "${name}" (deve ficar entre 0,5 e 168 horas).`,
    };
  }
  if (!isNonEmptyString(raw.currentCycleId, MAX_ENTITY_ID_LENGTH)) {
    return { valid: false, message: `ID de ciclo inválido no perfil "${name}".` };
  }
  if (!isValidIsoTimestamp(raw.cycleResetAt)) {
    return { valid: false, message: `Data de reset de ciclo inválida no perfil "${name}".` };
  }
  if (!isValidIsoTimestamp(raw.subjectOrderUpdatedAt)) {
    return {
      valid: false,
      message: `Data de ordenação de matérias inválida no perfil "${name}".`,
    };
  }
  if (!isValidIsoTimestamp(raw.updatedAt)) {
    return { valid: false, message: `Data de atualização inválida no perfil "${name}".` };
  }
  const cycleConfigResult = validateCycleConfig(raw.cycleConfig, name);
  if (!cycleConfigResult.valid) {
    return cycleConfigResult;
  }
  if (!Array.isArray(raw.subjects)) {
    return { valid: false, message: `Lista de matérias inválida no perfil "${name}".` };
  }
  if (raw.subjects.length > MAX_BACKUP_SUBJECTS_PER_PROFILE) {
    return {
      valid: false,
      message: `O perfil "${name}" excede o limite de ${MAX_BACKUP_SUBJECTS_PER_PROFILE} matérias.`,
    };
  }
  const subjects: Subject[] = [];
  const seenSubjectIds = new Set<string>();
  for (let i = 0; i < raw.subjects.length; i += 1) {
    const subResult = validateSubject(raw.subjects[i], name, i);
    if (!subResult.valid) {
      return subResult;
    }
    if (seenSubjectIds.has(subResult.subject.id)) {
      return {
        valid: false,
        message: `ID de matéria duplicado ("${subResult.subject.id}") no perfil "${name}".`,
      };
    }
    seenSubjectIds.add(subResult.subject.id);
    subjects.push(subResult.subject);
  }

  const profile: StudyProfile = {
    id: raw.id.trim(),
    name,
    weeklyHours: raw.weeklyHours,
    subjects,
    cycleConfig: cycleConfigResult.config,
    currentCycleId: raw.currentCycleId.trim(),
    cycleResetAt: normalizeIsoTimestamp(raw.cycleResetAt),
    subjectOrderUpdatedAt: normalizeIsoTimestamp(raw.subjectOrderUpdatedAt),
    updatedAt: normalizeIsoTimestamp(raw.updatedAt),
  };
  if (raw.isPristine === true) {
    profile.isPristine = true;
  }

  return { valid: true, profile };
}

function validateSession(
  raw: unknown,
  index: number,
): { valid: true; session: StudySession } | { valid: false; message: string } {
  if (!isRecord(raw)) {
    return { valid: false, message: `Sessão de estudo inválida na posição ${index + 1}.` };
  }
  if (!isNonEmptyString(raw.id, MAX_SESSION_ID_LENGTH)) {
    return { valid: false, message: `ID inválido na sessão de estudo #${index + 1}.` };
  }
  if (typeof raw.profileId !== 'string' || raw.profileId.trim().length > MAX_ENTITY_ID_LENGTH) {
    return { valid: false, message: `ID de perfil inválido na sessão #${index + 1}.` };
  }
  if (
    typeof raw.profileName !== 'string' ||
    raw.profileName.trim().length > MAX_PROFILE_NAME_LENGTH
  ) {
    return { valid: false, message: `Nome de perfil inválido na sessão #${index + 1}.` };
  }
  if (raw.cycleId !== null && !isNonEmptyString(raw.cycleId, MAX_ENTITY_ID_LENGTH)) {
    return { valid: false, message: `ID de ciclo inválido na sessão #${index + 1}.` };
  }
  if (!isNonEmptyString(raw.subjectId, MAX_SESSION_ID_LENGTH)) {
    return { valid: false, message: `ID de matéria inválido na sessão #${index + 1}.` };
  }
  if (!isNonEmptyString(raw.subjectName, 80)) {
    return { valid: false, message: `Nome de matéria inválido na sessão #${index + 1}.` };
  }
  if (!isValidHexColor(raw.subjectColor)) {
    return { valid: false, message: `Cor inválida na sessão #${index + 1}.` };
  }
  if (!isFiniteInRange(raw.durationSeconds, 1, MAX_SESSION_DURATION_SECONDS)) {
    return { valid: false, message: `Duração inválida na sessão #${index + 1}.` };
  }
  if (
    !isFiniteInRange(raw.completedPomodoros, 0, MAX_SESSION_COMPLETED_POMODOROS) ||
    !Number.isInteger(raw.completedPomodoros)
  ) {
    return {
      valid: false,
      message: `Contagem de pomodoros inválida na sessão #${index + 1}.`,
    };
  }
  if (!isPomodoroMode(raw.mode)) {
    return { valid: false, message: `Modo inválido na sessão #${index + 1}.` };
  }
  if (!isSessionCompletionStatus(raw.status)) {
    return { valid: false, message: `Status inválido na sessão #${index + 1}.` };
  }
  if (!isValidDateKey(raw.dateKey)) {
    return { valid: false, message: `Data inválida na sessão #${index + 1}.` };
  }
  if (!isValidIsoTimestamp(raw.completedAt)) {
    return { valid: false, message: `Horário de conclusão inválido na sessão #${index + 1}.` };
  }
  if (!isValidIsoTimestamp(raw.updatedAt)) {
    return { valid: false, message: `Data de atualização inválida na sessão #${index + 1}.` };
  }

  return {
    valid: true,
    session: {
      id: raw.id.trim(),
      profileId: raw.profileId.trim(),
      profileName: raw.profileName.trim(),
      cycleId: raw.cycleId === null ? null : raw.cycleId.trim(),
      subjectId: raw.subjectId.trim(),
      subjectName: raw.subjectName.trim(),
      subjectColor: raw.subjectColor.toLowerCase(),
      durationSeconds: Math.floor(raw.durationSeconds),
      completedPomodoros: raw.completedPomodoros,
      mode: raw.mode,
      status: raw.status,
      dateKey: raw.dateKey,
      completedAt: normalizeIsoTimestamp(raw.completedAt),
      updatedAt: normalizeIsoTimestamp(raw.updatedAt),
    },
  };
}

function validateRestDays(
  raw: unknown,
): { valid: true; restDays: RestDaysConfig } | { valid: false; message: string } {
  if (!isRecord(raw)) {
    return { valid: false, message: 'Configuração de dias de folga inválida.' };
  }
  if (
    !Array.isArray(raw.weekdays) ||
    !Array.isArray(raw.dates) ||
    !Array.isArray(raw.excludedDates)
  ) {
    return { valid: false, message: 'Listas de dias de folga ausentes ou inválidas.' };
  }
  const weekdaysSet = new Set<WeekdayIndex>();
  for (const item of raw.weekdays) {
    if (!isWeekdayIndex(item)) {
      return { valid: false, message: 'Dia da semana de folga inválido no backup.' };
    }
    weekdaysSet.add(item);
  }
  if (
    raw.dates.length > MAX_STORED_REST_DATES ||
    raw.excludedDates.length > MAX_STORED_REST_DATES
  ) {
    return { valid: false, message: 'Quantidade de datas de folga excede o limite permitido.' };
  }
  const dateSet = new Set<string>();
  for (const item of raw.dates) {
    if (!isValidDateKey(item)) {
      return { valid: false, message: 'Data de folga inválida no backup.' };
    }
    dateSet.add(item);
  }
  const excludedSet = new Set<string>();
  for (const item of raw.excludedDates) {
    if (!isValidDateKey(item)) {
      return { valid: false, message: 'Data de exceção de folga inválida no backup.' };
    }
    excludedSet.add(item);
  }
  return {
    valid: true,
    restDays: {
      weekdays: [...weekdaysSet].sort((a, b) => a - b),
      dates: [...dateSet].sort((a, b) => a.localeCompare(b)),
      excludedDates: [...excludedSet].sort((a, b) => a.localeCompare(b)),
    },
  };
}

function validatePomodoroConfig(
  raw: unknown,
): { valid: true; config: PomodoroConfig } | { valid: false; message: string } {
  if (!isRecord(raw)) {
    return { valid: false, message: 'Configuração do Pomodoro inválida.' };
  }
  if (!isFiniteInRange(raw.focusMin, 1, 120) || !Number.isInteger(raw.focusMin)) {
    return { valid: false, message: 'Tempo de foco do Pomodoro inválido (1 a 120 min).' };
  }
  if (!isFiniteInRange(raw.shortBreakMin, 1, 60) || !Number.isInteger(raw.shortBreakMin)) {
    return { valid: false, message: 'Pausa curta do Pomodoro inválida (1 a 60 min).' };
  }
  if (!isFiniteInRange(raw.longBreakMin, 1, 90) || !Number.isInteger(raw.longBreakMin)) {
    return { valid: false, message: 'Pausa longa do Pomodoro inválida (1 a 90 min).' };
  }
  if (typeof raw.soundEnabled !== 'boolean' || typeof raw.notificationsEnabled !== 'boolean') {
    return { valid: false, message: 'Preferências de som/notificação do Pomodoro inválidas.' };
  }
  return {
    valid: true,
    config: {
      focusMin: raw.focusMin,
      shortBreakMin: raw.shortBreakMin,
      longBreakMin: raw.longBreakMin,
      soundEnabled: raw.soundEnabled,
      notificationsEnabled: raw.notificationsEnabled,
    },
  };
}

function validateTombstoneList(
  raw: unknown,
  label: string,
): { valid: true; items: EntityTombstone[] } | { valid: false; message: string } {
  if (raw === undefined) {
    return { valid: true, items: [] };
  }
  if (!Array.isArray(raw)) {
    return { valid: false, message: `Lista de exclusões (${label}) inválida.` };
  }
  if (raw.length > MAX_TOMBSTONES_PER_TYPE) {
    return { valid: false, message: `Lista de exclusões (${label}) excede o limite permitido.` };
  }
  const items: EntityTombstone[] = [];
  for (const entry of raw) {
    if (
      !isRecord(entry) ||
      !isNonEmptyString(entry.id, MAX_ENTITY_ID_LENGTH) ||
      !isValidIsoTimestamp(entry.deletedAt)
    ) {
      return { valid: false, message: `Registro de exclusão (${label}) inválido.` };
    }
    items.push({
      id: entry.id.trim(),
      deletedAt: normalizeIsoTimestamp(entry.deletedAt),
    });
  }
  return { valid: true, items };
}

function validateTombstones(
  raw: unknown,
): { valid: true; tombstones: TombstoneRegistry } | { valid: false; message: string } {
  if (raw === undefined) {
    return { valid: true, tombstones: { profiles: [], subjects: [], checklistItems: [] } };
  }
  if (!isRecord(raw)) {
    return { valid: false, message: 'Registro de exclusões (tombstones) inválido.' };
  }
  const profiles = validateTombstoneList(raw.profiles, 'perfis');
  if (!profiles.valid) {
    return profiles;
  }
  const subjects = validateTombstoneList(raw.subjects, 'matérias');
  if (!subjects.valid) {
    return subjects;
  }
  const checklistItems = validateTombstoneList(raw.checklistItems, 'checklist');
  if (!checklistItems.valid) {
    return checklistItems;
  }
  return {
    valid: true,
    tombstones: {
      profiles: profiles.items,
      subjects: subjects.items,
      checklistItems: checklistItems.items,
    },
  };
}

export function parseAndValidateBackup(rawText: string): BackupValidationResult {
  if (rawText.trim().length === 0) {
    return { valid: false, message: 'O arquivo de backup está vazio.' };
  }
  const byteLength = new TextEncoder().encode(rawText).byteLength;
  if (byteLength > MAX_BACKUP_BYTES) {
    return { valid: false, message: 'O arquivo de backup excede o limite máximo de 5 MB.' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      valid: false,
      message: 'O arquivo selecionado não é um JSON válido.',
    };
  }
  if (!isRecord(parsed)) {
    return { valid: false, message: 'Formato de backup inválido.' };
  }
  if (parsed.format !== BACKUP_FORMAT) {
    return {
      valid: false,
      message: 'Este arquivo não pertence ao Ciclo de Estudos.',
    };
  }
  if (parsed.schemaVersion !== BACKUP_SCHEMA_VERSION) {
    return {
      valid: false,
      message: 'Versão de backup não suportada. Exporte um novo arquivo pela versão atual do app.',
    };
  }
  if (!isValidIsoTimestamp(parsed.exportedAt)) {
    return { valid: false, message: 'Data de exportação ausente ou inválida no backup.' };
  }
  if (!isRecord(parsed.data)) {
    return { valid: false, message: 'Dados do backup ausentes ou corrompidos.' };
  }
  const data = parsed.data;

  if (!isNonEmptyString(data.activeProfileId, MAX_ENTITY_ID_LENGTH)) {
    return { valid: false, message: 'Perfil ativo ausente ou inválido no backup.' };
  }
  if (!Array.isArray(data.profiles) || data.profiles.length === 0) {
    return { valid: false, message: 'O backup precisa conter pelo menos um perfil de estudos.' };
  }
  if (data.profiles.length > MAX_STORED_PROFILES) {
    return {
      valid: false,
      message: `O backup excede o limite de ${MAX_STORED_PROFILES} perfis.`,
    };
  }
  const profiles: StudyProfile[] = [];
  const seenProfileIds = new Set<string>();
  for (let i = 0; i < data.profiles.length; i += 1) {
    const profileResult = validateProfile(data.profiles[i], i);
    if (!profileResult.valid) {
      return profileResult;
    }
    if (seenProfileIds.has(profileResult.profile.id)) {
      return {
        valid: false,
        message: `ID de perfil duplicado ("${profileResult.profile.id}") no backup.`,
      };
    }
    seenProfileIds.add(profileResult.profile.id);
    profiles.push(profileResult.profile);
  }

  if (!Array.isArray(data.studySessions)) {
    return { valid: false, message: 'Histórico de sessões inválido no backup.' };
  }
  if (data.studySessions.length > MAX_STORED_SESSIONS) {
    return {
      valid: false,
      message: `O backup excede o limite de ${MAX_STORED_SESSIONS} sessões.`,
    };
  }
  const studySessions: StudySession[] = [];
  const seenSessionIds = new Set<string>();
  for (let i = 0; i < data.studySessions.length; i += 1) {
    const sessionResult = validateSession(data.studySessions[i], i);
    if (!sessionResult.valid) {
      return sessionResult;
    }
    if (seenSessionIds.has(sessionResult.session.id)) {
      return {
        valid: false,
        message: `ID de sessão duplicado ("${sessionResult.session.id}") no backup.`,
      };
    }
    seenSessionIds.add(sessionResult.session.id);
    studySessions.push(sessionResult.session);
  }

  const restDaysResult = validateRestDays(data.restDays);
  if (!restDaysResult.valid) {
    return restDaysResult;
  }
  if (!isValidIsoTimestamp(data.restDaysUpdatedAt)) {
    return { valid: false, message: 'Data de atualização dos dias de folga inválida.' };
  }

  let theme: ThemePreference = null;
  if (data.theme === 'light' || data.theme === 'dark' || data.theme === null) {
    theme = data.theme;
  } else {
    return { valid: false, message: 'Preferência de tema inválida no backup.' };
  }
  if (!isValidIsoTimestamp(data.themeUpdatedAt)) {
    return { valid: false, message: 'Data de atualização do tema inválida.' };
  }

  const pomodoroResult = validatePomodoroConfig(data.pomodoroConfig);
  if (!pomodoroResult.valid) {
    return pomodoroResult;
  }
  if (!isValidIsoTimestamp(data.pomodoroConfigUpdatedAt)) {
    return { valid: false, message: 'Data de atualização do Pomodoro inválida.' };
  }

  const tombstonesResult = validateTombstones(data.tombstones);
  if (!tombstonesResult.valid) {
    return tombstonesResult;
  }

  return {
    valid: true,
    payload: {
      format: BACKUP_FORMAT,
      schemaVersion: BACKUP_SCHEMA_VERSION,
      exportedAt: normalizeIsoTimestamp(parsed.exportedAt),
      data: {
        activeProfileId: data.activeProfileId.trim(),
        profiles,
        studySessions,
        restDays: restDaysResult.restDays,
        restDaysUpdatedAt: normalizeIsoTimestamp(data.restDaysUpdatedAt),
        theme,
        themeUpdatedAt: normalizeIsoTimestamp(data.themeUpdatedAt),
        pomodoroConfig: pomodoroResult.config,
        pomodoroConfigUpdatedAt: normalizeIsoTimestamp(data.pomodoroConfigUpdatedAt),
        tombstones: tombstonesResult.tombstones,
      },
    },
  };
}

function mergeTombstoneLists(
  local: readonly EntityTombstone[],
  incoming: readonly EntityTombstone[],
): { merged: EntityTombstone[]; map: Map<string, string> } {
  const map = new Map<string, string>();
  for (const item of [...local, ...incoming]) {
    const existing = map.get(item.id);
    if (!existing || compareIsoTimestamps(item.deletedAt, existing) > 0) {
      map.set(item.id, normalizeIsoTimestamp(item.deletedAt));
    }
  }
  const sorted = [...map.entries()]
    .map(([id, deletedAt]) => ({ id, deletedAt }))
    .sort((a, b) => compareIsoTimestamps(a.deletedAt, b.deletedAt));
  const capped =
    sorted.length > MAX_TOMBSTONES_PER_TYPE
      ? sorted.slice(sorted.length - MAX_TOMBSTONES_PER_TYPE)
      : sorted;
  return { merged: capped, map };
}

function isDeletedByTombstone(
  tombstoneMap: Map<string, string>,
  id: string,
  updatedAt: string,
): boolean {
  const deletedAt = tombstoneMap.get(id);
  if (!deletedAt) {
    return false;
  }
  return compareIsoTimestamps(deletedAt, updatedAt) >= 0;
}

function checklistItemsDiffer(a: ChecklistItem, b: ChecklistItem): boolean {
  return (
    a.text !== b.text ||
    a.done !== b.done ||
    a.updatedAt !== b.updatedAt ||
    getChecklistItemIndent(a) !== getChecklistItemIndent(b)
  );
}

function mergeChecklists(
  localItems: readonly ChecklistItem[],
  incomingItems: readonly ChecklistItem[],
  tombstoneMap: Map<string, string>,
  summary: MergeSummary,
): ChecklistItem[] {
  const byId = new Map<string, ChecklistItem>();
  const orderedIds: string[] = [];

  for (const item of localItems) {
    if (isDeletedByTombstone(tombstoneMap, item.id, item.updatedAt)) {
      summary.checklistItemsRemovedByTombstone += 1;
      continue;
    }
    byId.set(item.id, structuredClone(item));
    orderedIds.push(item.id);
  }

  for (const item of incomingItems) {
    if (isDeletedByTombstone(tombstoneMap, item.id, item.updatedAt)) {
      if (byId.has(item.id)) {
        byId.delete(item.id);
        summary.checklistItemsRemovedByTombstone += 1;
      }
      continue;
    }
    const existing = byId.get(item.id);
    if (!existing) {
      byId.set(item.id, structuredClone(item));
      orderedIds.push(item.id);
      summary.checklistItemsAdded += 1;
      continue;
    }
    if (compareIsoTimestamps(item.updatedAt, existing.updatedAt) > 0) {
      if (checklistItemsDiffer(existing, item)) {
        summary.checklistItemsUpdated += 1;
      }
      byId.set(item.id, structuredClone(item));
    }
  }

  const result: ChecklistItem[] = [];
  for (const id of orderedIds) {
    const item = byId.get(id);
    if (item && result.length < MAX_CHECKLIST_ITEMS) {
      result.push(item);
    }
  }
  return result;
}

function subjectMetadataDiffers(a: Subject, b: Subject): boolean {
  return (
    a.name !== b.name ||
    a.difficulty !== b.difficulty ||
    a.weight !== b.weight ||
    a.color !== b.color
  );
}

type WinningCycleSide = 'same' | 'local' | 'incoming';

function resolveLegacyBaselines(
  localSub: Subject | undefined,
  incomingSub: Subject | undefined,
  winningCycleSide: WinningCycleSide,
): { legacyStudiedSeconds: number; legacyCompletedPomodoros: number } {
  if (winningCycleSide === 'local') {
    return {
      legacyStudiedSeconds: localSub?.legacyStudiedSeconds ?? 0,
      legacyCompletedPomodoros: localSub?.legacyCompletedPomodoros ?? 0,
    };
  }
  if (winningCycleSide === 'incoming') {
    return {
      legacyStudiedSeconds: incomingSub?.legacyStudiedSeconds ?? 0,
      legacyCompletedPomodoros: incomingSub?.legacyCompletedPomodoros ?? 0,
    };
  }
  return {
    legacyStudiedSeconds: Math.max(
      localSub?.legacyStudiedSeconds ?? 0,
      incomingSub?.legacyStudiedSeconds ?? 0,
    ),
    legacyCompletedPomodoros: Math.max(
      localSub?.legacyCompletedPomodoros ?? 0,
      incomingSub?.legacyCompletedPomodoros ?? 0,
    ),
  };
}

function mergeSubjects(
  localProfile: StudyProfile,
  incomingProfile: StudyProfile,
  subjectTombstones: Map<string, string>,
  checklistTombstones: Map<string, string>,
  summary: MergeSummary,
  winningCycleSide: WinningCycleSide = 'same',
): Subject[] {
  const localById = new Map<string, Subject>();
  for (const subject of localProfile.subjects) {
    if (isDeletedByTombstone(subjectTombstones, subject.id, subject.updatedAt)) {
      summary.subjectsRemovedByTombstone += 1;
      continue;
    }
    localById.set(subject.id, structuredClone(subject));
  }

  const incomingById = new Map<string, Subject>();
  for (const subject of incomingProfile.subjects) {
    if (isDeletedByTombstone(subjectTombstones, subject.id, subject.updatedAt)) {
      if (localById.has(subject.id)) {
        localById.delete(subject.id);
        summary.subjectsRemovedByTombstone += 1;
      }
      continue;
    }
    incomingById.set(subject.id, structuredClone(subject));
  }

  const useIncomingOrder =
    compareIsoTimestamps(
      incomingProfile.subjectOrderUpdatedAt,
      localProfile.subjectOrderUpdatedAt,
    ) > 0;
  const primaryOrder = useIncomingOrder ? incomingProfile.subjects : localProfile.subjects;
  const secondaryOrder = useIncomingOrder ? localProfile.subjects : incomingProfile.subjects;

  const orderedIds: string[] = [];
  const seen = new Set<string>();
  for (const item of [...primaryOrder, ...secondaryOrder]) {
    if (seen.has(item.id)) {
      continue;
    }
    if (localById.has(item.id) || incomingById.has(item.id)) {
      seen.add(item.id);
      orderedIds.push(item.id);
    }
  }

  const mergedSubjects: Subject[] = [];
  for (const id of orderedIds) {
    if (mergedSubjects.length >= MAX_BACKUP_SUBJECTS_PER_PROFILE) {
      break;
    }
    const localSub = localById.get(id);
    const incomingSub = incomingById.get(id);

    if (localSub && !incomingSub) {
      const checklist = mergeChecklists(localSub.checklist, [], checklistTombstones, summary);
      const baselines = resolveLegacyBaselines(localSub, undefined, winningCycleSide);
      const merged: Subject = {
        ...localSub,
        checklist,
        ...(winningCycleSide === 'incoming'
          ? { legacyStudiedSeconds: 0, legacyCompletedPomodoros: 0 }
          : {
              ...(baselines.legacyStudiedSeconds > 0
                ? { legacyStudiedSeconds: baselines.legacyStudiedSeconds }
                : {}),
              ...(baselines.legacyCompletedPomodoros > 0
                ? { legacyCompletedPomodoros: baselines.legacyCompletedPomodoros }
                : {}),
            }),
      };
      mergedSubjects.push(merged);
      continue;
    }
    if (!localSub && incomingSub) {
      const checklist = mergeChecklists([], incomingSub.checklist, checklistTombstones, summary);
      const baselines = resolveLegacyBaselines(undefined, incomingSub, winningCycleSide);
      const merged: Subject = {
        ...incomingSub,
        checklist,
        ...(winningCycleSide === 'local'
          ? { legacyStudiedSeconds: 0, legacyCompletedPomodoros: 0 }
          : {
              ...(baselines.legacyStudiedSeconds > 0
                ? { legacyStudiedSeconds: baselines.legacyStudiedSeconds }
                : {}),
              ...(baselines.legacyCompletedPomodoros > 0
                ? { legacyCompletedPomodoros: baselines.legacyCompletedPomodoros }
                : {}),
            }),
      };
      mergedSubjects.push(merged);
      summary.subjectsAdded += 1;
      continue;
    }
    if (!localSub || !incomingSub) {
      continue;
    }

    const incomingIsNewer = compareIsoTimestamps(incomingSub.updatedAt, localSub.updatedAt) > 0;
    const winner = incomingIsNewer ? incomingSub : localSub;
    if (incomingIsNewer && subjectMetadataDiffers(localSub, incomingSub)) {
      summary.subjectsUpdated += 1;
    }
    const mergedChecklist = mergeChecklists(
      localSub.checklist,
      incomingSub.checklist,
      checklistTombstones,
      summary,
    );
    const { legacyStudiedSeconds, legacyCompletedPomodoros } = resolveLegacyBaselines(
      localSub,
      incomingSub,
      winningCycleSide,
    );

    const merged: Subject = {
      ...winner,
      checklist: mergedChecklist,
      ...(legacyStudiedSeconds > 0 ? { legacyStudiedSeconds } : {}),
      ...(legacyCompletedPomodoros > 0 ? { legacyCompletedPomodoros } : {}),
    };
    if (winningCycleSide === 'local' || winningCycleSide === 'incoming') {
      merged.legacyStudiedSeconds = legacyStudiedSeconds;
      merged.legacyCompletedPomodoros = legacyCompletedPomodoros;
    } else {
      if (winner.legacyStudiedSeconds === 0 && legacyStudiedSeconds === 0) {
        merged.legacyStudiedSeconds = 0;
      }
      if (winner.legacyCompletedPomodoros === 0 && legacyCompletedPomodoros === 0) {
        merged.legacyCompletedPomodoros = 0;
      }
    }
    mergedSubjects.push(merged);
  }

  return mergedSubjects;
}

function profileMetadataDiffers(a: StudyProfile, b: StudyProfile): boolean {
  return (
    a.name !== b.name ||
    a.weeklyHours !== b.weeklyHours ||
    JSON.stringify(a.cycleConfig) !== JSON.stringify(b.cycleConfig)
  );
}

function mergeStudySessions(
  localSessions: readonly StudySession[],
  incomingSessions: readonly StudySession[],
  summary: MergeSummary,
): StudySession[] {
  const byId = new Map<string, StudySession>();
  for (const session of localSessions) {
    byId.set(session.id, structuredClone(session));
  }

  for (const incoming of incomingSessions) {
    const existing = byId.get(incoming.id);
    if (!existing) {
      byId.set(incoming.id, structuredClone(incoming));
      summary.sessionsAdded += 1;
      continue;
    }

    const incomingLonger = incoming.durationSeconds > existing.durationSeconds;
    const incomingSameDurNewer =
      incoming.durationSeconds === existing.durationSeconds &&
      compareIsoTimestamps(incoming.updatedAt, existing.updatedAt) > 0;
    const incomingMorePomos = incoming.completedPomodoros > existing.completedPomodoros;

    if (incomingLonger || incomingSameDurNewer) {
      byId.set(incoming.id, {
        ...structuredClone(incoming),
        completedPomodoros: Math.max(incoming.completedPomodoros, existing.completedPomodoros),
      });
      summary.sessionsUpdated += 1;
    } else if (incomingMorePomos) {
      byId.set(incoming.id, {
        ...existing,
        completedPomodoros: incoming.completedPomodoros,
        updatedAt:
          compareIsoTimestamps(incoming.updatedAt, existing.updatedAt) > 0
            ? incoming.updatedAt
            : existing.updatedAt,
      });
      summary.sessionsUpdated += 1;
    } else {
      summary.sessionsSkippedDuplicates += 1;
    }
  }

  const sorted = [...byId.values()].sort((a, b) => {
    const cmp = compareIsoTimestamps(a.completedAt, b.completedAt);
    if (cmp !== 0) {
      return cmp;
    }
    return a.id.localeCompare(b.id);
  });

  if (sorted.length > MAX_STORED_SESSIONS) {
    return sorted.slice(sorted.length - MAX_STORED_SESSIONS);
  }
  return sorted;
}

function isLocalStatePristine(localState: AppState): boolean {
  if (localState.studySessions.length > 0) {
    return false;
  }
  if (localState.profiles.length !== 1) {
    return false;
  }
  const onlyProfile = localState.profiles[0];
  if (!onlyProfile) {
    return true;
  }
  return Boolean(onlyProfile.isPristine) && onlyProfile.subjects.length === 0;
}

export function mergeAppStateWithBackup(
  localState: AppState,
  payload: BackupPayload,
): BackupMergeResult {
  const summary: MergeSummary = {
    replacedPristineLocal: false,
    profilesAdded: 0,
    profilesUpdated: 0,
    profilesRemovedByTombstone: 0,
    subjectsAdded: 0,
    subjectsUpdated: 0,
    subjectsRemovedByTombstone: 0,
    checklistItemsAdded: 0,
    checklistItemsUpdated: 0,
    checklistItemsRemovedByTombstone: 0,
    sessionsAdded: 0,
    sessionsUpdated: 0,
    sessionsSkippedDuplicates: 0,
    restDaysUpdated: false,
    pomodoroConfigUpdated: false,
    themeUpdated: false,
  };

  const incoming = payload.data;
  const mergedProfileTombstones = mergeTombstoneLists(
    localState.tombstones.profiles,
    incoming.tombstones.profiles,
  );
  const mergedSubjectTombstones = mergeTombstoneLists(
    localState.tombstones.subjects,
    incoming.tombstones.subjects,
  );
  const mergedChecklistTombstones = mergeTombstoneLists(
    localState.tombstones.checklistItems,
    incoming.tombstones.checklistItems,
  );

  const localPristine = isLocalStatePristine(localState);
  const incomingActiveProfiles = incoming.profiles.filter(
    (profile) => !isDeletedByTombstone(mergedProfileTombstones.map, profile.id, profile.updatedAt),
  );

  let mergedProfiles: StudyProfile[] = [];
  let activeProfileId = localState.activeProfileId;

  if (localPristine && incomingActiveProfiles.length > 0) {
    summary.replacedPristineLocal = true;
    mergedProfiles = incomingActiveProfiles.map((profile) => {
      const subjects = mergeSubjects(
        { ...profile, subjects: [] },
        profile,
        mergedSubjectTombstones.map,
        mergedChecklistTombstones.map,
        summary,
      );
      summary.profilesAdded += 1;
      return {
        ...structuredClone(profile),
        subjects,
      };
    });
    activeProfileId = mergedProfiles.some((p) => p.id === incoming.activeProfileId)
      ? incoming.activeProfileId
      : (mergedProfiles[0]?.id ?? incoming.activeProfileId);
  } else {
    const localById = new Map<string, StudyProfile>();
    const orderedIds: string[] = [];
    for (const profile of localState.profiles) {
      if (isDeletedByTombstone(mergedProfileTombstones.map, profile.id, profile.updatedAt)) {
        summary.profilesRemovedByTombstone += 1;
        continue;
      }
      localById.set(profile.id, structuredClone(profile));
      orderedIds.push(profile.id);
    }

    const incomingById = new Map<string, StudyProfile>();
    for (const profile of incoming.profiles) {
      if (isDeletedByTombstone(mergedProfileTombstones.map, profile.id, profile.updatedAt)) {
        if (localById.has(profile.id)) {
          localById.delete(profile.id);
          summary.profilesRemovedByTombstone += 1;
        }
        continue;
      }
      incomingById.set(profile.id, structuredClone(profile));
      if (!localById.has(profile.id) && !orderedIds.includes(profile.id)) {
        orderedIds.push(profile.id);
      }
    }

    for (const id of orderedIds) {
      if (mergedProfiles.length >= MAX_STORED_PROFILES) {
        break;
      }
      const localProfile = localById.get(id);
      const incomingProfile = incomingById.get(id);

      if (localProfile && !incomingProfile) {
        const subjects = mergeSubjects(
          localProfile,
          { ...localProfile, subjects: [] },
          mergedSubjectTombstones.map,
          mergedChecklistTombstones.map,
          summary,
        );
        mergedProfiles.push({ ...localProfile, subjects });
        continue;
      }
      if (!localProfile && incomingProfile) {
        const subjects = mergeSubjects(
          { ...incomingProfile, subjects: [] },
          incomingProfile,
          mergedSubjectTombstones.map,
          mergedChecklistTombstones.map,
          summary,
        );
        mergedProfiles.push({ ...incomingProfile, subjects });
        summary.profilesAdded += 1;
        continue;
      }
      if (!localProfile || !incomingProfile) {
        continue;
      }

      const incomingMetaNewer =
        compareIsoTimestamps(incomingProfile.updatedAt, localProfile.updatedAt) > 0;
      const metaWinner = incomingMetaNewer ? incomingProfile : localProfile;
      if (incomingMetaNewer && profileMetadataDiffers(localProfile, incomingProfile)) {
        summary.profilesUpdated += 1;
      }

      const incomingCycleNewer =
        compareIsoTimestamps(incomingProfile.cycleResetAt, localProfile.cycleResetAt) > 0;
      const cycleWinner = incomingCycleNewer ? incomingProfile : localProfile;
      const winningCycleSide: WinningCycleSide =
        localProfile.currentCycleId === incomingProfile.currentCycleId
          ? 'same'
          : incomingCycleNewer
            ? 'incoming'
            : 'local';

      const incomingOrderNewer =
        compareIsoTimestamps(
          incomingProfile.subjectOrderUpdatedAt,
          localProfile.subjectOrderUpdatedAt,
        ) > 0;
      const orderWinner = incomingOrderNewer ? incomingProfile : localProfile;

      const mergedSubjects = mergeSubjects(
        localProfile,
        incomingProfile,
        mergedSubjectTombstones.map,
        mergedChecklistTombstones.map,
        summary,
        winningCycleSide,
      );

      mergedProfiles.push({
        id: localProfile.id,
        name: metaWinner.name,
        weeklyHours: metaWinner.weeklyHours,
        cycleConfig: structuredClone(metaWinner.cycleConfig),
        currentCycleId: cycleWinner.currentCycleId,
        cycleResetAt: cycleWinner.cycleResetAt,
        subjectOrderUpdatedAt: orderWinner.subjectOrderUpdatedAt,
        updatedAt: metaWinner.updatedAt,
        subjects: mergedSubjects,
        ...(!localProfile.isPristine || !incomingProfile.isPristine ? {} : { isPristine: true }),
      });
    }
  }

  // Guarantee at least one profile always remains.
  if (mergedProfiles.length === 0) {
    const fallback = createDefaultProfile({ isPristine: true });
    mergedProfiles = [fallback];
    activeProfileId = fallback.id;
  }

  if (!mergedProfiles.some((profile) => profile.id === activeProfileId)) {
    activeProfileId = mergedProfiles.some((p) => p.id === incoming.activeProfileId)
      ? incoming.activeProfileId
      : (mergedProfiles[0]?.id ?? activeProfileId);
  }

  const mergedSessions = mergeStudySessions(
    localState.studySessions,
    incoming.studySessions,
    summary,
  );
  const syncedProfiles = syncAllProfilesProgress(mergedProfiles, mergedSessions);

  // Global LWW configs
  const useIncomingRestDays =
    compareIsoTimestamps(incoming.restDaysUpdatedAt, localState.restDaysUpdatedAt) > 0;
  if (
    useIncomingRestDays &&
    JSON.stringify(incoming.restDays) !== JSON.stringify(localState.restDays)
  ) {
    summary.restDaysUpdated = true;
  }

  const useIncomingPomodoro =
    compareIsoTimestamps(incoming.pomodoroConfigUpdatedAt, localState.pomodoroConfigUpdatedAt) > 0;
  if (
    useIncomingPomodoro &&
    JSON.stringify(incoming.pomodoroConfig) !== JSON.stringify(localState.pomodoroConfig)
  ) {
    summary.pomodoroConfigUpdated = true;
  }

  const useIncomingTheme =
    compareIsoTimestamps(incoming.themeUpdatedAt, localState.themeUpdatedAt) > 0;
  if (useIncomingTheme && incoming.theme !== localState.theme) {
    summary.themeUpdated = true;
  }

  const activeProfile =
    syncedProfiles.find((profile) => profile.id === activeProfileId) ?? syncedProfiles[0];
  let nextStep: StepName = localState.step;
  if (summary.replacedPristineLocal && activeProfile) {
    nextStep = activeProfile.subjects.length > 0 ? 'dashboard' : 'hours';
  } else if (nextStep === 'dashboard' && activeProfile && activeProfile.subjects.length === 0) {
    nextStep = 'subjects';
  } else if (
    nextStep === 'evolution' &&
    activeProfile &&
    activeProfile.subjects.length === 0 &&
    mergedSessions.length === 0
  ) {
    nextStep = 'subjects';
  }

  const mergedState: AppState = {
    schemaVersion: 2,
    step: nextStep,
    activeProfileId: activeProfile?.id ?? activeProfileId,
    profiles: syncedProfiles,
    studySessions: mergedSessions,
    restDays: useIncomingRestDays
      ? structuredClone(incoming.restDays)
      : structuredClone(localState.restDays),
    restDaysUpdatedAt: useIncomingRestDays
      ? incoming.restDaysUpdatedAt
      : localState.restDaysUpdatedAt,
    theme: useIncomingTheme ? incoming.theme : localState.theme,
    themeUpdatedAt: useIncomingTheme ? incoming.themeUpdatedAt : localState.themeUpdatedAt,
    pomodoroConfig: useIncomingPomodoro
      ? structuredClone(incoming.pomodoroConfig)
      : structuredClone(localState.pomodoroConfig),
    pomodoroConfigUpdatedAt: useIncomingPomodoro
      ? incoming.pomodoroConfigUpdatedAt
      : localState.pomodoroConfigUpdatedAt,
    tombstones: {
      profiles: mergedProfileTombstones.merged,
      subjects: mergedSubjectTombstones.merged,
      checklistItems: mergedChecklistTombstones.merged,
    },
  };

  return { state: mergedState, summary };
}

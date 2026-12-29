import {
  addChecklistItem,
  indentChecklistItem,
  outdentChecklistItem,
  removeChecklistItem,
  toggleChecklistItem,
  updateChecklistItemText,
} from '../domain/checklist';
import {
  calculateCycle,
  DEFAULT_WEIGHT,
  getDefaultCycleConfig,
  isDifficultyKey,
  moveSubjectByDirection,
  normalizeHexColor,
  pickNextColor,
  reorderSubjects,
  sanitizeWeight,
} from '../domain/cycle';
import { pad2 } from '../domain/formatters';
import {
  addDaysToDateKey,
  createStudySession,
  getRestDaysHistoryAnchorDateKey,
  getStudyStreakSummary,
  getWeekStartKey,
  MAX_SESSION_DURATION_SECONDS,
  MAX_STORED_SESSIONS,
  MAX_VALID_YEAR,
  MIN_VALID_YEAR,
  parseDateKey,
  pinRestDate,
  shiftYearMonth,
  toggleRestDate,
  toggleRestWeekdayWithScope,
  toLocalDateKey,
} from '../domain/history';
import { createEntityId } from '../domain/ids';
import {
  ALL_PROFILES_FILTER,
  createProfile,
  DEFAULT_WEEKLY_HOURS,
  deleteProfile,
  getActiveProfile,
  recordTombstone,
  renameProfile,
  resetProfileWeek,
  switchActiveProfile,
  syncProfileSubjectProgress,
} from '../domain/profiles';
import { applySyllabusImport } from '../domain/syllabus-import';
import type {
  AppState,
  DifficultyKey,
  PomodoroMode,
  ReorderDirection,
  SessionCompletionStatus,
  StepName,
  StudyProfile,
  WeekdayIndex,
} from '../domain/types';
import type { AlarmService } from '../services/alarm';
import { type BackupIoService, createBackupIoService } from '../services/backup-io';
import type { NotificationService } from '../services/notifications';
import {
  clearState,
  getDefaultState,
  loadState,
  MAX_STORED_SUBJECTS,
  saveState,
} from '../services/storage';
import { applyThemeToDocument, resolveTheme, systemPrefersDark } from '../services/theme';
import { createBackupModalController } from './backup-modal';
import {
  type ChecklistCallbacks,
  type ChecklistFocusTarget,
  getNextFocusAfterRemoval,
  restoreChecklistFocus,
} from './checklist';
import { createConfirmModalController } from './confirm-modal';
import {
  type CycleCompleteSummary,
  createCycleCompleteModalController,
} from './cycle-complete-modal';
import { createCycleConfigModalController } from './cycle-config-modal';
import { bindDashboardStepEvents, renderDashboardStep } from './dashboard-step';
import { queryAppElements } from './dom';
import {
  bindEvolutionStepEvents,
  type EvolutionViewState,
  renderEvolutionStep,
} from './evolution-step';
import { bindHoursStepEvents, renderHoursStep, syncHoursRestWeekdays } from './hours-step';
import { createCheckIcon } from './icons';
import {
  bindImportSyllabusStepEvents,
  type ImportSyllabusViewState,
  renderImportSyllabusStep,
} from './import-syllabus-step';
import { createPomodoroModalController } from './pomodoro-modal';
import { createProfileModalController } from './profile-modal';
import { createRestWeekdayModalController } from './rest-weekday-modal';
import { announceReorder, type ReorderFocusTarget, restoreReorderFocus } from './subject-reorder';
import { bindSubjectsStepEvents, renderSubjectsStep, showSubjectError } from './subjects-step';

export interface CreateAppOptions {
  root?: Document;
  alarmService?: AlarmService;
  notificationService?: NotificationService;
  backupIoService?: BackupIoService;
}

export interface AppController {
  destroy(): void;
}

function createSubjectId(): string {
  return createEntityId('subj');
}

export function createApp(options: CreateAppOptions = {}): AppController {
  const root = options.root ?? document;
  const el = queryAppElements(root);
  const abortController = new AbortController();
  const { signal } = abortController;
  const backupIoService = options.backupIoService ?? createBackupIoService();

  let state: AppState = loadState();
  let selectedAddDifficulty: DifficultyKey = 'medium';
  let selectedAddWeight = DEFAULT_WEIGHT;
  let selectedAddColor = pickNextColor(getActiveProfile(state).subjects);
  let openColorPickerSubjectId: string | null = null;
  let isProfileMenuOpen = false;
  const openDashboardChecklists = new Set<string>();
  let editingDashboardChecklistItem: { subjectId: string; itemId: string } | null = null;
  const initialToday = new Date();
  const initialTodayKey = toLocalDateKey(initialToday);
  const importSyllabusViewState: ImportSyllabusViewState = {
    weeklyHours: getActiveProfile(state).weeklyHours || DEFAULT_WEEKLY_HOURS,
    rawJson: '',
    draft: null,
    warnings: [],
    expandedSubjectIds: new Set<string>(),
  };
  const evolutionViewState: EvolutionViewState = {
    year: initialToday.getFullYear(),
    month: initialToday.getMonth() + 1,
    detailMode: 'day',
    selectedDateKey: initialTodayKey,
    selectedWeekStartKey: getWeekStartKey(initialTodayKey),
    scope: 'week',
    profileFilter: ALL_PROFILES_FILTER,
    dayChartMode: 'pie',
    periodChartMode: 'pie',
  };

  function activeProfile(): StudyProfile {
    return getActiveProfile(state);
  }

  function replaceActiveProfile(nextProfile: StudyProfile): void {
    state.profiles = state.profiles.map((item) =>
      item.id === nextProfile.id ? nextProfile : item,
    );
    state.activeProfileId = nextProfile.id;
  }

  function markProfileMutated(
    profile: StudyProfile,
    nowIso: string = new Date().toISOString(),
  ): void {
    profile.updatedAt = nowIso;
    profile.isPristine = false;
  }

  function syncActiveProfileProgress(): void {
    const current = activeProfile();
    replaceActiveProfile(syncProfileSubjectProgress(current, state.studySessions));
  }

  function findSubjectById(subjectId: string) {
    return activeProfile().subjects.find((item) => item.id === subjectId) ?? null;
  }

  function recordStudySession(params: {
    subjectId: string;
    durationSeconds: number;
    completedPomodoros: number;
    mode: PomodoroMode;
    status: SessionCompletionStatus;
  }): string | null {
    const profile = activeProfile();
    const subject = findSubjectById(params.subjectId);
    if (!subject) {
      return null;
    }
    const session = createStudySession({
      profileId: profile.id,
      profileName: profile.name,
      cycleId: profile.currentCycleId,
      subjectId: subject.id,
      subjectName: subject.name,
      subjectColor: subject.color,
      durationSeconds: params.durationSeconds,
      completedPomodoros: params.completedPomodoros,
      mode: params.mode,
      status: params.status,
    });
    if (!session) {
      return null;
    }
    profile.isPristine = false;
    state.studySessions.push(session);
    if (state.studySessions.length > MAX_STORED_SESSIONS) {
      state.studySessions = state.studySessions.slice(
        state.studySessions.length - MAX_STORED_SESSIONS,
      );
    }
    syncActiveProfileProgress();
    persist();
    return session.id;
  }

  function appendStudySession(sessionId: string, additionalSeconds: number): void {
    const extra = Math.floor(Number(additionalSeconds));
    if (!Number.isFinite(extra) || extra <= 0) {
      return;
    }
    const session = state.studySessions.find((item) => item.id === sessionId);
    if (!session) {
      return;
    }
    const nowIso = new Date().toISOString();
    session.durationSeconds = Math.min(
      MAX_SESSION_DURATION_SECONDS,
      session.durationSeconds + extra,
    );
    session.status = 'overtime';
    session.completedAt = nowIso;
    session.updatedAt = nowIso;
    syncActiveProfileProgress();
    persist();
  }

  const checklistCallbacks: ChecklistCallbacks = {
    onAdd: (subjectId, rawText) => {
      const profile = activeProfile();
      const subject = findSubjectById(subjectId);
      if (!subject) {
        return false;
      }
      const nowIso = new Date().toISOString();
      const next = addChecklistItem(subject.checklist, rawText, undefined, nowIso);
      if (!next) {
        return false;
      }
      subject.checklist = next;
      subject.updatedAt = nowIso;
      markProfileMutated(profile, nowIso);
      persist();
      return true;
    },
    onToggle: (subjectId, itemId) => {
      const profile = activeProfile();
      const subject = findSubjectById(subjectId);
      if (!subject) {
        return;
      }
      const nowIso = new Date().toISOString();
      subject.checklist = toggleChecklistItem(subject.checklist, itemId, nowIso);
      subject.updatedAt = nowIso;
      markProfileMutated(profile, nowIso);
      persist();
    },
    onEdit: (subjectId, itemId, rawText) => {
      const profile = activeProfile();
      const subject = findSubjectById(subjectId);
      if (!subject) {
        return false;
      }
      const nowIso = new Date().toISOString();
      const next = updateChecklistItemText(subject.checklist, itemId, rawText, nowIso);
      if (!next) {
        return false;
      }
      subject.checklist = next;
      subject.updatedAt = nowIso;
      markProfileMutated(profile, nowIso);
      persist();
      return true;
    },
    onRemove: (subjectId, itemId) => {
      const profile = activeProfile();
      const subject = findSubjectById(subjectId);
      if (!subject) {
        return;
      }
      const nowIso = new Date().toISOString();
      subject.checklist = removeChecklistItem(subject.checklist, itemId, nowIso);
      subject.updatedAt = nowIso;
      state.tombstones.checklistItems = recordTombstone(
        state.tombstones.checklistItems,
        itemId,
        nowIso,
      );
      markProfileMutated(profile, nowIso);
      persist();
    },
    onIndent: (subjectId, itemId) => {
      const profile = activeProfile();
      const subject = findSubjectById(subjectId);
      if (!subject) {
        return false;
      }
      const nowIso = new Date().toISOString();
      const next = indentChecklistItem(subject.checklist, itemId, nowIso);
      if (!next) {
        return false;
      }
      subject.checklist = next;
      subject.updatedAt = nowIso;
      markProfileMutated(profile, nowIso);
      persist();
      return true;
    },
    onOutdent: (subjectId, itemId) => {
      const profile = activeProfile();
      const subject = findSubjectById(subjectId);
      if (!subject) {
        return false;
      }
      const nowIso = new Date().toISOString();
      const next = outdentChecklistItem(subject.checklist, itemId, nowIso);
      if (!next) {
        return false;
      }
      subject.checklist = next;
      subject.updatedAt = nowIso;
      markProfileMutated(profile, nowIso);
      persist();
      return true;
    },
  };

  function persist(): void {
    saveState(state);
  }

  function applyTheme(): void {
    const resolved = resolveTheme(state.theme, systemPrefersDark());
    const isDark = resolved === 'dark';
    applyThemeToDocument(root, resolved);

    el.iconThemeMoon.classList.toggle('hidden', isDark);
    el.iconThemeSun.classList.toggle('hidden', !isDark);
    el.themeToggleLabel.textContent = isDark ? 'Claro' : 'Escuro';
    const actionText = isDark ? 'Ativar tema claro' : 'Ativar tema escuro';
    el.btnThemeToggle.setAttribute('aria-label', actionText);
    el.btnThemeToggle.setAttribute('title', actionText);
    el.btnThemeToggle.setAttribute('aria-pressed', isDark ? 'true' : 'false');
  }

  function toggleTheme(): void {
    const current = resolveTheme(state.theme, systemPrefersDark());
    state.theme = current === 'dark' ? 'light' : 'dark';
    state.themeUpdatedAt = new Date().toISOString();
    persist();
    applyTheme();
  }

  function setProfileMenuOpen(open: boolean): void {
    isProfileMenuOpen = open;
    el.profileSwitcherMenu.classList.toggle('hidden', !open);
    el.btnProfileSwitcher.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  function renderProfileSwitcher(): void {
    const current = activeProfile();
    el.profileSwitcherName.textContent = current.name;
    el.profileSwitcherName.title = current.name;
    el.profileSwitcherList.textContent = '';

    for (const profile of state.profiles) {
      const isActive = profile.id === current.id;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `profile-switcher-item${isActive ? ' active' : ''}`;
      btn.setAttribute('role', 'menuitemradio');
      btn.setAttribute('aria-checked', isActive ? 'true' : 'false');
      btn.setAttribute('data-profile-option', profile.id);

      const labelWrap = document.createElement('span');
      labelWrap.className = 'profile-switcher-item-info';

      const nameEl = document.createElement('span');
      nameEl.className = 'profile-switcher-item-name';
      nameEl.textContent = profile.name;

      const metaEl = document.createElement('span');
      metaEl.className = 'profile-switcher-item-meta';
      const subCount = profile.subjects.length;
      metaEl.textContent = `${profile.weeklyHours}h • ${subCount === 1 ? '1 matéria' : `${subCount} matérias`}`;

      labelWrap.appendChild(nameEl);
      labelWrap.appendChild(metaEl);
      btn.appendChild(labelWrap);

      if (isActive) {
        const checkWrap = document.createElement('span');
        checkWrap.className = 'profile-switcher-check';
        checkWrap.setAttribute('aria-hidden', 'true');
        checkWrap.appendChild(createCheckIcon());
        btn.appendChild(checkWrap);
      }

      btn.addEventListener('click', () => {
        setProfileMenuOpen(false);
        handleSwitchProfile(profile.id);
      });
      el.profileSwitcherList.appendChild(btn);
    }
  }

  function handleSwitchProfile(profileId: string): void {
    if (profileId === state.activeProfileId) {
      return;
    }
    state = switchActiveProfile(state, profileId);
    openColorPickerSubjectId = null;
    openDashboardChecklists.clear();
    editingDashboardChecklistItem = null;
    selectedAddColor = pickNextColor(activeProfile().subjects);
    wasCycleCompleted = isCycleFullyCompleted();
    pendingCycleCompleteModal = false;
    persist();
    render();
  }

  function renderHeader(): void {
    renderProfileSwitcher();
    const profile = activeProfile();
    const isDashboard = state.step === 'dashboard';
    const isEvolution = state.step === 'evolution';
    const isWorkspaceView = isDashboard || isEvolution;

    el.stepper.classList.toggle('hidden', isWorkspaceView);
    el.headerActions.classList.toggle('hidden', !isWorkspaceView);
    el.btnHeaderEdit.classList.toggle('hidden', !isWorkspaceView);

    el.btnNavDashboard.classList.toggle('active', isDashboard);
    el.btnNavEvolution.classList.toggle('active', isEvolution);
    if (isDashboard) {
      el.btnNavDashboard.setAttribute('aria-current', 'page');
      el.btnNavEvolution.removeAttribute('aria-current');
    } else if (isEvolution) {
      el.btnNavEvolution.setAttribute('aria-current', 'page');
      el.btnNavDashboard.removeAttribute('aria-current');
    } else {
      el.btnNavDashboard.removeAttribute('aria-current');
      el.btnNavEvolution.removeAttribute('aria-current');
    }

    for (const btn of el.stepNavButtons) {
      const target = btn.getAttribute('data-step-nav');
      btn.classList.remove('active', 'done');
      btn.disabled = target === 'dashboard' && profile.subjects.length === 0;

      if (target === state.step || (state.step === 'import-syllabus' && target === 'hours')) {
        btn.classList.add('active');
      } else if (
        (target === 'hours' && (state.step === 'subjects' || state.step === 'dashboard')) ||
        (target === 'subjects' && state.step === 'dashboard')
      ) {
        btn.classList.add('done');
      }
    }
  }

  function computeCycleCompletionSummary(): CycleCompleteSummary {
    const profile = activeProfile();
    const calc = calculateCycle(
      profile.weeklyHours,
      profile.subjects,
      state.pomodoroConfig.focusMin,
      profile.cycleConfig,
    );
    let totalStudiedSeconds = 0;
    for (const item of calc.items) {
      totalStudiedSeconds += item.studiedSeconds;
    }
    const streak = getStudyStreakSummary(state.studySessions, toLocalDateKey(), state.restDays);
    return {
      totalStudiedSeconds,
      completedSubjectsCount: calc.completedSubjectsCount,
      totalSubjectsCount: calc.items.length,
      streakDays: streak.currentDays,
    };
  }

  function isCycleFullyCompleted(): boolean {
    const profile = activeProfile();
    if (profile.subjects.length === 0) {
      return false;
    }
    const calc = calculateCycle(
      profile.weeklyHours,
      profile.subjects,
      state.pomodoroConfig.focusMin,
      profile.cycleConfig,
    );
    return calc.items.length > 0 && calc.completedSubjectsCount === calc.items.length;
  }

  let wasCycleCompleted = isCycleFullyCompleted();
  let pendingCycleCompleteModal = false;

  const pomodoroModal = createPomodoroModalController({
    elements: el,
    getState: () => state,
    persist,
    alarmService: options.alarmService,
    notificationService: options.notificationService,
    onSubjectProgressChanged: () => {
      if (state.step === 'dashboard') {
        renderDashboard();
      }
      checkCycleCompletionTransition();
    },
    onConfigChanged: () => {
      if (state.step === 'dashboard') {
        renderDashboard();
      }
    },
    checklistCallbacks,
    onSubjectChecklistChanged: () => {
      if (state.step === 'dashboard') {
        renderDashboard();
      }
    },
    onRecordStudySession: (params) => {
      const id = recordStudySession(params);
      if (state.step === 'dashboard') {
        renderDashboard();
      } else if (state.step === 'evolution') {
        renderEvolution();
      }
      checkCycleCompletionTransition();
      return id;
    },
    onAppendStudySession: (sessionId, additionalSeconds) => {
      appendStudySession(sessionId, additionalSeconds);
      if (state.step === 'dashboard') {
        renderDashboard();
      } else if (state.step === 'evolution') {
        renderEvolution();
      }
      checkCycleCompletionTransition();
    },
    onClosed: () => {
      openCycleCompleteModalIfReady();
    },
  });

  const cycleConfigModal = createCycleConfigModalController({
    elements: el,
    getConfig: () => activeProfile().cycleConfig,
    onApply: (config) => {
      const profile = activeProfile();
      profile.cycleConfig = config;
      markProfileMutated(profile);
      persist();
      render();
      checkCycleCompletionTransition();
    },
    onResetDefaults: () => {
      const profile = activeProfile();
      profile.cycleConfig = getDefaultCycleConfig();
      markProfileMutated(profile);
      persist();
      render();
      checkCycleCompletionTransition();
    },
  });

  function getCurrentRestHistoryAnchor(todayDateKey: string): string {
    const visibleMonthStartKey = `${evolutionViewState.year}-${pad2(evolutionViewState.month)}-01`;
    return getRestDaysHistoryAnchorDateKey(
      state.studySessions,
      state.restDays,
      todayDateKey,
      state.step === 'evolution' ? visibleMonthStartKey : undefined,
    );
  }

  const restWeekdayModal = createRestWeekdayModalController({
    elements: el,
    getState: () => state,
    onConfirm: (weekday, scope) => {
      const todayDateKey = toLocalDateKey();
      const anchorDateKey = getCurrentRestHistoryAnchor(todayDateKey);
      state.restDays = toggleRestWeekdayWithScope(
        state.restDays,
        weekday,
        scope,
        todayDateKey,
        anchorDateKey,
      );
      state.restDaysUpdatedAt = new Date().toISOString();
      persist();
      if (state.step === 'hours') {
        syncHoursRestWeekdays(el, state.restDays.weekdays);
      } else if (state.step === 'evolution') {
        renderEvolution();
      }
    },
  });

  function resetCurrentWeek(): void {
    const nextProfile = resetProfileWeek(activeProfile());
    replaceActiveProfile(nextProfile);
    wasCycleCompleted = false;
    pendingCycleCompleteModal = false;
    persist();
    renderDashboard();
  }

  const resetWeekModal = createConfirmModalController({
    elements: {
      appShell: el.appShell,
      modal: el.resetWeekModal,
      btnClose: el.btnCloseResetWeek,
      btnCancel: el.btnCancelReset,
      btnConfirm: el.btnConfirmReset,
    },
    onConfirm: resetCurrentWeek,
  });

  const cycleCompleteModal = createCycleCompleteModalController({
    elements: el,
    onResetWeek: resetCurrentWeek,
    onReplanWeek: () => setStep('subjects'),
  });

  const profileModal = createProfileModalController({
    elements: el,
    getState: () => state,
    onCreateProfile: (rawName) => {
      const result = createProfile(state, rawName);
      if (!result.ok) {
        return { ok: false, message: result.message };
      }
      state = result.state;
      openColorPickerSubjectId = null;
      openDashboardChecklists.clear();
      editingDashboardChecklistItem = null;
      selectedAddColor = pickNextColor(activeProfile().subjects);
      wasCycleCompleted = false;
      pendingCycleCompleteModal = false;
      persist();
      render();
      return { ok: true, message: `Perfil "${result.profile.name}" criado e ativado.` };
    },
    onRenameProfile: (profileId, rawName) => {
      const result = renameProfile(state, profileId, rawName);
      if (!result.ok) {
        return { ok: false, message: result.message };
      }
      state = result.state;
      persist();
      render();
      return { ok: true, message: `Perfil renomeado para "${result.profile.name}".` };
    },
    onDeleteProfile: (profileId) => {
      const targetName = state.profiles.find((p) => p.id === profileId)?.name ?? 'selecionado';
      const result = deleteProfile(state, profileId);
      if (!result.ok) {
        return { ok: false, message: result.message };
      }
      state = result.state;
      openColorPickerSubjectId = null;
      openDashboardChecklists.clear();
      editingDashboardChecklistItem = null;
      selectedAddColor = pickNextColor(activeProfile().subjects);
      wasCycleCompleted = isCycleFullyCompleted();
      pendingCycleCompleteModal = false;
      persist();
      render();
      return {
        ok: true,
        message: `Perfil "${targetName}" excluído. As sessões registradas foram mantidas na Evolução.`,
      };
    },
    onSwitchProfile: (profileId) => {
      handleSwitchProfile(profileId);
    },
  });

  const backupModal = createBackupModalController({
    elements: el,
    getState: () => state,
    backupIoService,
    onApplyMergedState: (mergedState) => {
      state = mergedState;
      openColorPickerSubjectId = null;
      openDashboardChecklists.clear();
      editingDashboardChecklistItem = null;
      selectedAddColor = pickNextColor(activeProfile().subjects);
      wasCycleCompleted = isCycleFullyCompleted();
      pendingCycleCompleteModal = false;
      persist();
      applyTheme();
      render();
    },
  });

  function openCycleCompleteModalIfReady(): void {
    if (!pendingCycleCompleteModal || state.step !== 'dashboard' || !isCycleFullyCompleted()) {
      return;
    }
    if (
      pomodoroModal.isOpen() ||
      cycleConfigModal.isOpen() ||
      restWeekdayModal.isOpen() ||
      resetWeekModal.isOpen() ||
      wipeDataModal.isOpen() ||
      cycleCompleteModal.isOpen() ||
      profileModal.isOpen() ||
      backupModal.isOpen()
    ) {
      return;
    }
    pendingCycleCompleteModal = false;
    cycleCompleteModal.open(computeCycleCompletionSummary());
  }

  function checkCycleCompletionTransition(): void {
    const nowCompleted = isCycleFullyCompleted();
    if (nowCompleted && !wasCycleCompleted) {
      wasCycleCompleted = true;
      pendingCycleCompleteModal = true;
      openCycleCompleteModalIfReady();
    } else if (!nowCompleted) {
      wasCycleCompleted = false;
      pendingCycleCompleteModal = false;
    }
  }

  function openResetWeekModalWithGuard(triggerEl?: Element | null): void {
    if (cycleCompleteModal.isOpen()) {
      cycleCompleteModal.close();
    }
    resetWeekModal.open(triggerEl);
  }

  const wipeDataModal = createConfirmModalController({
    elements: {
      appShell: el.appShell,
      modal: el.wipeDataModal,
      btnClose: el.btnCloseWipeData,
      btnCancel: el.btnCancelWipeData,
      btnConfirm: el.btnConfirmWipeData,
    },
    onConfirm: () => {
      state = getDefaultState();
      selectedAddDifficulty = 'medium';
      selectedAddWeight = DEFAULT_WEIGHT;
      selectedAddColor = pickNextColor(activeProfile().subjects);
      openColorPickerSubjectId = null;
      openDashboardChecklists.clear();
      editingDashboardChecklistItem = null;
      wasCycleCompleted = false;
      pendingCycleCompleteModal = false;

      const today = new Date();
      const todayKey = toLocalDateKey(today);
      evolutionViewState.year = today.getFullYear();
      evolutionViewState.month = today.getMonth() + 1;
      evolutionViewState.detailMode = 'day';
      evolutionViewState.selectedDateKey = todayKey;
      evolutionViewState.selectedWeekStartKey = getWeekStartKey(todayKey);
      evolutionViewState.scope = 'week';
      evolutionViewState.profileFilter = ALL_PROFILES_FILTER;
      evolutionViewState.dayChartMode = 'pie';
      evolutionViewState.periodChartMode = 'pie';

      clearState();
      applyTheme();
      renderEvolution();
      render();
    },
  });

  function toggleSubjectColorPicker(subjectId: string): void {
    openColorPickerSubjectId = openColorPickerSubjectId === subjectId ? null : subjectId;
    if (state.step === 'subjects') {
      renderSubjects();
    } else if (state.step === 'dashboard') {
      renderDashboard();
    }
  }

  function updateSubjectColor(subjectId: string, color: string): void {
    const profile = activeProfile();
    const subject = findSubjectById(subjectId);
    if (!subject) {
      return;
    }
    const nowIso = new Date().toISOString();
    const nextColor = normalizeHexColor(color, subject.color);
    subject.color = nextColor;
    subject.updatedAt = nowIso;
    for (const session of state.studySessions) {
      if (session.subjectId === subjectId) {
        session.subjectColor = nextColor;
        session.updatedAt = nowIso;
      }
    }
    markProfileMutated(profile, nowIso);
    openColorPickerSubjectId = null;
    persist();
    if (state.step === 'subjects') {
      renderSubjects();
    } else if (state.step === 'dashboard') {
      renderDashboard();
    } else if (state.step === 'evolution') {
      renderEvolution();
    }
  }

  function moveSubject(subjectId: string, direction: ReorderDirection): void {
    const profile = activeProfile();
    const result = moveSubjectByDirection(profile.subjects, subjectId, direction);
    if (!result.moved) {
      return;
    }
    const nowIso = new Date().toISOString();
    const movedSubject = result.items[result.toIndex];
    profile.subjects = result.items;
    profile.subjectOrderUpdatedAt = nowIso;
    markProfileMutated(profile, nowIso);
    persist();

    const focusTarget: ReorderFocusTarget = { subjectId };
    renderSubjects(focusTarget);

    if (movedSubject) {
      announceReorder(
        el.reorderStatus,
        `${movedSubject.name} movida para a posição ${result.toIndex + 1} de ${profile.subjects.length}.`,
      );
    }
  }

  function reorderSubjectByIndex(fromIndex: number, toIndex: number): void {
    const profile = activeProfile();
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= profile.subjects.length ||
      toIndex >= profile.subjects.length
    ) {
      return;
    }
    const nowIso = new Date().toISOString();
    profile.subjects = reorderSubjects(profile.subjects, fromIndex, toIndex);
    profile.subjectOrderUpdatedAt = nowIso;
    markProfileMutated(profile, nowIso);
    const movedSubject = profile.subjects[toIndex];
    persist();
    renderSubjects();

    if (movedSubject) {
      announceReorder(
        el.reorderStatus,
        `${movedSubject.name} movida para a posição ${toIndex + 1} de ${profile.subjects.length}.`,
      );
    }
  }

  function renderSubjects(reorderFocus?: ReorderFocusTarget): void {
    renderSubjectsStep(el, state, {
      selectedAddColor,
      openColorPickerSubjectId,
      onSelectAddColor: (color) => {
        selectedAddColor = normalizeHexColor(color, selectedAddColor);
        renderSubjects();
      },
      onUpdateDifficulty: updateSubjectDifficulty,
      onUpdateWeight: updateSubjectWeight,
      onToggleColorPicker: toggleSubjectColorPicker,
      onUpdateColor: updateSubjectColor,
      onMoveSubject: moveSubject,
      onRemoveSubject: removeSubject,
    });
    restoreReorderFocus(el.setupSubjectsList, reorderFocus ?? null);
  }

  function renderDashboard(focusTarget?: ChecklistFocusTarget): void {
    renderDashboardStep(
      el,
      state,
      {
        onStudySubject: (subjectId) => pomodoroModal.open(subjectId),
        openChecklists: openDashboardChecklists,
        editingItem: editingDashboardChecklistItem,
        onToggleChecklistOpen: (subjectId, open) => {
          if (open) {
            openDashboardChecklists.add(subjectId);
          } else {
            openDashboardChecklists.delete(subjectId);
          }
        },
        onStartChecklistEdit: (subjectId, itemId) => {
          openDashboardChecklists.add(subjectId);
          editingDashboardChecklistItem = { subjectId, itemId };
          renderDashboard({ kind: 'edit-input', subjectId, itemId, idPrefix: 'card' });
        },
        onCancelChecklistEdit: (subjectId, itemId) => {
          editingDashboardChecklistItem = null;
          renderDashboard({ kind: 'edit-button', subjectId, itemId, idPrefix: 'card' });
        },
        checklistCallbacks: {
          onAdd: (subjectId, text) => {
            const added = checklistCallbacks.onAdd(subjectId, text);
            if (!added) {
              return false;
            }
            openDashboardChecklists.add(subjectId);
            renderDashboard({ kind: 'add-input', subjectId, idPrefix: 'card' });
            return true;
          },
          onToggle: (subjectId, itemId) => {
            checklistCallbacks.onToggle(subjectId, itemId);
            renderDashboard({ kind: 'checkbox', subjectId, itemId, idPrefix: 'card' });
          },
          onEdit: (subjectId, itemId, text) => {
            const saved = checklistCallbacks.onEdit(subjectId, itemId, text);
            if (!saved) {
              return false;
            }
            editingDashboardChecklistItem = null;
            renderDashboard({ kind: 'edit-button', subjectId, itemId, idPrefix: 'card' });
            return true;
          },
          onRemove: (subjectId, itemId) => {
            const currentItems = findSubjectById(subjectId)?.checklist ?? [];
            const nextFocus = getNextFocusAfterRemoval(currentItems, itemId, subjectId, 'card');
            if (
              editingDashboardChecklistItem?.subjectId === subjectId &&
              editingDashboardChecklistItem.itemId === itemId
            ) {
              editingDashboardChecklistItem = null;
            }
            checklistCallbacks.onRemove(subjectId, itemId);
            renderDashboard(nextFocus);
          },
          onIndent: (subjectId, itemId) => {
            const indented = checklistCallbacks.onIndent?.(subjectId, itemId) ?? false;
            if (!indented) {
              return false;
            }
            renderDashboard(
              editingDashboardChecklistItem?.subjectId === subjectId &&
                editingDashboardChecklistItem.itemId === itemId
                ? { kind: 'edit-input', subjectId, itemId, idPrefix: 'card' }
                : { kind: 'indent-button', subjectId, itemId, idPrefix: 'card' },
            );
            return true;
          },
          onOutdent: (subjectId, itemId) => {
            const outdented = checklistCallbacks.onOutdent?.(subjectId, itemId) ?? false;
            if (!outdented) {
              return false;
            }
            renderDashboard(
              editingDashboardChecklistItem?.subjectId === subjectId &&
                editingDashboardChecklistItem.itemId === itemId
                ? { kind: 'edit-input', subjectId, itemId, idPrefix: 'card' }
                : { kind: 'outdent-button', subjectId, itemId, idPrefix: 'card' },
            );
            return true;
          },
        },
      },
      toLocalDateKey(),
    );
    restoreChecklistFocus(el.dashboardSubjectsList, focusTarget);
  }

  function renderEvolution(): void {
    renderEvolutionStep(
      el,
      state,
      evolutionViewState,
      {
        onSelectDay: (dateKey) => {
          evolutionViewState.detailMode = 'day';
          evolutionViewState.selectedDateKey = dateKey;
          evolutionViewState.selectedWeekStartKey = getWeekStartKey(dateKey);
          evolutionViewState.scope = 'week';
          const parsed = parseDateKey(dateKey);
          if (
            parsed &&
            (parsed.year !== evolutionViewState.year || parsed.month !== evolutionViewState.month)
          ) {
            evolutionViewState.year = parsed.year;
            evolutionViewState.month = parsed.month;
          }
          renderEvolution();
        },
        onSelectWeek: (weekStartKey) => {
          evolutionViewState.detailMode = 'week';
          evolutionViewState.selectedWeekStartKey = weekStartKey;
          evolutionViewState.scope = 'month';
          renderEvolution();
        },
      },
      toLocalDateKey(),
    );
  }

  function render(): void {
    renderHeader();
    for (const key of Object.keys(el.sections) as StepName[]) {
      el.sections[key].classList.toggle('hidden', state.step !== key);
    }

    if (state.step === 'hours') {
      renderHoursStep(el, activeProfile().weeklyHours, state.restDays.weekdays);
    } else if (state.step === 'import-syllabus') {
      renderImportSyllabusStep(el, importSyllabusViewState, activeProfile());
    } else if (state.step === 'subjects') {
      renderSubjects();
    } else if (state.step === 'evolution') {
      renderEvolution();
    } else {
      renderDashboard();
    }
  }

  function setStep(stepName: StepName): void {
    const profile = activeProfile();
    let resolvedStep: StepName = stepName;
    if (resolvedStep === 'dashboard' && profile.subjects.length === 0) {
      resolvedStep = 'subjects';
    } else if (
      resolvedStep === 'evolution' &&
      profile.subjects.length === 0 &&
      state.studySessions.length === 0
    ) {
      resolvedStep = 'subjects';
    }
    state.step = resolvedStep;
    openColorPickerSubjectId = null;
    if (resolvedStep === 'evolution') {
      const todayKey = toLocalDateKey();
      const parsed = parseDateKey(todayKey);
      if (parsed && evolutionViewState.selectedDateKey === '') {
        evolutionViewState.year = parsed.year;
        evolutionViewState.month = parsed.month;
        evolutionViewState.selectedDateKey = todayKey;
      }
    }
    persist();
    render();
    if (resolvedStep === 'dashboard') {
      openCycleCompleteModalIfReady();
    }
  }

  function addSubject(
    name: string,
    difficulty: DifficultyKey,
    weight: number,
    color: string,
  ): void {
    const profile = activeProfile();
    const trimmed = name.trim();
    if (!trimmed) {
      showSubjectError(el, 'Digite o nome da matéria antes de adicionar.');
      el.subjectNameInput.focus();
      return;
    }

    if (profile.subjects.length >= MAX_STORED_SUBJECTS) {
      showSubjectError(
        el,
        `Você atingiu o limite máximo de ${MAX_STORED_SUBJECTS} matérias no ciclo.`,
      );
      el.subjectNameInput.focus();
      return;
    }

    const normalizedName = trimmed.slice(0, 80);
    const duplicate = profile.subjects.some(
      (subject) => subject.name.toLowerCase() === normalizedName.toLowerCase(),
    );
    if (duplicate) {
      showSubjectError(el, 'Essa matéria já está na sua lista.');
      el.subjectNameInput.focus();
      return;
    }

    const nowIso = new Date().toISOString();
    showSubjectError(el, '');
    profile.subjects.push({
      id: createSubjectId(),
      name: normalizedName,
      difficulty: isDifficultyKey(difficulty) ? difficulty : 'medium',
      weight: sanitizeWeight(weight),
      studiedSeconds: 0,
      completedPomodoros: 0,
      color: normalizeHexColor(color, pickNextColor(profile.subjects)),
      checklist: [],
      updatedAt: nowIso,
      legacyStudiedSeconds: 0,
      legacyCompletedPomodoros: 0,
    });
    markProfileMutated(profile, nowIso);
    selectedAddColor = pickNextColor(profile.subjects);
    persist();
    el.subjectNameInput.value = '';
    el.subjectNameInput.focus();
    renderSubjects();
    renderHeader();
    checkCycleCompletionTransition();
  }

  function updateSubjectDifficulty(subjectId: string, difficulty: DifficultyKey): void {
    const profile = activeProfile();
    const subject = profile.subjects.find((item) => item.id === subjectId);
    if (!subject) {
      return;
    }
    const nowIso = new Date().toISOString();
    subject.difficulty = difficulty;
    subject.updatedAt = nowIso;
    markProfileMutated(profile, nowIso);
    persist();
    renderSubjects();
    checkCycleCompletionTransition();
  }

  function updateSubjectWeight(subjectId: string, weight: number): void {
    const profile = activeProfile();
    const subject = profile.subjects.find((item) => item.id === subjectId);
    if (!subject) {
      return;
    }
    const nowIso = new Date().toISOString();
    subject.weight = sanitizeWeight(weight);
    subject.updatedAt = nowIso;
    markProfileMutated(profile, nowIso);
    persist();
    renderSubjects();
    checkCycleCompletionTransition();
  }

  function removeSubject(subjectId: string): void {
    const profile = activeProfile();
    const nowIso = new Date().toISOString();
    profile.subjects = profile.subjects.filter((subject) => subject.id !== subjectId);
    state.tombstones.subjects = recordTombstone(state.tombstones.subjects, subjectId, nowIso);
    markProfileMutated(profile, nowIso);
    openDashboardChecklists.delete(subjectId);
    if (editingDashboardChecklistItem?.subjectId === subjectId) {
      editingDashboardChecklistItem = null;
    }
    if (openColorPickerSubjectId === subjectId) {
      openColorPickerSubjectId = null;
    }
    selectedAddColor = pickNextColor(profile.subjects);
    persist();
    renderSubjects();
    renderHeader();
    checkCycleCompletionTransition();
  }

  // Bind global header events
  el.btnProfileSwitcher.addEventListener(
    'click',
    (event) => {
      event.stopPropagation();
      setProfileMenuOpen(!isProfileMenuOpen);
    },
    { signal },
  );

  el.btnManageProfiles.addEventListener(
    'click',
    () => {
      setProfileMenuOpen(false);
      profileModal.open(el.btnProfileSwitcher);
    },
    { signal },
  );

  el.btnOpenBackup.addEventListener(
    'click',
    () => {
      setProfileMenuOpen(false);
      backupModal.open(el.btnOpenBackup);
    },
    { signal },
  );

  document.addEventListener(
    'click',
    (event) => {
      if (!isProfileMenuOpen) {
        return;
      }
      const target = event.target;
      if (target instanceof Node && !el.profileSwitcher.contains(target)) {
        setProfileMenuOpen(false);
      }
    },
    { signal },
  );

  for (const btn of el.stepNavButtons) {
    btn.addEventListener(
      'click',
      () => {
        const target = btn.getAttribute('data-step-nav');
        if (
          target === 'hours' ||
          target === 'subjects' ||
          (target === 'dashboard' && activeProfile().subjects.length > 0)
        ) {
          setStep(target);
        }
      },
      { signal },
    );
  }

  el.btnNavDashboard.addEventListener('click', () => setStep('dashboard'), { signal });
  el.btnNavEvolution.addEventListener('click', () => setStep('evolution'), { signal });
  el.btnHeaderEdit.addEventListener('click', () => setStep('subjects'), { signal });
  el.btnThemeToggle.addEventListener('click', toggleTheme, { signal });

  function handleToggleRestWeekday(weekday: WeekdayIndex): void {
    const todayDateKey = toLocalDateKey();
    const anchorDateKey = getCurrentRestHistoryAnchor(todayDateKey);
    const triggerContainer = state.step === 'hours' ? '#hours-rest-weekdays' : '#evo-rest-weekdays';
    const triggerEl = root.querySelector(`${triggerContainer} [data-rest-weekday="${weekday}"]`);
    restWeekdayModal.open({
      weekday,
      triggerEl: triggerEl ?? document.activeElement,
      todayDateKey,
      anchorDateKey,
    });
  }

  bindHoursStepEvents(
    el,
    signal,
    {
      onSubmitHours: (weeklyHours) => {
        const profile = activeProfile();
        profile.weeklyHours = weeklyHours;
        markProfileMutated(profile);
        checkCycleCompletionTransition();
        setStep('subjects');
      },
      onToggleRestWeekday: handleToggleRestWeekday,
      onOpenImportSyllabus: (weeklyHours) => {
        importSyllabusViewState.weeklyHours = weeklyHours;
        el.syllabusImportError.textContent = '';
        el.syllabusImportError.classList.add('hidden');
        el.syllabusConfirmError.textContent = '';
        el.syllabusConfirmError.classList.add('hidden');
        setStep('import-syllabus');
      },
    },
    () => state.restDays.weekdays,
  );

  bindImportSyllabusStepEvents(el, signal, importSyllabusViewState, {
    getActiveProfile: () => activeProfile(),
    onBackToHours: () => setStep('hours'),
    onConfirmImport: (draft, weeklyHours) => {
      const result = applySyllabusImport(state, draft, weeklyHours);
      if (!result.ok) {
        return result.message;
      }
      state = result.state;
      openColorPickerSubjectId = null;
      openDashboardChecklists.clear();
      editingDashboardChecklistItem = null;
      selectedAddColor = pickNextColor(activeProfile().subjects);
      wasCycleCompleted = false;
      pendingCycleCompleteModal = false;
      importSyllabusViewState.rawJson = '';
      importSyllabusViewState.draft = null;
      importSyllabusViewState.warnings = [];
      importSyllabusViewState.expandedSubjectIds.clear();
      persist();
      render();
      return null;
    },
  });

  bindSubjectsStepEvents(
    el,
    signal,
    () => ({
      difficulty: selectedAddDifficulty,
      weight: selectedAddWeight,
      color: selectedAddColor,
    }),
    (next) => {
      if (next.difficulty !== undefined) {
        selectedAddDifficulty = next.difficulty;
      }
      if (next.weight !== undefined) {
        selectedAddWeight = next.weight;
      }
    },
    {
      onChangeHours: () => setStep('hours'),
      onOpenCycleConfig: () => cycleConfigModal.open(el.btnOpenCycleConfig),
      onAddSubject: addSubject,
      onReorderSubject: reorderSubjectByIndex,
      onCancelReorder: () => {
        announceReorder(el.reorderStatus, 'Reordenação cancelada.');
      },
      onBackToHours: () => setStep('hours'),
      onGoDashboard: () => {
        if (activeProfile().subjects.length === 0) {
          showSubjectError(el, 'Adicione pelo menos uma matéria para ver seu ciclo.');
          return;
        }
        setStep('dashboard');
      },
    },
  );

  bindDashboardStepEvents(el, signal, {
    onEditHours: () => setStep('hours'),
    onEditCycle: () => setStep('subjects'),
    onOpenCycleConfig: () => cycleConfigModal.open(el.btnDashboardCycleConfig),
    onRequestResetWeek: () => openResetWeekModalWithGuard(el.btnResetWeek),
    onStudySubject: (subjectId) => pomodoroModal.open(subjectId),
  });

  bindEvolutionStepEvents(el, signal, {
    onPrevMonth: () => {
      const next = shiftYearMonth(evolutionViewState.year, evolutionViewState.month, -1);
      if (next.year < MIN_VALID_YEAR || next.year > MAX_VALID_YEAR) {
        return;
      }
      evolutionViewState.year = next.year;
      evolutionViewState.month = next.month;
      renderEvolution();
    },
    onNextMonth: () => {
      const next = shiftYearMonth(evolutionViewState.year, evolutionViewState.month, 1);
      if (next.year < MIN_VALID_YEAR || next.year > MAX_VALID_YEAR) {
        return;
      }
      evolutionViewState.year = next.year;
      evolutionViewState.month = next.month;
      renderEvolution();
    },
    onGoToday: () => {
      const todayKey = toLocalDateKey();
      const parsed = parseDateKey(todayKey);
      if (parsed) {
        evolutionViewState.year = parsed.year;
        evolutionViewState.month = parsed.month;
      }
      evolutionViewState.detailMode = 'day';
      evolutionViewState.selectedDateKey = todayKey;
      evolutionViewState.selectedWeekStartKey = getWeekStartKey(todayKey);
      evolutionViewState.scope = 'week';
      renderEvolution();
    },
    onToggleRestWeekday: handleToggleRestWeekday,
    onPinSelectedRestDay: () => {
      state.restDays = pinRestDate(state.restDays, evolutionViewState.selectedDateKey);
      state.restDaysUpdatedAt = new Date().toISOString();
      persist();
      renderEvolution();
    },
    onToggleSelectedRestDay: () => {
      state.restDays = toggleRestDate(state.restDays, evolutionViewState.selectedDateKey);
      state.restDaysUpdatedAt = new Date().toISOString();
      persist();
      renderEvolution();
    },
    onPrevDetail: () => {
      if (evolutionViewState.detailMode === 'week') {
        const nextWeekStart = addDaysToDateKey(evolutionViewState.selectedWeekStartKey, -7);
        const parsed = parseDateKey(addDaysToDateKey(nextWeekStart, 3));
        if (nextWeekStart === evolutionViewState.selectedWeekStartKey || !parsed) {
          return;
        }
        evolutionViewState.selectedWeekStartKey = nextWeekStart;
        evolutionViewState.year = parsed.year;
        evolutionViewState.month = parsed.month;
        renderEvolution();
        return;
      }
      const nextDateKey = addDaysToDateKey(evolutionViewState.selectedDateKey, -1);
      const parsed = parseDateKey(nextDateKey);
      if (nextDateKey === evolutionViewState.selectedDateKey || !parsed) {
        return;
      }
      evolutionViewState.selectedDateKey = nextDateKey;
      evolutionViewState.selectedWeekStartKey = getWeekStartKey(nextDateKey);
      evolutionViewState.year = parsed.year;
      evolutionViewState.month = parsed.month;
      renderEvolution();
    },
    onNextDetail: () => {
      if (evolutionViewState.detailMode === 'week') {
        const nextWeekStart = addDaysToDateKey(evolutionViewState.selectedWeekStartKey, 7);
        const parsed = parseDateKey(addDaysToDateKey(nextWeekStart, 3));
        if (nextWeekStart === evolutionViewState.selectedWeekStartKey || !parsed) {
          return;
        }
        evolutionViewState.selectedWeekStartKey = nextWeekStart;
        evolutionViewState.year = parsed.year;
        evolutionViewState.month = parsed.month;
        renderEvolution();
        return;
      }
      const nextDateKey = addDaysToDateKey(evolutionViewState.selectedDateKey, 1);
      const parsed = parseDateKey(nextDateKey);
      if (nextDateKey === evolutionViewState.selectedDateKey || !parsed) {
        return;
      }
      evolutionViewState.selectedDateKey = nextDateKey;
      evolutionViewState.selectedWeekStartKey = getWeekStartKey(nextDateKey);
      evolutionViewState.year = parsed.year;
      evolutionViewState.month = parsed.month;
      renderEvolution();
    },
    onChangeScope: (scope) => {
      evolutionViewState.scope = scope;
      renderEvolution();
    },
    onChangeProfileFilter: (profileFilter) => {
      evolutionViewState.profileFilter = profileFilter;
      renderEvolution();
    },
    onChangeDayChartMode: (mode) => {
      evolutionViewState.dayChartMode = mode;
      renderEvolution();
    },
    onChangePeriodChartMode: (mode) => {
      evolutionViewState.periodChartMode = mode;
      renderEvolution();
    },
    onBackToDashboard: () => setStep('dashboard'),
    onRequestWipeAllData: () => wipeDataModal.open(el.btnWipeAllData),
  });

  document.addEventListener(
    'keydown',
    (event) => {
      if (event.defaultPrevented || event.key !== 'Escape') {
        return;
      }
      if (isProfileMenuOpen) {
        setProfileMenuOpen(false);
        el.btnProfileSwitcher.focus();
        return;
      }
      if (
        openColorPickerSubjectId !== null &&
        !cycleConfigModal.isOpen() &&
        !pomodoroModal.isOpen() &&
        !restWeekdayModal.isOpen() &&
        !resetWeekModal.isOpen() &&
        !wipeDataModal.isOpen() &&
        !cycleCompleteModal.isOpen() &&
        !profileModal.isOpen() &&
        !backupModal.isOpen()
      ) {
        openColorPickerSubjectId = null;
        if (state.step === 'subjects') {
          renderSubjects();
        } else if (state.step === 'dashboard') {
          renderDashboard();
        }
      }
    },
    { signal },
  );

  cycleConfigModal.bindEvents(signal);
  restWeekdayModal.bindEvents(signal);
  resetWeekModal.bindEvents(signal);
  wipeDataModal.bindEvents(signal);
  cycleCompleteModal.bindEvents(signal);
  profileModal.bindEvents(signal);
  backupModal.bindEvents(signal);
  pomodoroModal.bindEvents(signal);

  applyTheme();
  pomodoroModal.init();
  render();

  return {
    destroy: () => {
      abortController.abort();
      cycleConfigModal.destroy();
      restWeekdayModal.destroy();
      resetWeekModal.destroy();
      wipeDataModal.destroy();
      cycleCompleteModal.destroy();
      profileModal.destroy();
      backupModal.destroy();
      pomodoroModal.destroy();
    },
  };
}

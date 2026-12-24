import {
  addChecklistItem,
  removeChecklistItem,
  toggleChecklistItem,
  updateChecklistItemText,
} from '../domain/checklist';
import {
  calculateCycle,
  DEFAULT_WEIGHT,
  getDefaultCycleConfig,
  getNextSuggestedSubject,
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
  MAX_STORED_SESSIONS,
  parseDateKey,
  pinRestDate,
  shiftYearMonth,
  toggleRestDate,
  toggleRestWeekdayWithScope,
  toLocalDateKey,
} from '../domain/history';
import type {
  AppState,
  DifficultyKey,
  PomodoroMode,
  ReorderDirection,
  SessionCompletionStatus,
  StepName,
  WeekdayIndex,
} from '../domain/types';
import type { AlarmService } from '../services/alarm';
import type { NotificationService } from '../services/notifications';
import { clearState, getDefaultState, loadState, saveState } from '../services/storage';
import { applyThemeToDocument, resolveTheme, systemPrefersDark } from '../services/theme';
import { createTrayService, type TrayService } from '../services/tray';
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
import { createPomodoroModalController } from './pomodoro-modal';
import { createRestWeekdayModalController } from './rest-weekday-modal';
import { announceReorder, type ReorderFocusTarget, restoreReorderFocus } from './subject-reorder';
import { bindSubjectsStepEvents, renderSubjectsStep, showSubjectError } from './subjects-step';

export interface CreateAppOptions {
  root?: Document;
  alarmService?: AlarmService;
  notificationService?: NotificationService;
  trayService?: TrayService;
}

export interface AppController {
  destroy(): void;
}

function createSubjectId(): string {
  return `subj-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function createApp(options: CreateAppOptions = {}): AppController {
  const root = options.root ?? document;
  const el = queryAppElements(root);
  const abortController = new AbortController();
  const { signal } = abortController;

  const state: AppState = loadState();
  const trayService = options.trayService ?? createTrayService();
  let unlistenTrayToggle: (() => void) | null = null;
  let isDestroyed = false;
  let selectedAddDifficulty: DifficultyKey = 'medium';
  let selectedAddWeight = DEFAULT_WEIGHT;
  let selectedAddColor = pickNextColor(state.subjects);
  let openColorPickerSubjectId: string | null = null;
  const openDashboardChecklists = new Set<string>();
  let editingDashboardChecklistItem: { subjectId: string; itemId: string } | null = null;
  const initialToday = new Date();
  const initialTodayKey = toLocalDateKey(initialToday);
  const evolutionViewState: EvolutionViewState = {
    year: initialToday.getFullYear(),
    month: initialToday.getMonth() + 1,
    detailMode: 'day',
    selectedDateKey: initialTodayKey,
    selectedWeekStartKey: getWeekStartKey(initialTodayKey),
    scope: 'week',
    dayChartMode: 'pie',
    periodChartMode: 'pie',
  };

  function findSubjectById(subjectId: string) {
    return state.subjects.find((item) => item.id === subjectId) ?? null;
  }

  function recordStudySession(params: {
    subjectId: string;
    durationSeconds: number;
    mode: PomodoroMode;
    status: SessionCompletionStatus;
  }): string | null {
    const subject = findSubjectById(params.subjectId);
    if (!subject) {
      return null;
    }
    const session = createStudySession({
      subjectId: subject.id,
      subjectName: subject.name,
      subjectColor: subject.color,
      durationSeconds: params.durationSeconds,
      mode: params.mode,
      status: params.status,
    });
    if (!session) {
      return null;
    }
    state.studySessions.push(session);
    if (state.studySessions.length > MAX_STORED_SESSIONS) {
      state.studySessions = state.studySessions.slice(
        state.studySessions.length - MAX_STORED_SESSIONS,
      );
    }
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
    session.durationSeconds += extra;
    session.status = 'overtime';
    session.completedAt = new Date().toISOString();
    persist();
  }

  const checklistCallbacks: ChecklistCallbacks = {
    onAdd: (subjectId, rawText) => {
      const subject = findSubjectById(subjectId);
      if (!subject) {
        return false;
      }
      const next = addChecklistItem(subject.checklist, rawText);
      if (!next) {
        return false;
      }
      subject.checklist = next;
      persist();
      return true;
    },
    onToggle: (subjectId, itemId) => {
      const subject = findSubjectById(subjectId);
      if (!subject) {
        return;
      }
      subject.checklist = toggleChecklistItem(subject.checklist, itemId);
      persist();
    },
    onEdit: (subjectId, itemId, rawText) => {
      const subject = findSubjectById(subjectId);
      if (!subject) {
        return false;
      }
      const next = updateChecklistItemText(subject.checklist, itemId, rawText);
      if (!next) {
        return false;
      }
      subject.checklist = next;
      persist();
      return true;
    },
    onRemove: (subjectId, itemId) => {
      const subject = findSubjectById(subjectId);
      if (!subject) {
        return;
      }
      subject.checklist = removeChecklistItem(subject.checklist, itemId);
      persist();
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
    persist();
    applyTheme();
  }

  function renderHeader(): void {
    const isDashboard = state.step === 'dashboard';
    const isEvolution = state.step === 'evolution';
    const isWorkspaceView = isDashboard || isEvolution;

    el.stepper.classList.toggle('hidden', isWorkspaceView);
    el.headerActions.classList.toggle('hidden', !isWorkspaceView);
    el.btnHeaderReset.classList.toggle('hidden', isEvolution);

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
      btn.disabled = target === 'dashboard' && state.subjects.length === 0;

      if (target === state.step) {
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
    const calc = calculateCycle(
      state.weeklyHours,
      state.subjects,
      state.pomodoroConfig.focusMin,
      state.cycleConfig,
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
    if (state.subjects.length === 0) {
      return false;
    }
    const calc = calculateCycle(
      state.weeklyHours,
      state.subjects,
      state.pomodoroConfig.focusMin,
      state.cycleConfig,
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
    trayService,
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
    getConfig: () => state.cycleConfig,
    onApply: (config) => {
      state.cycleConfig = config;
      persist();
      render();
      checkCycleCompletionTransition();
    },
    onResetDefaults: () => {
      state.cycleConfig = getDefaultCycleConfig();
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
      persist();
      if (state.step === 'hours') {
        syncHoursRestWeekdays(el, state.restDays.weekdays);
      } else if (state.step === 'evolution') {
        renderEvolution();
      }
    },
  });

  function resetCurrentWeek(): void {
    for (const subject of state.subjects) {
      subject.studiedSeconds = 0;
      subject.completedPomodoros = 0;
    }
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
      cycleCompleteModal.isOpen()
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
      const defaults = getDefaultState();
      state.step = defaults.step;
      state.weeklyHours = defaults.weeklyHours;
      state.subjects = defaults.subjects;
      state.studySessions = defaults.studySessions;
      state.restDays = defaults.restDays;
      state.theme = defaults.theme;
      state.minimizeToTray = defaults.minimizeToTray;
      state.pomodoroConfig = defaults.pomodoroConfig;
      state.cycleConfig = defaults.cycleConfig;

      selectedAddDifficulty = 'medium';
      selectedAddWeight = DEFAULT_WEIGHT;
      selectedAddColor = pickNextColor(state.subjects);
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
      evolutionViewState.dayChartMode = 'pie';
      evolutionViewState.periodChartMode = 'pie';

      clearState();
      applyTheme();
      syncTrayPreferenceUi();
      if (trayService.isAvailable()) {
        void trayService.setMinimizeToTray(state.minimizeToTray);
      }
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
    const subject = findSubjectById(subjectId);
    if (!subject) {
      return;
    }
    const nextColor = normalizeHexColor(color, subject.color);
    subject.color = nextColor;
    for (const session of state.studySessions) {
      if (session.subjectId === subjectId) {
        session.subjectColor = nextColor;
      }
    }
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

  function moveSubject(
    subjectId: string,
    direction: ReorderDirection,
    view: 'subjects' | 'dashboard',
  ): void {
    const result = moveSubjectByDirection(state.subjects, subjectId, direction);
    if (!result.moved) {
      return;
    }
    const movedSubject = result.items[result.toIndex];
    state.subjects = result.items;
    persist();

    const focusTarget: ReorderFocusTarget = { subjectId };
    if (view === 'subjects') {
      renderSubjects(focusTarget);
    } else {
      renderDashboard(undefined, focusTarget);
    }

    if (movedSubject) {
      announceReorder(
        el.reorderStatus,
        `${movedSubject.name} movida para a posição ${result.toIndex + 1} de ${state.subjects.length}.`,
      );
    }
  }

  function reorderSubjectByIndex(
    fromIndex: number,
    toIndex: number,
    view: 'subjects' | 'dashboard',
  ): void {
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= state.subjects.length ||
      toIndex >= state.subjects.length
    ) {
      return;
    }
    state.subjects = reorderSubjects(state.subjects, fromIndex, toIndex);
    const movedSubject = state.subjects[toIndex];
    persist();
    if (view === 'subjects') {
      renderSubjects();
    } else {
      renderDashboard();
    }

    if (movedSubject) {
      announceReorder(
        el.reorderStatus,
        `${movedSubject.name} movida para a posição ${toIndex + 1} de ${state.subjects.length}.`,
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
      onMoveSubject: (subjectId, direction) => moveSubject(subjectId, direction, 'subjects'),
      onRemoveSubject: removeSubject,
    });
    restoreReorderFocus(el.setupSubjectsList, reorderFocus ?? null);
  }

  function renderDashboard(
    focusTarget?: ChecklistFocusTarget,
    reorderFocus?: ReorderFocusTarget,
  ): void {
    renderDashboardStep(
      el,
      state,
      {
        onStudySubject: (subjectId) => pomodoroModal.open(subjectId),
        openColorPickerSubjectId,
        onToggleColorPicker: toggleSubjectColorPicker,
        onUpdateColor: updateSubjectColor,
        onMoveSubject: (subjectId, direction) => moveSubject(subjectId, direction, 'dashboard'),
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
        },
      },
      toLocalDateKey(),
    );
    restoreChecklistFocus(el.dashboardSubjectsList, focusTarget);
    restoreReorderFocus(el.dashboardSubjectsList, reorderFocus ?? null);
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
      renderHoursStep(el, state.weeklyHours, state.restDays.weekdays);
    } else if (state.step === 'subjects') {
      renderSubjects();
    } else if (state.step === 'evolution') {
      renderEvolution();
    } else {
      renderDashboard();
    }
  }

  function setStep(stepName: StepName): void {
    let resolvedStep: StepName = stepName;
    if (resolvedStep === 'dashboard' && state.subjects.length === 0) {
      resolvedStep = 'subjects';
    } else if (
      resolvedStep === 'evolution' &&
      state.subjects.length === 0 &&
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
    const trimmed = name.trim();
    if (!trimmed) {
      showSubjectError(el, 'Digite o nome da matéria antes de adicionar.');
      el.subjectNameInput.focus();
      return;
    }

    const duplicate = state.subjects.some(
      (subject) => subject.name.toLowerCase() === trimmed.toLowerCase(),
    );
    if (duplicate) {
      showSubjectError(el, 'Essa matéria já está na sua lista.');
      el.subjectNameInput.focus();
      return;
    }

    showSubjectError(el, '');
    state.subjects.push({
      id: createSubjectId(),
      name: trimmed.slice(0, 80),
      difficulty: isDifficultyKey(difficulty) ? difficulty : 'medium',
      weight: sanitizeWeight(weight),
      studiedSeconds: 0,
      completedPomodoros: 0,
      color: normalizeHexColor(color, pickNextColor(state.subjects)),
      checklist: [],
    });
    selectedAddColor = pickNextColor(state.subjects);
    persist();
    el.subjectNameInput.value = '';
    el.subjectNameInput.focus();
    renderSubjects();
    renderHeader();
    checkCycleCompletionTransition();
  }

  function updateSubjectDifficulty(subjectId: string, difficulty: DifficultyKey): void {
    const subject = state.subjects.find((item) => item.id === subjectId);
    if (!subject) {
      return;
    }
    subject.difficulty = difficulty;
    persist();
    renderSubjects();
    checkCycleCompletionTransition();
  }

  function updateSubjectWeight(subjectId: string, weight: number): void {
    const subject = state.subjects.find((item) => item.id === subjectId);
    if (!subject) {
      return;
    }
    subject.weight = sanitizeWeight(weight);
    persist();
    renderSubjects();
    checkCycleCompletionTransition();
  }

  function removeSubject(subjectId: string): void {
    state.subjects = state.subjects.filter((subject) => subject.id !== subjectId);
    openDashboardChecklists.delete(subjectId);
    if (editingDashboardChecklistItem?.subjectId === subjectId) {
      editingDashboardChecklistItem = null;
    }
    if (openColorPickerSubjectId === subjectId) {
      openColorPickerSubjectId = null;
    }
    selectedAddColor = pickNextColor(state.subjects);
    persist();
    renderSubjects();
    renderHeader();
    checkCycleCompletionTransition();
  }

  // Bind global header events
  for (const btn of el.stepNavButtons) {
    btn.addEventListener(
      'click',
      () => {
        const target = btn.getAttribute('data-step-nav');
        if (
          target === 'hours' ||
          target === 'subjects' ||
          (target === 'dashboard' && state.subjects.length > 0)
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
  el.btnHeaderReset.addEventListener(
    'click',
    () => openResetWeekModalWithGuard(el.btnHeaderReset),
    { signal },
  );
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
        state.weeklyHours = weeklyHours;
        checkCycleCompletionTransition();
        setStep('subjects');
      },
      onToggleRestWeekday: handleToggleRestWeekday,
    },
    () => state.restDays.weekdays,
  );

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
      onReorderSubject: (fromIndex, toIndex) =>
        reorderSubjectByIndex(fromIndex, toIndex, 'subjects'),
      onCancelReorder: () => {
        announceReorder(el.reorderStatus, 'Reordenação cancelada.');
      },
      onBackToHours: () => setStep('hours'),
      onGoDashboard: () => {
        if (state.subjects.length === 0) {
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
    onReorderSubject: (fromIndex, toIndex) =>
      reorderSubjectByIndex(fromIndex, toIndex, 'dashboard'),
    onCancelReorder: () => {
      announceReorder(el.reorderStatus, 'Reordenação cancelada.');
    },
  });

  bindEvolutionStepEvents(el, signal, {
    onPrevMonth: () => {
      const next = shiftYearMonth(evolutionViewState.year, evolutionViewState.month, -1);
      evolutionViewState.year = next.year;
      evolutionViewState.month = next.month;
      renderEvolution();
    },
    onNextMonth: () => {
      const next = shiftYearMonth(evolutionViewState.year, evolutionViewState.month, 1);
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
      persist();
      renderEvolution();
    },
    onToggleSelectedRestDay: () => {
      state.restDays = toggleRestDate(state.restDays, evolutionViewState.selectedDateKey);
      persist();
      renderEvolution();
    },
    onPrevDetail: () => {
      if (evolutionViewState.detailMode === 'week') {
        const nextWeekStart = addDaysToDateKey(evolutionViewState.selectedWeekStartKey, -7);
        evolutionViewState.selectedWeekStartKey = nextWeekStart;
        const parsed = parseDateKey(addDaysToDateKey(nextWeekStart, 3));
        if (parsed) {
          evolutionViewState.year = parsed.year;
          evolutionViewState.month = parsed.month;
        }
        renderEvolution();
        return;
      }
      const nextDateKey = addDaysToDateKey(evolutionViewState.selectedDateKey, -1);
      evolutionViewState.selectedDateKey = nextDateKey;
      evolutionViewState.selectedWeekStartKey = getWeekStartKey(nextDateKey);
      const parsed = parseDateKey(nextDateKey);
      if (parsed) {
        evolutionViewState.year = parsed.year;
        evolutionViewState.month = parsed.month;
      }
      renderEvolution();
    },
    onNextDetail: () => {
      if (evolutionViewState.detailMode === 'week') {
        const nextWeekStart = addDaysToDateKey(evolutionViewState.selectedWeekStartKey, 7);
        evolutionViewState.selectedWeekStartKey = nextWeekStart;
        const parsed = parseDateKey(addDaysToDateKey(nextWeekStart, 3));
        if (parsed) {
          evolutionViewState.year = parsed.year;
          evolutionViewState.month = parsed.month;
        }
        renderEvolution();
        return;
      }
      const nextDateKey = addDaysToDateKey(evolutionViewState.selectedDateKey, 1);
      evolutionViewState.selectedDateKey = nextDateKey;
      evolutionViewState.selectedWeekStartKey = getWeekStartKey(nextDateKey);
      const parsed = parseDateKey(nextDateKey);
      if (parsed) {
        evolutionViewState.year = parsed.year;
        evolutionViewState.month = parsed.month;
      }
      renderEvolution();
    },
    onChangeScope: (scope) => {
      evolutionViewState.scope = scope;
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
      if (
        openColorPickerSubjectId !== null &&
        !cycleConfigModal.isOpen() &&
        !pomodoroModal.isOpen() &&
        !restWeekdayModal.isOpen() &&
        !resetWeekModal.isOpen() &&
        !wipeDataModal.isOpen() &&
        !cycleCompleteModal.isOpen()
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

  function syncTrayPreferenceUi(): void {
    const enabled = Boolean(state.minimizeToTray);
    const available = trayService.isAvailable();
    el.btnTrayToggle.classList.toggle('hidden', !available);
    el.pomoTraySettingRow.classList.toggle('hidden', !available);
    el.btnTrayToggle.setAttribute('aria-pressed', enabled ? 'true' : 'false');
    const actionLabel = enabled
      ? 'Minimizar para a bandeja ao fechar: ativado'
      : 'Minimizar para a bandeja ao fechar: desativado';
    el.btnTrayToggle.setAttribute('aria-label', actionLabel);
    el.btnTrayToggle.title = actionLabel;
    el.trayToggleLabel.textContent = enabled ? 'Bandeja' : 'Fechar';
    el.cfgMinimizeToTray.checked = enabled;
  }

  function updateMinimizeToTray(enabled: boolean): void {
    state.minimizeToTray = enabled;
    persist();
    syncTrayPreferenceUi();
    void trayService.setMinimizeToTray(enabled);
  }

  el.btnTrayToggle.addEventListener(
    'click',
    () => {
      updateMinimizeToTray(!state.minimizeToTray);
    },
    { signal },
  );

  el.cfgMinimizeToTray.addEventListener(
    'change',
    () => {
      updateMinimizeToTray(el.cfgMinimizeToTray.checked);
    },
    { signal },
  );

  if (trayService.isAvailable()) {
    void trayService.setMinimizeToTray(state.minimizeToTray);
    void trayService
      .onTogglePomodoro(() => {
        if (isDestroyed) {
          return;
        }
        if (pomodoroModal.isOpen()) {
          pomodoroModal.toggleFromExternal();
          return;
        }
        const calc = calculateCycle(
          state.weeklyHours,
          state.subjects,
          state.pomodoroConfig.focusMin,
          state.cycleConfig,
        );
        const suggestion = getNextSuggestedSubject(calc.items);
        if (!suggestion) {
          return;
        }
        pomodoroModal.open(suggestion.subject.id);
        pomodoroModal.toggleFromExternal();
      })
      .then((unlisten) => {
        if (isDestroyed) {
          unlisten();
          return;
        }
        unlistenTrayToggle = unlisten;
      });
  }

  cycleConfigModal.bindEvents(signal);
  restWeekdayModal.bindEvents(signal);
  resetWeekModal.bindEvents(signal);
  wipeDataModal.bindEvents(signal);
  cycleCompleteModal.bindEvents(signal);
  pomodoroModal.bindEvents(signal);

  applyTheme();
  syncTrayPreferenceUi();
  pomodoroModal.init();
  render();

  return {
    destroy: () => {
      isDestroyed = true;
      unlistenTrayToggle?.();
      unlistenTrayToggle = null;
      abortController.abort();
      cycleConfigModal.destroy();
      restWeekdayModal.destroy();
      resetWeekModal.destroy();
      wipeDataModal.destroy();
      cycleCompleteModal.destroy();
      pomodoroModal.destroy();
    },
  };
}

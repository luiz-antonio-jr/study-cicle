import { calculateCycle } from '../domain/cycle';
import {
  formatClock,
  formatDurationSeconds,
  formatMinutes,
  formatMultiplierValue,
  formatOvertimeClock,
} from '../domain/formatters';
import type {
  AppState,
  CalculatedSubject,
  PomodoroCompletionInfo,
  PomodoroMode,
  PomodoroSnapshot,
  SessionCompletionStatus,
  Subject,
} from '../domain/types';
import { createPomodoro, type PomodoroController } from '../pomodoro/timer';
import type { AlarmService } from '../services/alarm';
import {
  createNotificationService,
  type NotificationPermissionStatus,
  type NotificationService,
} from '../services/notifications';
import type { TrayService } from '../services/tray';
import {
  type ChecklistCallbacks,
  type ChecklistFocusTarget,
  createSubjectChecklistElement,
  getNextFocusAfterRemoval,
  restoreChecklistFocus,
} from './checklist';
import type { AppElements } from './dom';
import {
  isPomodoroResetConfirmationNeeded,
  shouldHandlePomodoroResetShortcut,
  shouldHandlePomodoroSpaceShortcut,
} from './keyboard-shortcuts';

const RING_RADIUS = 104;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const BASE_TITLE = 'Ciclo de Estudos';

function isPomodoroMode(value: string | null): value is PomodoroMode {
  return value === 'focus' || value === 'shortBreak' || value === 'longBreak';
}

export interface PomodoroModalDeps {
  elements: AppElements;
  getState(): AppState;
  persist(): void;
  alarmService?: AlarmService;
  notificationService?: NotificationService;
  trayService?: TrayService;
  onSubjectProgressChanged(): void;
  onConfigChanged(): void;
  checklistCallbacks: ChecklistCallbacks;
  onSubjectChecklistChanged(): void;
  onRecordStudySession(params: {
    subjectId: string;
    durationSeconds: number;
    mode: PomodoroMode;
    status: SessionCompletionStatus;
  }): string | null;
  onAppendStudySession(sessionId: string, additionalSeconds: number): void;
}

export interface PomodoroModalController {
  open(subjectId: string): void;
  isOpen(): boolean;
  toggleFromExternal(): void;
  bindEvents(signal: AbortSignal): void;
  init(): void;
  destroy(): void;
}

export function createPomodoroModalController(deps: PomodoroModalDeps): PomodoroModalController {
  const { elements: el } = deps;
  const notificationService = deps.notificationService ?? createNotificationService();
  let activeSubjectId: string | null = null;
  let pomodoro: PomodoroController | null = null;
  let suggestedNextMode: PomodoroMode = 'shortBreak';
  let completedSubjectGoalInSession = false;
  let lastFocusedElement: Element | null = null;
  let isChecklistOpen = false;
  let editingChecklistItemId: string | null = null;
  let activeOvertimeSessionId: string | null = null;

  function findSubject(subjectId: string | null): Subject | null {
    if (!subjectId) {
      return null;
    }
    return deps.getState().subjects.find((subject) => subject.id === subjectId) ?? null;
  }

  function findCalculatedItem(subjectId: string | null): CalculatedSubject | null {
    if (!subjectId) {
      return null;
    }
    const state = deps.getState();
    const calc = calculateCycle(
      state.weeklyHours,
      state.subjects,
      state.pomodoroConfig.focusMin,
      state.cycleConfig,
    );
    return calc.items.find((item) => item.id === subjectId) ?? null;
  }

  function isActiveSubjectCompleted(): boolean {
    return Boolean(findCalculatedItem(activeSubjectId)?.isCompleted);
  }

  function updateSubjectProgress(): void {
    const item = findCalculatedItem(activeSubjectId);
    if (!item) {
      return;
    }
    el.pomoSubjectDot.style.backgroundColor = item.color;
    el.pomoSubjectName.textContent = item.name;
    el.pomoSubjectDifficulty.textContent = item.difficultyLabel;
    el.pomoSubjectDifficulty.className = `difficulty-badge ${item.difficulty}`;
    el.pomoSubjectWeight.textContent = `Peso ${formatMultiplierValue(item.weightFactor)}`;
    const extraSuffix =
      item.extraSeconds > 0 ? ` (+${formatDurationSeconds(item.extraSeconds)} extra)` : '';
    el.pomoSubjectProgress.textContent = `Estudado: ${formatDurationSeconds(item.studiedSeconds)} / ${formatMinutes(item.allocatedMinutes)}${extraSuffix}`;
  }

  function renderChecklist(focusTarget?: ChecklistFocusTarget): void {
    const subject = findSubject(activeSubjectId);
    el.pomoChecklistContainer.textContent = '';
    if (!subject) {
      return;
    }

    const checklistEl = createSubjectChecklistElement({
      subjectId: subject.id,
      subjectName: subject.name,
      items: subject.checklist,
      idPrefix: 'pomo',
      isOpen: isChecklistOpen,
      editingItemId: editingChecklistItemId,
      variant: 'pomo',
      onToggleOpen: (_subjectId, open) => {
        isChecklistOpen = open;
      },
      onStartEdit: (subjectId, itemId) => {
        isChecklistOpen = true;
        editingChecklistItemId = itemId;
        renderChecklist({ kind: 'edit-input', subjectId, itemId, idPrefix: 'pomo' });
      },
      onCancelEdit: (subjectId, itemId) => {
        editingChecklistItemId = null;
        renderChecklist({ kind: 'edit-button', subjectId, itemId, idPrefix: 'pomo' });
      },
      callbacks: {
        onAdd: (subjectId, text) => {
          const added = deps.checklistCallbacks.onAdd(subjectId, text);
          if (!added) {
            return false;
          }
          isChecklistOpen = true;
          renderChecklist({ kind: 'add-input', subjectId, idPrefix: 'pomo' });
          deps.onSubjectChecklistChanged();
          return true;
        },
        onToggle: (subjectId, itemId) => {
          deps.checklistCallbacks.onToggle(subjectId, itemId);
          renderChecklist({ kind: 'checkbox', subjectId, itemId, idPrefix: 'pomo' });
          deps.onSubjectChecklistChanged();
        },
        onEdit: (subjectId, itemId, text) => {
          const saved = deps.checklistCallbacks.onEdit(subjectId, itemId, text);
          if (!saved) {
            return false;
          }
          editingChecklistItemId = null;
          renderChecklist({ kind: 'edit-button', subjectId, itemId, idPrefix: 'pomo' });
          deps.onSubjectChecklistChanged();
          return true;
        },
        onRemove: (subjectId, itemId) => {
          const currentItems = findSubject(subjectId)?.checklist ?? [];
          const nextFocus = getNextFocusAfterRemoval(currentItems, itemId, subjectId, 'pomo');
          if (editingChecklistItemId === itemId) {
            editingChecklistItemId = null;
          }
          deps.checklistCallbacks.onRemove(subjectId, itemId);
          renderChecklist(nextFocus);
          deps.onSubjectChecklistChanged();
        },
      },
    });

    el.pomoChecklistContainer.appendChild(checklistEl);
    restoreChecklistFocus(el.pomoChecklistContainer, focusTarget);
  }

  function creditFocusToActiveSubject(seconds: number, completedPomodoro: boolean): void {
    if (!activeSubjectId || seconds <= 0) {
      return;
    }
    const subject = findSubject(activeSubjectId);
    if (!subject) {
      return;
    }
    const rawStudied = Number(subject.studiedSeconds);
    subject.studiedSeconds =
      Math.max(0, Math.floor(Number.isFinite(rawStudied) ? rawStudied : 0)) + Math.floor(seconds);
    if (completedPomodoro) {
      const rawPomos = Number(subject.completedPomodoros);
      subject.completedPomodoros =
        Math.max(0, Math.floor(Number.isFinite(rawPomos) ? rawPomos : 0)) + 1;
    }
    deps.persist();
    updateSubjectProgress();
    deps.onSubjectProgressChanged();
  }

  function recordOvertimeFocus(subjectId: string, seconds: number): void {
    if (activeOvertimeSessionId) {
      deps.onAppendStudySession(activeOvertimeSessionId, seconds);
      activeOvertimeSessionId = null;
      return;
    }
    deps.onRecordStudySession({
      subjectId,
      durationSeconds: seconds,
      mode: 'focus',
      status: 'overtime',
    });
  }

  function flushUnsavedOvertimeFocus(): void {
    if (!pomodoro?.getState().isOvertime || !activeSubjectId) {
      return;
    }
    const secs = pomodoro.consumeUnsavedFocusSeconds();
    if (secs > 0) {
      creditFocusToActiveSubject(secs, false);
      recordOvertimeFocus(activeSubjectId, secs);
    }
  }

  function renderPomodoroState(snap: PomodoroSnapshot): void {
    el.pomoDialog.setAttribute('data-mode', snap.mode);
    if (snap.isOvertime) {
      el.pomoDialog.setAttribute('data-overtime', 'true');
    } else {
      el.pomoDialog.removeAttribute('data-overtime');
    }
    el.pomoOvertimeBadge.classList.toggle('hidden', !snap.isOvertime);

    for (const tab of el.pomoTabs) {
      const isActive = tab.getAttribute('data-pomo-mode') === snap.mode;
      tab.classList.toggle('active', isActive);
      tab.setAttribute('aria-selected', isActive ? 'true' : 'false');
    }

    const formattedClock = snap.isOvertime
      ? formatOvertimeClock(snap.overtimeSeconds)
      : formatClock(snap.remainingSeconds);
    el.pomoClock.textContent = formattedClock;

    el.pomoRingProgress.style.strokeDasharray = String(RING_CIRCUMFERENCE);
    el.pomoRingProgress.style.strokeDashoffset = String(
      RING_CIRCUMFERENCE * (1 - snap.progressRatio),
    );

    const focusBlocked =
      snap.mode === 'focus' && !snap.isRunning && !snap.isOvertime && isActiveSubjectCompleted();
    el.btnPomoToggle.disabled = focusBlocked;

    if (focusBlocked) {
      el.pomoStatus.textContent = 'Meta da matéria concluída';
      el.btnPomoToggle.textContent = 'Concluída';
    } else if (snap.isOvertime) {
      if (snap.isRunning) {
        el.pomoStatus.textContent = 'Tempo extra em andamento';
        el.btnPomoToggle.textContent = 'Pausar';
      } else {
        el.pomoStatus.textContent = 'Tempo extra pausado';
        el.btnPomoToggle.textContent = 'Retomar';
      }
    } else if (snap.isRunning) {
      el.pomoStatus.textContent =
        snap.mode === 'focus'
          ? 'Focando...'
          : snap.mode === 'shortBreak'
            ? 'Em pausa curta'
            : 'Em pausa longa';
      el.btnPomoToggle.textContent = 'Pausar';
    } else if (snap.remainingSeconds === 0) {
      el.pomoStatus.textContent = 'Bloco concluído';
      el.btnPomoToggle.textContent = 'Iniciar';
    } else if (snap.progressRatio > 0) {
      el.pomoStatus.textContent = 'Pausado';
      el.btnPomoToggle.textContent = 'Retomar';
    } else {
      el.pomoStatus.textContent =
        snap.mode === 'focus'
          ? 'Pronto para começar'
          : snap.mode === 'shortBreak'
            ? 'Hora de descansar'
            : 'Pausa longa pronta';
      el.btnPomoToggle.textContent = 'Iniciar';
    }

    el.pomoSessionCount.textContent =
      snap.sessionPomodoros === 1
        ? '1 pomodoro nesta sessão'
        : `${snap.sessionPomodoros} pomodoros nesta sessão`;

    if (snap.unsavedFocusSeconds > 0) {
      el.btnPomoSaveExit.disabled = false;
      el.btnPomoSaveExit.textContent = `Salvar ${formatClock(snap.unsavedFocusSeconds)} e sair`;
    } else {
      el.btnPomoSaveExit.disabled = true;
      el.btnPomoSaveExit.textContent = 'Salvar e sair';
    }

    if (activeSubjectId && !el.pomoModal.classList.contains('hidden')) {
      const subject = findSubject(activeSubjectId);
      const prefix = subject ? `${subject.name} — ` : '';
      document.title = `${formattedClock} • ${prefix}${BASE_TITLE}`;
      void deps.trayService?.syncStatus({
        isOpen: true,
        isRunning: snap.isRunning,
        isOvertime: snap.isOvertime,
        mode: snap.mode,
        clockText: formattedClock,
        subjectName: subject?.name ?? null,
      });
    }
  }

  function handleComplete(info: PomodoroCompletionInfo): void {
    const subject = findSubject(activeSubjectId);
    const subjectName = subject ? subject.name : 'matéria';

    if (info.mode === 'focus') {
      creditFocusToActiveSubject(info.creditedSeconds, true);
      if (activeSubjectId && info.creditedSeconds > 0) {
        activeOvertimeSessionId = deps.onRecordStudySession({
          subjectId: activeSubjectId,
          durationSeconds: info.creditedSeconds,
          mode: 'focus',
          status: 'completed',
        });
      }
      const durationLabel = formatDurationSeconds(info.creditedSeconds);
      const subjectGoalCompleted = isActiveSubjectCompleted();
      if (subjectGoalCompleted) {
        completedSubjectGoalInSession = true;
        el.pomoCompleteText.textContent = `Meta concluída! +${durationLabel} registrados em ${subjectName}. Contando tempo extra...`;
        el.btnPomoNextAction.textContent = 'Concluir e fechar';
        if (pomodoro) {
          renderPomodoroState(pomodoro.getState());
        }
      } else {
        suggestedNextMode = info.suggestedNextMode;
        el.pomoCompleteText.textContent = `Pomodoro concluído! +${durationLabel} registrados em ${subjectName}. Contando tempo extra...`;
        el.btnPomoNextAction.textContent =
          info.suggestedNextMode === 'longBreak' ? 'Iniciar pausa longa' : 'Iniciar pausa curta';
      }
      void notificationService.notifyPomodoroComplete(
        {
          mode: info.mode,
          subjectName: subject?.name,
          creditedSeconds: info.creditedSeconds,
          suggestedNextMode: info.suggestedNextMode,
          subjectGoalCompleted,
        },
        deps.getState().pomodoroConfig.notificationsEnabled,
      );
    } else {
      suggestedNextMode = 'focus';
      el.pomoCompleteText.textContent = 'Pausa concluída! Hora de voltar ao foco.';
      el.btnPomoNextAction.textContent = 'Voltar ao foco';
      void notificationService.notifyPomodoroComplete(
        {
          mode: info.mode,
          subjectName: subject?.name,
          creditedSeconds: info.creditedSeconds,
          suggestedNextMode: info.suggestedNextMode,
        },
        deps.getState().pomodoroConfig.notificationsEnabled,
      );
    }

    el.pomoCompleteBanner.classList.remove('hidden');
  }

  function ensurePomodoro(): PomodoroController {
    if (!pomodoro) {
      pomodoro = createPomodoro({
        config: deps.getState().pomodoroConfig,
        alarmService: deps.alarmService,
        onTick: renderPomodoroState,
        onComplete: handleComplete,
      });
    }
    return pomodoro;
  }

  function syncSoundButton(): void {
    const enabled = Boolean(deps.getState().pomodoroConfig.soundEnabled);
    el.iconSoundOn.classList.toggle('hidden', !enabled);
    el.iconSoundOff.classList.toggle('hidden', enabled);
    el.btnPomoSound.title = enabled ? 'Som ativado' : 'Som desativado';
    el.btnPomoSound.setAttribute('aria-pressed', enabled ? 'true' : 'false');
  }

  function syncNotificationsStatus(
    status: NotificationPermissionStatus = notificationService.getPermissionStatus(),
  ): void {
    const enabled = Boolean(deps.getState().pomodoroConfig.notificationsEnabled);
    if (!enabled) {
      el.pomoNotificationsStatus.textContent = '';
      el.pomoNotificationsStatus.classList.add('hidden');
      return;
    }

    if (status === 'native') {
      el.pomoNotificationsStatus.textContent = 'Notificações nativas do sistema ativas.';
      el.pomoNotificationsStatus.classList.remove('hidden');
      return;
    }

    if (status === 'denied') {
      el.pomoNotificationsStatus.textContent =
        'Permissão bloqueada no navegador. Libere nas configurações do site.';
      el.pomoNotificationsStatus.classList.remove('hidden');
      return;
    }

    if (status === 'unsupported') {
      el.pomoNotificationsStatus.textContent = 'Este navegador não suporta notificações.';
      el.pomoNotificationsStatus.classList.remove('hidden');
      return;
    }

    el.pomoNotificationsStatus.textContent = '';
    el.pomoNotificationsStatus.classList.add('hidden');
  }

  function syncConfigInputs(): void {
    const cfg = deps.getState().pomodoroConfig;
    el.cfgFocusMin.value = String(cfg.focusMin);
    el.cfgShortMin.value = String(cfg.shortBreakMin);
    el.cfgLongMin.value = String(cfg.longBreakMin);
    el.cfgPomoNotifications.checked = Boolean(cfg.notificationsEnabled);
    syncNotificationsStatus();
  }

  function open(subjectId: string): void {
    const calculatedItem = findCalculatedItem(subjectId);
    if (!calculatedItem || calculatedItem.isCompleted) {
      return;
    }
    lastFocusedElement = document.activeElement;
    activeSubjectId = subjectId;
    completedSubjectGoalInSession = false;
    isChecklistOpen = false;
    editingChecklistItemId = null;
    activeOvertimeSessionId = null;

    const timer = ensurePomodoro();
    timer.configure(deps.getState().pomodoroConfig);
    timer.resetSession();

    el.pomoCompleteBanner.classList.add('hidden');
    el.pomoUnsavedBar.classList.add('hidden');
    el.pomoResetConfirmBar.classList.add('hidden');
    el.pomoSettingsPanel.classList.add('hidden');
    el.btnPomoSettings.setAttribute('aria-expanded', 'false');

    updateSubjectProgress();
    renderChecklist();
    syncSoundButton();
    syncConfigInputs();
    renderPomodoroState(timer.getState());

    el.appShell.setAttribute('inert', '');
    el.pomoModal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    el.btnPomoToggle.focus();
  }

  function isOpen(): boolean {
    return !el.pomoModal.classList.contains('hidden');
  }

  function finalizeClose(): void {
    pomodoro?.destroy();
    activeSubjectId = null;
    completedSubjectGoalInSession = false;
    isChecklistOpen = false;
    editingChecklistItemId = null;
    activeOvertimeSessionId = null;
    el.pomoChecklistContainer.textContent = '';
    el.pomoModal.classList.add('hidden');
    el.pomoUnsavedBar.classList.add('hidden');
    el.pomoResetConfirmBar.classList.add('hidden');
    el.pomoCompleteBanner.classList.add('hidden');
    el.appShell.removeAttribute('inert');
    document.body.style.overflow = '';
    document.title = BASE_TITLE;
    void deps.trayService?.syncStatus({
      isOpen: false,
      isRunning: false,
      isOvertime: false,
      mode: 'focus',
      clockText: '',
      subjectName: null,
    });
    if (lastFocusedElement instanceof HTMLElement) {
      lastFocusedElement.focus();
    }
  }

  function requestClose(): void {
    if (!pomodoro) {
      finalizeClose();
      return;
    }
    pomodoro.pause();
    const snap = pomodoro.getState();
    if (snap.unsavedFocusSeconds > 0) {
      el.pomoResetConfirmBar.classList.add('hidden');
      el.pomoUnsavedText.textContent = `Você tem ${formatClock(snap.unsavedFocusSeconds)} de foco não salvos.`;
      el.pomoUnsavedBar.classList.remove('hidden');
      el.btnUnsavedSave.focus();
      return;
    }
    finalizeClose();
  }

  function toggleTimer(): void {
    if (!pomodoro) {
      return;
    }
    const snap = pomodoro.getState();
    if (
      snap.mode === 'focus' &&
      !snap.isRunning &&
      !snap.isOvertime &&
      isActiveSubjectCompleted()
    ) {
      return;
    }
    if (!snap.isOvertime) {
      el.pomoCompleteBanner.classList.add('hidden');
    }
    el.pomoUnsavedBar.classList.add('hidden');
    el.pomoResetConfirmBar.classList.add('hidden');
    if (snap.isRunning) {
      pomodoro.pause();
    } else {
      if (
        deps.getState().pomodoroConfig.notificationsEnabled &&
        notificationService.getPermissionStatus() === 'default'
      ) {
        void notificationService.requestPermission().then(syncNotificationsStatus);
      }
      pomodoro.start();
    }
  }

  function executeReset(): void {
    if (!pomodoro) {
      return;
    }
    el.pomoCompleteBanner.classList.add('hidden');
    el.pomoUnsavedBar.classList.add('hidden');
    el.pomoResetConfirmBar.classList.add('hidden');
    activeOvertimeSessionId = null;
    pomodoro.reset({ clearUnsaved: false });
  }

  function requestReset(): void {
    if (!pomodoro) {
      return;
    }
    const snap = pomodoro.getState();
    if (!isPomodoroResetConfirmationNeeded(snap)) {
      executeReset();
      return;
    }
    el.pomoUnsavedBar.classList.add('hidden');
    el.pomoResetConfirmText.textContent =
      snap.unsavedFocusSeconds > 0
        ? 'Reiniciar o bloco atual? O tempo já focado continua disponível para salvar.'
        : 'Reiniciar o bloco atual para o tempo inicial?';
    el.pomoResetConfirmBar.classList.remove('hidden');
    el.btnConfirmPomoReset.focus();
  }

  function switchTabMode(mode: PomodoroMode): void {
    if (!pomodoro) {
      return;
    }
    if (mode !== pomodoro.getState().mode) {
      flushUnsavedOvertimeFocus();
      activeOvertimeSessionId = null;
    }
    el.pomoCompleteBanner.classList.add('hidden');
    el.pomoUnsavedBar.classList.add('hidden');
    el.pomoResetConfirmBar.classList.add('hidden');
    pomodoro.setMode(mode);
  }

  function handleSaveAndExit(): void {
    if (pomodoro && activeSubjectId) {
      pomodoro.pause();
      const wasOvertime = pomodoro.getState().isOvertime;
      const secs = pomodoro.consumeUnsavedFocusSeconds();
      if (secs > 0) {
        creditFocusToActiveSubject(secs, false);
        if (wasOvertime) {
          recordOvertimeFocus(activeSubjectId, secs);
        } else {
          deps.onRecordStudySession({
            subjectId: activeSubjectId,
            durationSeconds: secs,
            mode: 'focus',
            status: 'partial',
          });
        }
      }
    }
    finalizeClose();
  }

  function bindEvents(signal: AbortSignal): void {
    el.btnPomoClose.addEventListener('click', requestClose, { signal });

    el.pomoModal.addEventListener(
      'click',
      (event) => {
        if (event.target === el.pomoModal) {
          requestClose();
        }
      },
      { signal },
    );

    document.addEventListener(
      'keydown',
      (event) => {
        if (event.defaultPrevented || !isOpen()) {
          return;
        }
        if (event.key === 'Escape') {
          event.preventDefault();
          if (!el.pomoResetConfirmBar.classList.contains('hidden')) {
            el.pomoResetConfirmBar.classList.add('hidden');
            el.btnPomoReset.focus();
            return;
          }
          if (!el.pomoSettingsPanel.classList.contains('hidden')) {
            el.pomoSettingsPanel.classList.add('hidden');
            el.btnPomoSettings.setAttribute('aria-expanded', 'false');
            el.btnPomoSettings.focus();
            return;
          }
          if (!el.pomoUnsavedBar.classList.contains('hidden')) {
            el.pomoUnsavedBar.classList.add('hidden');
            el.btnPomoToggle.focus();
            return;
          }
          requestClose();
          return;
        }

        if (
          shouldHandlePomodoroSpaceShortcut(event, el.btnPomoToggle) &&
          el.pomoUnsavedBar.classList.contains('hidden') &&
          el.pomoResetConfirmBar.classList.contains('hidden')
        ) {
          event.preventDefault();
          toggleTimer();
          return;
        }

        if (shouldHandlePomodoroResetShortcut(event)) {
          event.preventDefault();
          requestReset();
        }
      },
      { signal },
    );

    el.btnConfirmPomoReset.addEventListener('click', executeReset, { signal });

    el.btnCancelPomoReset.addEventListener(
      'click',
      () => {
        el.pomoResetConfirmBar.classList.add('hidden');
        el.btnPomoReset.focus();
      },
      { signal },
    );

    el.btnUnsavedSave.addEventListener('click', handleSaveAndExit, { signal });

    el.btnUnsavedDiscard.addEventListener(
      'click',
      () => {
        pomodoro?.discardUnsavedFocus();
        finalizeClose();
      },
      { signal },
    );

    el.btnUnsavedContinue.addEventListener(
      'click',
      () => {
        el.pomoUnsavedBar.classList.add('hidden');
      },
      { signal },
    );

    el.btnPomoSound.addEventListener(
      'click',
      () => {
        const state = deps.getState();
        state.pomodoroConfig.soundEnabled = !state.pomodoroConfig.soundEnabled;
        deps.persist();
        syncSoundButton();
        pomodoro?.configure(state.pomodoroConfig);
      },
      { signal },
    );

    el.btnPomoSettings.addEventListener(
      'click',
      () => {
        const isHidden = el.pomoSettingsPanel.classList.contains('hidden');
        el.pomoSettingsPanel.classList.toggle('hidden', !isHidden);
        el.btnPomoSettings.setAttribute('aria-expanded', isHidden ? 'true' : 'false');
      },
      { signal },
    );

    for (const btn of el.pomoPresetButtons) {
      btn.addEventListener(
        'click',
        () => {
          const preset = btn.getAttribute('data-pomo-preset');
          if (!preset) {
            return;
          }
          const [focus, shortBreak, longBreak] = preset.split(',');
          if (focus) {
            el.cfgFocusMin.value = focus;
          }
          if (shortBreak) {
            el.cfgShortMin.value = shortBreak;
          }
          if (longBreak) {
            el.cfgLongMin.value = longBreak;
          }
        },
        { signal },
      );
    }

    el.btnTestPomoSound.addEventListener(
      'click',
      () => {
        pomodoro?.playChime(true);
      },
      { signal },
    );

    el.cfgPomoNotifications.addEventListener(
      'change',
      () => {
        const state = deps.getState();
        const enabled = el.cfgPomoNotifications.checked;
        state.pomodoroConfig.notificationsEnabled = enabled;
        deps.persist();
        pomodoro?.configure(state.pomodoroConfig);
        syncNotificationsStatus();
        if (enabled) {
          void notificationService.requestPermission().then(syncNotificationsStatus);
        }
      },
      { signal },
    );

    el.btnSavePomoConfig.addEventListener(
      'click',
      () => {
        const state = deps.getState();
        state.pomodoroConfig.focusMin = Math.min(
          120,
          Math.max(1, Math.round(Number(el.cfgFocusMin.value) || 25)),
        );
        state.pomodoroConfig.shortBreakMin = Math.min(
          60,
          Math.max(1, Math.round(Number(el.cfgShortMin.value) || 5)),
        );
        state.pomodoroConfig.longBreakMin = Math.min(
          90,
          Math.max(1, Math.round(Number(el.cfgLongMin.value) || 15)),
        );
        state.pomodoroConfig.notificationsEnabled = el.cfgPomoNotifications.checked;
        deps.persist();
        syncConfigInputs();
        pomodoro?.configure(state.pomodoroConfig);
        deps.onConfigChanged();
        el.pomoSettingsPanel.classList.add('hidden');
        el.btnPomoSettings.setAttribute('aria-expanded', 'false');
      },
      { signal },
    );

    const tabList = Array.from(el.pomoTabs);
    for (const [index, tab] of tabList.entries()) {
      tab.addEventListener(
        'click',
        () => {
          const mode = tab.getAttribute('data-pomo-mode');
          if (!isPomodoroMode(mode)) {
            return;
          }
          switchTabMode(mode);
        },
        { signal },
      );

      tab.addEventListener(
        'keydown',
        (event) => {
          let nextIndex = -1;
          if (event.key === 'ArrowRight') {
            nextIndex = (index + 1) % tabList.length;
          } else if (event.key === 'ArrowLeft') {
            nextIndex = (index - 1 + tabList.length) % tabList.length;
          } else if (event.key === 'Home') {
            nextIndex = 0;
          } else if (event.key === 'End') {
            nextIndex = tabList.length - 1;
          }
          if (nextIndex === -1) {
            return;
          }
          const nextTab = tabList[nextIndex];
          const nextMode = nextTab?.getAttribute('data-pomo-mode') ?? null;
          if (!nextTab || !isPomodoroMode(nextMode)) {
            return;
          }
          event.preventDefault();
          nextTab.focus();
          switchTabMode(nextMode);
        },
        { signal },
      );
    }

    el.btnPomoToggle.addEventListener('click', toggleTimer, { signal });

    el.btnPomoReset.addEventListener('click', requestReset, { signal });

    el.btnPomoSaveExit.addEventListener('click', handleSaveAndExit, { signal });

    el.btnPomoNextAction.addEventListener(
      'click',
      () => {
        if (completedSubjectGoalInSession) {
          flushUnsavedOvertimeFocus();
          finalizeClose();
          return;
        }
        if (!pomodoro) {
          return;
        }
        flushUnsavedOvertimeFocus();
        el.pomoCompleteBanner.classList.add('hidden');
        pomodoro.setMode(suggestedNextMode);
        pomodoro.start();
      },
      { signal },
    );
  }

  function init(): void {
    el.pomoRingProgress.style.strokeDasharray = String(RING_CIRCUMFERENCE);
    el.pomoRingProgress.style.strokeDashoffset = '0';
  }

  function destroy(): void {
    pomodoro?.destroy();
    pomodoro = null;
    activeSubjectId = null;
    el.appShell.removeAttribute('inert');
    document.body.style.overflow = '';
    void deps.trayService?.syncStatus({
      isOpen: false,
      isRunning: false,
      isOvertime: false,
      mode: 'focus',
      clockText: '',
      subjectName: null,
    });
  }

  return { open, isOpen, toggleFromExternal: toggleTimer, bindEvents, init, destroy };
}

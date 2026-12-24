import {
  addChecklistItem,
  removeChecklistItem,
  toggleChecklistItem,
  updateChecklistItemText,
} from '../domain/checklist';
import { DEFAULT_WEIGHT, isDifficultyKey, pickNextColor, sanitizeWeight } from '../domain/cycle';
import type { AppState, DifficultyKey, StepName } from '../domain/types';
import type { AlarmService } from '../services/alarm';
import { loadState, saveState } from '../services/storage';
import { applyThemeToDocument, resolveTheme, systemPrefersDark } from '../services/theme';
import {
  type ChecklistCallbacks,
  type ChecklistFocusTarget,
  getNextFocusAfterRemoval,
  restoreChecklistFocus,
} from './checklist';
import { bindDashboardStepEvents, renderDashboardStep } from './dashboard-step';
import { queryAppElements } from './dom';
import { bindHoursStepEvents, renderHoursStep } from './hours-step';
import { createPomodoroModalController } from './pomodoro-modal';
import { bindSubjectsStepEvents, renderSubjectsStep, showSubjectError } from './subjects-step';

export interface CreateAppOptions {
  root?: Document;
  alarmService?: AlarmService;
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
  let selectedAddDifficulty: DifficultyKey = 'medium';
  let selectedAddWeight = DEFAULT_WEIGHT;
  const openDashboardChecklists = new Set<string>();
  let editingDashboardChecklistItem: { subjectId: string; itemId: string } | null = null;

  function findSubjectById(subjectId: string) {
    return state.subjects.find((item) => item.id === subjectId) ?? null;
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
    el.stepper.classList.toggle('hidden', isDashboard);
    el.headerActions.classList.toggle('hidden', !isDashboard);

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

  const pomodoroModal = createPomodoroModalController({
    elements: el,
    getState: () => state,
    persist,
    alarmService: options.alarmService,
    onSubjectProgressChanged: () => {
      if (state.step === 'dashboard') {
        renderDashboard();
      }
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
  });

  function renderSubjects(): void {
    renderSubjectsStep(el, state, {
      onUpdateDifficulty: updateSubjectDifficulty,
      onUpdateWeight: updateSubjectWeight,
      onRemoveSubject: removeSubject,
    });
  }

  function renderDashboard(focusTarget?: ChecklistFocusTarget): void {
    renderDashboardStep(el, state, {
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
      },
    });
    restoreChecklistFocus(el.dashboardSubjectsList, focusTarget);
  }

  function render(): void {
    renderHeader();
    for (const key of Object.keys(el.sections) as StepName[]) {
      el.sections[key].classList.toggle('hidden', state.step !== key);
    }

    if (state.step === 'hours') {
      renderHoursStep(el, state.weeklyHours);
    } else if (state.step === 'subjects') {
      renderSubjects();
    } else {
      renderDashboard();
    }
  }

  function setStep(stepName: StepName): void {
    const resolvedStep =
      stepName === 'dashboard' && state.subjects.length === 0 ? 'subjects' : stepName;
    state.step = resolvedStep;
    el.resetConfirmBar.classList.add('hidden');
    persist();
    render();
  }

  function addSubject(name: string, difficulty: DifficultyKey, weight: number): void {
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
      color: pickNextColor(state.subjects),
      checklist: [],
    });
    persist();
    el.subjectNameInput.value = '';
    el.subjectNameInput.focus();
    renderSubjects();
    renderHeader();
  }

  function updateSubjectDifficulty(subjectId: string, difficulty: DifficultyKey): void {
    const subject = state.subjects.find((item) => item.id === subjectId);
    if (!subject) {
      return;
    }
    subject.difficulty = difficulty;
    persist();
    renderSubjects();
  }

  function updateSubjectWeight(subjectId: string, weight: number): void {
    const subject = state.subjects.find((item) => item.id === subjectId);
    if (!subject) {
      return;
    }
    subject.weight = sanitizeWeight(weight);
    persist();
    renderSubjects();
  }

  function removeSubject(subjectId: string): void {
    state.subjects = state.subjects.filter((subject) => subject.id !== subjectId);
    openDashboardChecklists.delete(subjectId);
    if (editingDashboardChecklistItem?.subjectId === subjectId) {
      editingDashboardChecklistItem = null;
    }
    persist();
    renderSubjects();
    renderHeader();
  }

  function showResetConfirmBar(): void {
    el.resetConfirmBar.classList.remove('hidden');
    if (typeof el.resetConfirmBar.scrollIntoView === 'function') {
      el.resetConfirmBar.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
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

  el.btnHeaderEdit.addEventListener('click', () => setStep('subjects'), { signal });
  el.btnHeaderReset.addEventListener('click', showResetConfirmBar, { signal });
  el.btnThemeToggle.addEventListener('click', toggleTheme, { signal });

  bindHoursStepEvents(el, signal, {
    onSubmitHours: (weeklyHours) => {
      state.weeklyHours = weeklyHours;
      setStep('subjects');
    },
  });

  bindSubjectsStepEvents(
    el,
    signal,
    () => ({ difficulty: selectedAddDifficulty, weight: selectedAddWeight }),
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
      onAddSubject: addSubject,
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
    onRequestResetWeek: showResetConfirmBar,
    onCancelResetWeek: () => {
      el.resetConfirmBar.classList.add('hidden');
    },
    onConfirmResetWeek: () => {
      for (const subject of state.subjects) {
        subject.studiedSeconds = 0;
        subject.completedPomodoros = 0;
      }
      el.resetConfirmBar.classList.add('hidden');
      persist();
      renderDashboard();
    },
  });

  pomodoroModal.bindEvents(signal);

  applyTheme();
  pomodoroModal.init();
  render();

  return {
    destroy: () => {
      abortController.abort();
      pomodoroModal.destroy();
    },
  };
}

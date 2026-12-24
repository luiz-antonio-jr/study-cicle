import { DEFAULT_WEIGHT, isDifficultyKey, pickNextColor, sanitizeWeight } from '../domain/cycle';
import type { AppState, DifficultyKey, StepName } from '../domain/types';
import type { AlarmService } from '../services/alarm';
import { loadState, saveState } from '../services/storage';
import { applyThemeToDocument, resolveTheme, systemPrefersDark } from '../services/theme';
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
  });

  function renderSubjects(): void {
    renderSubjectsStep(el, state, {
      onUpdateDifficulty: updateSubjectDifficulty,
      onUpdateWeight: updateSubjectWeight,
      onRemoveSubject: removeSubject,
    });
  }

  function renderDashboard(): void {
    renderDashboardStep(el, state, (subjectId) => pomodoroModal.open(subjectId));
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

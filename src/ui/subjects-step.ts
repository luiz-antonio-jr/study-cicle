import {
  calculateCycle,
  DIFFICULTIES,
  DIFFICULTY_ORDER,
  isDifficultyKey,
  sanitizeWeight,
  WEIGHT_OPTIONS,
} from '../domain/cycle';
import { formatMinutes } from '../domain/formatters';
import type { AppState, DifficultyKey } from '../domain/types';
import type { AppElements } from './dom';
import { createTrashIcon } from './icons';

export interface SubjectsStepCallbacks {
  onChangeHours(): void;
  onAddSubject(name: string, difficulty: DifficultyKey, weight: number): void;
  onUpdateDifficulty(subjectId: string, difficulty: DifficultyKey): void;
  onUpdateWeight(subjectId: string, weight: number): void;
  onRemoveSubject(subjectId: string): void;
  onBackToHours(): void;
  onGoDashboard(): void;
}

export function showSubjectError(el: AppElements, message: string): void {
  if (!message) {
    el.subjectError.textContent = '';
    el.subjectError.classList.add('hidden');
    return;
  }
  el.subjectError.textContent = message;
  el.subjectError.classList.remove('hidden');
}

export function renderSubjectsStep(
  el: AppElements,
  state: AppState,
  callbacks: Pick<
    SubjectsStepCallbacks,
    'onUpdateDifficulty' | 'onUpdateWeight' | 'onRemoveSubject'
  >,
): void {
  const calc = calculateCycle(state.weeklyHours, state.subjects, state.pomodoroConfig.focusMin);
  el.setupHoursDisplay.textContent = formatMinutes(calc.totalMinutes);
  el.setupSubjectCount.textContent = String(state.subjects.length);

  el.setupTotalPreview.textContent =
    state.subjects.length > 0 ? `Total distribuído: ${formatMinutes(calc.totalMinutes)}` : '';

  el.setupSubjectsEmpty.classList.toggle('hidden', state.subjects.length > 0);
  el.btnGoDashboard.disabled = state.subjects.length === 0;

  el.setupSubjectsList.textContent = '';
  for (const item of calc.items) {
    const li = document.createElement('li');
    li.className = 'setup-subject-row';

    const main = document.createElement('div');
    main.className = 'setup-subject-main';

    const dot = document.createElement('span');
    dot.className = 'subject-dot';
    dot.style.backgroundColor = item.color;

    const nameEl = document.createElement('span');
    nameEl.className = 'setup-subject-name';
    nameEl.textContent = item.name;
    nameEl.title = item.name;

    main.appendChild(dot);
    main.appendChild(nameEl);

    const controlsWrap = document.createElement('div');
    controlsWrap.className = 'setup-subject-controls';

    const diffGroup = document.createElement('div');
    diffGroup.className = 'inline-diff-group';
    diffGroup.setAttribute('role', 'group');
    diffGroup.setAttribute('aria-label', `Dificuldade de ${item.name}`);

    for (const diffKey of DIFFICULTY_ORDER) {
      const diffInfo = DIFFICULTIES[diffKey];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `inline-diff-btn${item.difficulty === diffKey ? ' active' : ''}`;
      btn.setAttribute('data-difficulty', diffKey);
      btn.setAttribute('aria-pressed', item.difficulty === diffKey ? 'true' : 'false');
      btn.textContent = diffInfo.label;
      btn.addEventListener('click', () => {
        callbacks.onUpdateDifficulty(item.id, diffKey);
      });
      diffGroup.appendChild(btn);
    }

    const weightGroup = document.createElement('div');
    weightGroup.className = 'inline-weight-group';
    weightGroup.setAttribute('role', 'group');
    weightGroup.setAttribute('aria-label', `Peso de ${item.name}`);

    const weightLabel = document.createElement('span');
    weightLabel.className = 'inline-weight-label';
    weightLabel.textContent = 'Peso';
    weightGroup.appendChild(weightLabel);

    for (const weightVal of WEIGHT_OPTIONS) {
      const wBtn = document.createElement('button');
      wBtn.type = 'button';
      wBtn.className = `inline-weight-btn${item.weight === weightVal ? ' active' : ''}`;
      wBtn.setAttribute('data-weight', String(weightVal));
      wBtn.setAttribute('aria-pressed', item.weight === weightVal ? 'true' : 'false');
      wBtn.textContent = String(weightVal);
      wBtn.addEventListener('click', () => {
        callbacks.onUpdateWeight(item.id, weightVal);
      });
      weightGroup.appendChild(wBtn);
    }

    controlsWrap.appendChild(diffGroup);
    controlsWrap.appendChild(weightGroup);

    const preview = document.createElement('div');
    preview.className = 'setup-subject-preview';
    const previewStrong = document.createElement('strong');
    previewStrong.textContent = formatMinutes(item.allocatedMinutes);
    const previewPct = document.createElement('span');
    previewPct.textContent = `${Math.round(item.percentage)}% do ciclo`;
    preview.appendChild(previewStrong);
    preview.appendChild(previewPct);

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'icon-btn danger';
    removeBtn.setAttribute('aria-label', `Remover ${item.name}`);
    removeBtn.title = 'Remover matéria';
    removeBtn.appendChild(createTrashIcon());
    removeBtn.addEventListener('click', () => {
      callbacks.onRemoveSubject(item.id);
    });

    li.appendChild(main);
    li.appendChild(controlsWrap);
    li.appendChild(preview);
    li.appendChild(removeBtn);
    el.setupSubjectsList.appendChild(li);
  }
}

export function bindSubjectsStepEvents(
  el: AppElements,
  signal: AbortSignal,
  getSelection: () => { difficulty: DifficultyKey; weight: number },
  setSelection: (next: { difficulty?: DifficultyKey; weight?: number }) => void,
  callbacks: Pick<
    SubjectsStepCallbacks,
    'onChangeHours' | 'onAddSubject' | 'onBackToHours' | 'onGoDashboard'
  >,
): void {
  el.btnChangeHours.addEventListener('click', callbacks.onChangeHours, { signal });

  for (const btn of el.addDifficultyButtons) {
    btn.addEventListener(
      'click',
      () => {
        const attr = btn.getAttribute('data-difficulty');
        if (!isDifficultyKey(attr)) {
          return;
        }
        setSelection({ difficulty: attr });
        for (const other of el.addDifficultyButtons) {
          const isSelected = other === btn;
          other.classList.toggle('active', isSelected);
          other.setAttribute('aria-checked', isSelected ? 'true' : 'false');
        }
      },
      { signal },
    );
  }

  for (const btn of el.addWeightButtons) {
    btn.addEventListener(
      'click',
      () => {
        const weight = sanitizeWeight(btn.getAttribute('data-weight'));
        setSelection({ weight });
        for (const other of el.addWeightButtons) {
          const isSelected = other === btn;
          other.classList.toggle('active', isSelected);
          other.setAttribute('aria-checked', isSelected ? 'true' : 'false');
        }
      },
      { signal },
    );
  }

  el.subjectForm.addEventListener(
    'submit',
    (event) => {
      event.preventDefault();
      const selection = getSelection();
      callbacks.onAddSubject(el.subjectNameInput.value, selection.difficulty, selection.weight);
    },
    { signal },
  );

  el.subjectNameInput.addEventListener(
    'input',
    () => {
      if (!el.subjectError.classList.contains('hidden')) {
        showSubjectError(el, '');
      }
    },
    { signal },
  );

  el.btnBackToHours.addEventListener('click', callbacks.onBackToHours, { signal });
  el.btnGoDashboard.addEventListener('click', callbacks.onGoDashboard, { signal });
}

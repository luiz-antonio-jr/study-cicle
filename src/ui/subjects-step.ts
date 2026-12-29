import {
  calculateCycle,
  DIFFICULTIES,
  DIFFICULTY_ORDER,
  getWeightFactor,
  isDifficultyKey,
  sanitizeWeight,
  WEIGHT_OPTIONS,
} from '../domain/cycle';
import { formatMinutes, formatMultiplierValue } from '../domain/formatters';
import { getActiveProfile } from '../domain/profiles';
import type { AppState, DifficultyKey, ReorderDirection } from '../domain/types';
import {
  createSubjectColorTray,
  createSubjectColorTrigger,
  renderAddColorPicker,
} from './color-picker';
import type { AppElements } from './dom';
import { createSlidersIcon, createTrashIcon } from './icons';
import {
  bindVerticalListDragReorder,
  createDragHandleButton,
  handleReorderKeyboardShortcut,
} from './subject-reorder';

export interface SubjectsStepCallbacks {
  onChangeHours(): void;
  onOpenCycleConfig(): void;
  onAddSubject(name: string, difficulty: DifficultyKey, weight: number, color: string): void;
  onUpdateDifficulty(subjectId: string, difficulty: DifficultyKey): void;
  onUpdateWeight(subjectId: string, weight: number): void;
  onToggleColorPicker(subjectId: string): void;
  onUpdateColor(subjectId: string, color: string): void;
  onMoveSubject(subjectId: string, direction: ReorderDirection): void;
  onReorderSubject(fromIndex: number, toIndex: number): void;
  onCancelReorder(): void;
  onRemoveSubject(subjectId: string): void;
  onBackToHours(): void;
  onGoDashboard(): void;
}

export interface SubjectsRenderOptions {
  selectedAddColor: string;
  openColorPickerSubjectId: string | null;
  onSelectAddColor(color: string): void;
  onUpdateDifficulty(subjectId: string, difficulty: DifficultyKey): void;
  onUpdateWeight(subjectId: string, weight: number): void;
  onToggleColorPicker(subjectId: string): void;
  onUpdateColor(subjectId: string, color: string): void;
  onMoveSubject(subjectId: string, direction: ReorderDirection): void;
  onRemoveSubject(subjectId: string): void;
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
  options: SubjectsRenderOptions,
): void {
  const activeProfile = getActiveProfile(state);
  const calc = calculateCycle(
    activeProfile.weeklyHours,
    activeProfile.subjects,
    state.pomodoroConfig.focusMin,
    activeProfile.cycleConfig,
  );
  el.setupHoursDisplay.textContent = formatMinutes(calc.totalMinutes);
  el.setupSubjectCount.textContent = String(activeProfile.subjects.length);

  // Sync difficulty button titles with active multipliers
  for (const btn of el.addDifficultyButtons) {
    const key = btn.getAttribute('data-difficulty');
    if (isDifficultyKey(key)) {
      const info = DIFFICULTIES[key];
      const factor = activeProfile.cycleConfig.difficultyMultipliers[key];
      btn.title = `${info.label} (×${formatMultiplierValue(factor)})`;
    }
  }

  // Sync add-form weight button labels with active weight values
  for (const btn of el.addWeightButtons) {
    const slot = sanitizeWeight(btn.getAttribute('data-weight'));
    const valueLabel = formatMultiplierValue(getWeightFactor(slot, activeProfile.cycleConfig));
    btn.textContent = valueLabel;
    btn.setAttribute('aria-label', `${valueLabel} (nível de peso ${slot})`);
    btn.title = `Peso ${slot}: ${valueLabel}`;
  }

  renderAddColorPicker(el.addColorControl, options.selectedAddColor, options.onSelectAddColor);

  el.setupTotalPreview.textContent =
    activeProfile.subjects.length > 0
      ? `Total distribuído: ${formatMinutes(calc.totalMinutes)}`
      : '';

  el.setupSubjectsEmpty.classList.toggle('hidden', activeProfile.subjects.length > 0);
  el.btnGoDashboard.disabled = activeProfile.subjects.length === 0;

  el.setupSubjectsList.textContent = '';
  const totalItems = calc.items.length;
  for (let i = 0; i < totalItems; i += 1) {
    const item = calc.items[i];
    if (!item) {
      continue;
    }
    const li = document.createElement('li');
    li.className = 'setup-subject-row';
    li.setAttribute('data-subject-id', item.id);
    li.addEventListener('keydown', (event) => {
      handleReorderKeyboardShortcut(event, item.id, i, totalItems, options.onMoveSubject);
    });

    const dragHandle = createDragHandleButton({
      subjectId: item.id,
      subjectName: item.name,
      index: i,
      total: totalItems,
      onMove: options.onMoveSubject,
    });

    const main = document.createElement('div');
    main.className = 'setup-subject-main';

    const isColorOpen = options.openColorPickerSubjectId === item.id;
    const colorTrigger = createSubjectColorTrigger({
      subjectId: item.id,
      subjectName: item.name,
      currentColor: item.color,
      isOpen: isColorOpen,
      onToggle: options.onToggleColorPicker,
    });

    const identityWrap = document.createElement('div');
    identityWrap.className = 'setup-subject-identity';

    const nameEl = document.createElement('span');
    nameEl.className = 'setup-subject-name';
    nameEl.textContent = item.name;
    nameEl.title = item.name;
    identityWrap.appendChild(nameEl);

    if (item.checklist.length > 0) {
      const topicsBadge = document.createElement('span');
      topicsBadge.className = 'setup-subject-topics-badge';
      topicsBadge.textContent =
        item.checklist.length === 1 ? '1 tópico' : `${item.checklist.length} tópicos`;
      identityWrap.appendChild(topicsBadge);
    }

    main.appendChild(colorTrigger);
    main.appendChild(identityWrap);

    const controlsWrap = document.createElement('div');
    controlsWrap.className = 'setup-subject-controls';

    const diffGroup = document.createElement('div');
    diffGroup.className = 'inline-diff-group';
    diffGroup.setAttribute('role', 'group');
    diffGroup.setAttribute('aria-label', `Dificuldade de ${item.name}`);

    for (const diffKey of DIFFICULTY_ORDER) {
      const diffInfo = DIFFICULTIES[diffKey];
      const factor = activeProfile.cycleConfig.difficultyMultipliers[diffKey];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `inline-diff-btn${item.difficulty === diffKey ? ' active' : ''}`;
      btn.setAttribute('data-difficulty', diffKey);
      btn.setAttribute('aria-pressed', item.difficulty === diffKey ? 'true' : 'false');
      btn.title = `${diffInfo.label} (×${formatMultiplierValue(factor)})`;
      btn.textContent = diffInfo.label;
      btn.addEventListener('click', () => {
        options.onUpdateDifficulty(item.id, diffKey);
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

    for (const weightSlot of WEIGHT_OPTIONS) {
      const valueLabel = formatMultiplierValue(
        getWeightFactor(weightSlot, activeProfile.cycleConfig),
      );
      const wBtn = document.createElement('button');
      wBtn.type = 'button';
      wBtn.className = `inline-weight-btn${item.weight === weightSlot ? ' active' : ''}`;
      wBtn.setAttribute('data-weight', String(weightSlot));
      wBtn.setAttribute('aria-pressed', item.weight === weightSlot ? 'true' : 'false');
      wBtn.title = `Peso ${weightSlot}: ${valueLabel}`;
      wBtn.textContent = valueLabel;
      wBtn.addEventListener('click', () => {
        options.onUpdateWeight(item.id, weightSlot);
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
      options.onRemoveSubject(item.id);
    });

    li.appendChild(dragHandle);
    li.appendChild(main);
    li.appendChild(controlsWrap);
    li.appendChild(preview);
    li.appendChild(removeBtn);

    if (isColorOpen) {
      li.appendChild(
        createSubjectColorTray({
          subjectId: item.id,
          subjectName: item.name,
          currentColor: item.color,
          onSelectColor: options.onUpdateColor,
        }),
      );
    }

    el.setupSubjectsList.appendChild(li);
  }
}

export function bindSubjectsStepEvents(
  el: AppElements,
  signal: AbortSignal,
  getSelection: () => { difficulty: DifficultyKey; weight: number; color: string },
  setSelection: (next: { difficulty?: DifficultyKey; weight?: number }) => void,
  callbacks: Pick<
    SubjectsStepCallbacks,
    | 'onChangeHours'
    | 'onOpenCycleConfig'
    | 'onAddSubject'
    | 'onReorderSubject'
    | 'onCancelReorder'
    | 'onBackToHours'
    | 'onGoDashboard'
  >,
): void {
  if (el.btnOpenCycleConfig.querySelector('svg') === null) {
    el.btnOpenCycleConfig.prepend(createSlidersIcon());
  }

  bindVerticalListDragReorder(el.setupSubjectsList, signal, {
    onReorder: callbacks.onReorderSubject,
    onCancel: callbacks.onCancelReorder,
  });

  el.btnChangeHours.addEventListener('click', callbacks.onChangeHours, { signal });
  el.btnOpenCycleConfig.addEventListener('click', callbacks.onOpenCycleConfig, { signal });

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
      callbacks.onAddSubject(
        el.subjectNameInput.value,
        selection.difficulty,
        selection.weight,
        selection.color,
      );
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

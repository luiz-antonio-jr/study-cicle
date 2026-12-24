import { validateCycleConfigInput } from '../domain/cycle';
import { formatMultiplierValue } from '../domain/formatters';
import type { CycleConfig, CycleConfigFieldKey } from '../domain/types';
import type { AppElements } from './dom';

export interface CycleConfigModalDeps {
  elements: AppElements;
  getConfig(): CycleConfig;
  onApply(config: CycleConfig): void;
  onResetDefaults(): void;
}

export interface CycleConfigModalController {
  open(triggerEl?: Element | null): void;
  close(): void;
  isOpen(): boolean;
  bindEvents(signal: AbortSignal): void;
  destroy(): void;
}

export function createCycleConfigModalController(
  deps: CycleConfigModalDeps,
): CycleConfigModalController {
  const { elements: el } = deps;
  let lastFocusedElement: Element | null = null;

  const fieldInputs: Record<CycleConfigFieldKey, HTMLInputElement> = {
    easy: el.cfgDiffEasy,
    medium: el.cfgDiffMedium,
    hard: el.cfgDiffHard,
    'weight-1': el.cfgWeight1,
    'weight-2': el.cfgWeight2,
    'weight-3': el.cfgWeight3,
    'weight-4': el.cfgWeight4,
    'weight-5': el.cfgWeight5,
  };

  const allInputs = Object.values(fieldInputs);

  function clearFeedback(): void {
    el.cycleConfigError.textContent = '';
    el.cycleConfigError.classList.add('hidden');
    el.cycleConfigStatus.textContent = '';
    el.cycleConfigStatus.classList.add('hidden');
    for (const input of allInputs) {
      input.removeAttribute('aria-invalid');
    }
  }

  function syncInputsFromConfig(config: CycleConfig): void {
    el.cfgDiffEasy.value = formatMultiplierValue(config.difficultyMultipliers.easy);
    el.cfgDiffMedium.value = formatMultiplierValue(config.difficultyMultipliers.medium);
    el.cfgDiffHard.value = formatMultiplierValue(config.difficultyMultipliers.hard);
    el.cfgWeight1.value = formatMultiplierValue(config.weightValues[0]);
    el.cfgWeight2.value = formatMultiplierValue(config.weightValues[1]);
    el.cfgWeight3.value = formatMultiplierValue(config.weightValues[2]);
    el.cfgWeight4.value = formatMultiplierValue(config.weightValues[3]);
    el.cfgWeight5.value = formatMultiplierValue(config.weightValues[4]);
  }

  function isOpen(): boolean {
    return !el.cycleConfigModal.classList.contains('hidden');
  }

  function open(triggerEl?: Element | null): void {
    lastFocusedElement = triggerEl ?? document.activeElement;
    syncInputsFromConfig(deps.getConfig());
    clearFeedback();
    el.appShell.setAttribute('inert', '');
    el.cycleConfigModal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    el.cfgDiffEasy.focus();
  }

  function close(): void {
    if (!isOpen()) {
      return;
    }
    el.cycleConfigModal.classList.add('hidden');
    el.appShell.removeAttribute('inert');
    document.body.style.overflow = '';
    clearFeedback();
    if (lastFocusedElement instanceof HTMLElement) {
      lastFocusedElement.focus();
    }
    lastFocusedElement = null;
  }

  function handleSubmit(event: Event): void {
    event.preventDefault();
    clearFeedback();

    const result = validateCycleConfigInput({
      easy: el.cfgDiffEasy.value,
      medium: el.cfgDiffMedium.value,
      hard: el.cfgDiffHard.value,
      weights: [
        el.cfgWeight1.value,
        el.cfgWeight2.value,
        el.cfgWeight3.value,
        el.cfgWeight4.value,
        el.cfgWeight5.value,
      ],
    });

    if (!result.valid) {
      const invalidInput = fieldInputs[result.invalidField];
      invalidInput.setAttribute('aria-invalid', 'true');
      el.cycleConfigError.textContent = result.message;
      el.cycleConfigError.classList.remove('hidden');
      invalidInput.focus();
      return;
    }

    deps.onApply(result.config);
    close();
  }

  function handleResetDefaults(): void {
    deps.onResetDefaults();
    syncInputsFromConfig(deps.getConfig());
    clearFeedback();
    el.cycleConfigStatus.textContent = 'Valores padrão restaurados.';
    el.cycleConfigStatus.classList.remove('hidden');
  }

  function bindEvents(signal: AbortSignal): void {
    el.cycleConfigForm.addEventListener('submit', handleSubmit, { signal });
    el.btnResetCycleConfig.addEventListener('click', handleResetDefaults, { signal });
    el.btnCloseCycleConfig.addEventListener('click', close, { signal });
    el.btnCancelCycleConfig.addEventListener('click', close, { signal });

    el.cycleConfigModal.addEventListener(
      'click',
      (event) => {
        if (event.target === el.cycleConfigModal) {
          close();
        }
      },
      { signal },
    );

    document.addEventListener(
      'keydown',
      (event) => {
        if (event.defaultPrevented) {
          return;
        }
        if (event.key === 'Escape' && isOpen()) {
          event.preventDefault();
          close();
        }
      },
      { signal },
    );

    for (const input of allInputs) {
      input.addEventListener(
        'input',
        () => {
          input.removeAttribute('aria-invalid');
          if (!el.cycleConfigError.classList.contains('hidden')) {
            el.cycleConfigError.textContent = '';
            el.cycleConfigError.classList.add('hidden');
          }
          if (!el.cycleConfigStatus.classList.contains('hidden')) {
            el.cycleConfigStatus.textContent = '';
            el.cycleConfigStatus.classList.add('hidden');
          }
        },
        { signal },
      );
    }
  }

  function destroy(): void {
    el.appShell.removeAttribute('inert');
    document.body.style.overflow = '';
    lastFocusedElement = null;
  }

  return { open, close, isOpen, bindEvents, destroy };
}

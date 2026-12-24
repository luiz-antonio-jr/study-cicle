import { parseWeeklyHoursInput } from '../domain/cycle';
import type { AppElements } from './dom';

export interface HoursStepCallbacks {
  onSubmitHours(weeklyHours: number): void;
}

export function syncPresetChips(el: AppElements, currentValue: string | number): void {
  const numericCurrent = Number(currentValue);
  for (const chip of el.presetChips) {
    const preset = Number(chip.getAttribute('data-hours-preset'));
    chip.classList.toggle('active', preset === numericCurrent);
  }
}

export function showHoursError(el: AppElements, message: string): void {
  if (!message) {
    el.hoursError.textContent = '';
    el.hoursError.classList.add('hidden');
    return;
  }
  el.hoursError.textContent = message;
  el.hoursError.classList.remove('hidden');
}

export function renderHoursStep(el: AppElements, weeklyHours: number): void {
  el.weeklyHoursInput.value = String(weeklyHours);
  syncPresetChips(el, weeklyHours);
}

export function bindHoursStepEvents(
  el: AppElements,
  signal: AbortSignal,
  callbacks: HoursStepCallbacks,
): void {
  for (const chip of el.presetChips) {
    chip.addEventListener(
      'click',
      () => {
        const preset = Number(chip.getAttribute('data-hours-preset'));
        el.weeklyHoursInput.value = String(preset);
        showHoursError(el, '');
        syncPresetChips(el, preset);
      },
      { signal },
    );
  }

  el.weeklyHoursInput.addEventListener(
    'input',
    () => {
      showHoursError(el, '');
      syncPresetChips(el, el.weeklyHoursInput.value);
    },
    { signal },
  );

  el.hoursForm.addEventListener(
    'submit',
    (event) => {
      event.preventDefault();
      const parsed = parseWeeklyHoursInput(el.weeklyHoursInput.value);
      if (!parsed.valid) {
        showHoursError(el, parsed.message);
        el.weeklyHoursInput.focus();
        return;
      }
      showHoursError(el, '');
      callbacks.onSubmitHours(parsed.value);
    },
    { signal },
  );
}

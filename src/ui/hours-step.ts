import { parseWeeklyHoursInput } from '../domain/cycle';
import { formatMinutes } from '../domain/formatters';
import { isWeekdayIndex } from '../domain/history';
import type { WeekdayIndex } from '../domain/types';
import type { AppElements } from './dom';

export interface HoursStepCallbacks {
  onSubmitHours(weeklyHours: number): void;
  onToggleRestWeekday(weekday: WeekdayIndex): void;
  onOpenImportSyllabus(weeklyHours: number): void;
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

export function updateHoursRestHint(
  el: AppElements,
  weeklyHours: number | null,
  restWeekdays: readonly WeekdayIndex[],
): void {
  if (restWeekdays.length === 0) {
    el.hoursRestHint.textContent =
      'Dias de folga não quebram sua sequência de estudos. Você também pode ajustar na tela de Evolução.';
    return;
  }
  if (restWeekdays.length >= 7) {
    el.hoursRestHint.textContent =
      'Todos os dias estão marcados como folga. Dias de folga não quebram sua sequência.';
    return;
  }
  const studyDays = 7 - restWeekdays.length;
  const dayLabel = studyDays === 1 ? '1 dia' : `${studyDays} dias`;
  if (weeklyHours !== null && weeklyHours > 0) {
    const avgMin = Math.max(1, Math.round((weeklyHours * 60) / studyDays));
    el.hoursRestHint.textContent = `${dayLabel} de estudo por semana (~${formatMinutes(avgMin)}/dia). Dias de folga não quebram sua sequência.`;
    return;
  }
  el.hoursRestHint.textContent = `${dayLabel} de estudo por semana. Dias de folga não quebram sua sequência.`;
}

export function syncHoursRestWeekdays(
  el: AppElements,
  restWeekdays: readonly WeekdayIndex[],
): void {
  for (const btn of el.hoursRestWeekdayButtons) {
    const rawWeekday = Number(btn.getAttribute('data-rest-weekday'));
    const isActive = isWeekdayIndex(rawWeekday) && restWeekdays.includes(rawWeekday);
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
  }
  const parsed = parseWeeklyHoursInput(el.weeklyHoursInput.value);
  updateHoursRestHint(el, parsed.valid ? parsed.value : null, restWeekdays);
}

export function renderHoursStep(
  el: AppElements,
  weeklyHours: number,
  restWeekdays: readonly WeekdayIndex[],
): void {
  el.weeklyHoursInput.value = String(weeklyHours);
  syncPresetChips(el, weeklyHours);
  syncHoursRestWeekdays(el, restWeekdays);
}

export function bindHoursStepEvents(
  el: AppElements,
  signal: AbortSignal,
  callbacks: HoursStepCallbacks,
  getRestWeekdays: () => readonly WeekdayIndex[],
): void {
  for (const chip of el.presetChips) {
    chip.addEventListener(
      'click',
      () => {
        const preset = Number(chip.getAttribute('data-hours-preset'));
        el.weeklyHoursInput.value = String(preset);
        showHoursError(el, '');
        syncPresetChips(el, preset);
        updateHoursRestHint(el, preset, getRestWeekdays());
      },
      { signal },
    );
  }

  for (const btn of el.hoursRestWeekdayButtons) {
    btn.addEventListener(
      'click',
      () => {
        const weekday = Number(btn.getAttribute('data-rest-weekday'));
        if (isWeekdayIndex(weekday)) {
          callbacks.onToggleRestWeekday(weekday);
        }
      },
      { signal },
    );
  }

  el.weeklyHoursInput.addEventListener(
    'input',
    () => {
      showHoursError(el, '');
      syncPresetChips(el, el.weeklyHoursInput.value);
      const parsed = parseWeeklyHoursInput(el.weeklyHoursInput.value);
      updateHoursRestHint(el, parsed.valid ? parsed.value : null, getRestWeekdays());
    },
    { signal },
  );

  el.btnOpenImportSyllabus.addEventListener(
    'click',
    () => {
      const parsed = parseWeeklyHoursInput(el.weeklyHoursInput.value);
      if (!parsed.valid) {
        showHoursError(el, parsed.message);
        el.weeklyHoursInput.focus();
        return;
      }
      showHoursError(el, '');
      callbacks.onOpenImportSyllabus(parsed.value);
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

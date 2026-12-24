import { formatDurationSeconds } from '../domain/formatters';
import type { AppElements } from './dom';
import { formatStreakDays } from './streak-kpi';

export interface CycleCompleteSummary {
  totalStudiedSeconds: number;
  completedSubjectsCount: number;
  totalSubjectsCount: number;
  streakDays: number;
}

export interface CycleCompleteModalDeps {
  elements: AppElements;
  onResetWeek(): void;
  onReplanWeek(): void;
}

export interface CycleCompleteModalController {
  open(summary: CycleCompleteSummary, triggerEl?: Element | null): void;
  close(): void;
  isOpen(): boolean;
  bindEvents(signal: AbortSignal): void;
  destroy(): void;
}

export function createCycleCompleteModalController(
  deps: CycleCompleteModalDeps,
): CycleCompleteModalController {
  const { elements: el } = deps;
  let lastFocusedElement: Element | null = null;

  function isOpen(): boolean {
    return !el.cycleCompleteModal.classList.contains('hidden');
  }

  function close(): void {
    if (!isOpen()) {
      return;
    }
    el.cycleCompleteModal.classList.add('hidden');
    el.appShell.removeAttribute('inert');
    document.body.style.overflow = '';
    if (lastFocusedElement instanceof HTMLElement && lastFocusedElement.isConnected) {
      lastFocusedElement.focus();
    }
    lastFocusedElement = null;
  }

  function open(summary: CycleCompleteSummary, triggerEl?: Element | null): void {
    lastFocusedElement = triggerEl ?? document.activeElement;
    el.cycleCompleteStudied.textContent = formatDurationSeconds(summary.totalStudiedSeconds);
    el.cycleCompleteSubjects.textContent = `${summary.completedSubjectsCount} / ${summary.totalSubjectsCount}`;
    el.cycleCompleteStreak.textContent = formatStreakDays(summary.streakDays);

    el.appShell.setAttribute('inert', '');
    el.cycleCompleteModal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    el.btnCycleCompleteLater.focus();
  }

  function handleResetWeek(): void {
    close();
    deps.onResetWeek();
  }

  function handleReplanWeek(): void {
    close();
    deps.onReplanWeek();
  }

  function bindEvents(signal: AbortSignal): void {
    el.btnCloseCycleComplete.addEventListener('click', close, { signal });
    el.btnCycleCompleteLater.addEventListener('click', close, { signal });
    el.btnCycleCompleteReset.addEventListener('click', handleResetWeek, { signal });
    el.btnCycleCompleteReplan.addEventListener('click', handleReplanWeek, { signal });

    el.cycleCompleteModal.addEventListener(
      'click',
      (event) => {
        if (event.target === el.cycleCompleteModal) {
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
  }

  function destroy(): void {
    if (isOpen()) {
      el.cycleCompleteModal.classList.add('hidden');
      el.appShell.removeAttribute('inert');
      document.body.style.overflow = '';
    }
    lastFocusedElement = null;
  }

  return {
    open,
    close,
    isOpen,
    bindEvents,
    destroy,
  };
}

import { getStudyStreakSummary, toggleRestWeekdayWithScope } from '../domain/history';
import type { AppState, RestWeekdayChangeScope, WeekdayIndex } from '../domain/types';
import type { AppElements } from './dom';
import { formatStreakDays } from './streak-kpi';

interface WeekdayPluralLabels {
  readonly of: string;
  readonly on: string;
}

const WEEKDAY_PLURAL_LABELS: Record<WeekdayIndex, WeekdayPluralLabels> = {
  0: { of: 'das segundas-feiras', on: 'às segundas-feiras' },
  1: { of: 'das terças-feiras', on: 'às terças-feiras' },
  2: { of: 'das quartas-feiras', on: 'às quartas-feiras' },
  3: { of: 'das quintas-feiras', on: 'às quintas-feiras' },
  4: { of: 'das sextas-feiras', on: 'às sextas-feiras' },
  5: { of: 'dos sábados', on: 'aos sábados' },
  6: { of: 'dos domingos', on: 'aos domingos' },
};

export interface RestWeekdayModalOpenParams {
  weekday: WeekdayIndex;
  triggerEl?: Element | null;
  todayDateKey: string;
  anchorDateKey: string;
}

export interface RestWeekdayModalDeps {
  elements: AppElements;
  getState(): AppState;
  onConfirm(weekday: WeekdayIndex, scope: RestWeekdayChangeScope): void;
}

export interface RestWeekdayModalController {
  open(params: RestWeekdayModalOpenParams): void;
  close(): void;
  isOpen(): boolean;
  bindEvents(signal: AbortSignal): void;
  destroy(): void;
}

export function createRestWeekdayModalController(
  deps: RestWeekdayModalDeps,
): RestWeekdayModalController {
  const { elements: el } = deps;
  let lastFocusedElement: Element | null = null;
  let pendingWeekday: WeekdayIndex | null = null;

  function isOpen(): boolean {
    return !el.restWeekdayModal.classList.contains('hidden');
  }

  function close(): void {
    if (!isOpen()) {
      return;
    }
    el.restWeekdayModal.classList.add('hidden');
    el.appShell.removeAttribute('inert');
    document.body.style.overflow = '';
    pendingWeekday = null;
    if (lastFocusedElement instanceof HTMLElement) {
      lastFocusedElement.focus();
    }
    lastFocusedElement = null;
  }

  function open(params: RestWeekdayModalOpenParams): void {
    const state = deps.getState();
    const { weekday, todayDateKey, anchorDateKey } = params;
    const isRemoving = state.restDays.weekdays.includes(weekday);
    const labels = WEEKDAY_PLURAL_LABELS[weekday];

    lastFocusedElement = params.triggerEl ?? document.activeElement;
    pendingWeekday = weekday;

    const beforeStreak = getStudyStreakSummary(state.studySessions, todayDateKey, state.restDays);
    const afterAllConfig = toggleRestWeekdayWithScope(
      state.restDays,
      weekday,
      'all',
      todayDateKey,
      anchorDateKey,
    );
    const afterAllStreak = getStudyStreakSummary(state.studySessions, todayDateKey, afterAllConfig);

    const hasStreakDelta =
      afterAllStreak.currentDays !== beforeStreak.currentDays ||
      afterAllStreak.longestDays !== beforeStreak.longestDays;

    if (isRemoving) {
      el.restWeekdayModalTitle.textContent = `Remover folga fixa ${labels.of}?`;
      el.restWeekdayModalDesc.textContent =
        'Deseja manter os dias anteriores como folga ou remover a folga fixa de todos os dias?';
      el.restWeekdayWarningTitle.textContent =
        'Atenção: remover a folga dos dias passados pode interferir na sua sequência de estudos.';
      el.restWeekdayNote.textContent =
        'Datas fixadas individualmente como folga do dia nunca serão removidas.';
      el.btnRestWeekdayFutureOnly.textContent = 'Manter anteriores';
      el.btnRestWeekdayFutureOnly.className = 'btn btn-primary btn-sm';
      el.btnRestWeekdayAll.textContent = 'Remover de todos os dias';
      el.btnRestWeekdayAll.className = 'btn btn-danger btn-sm';
    } else {
      el.restWeekdayModalTitle.textContent = `Ativar folga fixa ${labels.on}?`;
      el.restWeekdayModalDesc.textContent =
        'Deseja aplicar esta folga fixa apenas a partir de hoje ou também em todos os dias passados?';
      el.restWeekdayWarningTitle.textContent =
        'Atenção: alterar a folga de dias passados pode interferir na sua sequência de estudos.';
      el.restWeekdayNote.textContent =
        'Datas marcadas individualmente como folga continuam preservadas.';
      el.btnRestWeekdayFutureOnly.textContent = 'Só a partir de hoje';
      el.btnRestWeekdayFutureOnly.className = 'btn btn-primary btn-sm';
      el.btnRestWeekdayAll.textContent = 'Aplicar em todos os dias';
      el.btnRestWeekdayAll.className = 'btn btn-secondary btn-sm';
    }

    if (hasStreakDelta) {
      const prefix = isRemoving ? 'Se remover de todos os dias' : 'Se aplicar em todos os dias';
      const parts: string[] = [];
      if (afterAllStreak.currentDays !== beforeStreak.currentDays) {
        parts.push(
          `sequência atual ${formatStreakDays(beforeStreak.currentDays)} → ${formatStreakDays(afterAllStreak.currentDays)}`,
        );
      }
      if (afterAllStreak.longestDays !== beforeStreak.longestDays) {
        parts.push(
          `recorde ${formatStreakDays(beforeStreak.longestDays)} → ${formatStreakDays(afterAllStreak.longestDays)}`,
        );
      }
      el.restWeekdayImpact.textContent = `${prefix}: ${parts.join(' • ')}.`;
      el.restWeekdayImpact.classList.remove('hidden');
    } else {
      el.restWeekdayImpact.textContent = '';
      el.restWeekdayImpact.classList.add('hidden');
    }

    el.appShell.setAttribute('inert', '');
    el.restWeekdayModal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    el.btnRestWeekdayFutureOnly.focus();
  }

  function confirm(scope: RestWeekdayChangeScope): void {
    if (pendingWeekday === null) {
      return;
    }
    const weekday = pendingWeekday;
    close();
    deps.onConfirm(weekday, scope);
  }

  function bindEvents(signal: AbortSignal): void {
    el.btnCloseRestWeekday.addEventListener('click', close, { signal });
    el.btnCancelRestWeekday.addEventListener('click', close, { signal });
    el.btnRestWeekdayFutureOnly.addEventListener('click', () => confirm('future-only'), { signal });
    el.btnRestWeekdayAll.addEventListener('click', () => confirm('all'), { signal });

    el.restWeekdayModal.addEventListener(
      'click',
      (event) => {
        if (event.target === el.restWeekdayModal) {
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
      el.restWeekdayModal.classList.add('hidden');
      el.appShell.removeAttribute('inert');
      document.body.style.overflow = '';
    }
    pendingWeekday = null;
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

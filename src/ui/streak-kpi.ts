import type { StudyStreakSummary } from '../domain/types';

export interface StreakKpiElements {
  card: HTMLElement;
  badge: HTMLElement;
  value: HTMLElement;
  meta: HTMLElement;
}

export function formatStreakDays(days: number): string {
  return days === 1 ? '1 dia' : `${days} dias`;
}

export function renderStreakKpi(els: StreakKpiElements, summary: StudyStreakSummary): void {
  els.card.setAttribute('data-streak-status', summary.status);
  els.value.textContent = formatStreakDays(summary.currentDays);
  els.value.setAttribute(
    'aria-label',
    summary.currentDays === 1
      ? 'Sequência atual de 1 dia seguido'
      : `Sequência atual de ${summary.currentDays} dias seguidos`,
  );

  els.badge.classList.remove('is-active', 'is-rest', 'is-at-risk', 'hidden');
  if (summary.status === 'active-today') {
    els.badge.textContent = 'Hoje ✓';
    els.badge.classList.add('is-active');
  } else if (summary.status === 'rest-day') {
    els.badge.textContent = 'Folga';
    els.badge.classList.add('is-rest');
  } else if (summary.status === 'at-risk') {
    els.badge.textContent = 'Falta hoje';
    els.badge.classList.add('is-at-risk');
  } else if (summary.isTodayRestDay) {
    els.badge.textContent = 'Folga';
    els.badge.classList.add('is-rest');
  } else {
    els.badge.textContent = '';
    els.badge.classList.add('hidden');
  }

  if (summary.status === 'active-today') {
    els.meta.textContent =
      summary.currentDays === summary.longestDays && summary.currentDays >= 2
        ? 'Seu recorde!'
        : `Recorde: ${formatStreakDays(summary.longestDays)}`;
  } else if (summary.status === 'rest-day') {
    els.meta.textContent = `Protegida pela folga • Recorde: ${formatStreakDays(summary.longestDays)}`;
  } else if (summary.status === 'at-risk') {
    els.meta.textContent = `Estude hoje para manter • Recorde: ${formatStreakDays(summary.longestDays)}`;
  } else if (summary.longestDays > 0) {
    els.meta.textContent = `Recorde: ${formatStreakDays(summary.longestDays)}`;
  } else if (summary.isTodayRestDay) {
    els.meta.textContent = 'Dia de folga planejado';
  } else {
    els.meta.textContent = 'Estude hoje para começar';
  }
}

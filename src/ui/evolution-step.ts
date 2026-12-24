import {
  formatCompactDuration,
  formatDateKeyFull,
  formatDateKeyShort,
  formatDurationSeconds,
  formatMinutes,
  formatMonthYear,
  formatTimeFromIso,
  formatWeekRange,
  WEEKDAY_LABELS_SHORT,
} from '../domain/formatters';
import {
  buildMonthlyCalendarGrid,
  getDailyStudyMap,
  getRecentSessions,
  getSessionsForWeek,
  getStudyStreakDays,
  getSubjectHistoryTotals,
  getWeekEndKey,
  getWeeklyStudySummary,
  getWeekStartKey,
} from '../domain/history';
import type { AppState, ChartViewMode, StudySession, Subject } from '../domain/types';
import { createSubjectChartElement } from './charts';
import type { AppElements } from './dom';
import { createChevronLeftIcon, createChevronRightIcon } from './icons';

export type EvolutionScope = 'week' | 'month' | 'all';

export type EvolutionDetailMode = 'day' | 'week';

export interface EvolutionViewState {
  year: number;
  month: number; // 1..12
  detailMode: EvolutionDetailMode;
  selectedDateKey: string;
  selectedWeekStartKey: string;
  scope: EvolutionScope;
  dayChartMode: ChartViewMode;
  periodChartMode: ChartViewMode;
}

export interface EvolutionCallbacks {
  onPrevMonth(): void;
  onNextMonth(): void;
  onGoToday(): void;
  onSelectDay(dateKey: string): void;
  onSelectWeek(weekStartKey: string): void;
  onChangeScope(scope: EvolutionScope): void;
  onChangeDayChartMode(mode: ChartViewMode): void;
  onChangePeriodChartMode(mode: ChartViewMode): void;
  onBackToDashboard(): void;
  onRequestClearHistory(): void;
  onCancelClearHistory(): void;
  onConfirmClearHistory(): void;
}

function isEvolutionScope(value: string | null): value is EvolutionScope {
  return value === 'week' || value === 'month' || value === 'all';
}

function isChartViewMode(value: string | null): value is ChartViewMode {
  return value === 'pie' || value === 'bar';
}

function formatSessionsCount(count: number): string {
  return count === 1 ? '1 sessão' : `${count} sessões`;
}

function formatActiveDays(count: number): string {
  return count === 1 ? '1 dia ativo' : `${count} dias ativos`;
}

function formatStreak(days: number): string {
  return days === 1 ? 'sequência de 1 dia' : `sequência de ${days} dias`;
}

function getStatusBadgeInfo(status: StudySession['status']): { label: string; className: string } {
  if (status === 'partial') {
    return { label: 'Parcial', className: 'evo-session-badge partial' };
  }
  if (status === 'overtime') {
    return { label: 'Extra', className: 'evo-session-badge overtime' };
  }
  return { label: 'Pomodoro', className: 'evo-session-badge completed' };
}

function resolveSessionMeta(
  subjectsById: Map<string, Subject>,
  subjectId: string,
  fallbackName: string,
  fallbackColor: string,
): { name: string; color: string } {
  const live = subjectsById.get(subjectId);
  if (live) {
    return { name: live.name, color: live.color };
  }
  return { name: fallbackName, color: fallbackColor };
}

function createEmptyNote(message: string): HTMLParagraphElement {
  const p = document.createElement('p');
  p.className = 'evo-empty-note';
  p.textContent = message;
  return p;
}

export function renderEvolutionStep(
  el: AppElements,
  state: AppState,
  viewState: EvolutionViewState,
  callbacks: Pick<EvolutionCallbacks, 'onSelectDay' | 'onSelectWeek'>,
  todayDateKey: string,
): void {
  const subjectsById = new Map(state.subjects.map((subject) => [subject.id, subject]));
  const dailyMap = getDailyStudyMap(state.studySessions);
  const currentWeekStart = getWeekStartKey(todayDateKey);
  const selectedWeekStart = viewState.selectedWeekStartKey;
  const currentWeekSummary = getWeeklyStudySummary(
    state.studySessions,
    currentWeekStart,
    state.weeklyHours,
    dailyMap,
  );
  const todaySummary = dailyMap.get(todayDateKey);
  const todaySeconds = todaySummary?.totalSeconds ?? 0;
  const todaySessionsCount = todaySummary?.sessionsCount ?? 0;
  const streakDays = getStudyStreakDays(state.studySessions, todayDateKey);
  const grid = buildMonthlyCalendarGrid(
    viewState.year,
    viewState.month,
    state.studySessions,
    state.weeklyHours,
    todayDateKey,
  );

  // KPIs
  el.evoKpiToday.textContent = formatDurationSeconds(todaySeconds);
  el.evoKpiTodayMeta.textContent =
    todaySessionsCount > 0 ? formatSessionsCount(todaySessionsCount) : 'Nenhuma sessão hoje';

  el.evoKpiWeek.textContent = formatDurationSeconds(currentWeekSummary.totalSeconds);
  const weekPct = Math.round(currentWeekSummary.goalProgressPercent);
  const displayWeekPct =
    currentWeekSummary.totalSeconds > 0 && currentWeekSummary.goalProgressPercent < 1
      ? '<1%'
      : `${weekPct}%`;
  el.evoKpiWeekPercent.textContent = displayWeekPct;
  el.evoKpiWeekBar.style.width = `${currentWeekSummary.goalProgressPercent.toFixed(1)}%`;

  el.evoKpiMonth.textContent = formatDurationSeconds(grid.monthTotalSeconds);
  el.evoKpiMonthMeta.textContent = `${formatActiveDays(grid.monthActiveDays)} • ${formatStreak(streakDays)}`;

  // Calendar toolbar
  el.evoCalendarMonthLabel.textContent = formatMonthYear(viewState.year, viewState.month);

  // Calendar grid (8 columns: Seg..Dom + Semana)
  el.evoCalendarGrid.textContent = '';

  for (const label of WEEKDAY_LABELS_SHORT) {
    const header = document.createElement('div');
    header.className = 'calendar-weekday-header';
    header.textContent = label;
    el.evoCalendarGrid.appendChild(header);
  }
  const weekHeader = document.createElement('div');
  weekHeader.className = 'calendar-week-header';
  weekHeader.textContent = 'Semana';
  el.evoCalendarGrid.appendChild(weekHeader);

  for (const week of grid.weeks) {
    for (const day of week.days) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'calendar-day-btn';
      if (!day.inCurrentMonth) {
        btn.classList.add('outside-month');
      }
      if (day.isToday) {
        btn.classList.add('is-today');
      }
      const isSelected =
        viewState.detailMode === 'day' && day.dateKey === viewState.selectedDateKey;
      if (isSelected) {
        btn.classList.add('is-selected');
      }
      btn.setAttribute('data-date-key', day.dateKey);
      btn.setAttribute('data-intensity', String(day.intensityLevel));
      btn.setAttribute('data-day-status', day.status);
      btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');

      const durationLabel =
        day.totalSeconds > 0 ? formatDurationSeconds(day.totalSeconds) : 'sem estudo';
      btn.setAttribute('aria-label', `${formatDateKeyFull(day.dateKey)}: ${durationLabel}`);

      const dayNum = document.createElement('span');
      dayNum.className = 'calendar-day-num';
      dayNum.textContent = String(day.dayOfMonth);
      btn.appendChild(dayNum);

      const durationEl = document.createElement('span');
      durationEl.className = 'calendar-day-duration';
      durationEl.textContent = formatCompactDuration(day.totalSeconds);
      btn.appendChild(durationEl);

      btn.addEventListener('click', () => {
        callbacks.onSelectDay(day.dateKey);
      });

      el.evoCalendarGrid.appendChild(btn);
    }

    const weekCell = document.createElement('button');
    weekCell.type = 'button';
    weekCell.className = 'calendar-week-total';
    weekCell.setAttribute('data-week-start', week.weekStartKey);
    const isSelectedWeek =
      viewState.detailMode === 'week' && week.weekStartKey === selectedWeekStart;
    if (isSelectedWeek) {
      weekCell.classList.add('is-selected-week');
    }
    weekCell.setAttribute('aria-pressed', isSelectedWeek ? 'true' : 'false');
    const goalMet =
      week.summary.goalSeconds > 0 && week.summary.totalSeconds >= week.summary.goalSeconds;
    if (goalMet) {
      weekCell.classList.add('goal-met');
    }
    const weekRange = formatWeekRange(week.weekStartKey, week.weekEndKey);
    const weekDurationText = formatDurationSeconds(week.summary.totalSeconds);
    const weekPctInt = Math.round(week.summary.goalProgressPercent);
    weekCell.title = `Semana ${weekRange}: ${weekDurationText}${week.summary.goalSeconds > 0 ? ` (${weekPctInt}% da meta de ${formatMinutes(Math.round(week.summary.goalSeconds / 60))})` : ''}`;
    weekCell.setAttribute('aria-label', `Ver resumo da semana ${weekRange}: ${weekDurationText}`);
    weekCell.addEventListener('click', () => {
      callbacks.onSelectWeek(week.weekStartKey);
    });

    const weekTop = document.createElement('div');
    weekTop.className = 'calendar-week-top';
    const weekTotalEl = document.createElement('span');
    weekTotalEl.className = 'calendar-week-duration';
    weekTotalEl.textContent = weekDurationText;
    weekTop.appendChild(weekTotalEl);

    if (week.summary.goalSeconds > 0) {
      const weekPctEl = document.createElement('span');
      weekPctEl.className = 'calendar-week-pct';
      weekPctEl.textContent = `${weekPctInt}%`;
      weekTop.appendChild(weekPctEl);
    }
    weekCell.appendChild(weekTop);

    const miniTrack = document.createElement('div');
    miniTrack.className = 'calendar-week-track';
    const miniFill = document.createElement('div');
    miniFill.className = 'calendar-week-fill';
    miniFill.style.width = `${week.summary.goalProgressPercent.toFixed(1)}%`;
    miniTrack.appendChild(miniFill);
    weekCell.appendChild(miniTrack);

    const weekMeta = document.createElement('span');
    weekMeta.className = 'calendar-week-meta';
    weekMeta.textContent =
      week.summary.activeDaysCount > 0 ? `${week.summary.activeDaysCount}d ativos` : weekRange;
    weekCell.appendChild(weekMeta);

    el.evoCalendarGrid.appendChild(weekCell);
  }

  // Sync chart toggle buttons
  for (const btn of el.evoDayChartButtons) {
    const isActive = btn.getAttribute('data-day-chart-mode') === viewState.dayChartMode;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
  }

  for (const btn of el.evoPeriodChartButtons) {
    const isActive = btn.getAttribute('data-period-chart-mode') === viewState.periodChartMode;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
  }

  // Selected day or week details (left card)
  el.evoSelectedDayContent.textContent = '';

  if (viewState.detailMode === 'week') {
    const weekEndKey = getWeekEndKey(selectedWeekStart);
    const weekRangeLabel = formatWeekRange(selectedWeekStart, weekEndKey);
    const weekItems = getSubjectHistoryTotals(state.studySessions, {
      weekStartKey: selectedWeekStart,
    });
    const weekTotalSeconds = weekItems.reduce((sum, item) => sum + item.totalSeconds, 0);

    el.evoSelectedDayTitle.textContent = `Semana ${weekRangeLabel}`;
    el.evoSelectedDayTotal.textContent = formatDurationSeconds(weekTotalSeconds);

    if (weekItems.length === 0) {
      el.evoSelectedDayContent.appendChild(
        createEmptyNote('Nenhuma sessão registrada nesta semana.'),
      );
    } else {
      const resolvedWeekItems = weekItems.map((item) => {
        const meta = resolveSessionMeta(
          subjectsById,
          item.subjectId,
          item.subjectName,
          item.subjectColor,
        );
        return {
          ...item,
          subjectName: meta.name,
          subjectColor: meta.color,
        };
      });

      el.evoSelectedDayContent.appendChild(
        createSubjectChartElement({
          items: resolvedWeekItems,
          mode: viewState.dayChartMode,
          ariaLabel: `Gráfico do estudo da semana ${weekRangeLabel} por matéria`,
          showSessionCount: true,
        }),
      );

      const weekSessions = getSessionsForWeek(state.studySessions, selectedWeekStart);
      if (weekSessions.length > 0) {
        const subLabel = document.createElement('h4');
        subLabel.className = 'evo-section-label';
        subLabel.textContent = 'Sessões da semana';
        el.evoSelectedDayContent.appendChild(subLabel);

        const list = document.createElement('div');
        list.className = 'evo-sessions-list';
        for (const session of weekSessions) {
          const meta = resolveSessionMeta(
            subjectsById,
            session.subjectId,
            session.subjectName,
            session.subjectColor,
          );
          const itemEl = document.createElement('div');
          itemEl.className = 'evo-session-item';

          const left = document.createElement('div');
          left.className = 'evo-session-main';
          const dot = document.createElement('span');
          dot.className = 'subject-dot';
          dot.style.backgroundColor = meta.color;
          const nameEl = document.createElement('span');
          nameEl.className = 'evo-session-subject';
          nameEl.textContent = meta.name;
          const timeEl = document.createElement('span');
          timeEl.className = 'evo-session-meta';
          timeEl.textContent = `${formatDateKeyShort(session.dateKey)} ${formatTimeFromIso(session.completedAt)}`;
          left.appendChild(dot);
          left.appendChild(nameEl);
          left.appendChild(timeEl);

          const right = document.createElement('div');
          right.className = 'evo-session-right';
          const badgeInfo = getStatusBadgeInfo(session.status);
          const badge = document.createElement('span');
          badge.className = badgeInfo.className;
          badge.textContent = badgeInfo.label;
          const durEl = document.createElement('strong');
          durEl.className = 'evo-session-duration';
          durEl.textContent = formatDurationSeconds(session.durationSeconds);
          right.appendChild(badge);
          right.appendChild(durEl);

          itemEl.appendChild(left);
          itemEl.appendChild(right);
          list.appendChild(itemEl);
        }
        el.evoSelectedDayContent.appendChild(list);
      }
    }
  } else {
    const selectedDaySummary = dailyMap.get(viewState.selectedDateKey);
    const selectedDayLabel = formatDateKeyFull(viewState.selectedDateKey);
    el.evoSelectedDayTitle.textContent = selectedDayLabel;
    el.evoSelectedDayTotal.textContent = formatDurationSeconds(
      selectedDaySummary?.totalSeconds ?? 0,
    );

    if (!selectedDaySummary || selectedDaySummary.totalSeconds <= 0) {
      el.evoSelectedDayContent.appendChild(createEmptyNote('Nenhuma sessão registrada neste dia.'));
    } else {
      const resolvedDayItems = selectedDaySummary.bySubject.map((item) => {
        const meta = resolveSessionMeta(
          subjectsById,
          item.subjectId,
          item.subjectName,
          item.subjectColor,
        );
        return {
          ...item,
          subjectName: meta.name,
          subjectColor: meta.color,
        };
      });

      el.evoSelectedDayContent.appendChild(
        createSubjectChartElement({
          items: resolvedDayItems,
          mode: viewState.dayChartMode,
          ariaLabel: `Gráfico do estudo de ${selectedDayLabel} por matéria`,
        }),
      );

      const daySessions = getRecentSessions(state.studySessions, 50, viewState.selectedDateKey);
      if (daySessions.length > 0) {
        const subLabel = document.createElement('h4');
        subLabel.className = 'evo-section-label';
        subLabel.textContent = 'Sessões do dia';
        el.evoSelectedDayContent.appendChild(subLabel);

        const list = document.createElement('div');
        list.className = 'evo-sessions-list';
        for (const session of daySessions) {
          const meta = resolveSessionMeta(
            subjectsById,
            session.subjectId,
            session.subjectName,
            session.subjectColor,
          );
          const itemEl = document.createElement('div');
          itemEl.className = 'evo-session-item';

          const left = document.createElement('div');
          left.className = 'evo-session-main';
          const dot = document.createElement('span');
          dot.className = 'subject-dot';
          dot.style.backgroundColor = meta.color;
          const nameEl = document.createElement('span');
          nameEl.className = 'evo-session-subject';
          nameEl.textContent = meta.name;
          const timeEl = document.createElement('span');
          timeEl.className = 'evo-session-meta';
          timeEl.textContent = formatTimeFromIso(session.completedAt);
          left.appendChild(dot);
          left.appendChild(nameEl);
          left.appendChild(timeEl);

          const right = document.createElement('div');
          right.className = 'evo-session-right';
          const badgeInfo = getStatusBadgeInfo(session.status);
          const badge = document.createElement('span');
          badge.className = badgeInfo.className;
          badge.textContent = badgeInfo.label;
          const durEl = document.createElement('strong');
          durEl.className = 'evo-session-duration';
          durEl.textContent = formatDurationSeconds(session.durationSeconds);
          right.appendChild(badge);
          right.appendChild(durEl);

          itemEl.appendChild(left);
          itemEl.appendChild(right);
          list.appendChild(itemEl);
        }
        el.evoSelectedDayContent.appendChild(list);
      }
    }
  }

  // Scope buttons
  for (const btn of el.evoScopeButtons) {
    const isActive = btn.getAttribute('data-evo-scope') === viewState.scope;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
  }

  // Scoped subject totals
  const filter =
    viewState.scope === 'week'
      ? { weekStartKey: selectedWeekStart }
      : viewState.scope === 'month'
        ? { yearMonth: { year: viewState.year, month: viewState.month } }
        : undefined;
  const scopedTotals = getSubjectHistoryTotals(state.studySessions, filter);
  const periodTotalSeconds = scopedTotals.reduce((sum, item) => sum + item.totalSeconds, 0);

  if (viewState.scope === 'week') {
    const weekRangeLabel = formatWeekRange(selectedWeekStart, getWeekEndKey(selectedWeekStart));
    el.evoPeriodSubtitle.textContent = `Semana ${weekRangeLabel}`;
  } else if (viewState.scope === 'month') {
    el.evoPeriodSubtitle.textContent = formatMonthYear(viewState.year, viewState.month);
  } else {
    el.evoPeriodSubtitle.textContent = 'Todo o histórico';
  }
  el.evoPeriodTotal.textContent = formatDurationSeconds(periodTotalSeconds);

  el.evoSubjectTotals.textContent = '';
  if (scopedTotals.length === 0) {
    el.evoSubjectTotals.appendChild(createEmptyNote('Sem registros para o período selecionado.'));
  } else {
    const resolvedScopedItems = scopedTotals.map((item) => {
      const meta = resolveSessionMeta(
        subjectsById,
        item.subjectId,
        item.subjectName,
        item.subjectColor,
      );
      return {
        ...item,
        subjectName: meta.name,
        subjectColor: meta.color,
      };
    });

    el.evoSubjectTotals.appendChild(
      createSubjectChartElement({
        items: resolvedScopedItems,
        mode: viewState.periodChartMode,
        ariaLabel: `Gráfico de estudo por matéria (${el.evoPeriodSubtitle.textContent})`,
        showSessionCount: true,
      }),
    );
  }

  // Recent sessions (latest 15 across history)
  const recent = getRecentSessions(state.studySessions, 15);
  el.evoRecentSessions.textContent = '';
  if (recent.length === 0) {
    el.evoRecentSessions.appendChild(
      createEmptyNote('Conclua ou salve uma sessão Pomodoro para ver seu histórico.'),
    );
  } else {
    for (const session of recent) {
      const meta = resolveSessionMeta(
        subjectsById,
        session.subjectId,
        session.subjectName,
        session.subjectColor,
      );
      const itemEl = document.createElement('div');
      itemEl.className = 'evo-session-item';

      const left = document.createElement('div');
      left.className = 'evo-session-main';
      const dot = document.createElement('span');
      dot.className = 'subject-dot';
      dot.style.backgroundColor = meta.color;
      const nameEl = document.createElement('span');
      nameEl.className = 'evo-session-subject';
      nameEl.textContent = meta.name;
      const metaEl = document.createElement('span');
      metaEl.className = 'evo-session-meta';
      metaEl.textContent = `${formatDateKeyShort(session.dateKey)} ${formatTimeFromIso(session.completedAt)}`;
      left.appendChild(dot);
      left.appendChild(nameEl);
      left.appendChild(metaEl);

      const right = document.createElement('div');
      right.className = 'evo-session-right';
      const badgeInfo = getStatusBadgeInfo(session.status);
      const badge = document.createElement('span');
      badge.className = badgeInfo.className;
      badge.textContent = badgeInfo.label;
      const durEl = document.createElement('strong');
      durEl.className = 'evo-session-duration';
      durEl.textContent = formatDurationSeconds(session.durationSeconds);
      right.appendChild(badge);
      right.appendChild(durEl);

      itemEl.appendChild(left);
      itemEl.appendChild(right);
      el.evoRecentSessions.appendChild(itemEl);
    }
  }

  el.btnClearHistory.disabled = state.studySessions.length === 0;
}

export function bindEvolutionStepEvents(
  el: AppElements,
  signal: AbortSignal,
  callbacks: Omit<EvolutionCallbacks, 'onSelectDay' | 'onSelectWeek'>,
): void {
  if (el.btnEvoPrevMonth.childElementCount === 0) {
    el.btnEvoPrevMonth.appendChild(createChevronLeftIcon());
  }
  if (el.btnEvoNextMonth.childElementCount === 0) {
    el.btnEvoNextMonth.appendChild(createChevronRightIcon());
  }

  el.btnEvoPrevMonth.addEventListener('click', callbacks.onPrevMonth, { signal });
  el.btnEvoNextMonth.addEventListener('click', callbacks.onNextMonth, { signal });
  el.btnEvoToday.addEventListener('click', callbacks.onGoToday, { signal });

  for (const btn of el.evoScopeButtons) {
    btn.addEventListener(
      'click',
      () => {
        const scope = btn.getAttribute('data-evo-scope');
        if (isEvolutionScope(scope)) {
          callbacks.onChangeScope(scope);
        }
      },
      { signal },
    );
  }

  for (const btn of el.evoDayChartButtons) {
    btn.addEventListener(
      'click',
      () => {
        const mode = btn.getAttribute('data-day-chart-mode');
        if (isChartViewMode(mode)) {
          callbacks.onChangeDayChartMode(mode);
        }
      },
      { signal },
    );
  }

  for (const btn of el.evoPeriodChartButtons) {
    btn.addEventListener(
      'click',
      () => {
        const mode = btn.getAttribute('data-period-chart-mode');
        if (isChartViewMode(mode)) {
          callbacks.onChangePeriodChartMode(mode);
        }
      },
      { signal },
    );
  }

  el.btnEvoBackDashboard.addEventListener('click', callbacks.onBackToDashboard, { signal });
  el.btnClearHistory.addEventListener('click', callbacks.onRequestClearHistory, { signal });
  el.btnCancelClearHistory.addEventListener('click', callbacks.onCancelClearHistory, { signal });
  el.btnConfirmClearHistory.addEventListener('click', callbacks.onConfirmClearHistory, { signal });
}

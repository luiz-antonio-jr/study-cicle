import { calculateCycle } from '../domain/cycle';
import { formatDurationSeconds, formatMinutes, formatMultiplierValue } from '../domain/formatters';
import type { AppState } from '../domain/types';
import { type ChecklistCallbacks, createSubjectChecklistElement } from './checklist';
import { createSubjectColorTray, createSubjectColorTrigger } from './color-picker';
import type { AppElements } from './dom';
import { createCheckIcon, createPlayIcon } from './icons';

export interface DashboardStepCallbacks {
  onEditHours(): void;
  onEditCycle(): void;
  onOpenCycleConfig(): void;
  onRequestResetWeek(): void;
  onCancelResetWeek(): void;
  onConfirmResetWeek(): void;
  onStudySubject(subjectId: string): void;
}

export interface DashboardRenderOptions {
  onStudySubject(subjectId: string): void;
  openColorPickerSubjectId: string | null;
  onToggleColorPicker(subjectId: string): void;
  onUpdateColor(subjectId: string, color: string): void;
  openChecklists: ReadonlySet<string>;
  editingItem: { subjectId: string; itemId: string } | null;
  onToggleChecklistOpen(subjectId: string, open: boolean): void;
  onStartChecklistEdit(subjectId: string, itemId: string): void;
  onCancelChecklistEdit(subjectId: string, itemId: string): void;
  checklistCallbacks: ChecklistCallbacks;
}

export function renderDashboardStep(
  el: AppElements,
  state: AppState,
  options: DashboardRenderOptions,
): void {
  const calc = calculateCycle(
    state.weeklyHours,
    state.subjects,
    state.pomodoroConfig.focusMin,
    state.cycleConfig,
  );
  const { easy, medium, hard } = state.cycleConfig.difficultyMultipliers;
  const formattedWeights = state.cycleConfig.weightValues.map(formatMultiplierValue).join(', ');
  el.distributionWeightsSummary.textContent = `Fácil ×${formatMultiplierValue(easy)} • Média ×${formatMultiplierValue(medium)} • Difícil ×${formatMultiplierValue(hard)} | Pesos: ${formattedWeights}`;
  const totalGoalSeconds = calc.totalMinutes * 60;
  let totalStudiedSeconds = 0;
  let totalPomodoros = 0;

  for (const item of calc.items) {
    totalStudiedSeconds += item.studiedSeconds;
    totalPomodoros += item.completedPomodoros;
  }

  const overallPct =
    totalGoalSeconds > 0 ? Math.min(100, (totalStudiedSeconds / totalGoalSeconds) * 100) : 0;
  const displayPct =
    totalStudiedSeconds > 0 && overallPct < 1 ? '<1%' : `${Math.round(overallPct)}%`;

  el.kpiWeeklyGoal.textContent = formatMinutes(calc.totalMinutes);
  const estTotalPomos =
    calc.totalMinutes > 0
      ? Math.max(1, Math.round(calc.totalMinutes / state.pomodoroConfig.focusMin))
      : 0;
  el.kpiGoalMeta.textContent = `Aprox. ${estTotalPomos} pomodoros de ${state.pomodoroConfig.focusMin}min`;

  el.kpiStudiedTime.textContent = formatDurationSeconds(totalStudiedSeconds);
  el.kpiStudiedPercent.textContent = displayPct;
  el.kpiStudiedBar.style.width = `${overallPct.toFixed(1)}%`;

  const completedLabel = calc.completedSubjectsCount === 1 ? 'concluída' : 'concluídas';
  el.kpiSubjectCount.textContent = '';
  const kpiCountNumbers = document.createElement('span');
  kpiCountNumbers.textContent = `${calc.completedSubjectsCount} / ${calc.items.length}`;
  const kpiCountSuffix = document.createElement('span');
  kpiCountSuffix.className = 'kpi-value-suffix';
  kpiCountSuffix.textContent = ` ${completedLabel}`;
  el.kpiSubjectCount.appendChild(kpiCountNumbers);
  el.kpiSubjectCount.appendChild(kpiCountSuffix);
  el.kpiSubjectCount.setAttribute(
    'aria-label',
    `${calc.completedSubjectsCount} de ${calc.items.length} matérias ${completedLabel} no ciclo`,
  );
  el.kpiSubjectCount.classList.toggle(
    'all-completed',
    calc.items.length > 0 && calc.completedSubjectsCount === calc.items.length,
  );
  el.kpiPomodoroTotal.textContent =
    totalPomodoros === 1 ? '1 pomodoro concluído' : `${totalPomodoros} pomodoros concluídos`;

  el.distributionBar.textContent = '';
  el.distributionLegend.textContent = '';

  for (const item of calc.items) {
    const seg = document.createElement('div');
    seg.className = 'distribution-segment';
    seg.style.width = `${item.percentage.toFixed(2)}%`;
    seg.style.backgroundColor = item.color;
    seg.title = `${item.name} (${item.difficultyLabel}, Peso ${formatMultiplierValue(item.weightFactor)}) — ${formatMinutes(item.allocatedMinutes)} (${Math.round(item.percentage)}%)`;
    el.distributionBar.appendChild(seg);

    const leg = document.createElement('div');
    leg.className = 'legend-item';
    const dot = document.createElement('span');
    dot.className = 'subject-dot';
    dot.style.backgroundColor = item.color;
    const text = document.createElement('span');
    text.textContent = `${item.name} (${Math.round(item.percentage)}%)`;
    leg.appendChild(dot);
    leg.appendChild(text);
    el.distributionLegend.appendChild(leg);
  }

  el.dashboardSubjectsList.textContent = '';
  for (const item of calc.items) {
    const card = document.createElement('article');
    card.className = 'subject-card';
    if (item.isCompleted) {
      card.classList.add('completed');
      card.setAttribute('data-completed', 'true');
    }

    const accent = document.createElement('div');
    accent.className = 'subject-card-accent';
    if (!item.isCompleted) {
      accent.style.backgroundColor = item.color;
    }

    const top = document.createElement('div');
    top.className = 'subject-card-top';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'subject-card-title-wrap';

    const titleRow = document.createElement('div');
    titleRow.className = 'subject-card-title-row';

    const isColorOpen = options.openColorPickerSubjectId === item.id;
    const colorTrigger = createSubjectColorTrigger({
      subjectId: item.id,
      subjectName: item.name,
      currentColor: item.color,
      isOpen: isColorOpen,
      onToggle: options.onToggleColorPicker,
    });

    const h3 = document.createElement('h3');
    h3.className = 'subject-card-name';
    h3.textContent = item.name;

    titleRow.appendChild(colorTrigger);
    titleRow.appendChild(h3);

    const badgesWrap = document.createElement('div');
    badgesWrap.className = 'subject-badges';

    const badge = document.createElement('span');
    badge.className = `difficulty-badge ${item.difficulty}`;
    badge.textContent = item.difficultyLabel;

    const weightBadge = document.createElement('span');
    weightBadge.className = 'weight-badge';
    weightBadge.textContent = `Peso ${formatMultiplierValue(item.weightFactor)}`;

    badgesWrap.appendChild(badge);
    badgesWrap.appendChild(weightBadge);
    titleWrap.appendChild(titleRow);
    titleWrap.appendChild(badgesWrap);

    const alloc = document.createElement('div');
    alloc.className = 'subject-card-allocation';

    const hoursEl = document.createElement('span');
    hoursEl.className = 'subject-card-hours';
    hoursEl.textContent = formatMinutes(item.allocatedMinutes);

    const subEl = document.createElement('span');
    subEl.className = 'subject-card-sub';
    subEl.textContent = `${Math.round(item.percentage)}% • ~${item.estimatedPomodoros} pomodoros`;

    alloc.appendChild(hoursEl);
    alloc.appendChild(subEl);

    top.appendChild(titleWrap);
    top.appendChild(alloc);

    const progressWrap = document.createElement('div');
    const progressMeta = document.createElement('div');
    progressMeta.className = 'subject-progress-meta';

    const studiedLabel = document.createElement('span');
    studiedLabel.textContent = `Estudado: ${formatDurationSeconds(item.studiedSeconds)} / ${formatMinutes(item.allocatedMinutes)}`;

    const remLabel = document.createElement('span');
    if (item.isCompleted) {
      remLabel.className = 'subject-progress-status';
      const statusText = document.createElement('span');
      statusText.textContent = 'Meta concluída!';
      remLabel.appendChild(statusText);
      if (item.extraSeconds > 0) {
        const extraBadge = document.createElement('span');
        extraBadge.className = 'subject-extra-badge';
        extraBadge.textContent = `+${formatDurationSeconds(item.extraSeconds)} extra`;
        remLabel.appendChild(extraBadge);
      }
    } else {
      remLabel.textContent = `Faltam ${formatDurationSeconds(item.remainingSeconds)}`;
    }

    progressMeta.appendChild(studiedLabel);
    progressMeta.appendChild(remLabel);

    const track = document.createElement('div');
    track.className = 'progress-track';
    const fill = document.createElement('div');
    fill.className = 'progress-fill';
    fill.style.width = `${item.progressPercent.toFixed(1)}%`;
    if (!item.isCompleted) {
      fill.style.backgroundColor = item.color;
    }
    track.appendChild(fill);

    progressWrap.appendChild(progressMeta);
    progressWrap.appendChild(track);

    const footer = document.createElement('div');
    footer.className = 'subject-card-footer';

    const pomoInfo = document.createElement('span');
    pomoInfo.className = 'subject-pomo-info';
    pomoInfo.textContent =
      item.completedPomodoros === 1
        ? '1 pomodoro concluído'
        : `${item.completedPomodoros} pomodoros concluídos`;

    const studyBtn = document.createElement('button');
    studyBtn.type = 'button';
    studyBtn.className = 'btn btn-study';
    const btnLabel = document.createElement('span');

    if (item.isCompleted) {
      studyBtn.disabled = true;
      studyBtn.classList.add('btn-study-completed');
      studyBtn.title = 'Meta desta matéria concluída neste ciclo';
      studyBtn.setAttribute('aria-label', `Meta de ${item.name} concluída neste ciclo`);
      studyBtn.appendChild(createCheckIcon());
      btnLabel.textContent = 'Concluída';
      studyBtn.appendChild(btnLabel);
    } else {
      studyBtn.appendChild(createPlayIcon());
      btnLabel.textContent = 'Estudar';
      studyBtn.appendChild(btnLabel);
      studyBtn.addEventListener('click', () => {
        options.onStudySubject(item.id);
      });
    }

    footer.appendChild(pomoInfo);
    footer.appendChild(studyBtn);

    const checklistEl = createSubjectChecklistElement({
      subjectId: item.id,
      subjectName: item.name,
      items: item.checklist,
      idPrefix: 'card',
      isOpen: options.openChecklists.has(item.id),
      editingItemId: options.editingItem?.subjectId === item.id ? options.editingItem.itemId : null,
      variant: 'card',
      onToggleOpen: options.onToggleChecklistOpen,
      onStartEdit: options.onStartChecklistEdit,
      onCancelEdit: options.onCancelChecklistEdit,
      callbacks: options.checklistCallbacks,
    });

    card.appendChild(accent);
    card.appendChild(top);
    if (isColorOpen) {
      card.appendChild(
        createSubjectColorTray({
          subjectId: item.id,
          subjectName: item.name,
          currentColor: item.color,
          onSelectColor: options.onUpdateColor,
        }),
      );
    }
    card.appendChild(progressWrap);
    card.appendChild(checklistEl);
    card.appendChild(footer);
    el.dashboardSubjectsList.appendChild(card);
  }
}

export function bindDashboardStepEvents(
  el: AppElements,
  signal: AbortSignal,
  callbacks: Omit<DashboardStepCallbacks, 'onStudySubject'>,
): void {
  el.btnDashboardEditHours.addEventListener('click', callbacks.onEditHours, { signal });
  el.btnDashboardCycleConfig.addEventListener('click', callbacks.onOpenCycleConfig, { signal });
  el.btnEditCycle.addEventListener('click', callbacks.onEditCycle, { signal });
  el.btnResetWeek.addEventListener('click', callbacks.onRequestResetWeek, { signal });
  el.btnCancelReset.addEventListener('click', callbacks.onCancelResetWeek, { signal });
  el.btnConfirmReset.addEventListener('click', callbacks.onConfirmResetWeek, { signal });
}

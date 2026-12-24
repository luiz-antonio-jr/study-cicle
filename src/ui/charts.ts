import { buildBarChartData, buildPieChartSlices, PIE_CENTER, PIE_RADIUS } from '../domain/charts';
import { formatDurationSeconds } from '../domain/formatters';
import type { ChartViewMode, DailySubjectBreakdown } from '../domain/types';

const SVG_NS = 'http://www.w3.org/2000/svg';

export interface SubjectChartOptions {
  items: readonly DailySubjectBreakdown[];
  mode: ChartViewMode;
  ariaLabel: string;
  showSessionCount?: boolean;
}

function formatSessionsCount(count: number): string {
  return count === 1 ? '1 sessão' : `${count} sessões`;
}

function formatPercentage(pct: number): string {
  if (pct > 0 && pct < 1) {
    return '<1%';
  }
  return `${Math.round(pct)}%`;
}

export function createSubjectChartElement(options: SubjectChartOptions): HTMLElement {
  const { items, mode, ariaLabel, showSessionCount = false } = options;

  if (mode === 'pie') {
    const slices = buildPieChartSlices(items);
    const wrapper = document.createElement('div');
    wrapper.className = 'evo-pie-chart';

    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'evo-pie-svg');
    svg.setAttribute('viewBox', `0 0 ${PIE_CENTER * 2} ${PIE_CENTER * 2}`);
    svg.setAttribute('width', '164');
    svg.setAttribute('height', '164');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', ariaLabel);

    for (const slice of slices) {
      const tooltipText = `${slice.subjectName}: ${formatDurationSeconds(slice.totalSeconds)} (${formatPercentage(slice.percentage)})`;
      if (slice.isFullCircle) {
        const circle = document.createElementNS(SVG_NS, 'circle');
        circle.setAttribute('class', 'evo-pie-slice');
        circle.setAttribute('cx', String(PIE_CENTER));
        circle.setAttribute('cy', String(PIE_CENTER));
        circle.setAttribute('r', String(PIE_RADIUS));
        circle.setAttribute('fill', slice.subjectColor);
        const title = document.createElementNS(SVG_NS, 'title');
        title.textContent = tooltipText;
        circle.appendChild(title);
        svg.appendChild(circle);
      } else {
        const path = document.createElementNS(SVG_NS, 'path');
        path.setAttribute('class', 'evo-pie-slice');
        path.setAttribute('d', slice.pathData);
        path.setAttribute('fill', slice.subjectColor);
        const title = document.createElementNS(SVG_NS, 'title');
        title.textContent = tooltipText;
        path.appendChild(title);
        svg.appendChild(path);
      }
    }

    const legend = document.createElement('div');
    legend.className = 'evo-pie-legend';

    for (const slice of slices) {
      const row = document.createElement('div');
      row.className = 'evo-pie-legend-item';

      const main = document.createElement('span');
      main.className = 'evo-subject-name-wrap';

      const dot = document.createElement('span');
      dot.className = 'subject-dot';
      dot.style.backgroundColor = slice.subjectColor;

      const name = document.createElement('span');
      name.className = 'evo-subject-name';
      name.textContent = slice.subjectName;

      main.appendChild(dot);
      main.appendChild(name);

      const meta = document.createElement('span');
      meta.className = 'evo-pie-legend-meta';

      const pct = document.createElement('span');
      pct.className = 'evo-pie-legend-pct';
      pct.textContent = formatPercentage(slice.percentage);

      const value = document.createElement('span');
      value.className = 'evo-pie-legend-val';
      value.textContent = showSessionCount
        ? `${formatDurationSeconds(slice.totalSeconds)} • ${formatSessionsCount(slice.sessionsCount)}`
        : formatDurationSeconds(slice.totalSeconds);

      meta.appendChild(pct);
      meta.appendChild(value);

      row.appendChild(main);
      row.appendChild(meta);
      legend.appendChild(row);
    }

    wrapper.appendChild(svg);
    wrapper.appendChild(legend);
    return wrapper;
  }

  const bars = buildBarChartData(items);
  const chart = document.createElement('div');
  chart.className = 'evo-bar-chart';
  chart.setAttribute('role', 'img');
  chart.setAttribute('aria-label', ariaLabel);

  for (const datum of bars) {
    const row = document.createElement('div');
    row.className = 'evo-bar-row';

    const head = document.createElement('div');
    head.className = 'evo-bar-head';

    const nameWrap = document.createElement('span');
    nameWrap.className = 'evo-subject-name-wrap';

    const dot = document.createElement('span');
    dot.className = 'subject-dot';
    dot.style.backgroundColor = datum.subjectColor;

    const nameText = document.createElement('span');
    nameText.className = 'evo-subject-name';
    nameText.textContent = datum.subjectName;

    nameWrap.appendChild(dot);
    nameWrap.appendChild(nameText);

    const valueEl = document.createElement('span');
    valueEl.className = 'evo-subject-value';
    const baseText = `${formatDurationSeconds(datum.totalSeconds)} (${formatPercentage(datum.percentageOfTotal)})`;
    valueEl.textContent = showSessionCount
      ? `${baseText} • ${formatSessionsCount(datum.sessionsCount)}`
      : baseText;

    head.appendChild(nameWrap);
    head.appendChild(valueEl);

    const track = document.createElement('div');
    track.className = 'evo-bar-track';

    const fill = document.createElement('div');
    fill.className = 'evo-bar-fill';
    fill.style.backgroundColor = datum.subjectColor;
    fill.style.width = `${datum.barWidthPercent.toFixed(1)}%`;
    track.appendChild(fill);

    row.appendChild(head);
    row.appendChild(track);
    chart.appendChild(row);
  }

  return chart;
}

export function pad2(value: number): string {
  return String(Math.floor(Math.max(0, value))).padStart(2, '0');
}

export function formatMinutes(totalMinutes: number): string {
  const numeric = Number(totalMinutes);
  const mins = Math.max(0, Math.round(Number.isFinite(numeric) ? numeric : 0));
  const hours = Math.floor(mins / 60);
  const remainder = mins % 60;

  if (hours > 0) {
    return `${hours}h ${pad2(remainder)}min`;
  }
  return `${remainder}min`;
}

export function formatDurationSeconds(totalSeconds: number): string {
  const numeric = Number(totalSeconds);
  const secs = Math.max(0, Math.floor(Number.isFinite(numeric) ? numeric : 0));
  if (secs === 0) {
    return '0min';
  }
  if (secs < 60) {
    return `${secs}s`;
  }
  const totalMinutes = Math.floor(secs / 60);
  return formatMinutes(totalMinutes);
}

export function formatClock(totalSeconds: number): string {
  const numeric = Number(totalSeconds);
  const secs = Math.max(0, Math.floor(Number.isFinite(numeric) ? numeric : 0));
  const minutes = Math.floor(secs / 60);
  const seconds = secs % 60;
  return `${pad2(minutes)}:${pad2(seconds)}`;
}

export function formatOvertimeClock(totalSeconds: number): string {
  return `+${formatClock(totalSeconds)}`;
}

export const WEEKDAY_LABELS_SHORT = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'] as const;

const MONTH_NAMES_TITLE = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
] as const;

const MONTH_NAMES_LOWER = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
] as const;

const DATE_KEY_PARTS_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function formatMonthYear(year: number, month: number): string {
  const monthLabel = MONTH_NAMES_TITLE[month - 1];
  if (!monthLabel) {
    return String(year);
  }
  return `${monthLabel} de ${year}`;
}

export function formatDateKeyShort(dateKey: string): string {
  const match = DATE_KEY_PARTS_RE.exec(dateKey);
  if (!match?.[2] || !match[3]) {
    return dateKey;
  }
  return `${match[3]}/${match[2]}`;
}

export function formatDateKeyFull(dateKey: string): string {
  const match = DATE_KEY_PARTS_RE.exec(dateKey);
  if (!match?.[1] || !match[2] || !match[3]) {
    return dateKey;
  }
  const monthIndex = Number(match[2]) - 1;
  const monthLabel = MONTH_NAMES_LOWER[monthIndex];
  if (!monthLabel) {
    return dateKey;
  }
  return `${Number(match[3])} de ${monthLabel} de ${match[1]}`;
}

export function formatWeekRange(weekStartKey: string, weekEndKey: string): string {
  return `${formatDateKeyShort(weekStartKey)} – ${formatDateKeyShort(weekEndKey)}`;
}

export function formatTimeFromIso(isoTimestamp: string): string {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return '--:--';
  }
  return `${pad2(parsed.getHours())}:${pad2(parsed.getMinutes())}`;
}

export function formatCompactDuration(totalSeconds: number): string {
  const numeric = Number(totalSeconds);
  const secs = Math.floor(Number.isFinite(numeric) ? numeric : 0);
  if (secs <= 0) {
    return '';
  }
  if (secs < 60) {
    return `${secs}s`;
  }
  const totalMinutes = Math.floor(secs / 60);
  const hours = Math.floor(totalMinutes / 60);
  const remainder = totalMinutes % 60;
  if (hours === 0) {
    return `${remainder}m`;
  }
  if (remainder === 0) {
    return `${hours}h`;
  }
  return `${hours}h${pad2(remainder)}`;
}

export function formatMultiplierValue(value: number): string {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return '1';
  }
  const rounded = Math.round(numeric * 100) / 100;
  return String(rounded).replace('.', ',');
}

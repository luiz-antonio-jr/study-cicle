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

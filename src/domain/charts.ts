import type { BarChartDatum, DailySubjectBreakdown, PieChartSlice } from './types';

export const PIE_CENTER = 90;
export const PIE_RADIUS = 78;

function polarToCartesian(
  cx: number,
  cy: number,
  radius: number,
  angleDeg: number,
): {
  x: number;
  y: number;
} {
  // Rotate -90 deg so 0 deg starts at 12 o'clock
  const radians = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(radians),
    y: cy + radius * Math.sin(radians),
  };
}

function formatCoord(value: number): string {
  return value.toFixed(2);
}

function buildWedgePath(
  cx: number,
  cy: number,
  radius: number,
  startAngleDeg: number,
  endAngleDeg: number,
): string {
  const start = polarToCartesian(cx, cy, radius, startAngleDeg);
  const end = polarToCartesian(cx, cy, radius, endAngleDeg);
  const largeArcFlag = endAngleDeg - startAngleDeg > 180 ? 1 : 0;

  return `M ${cx} ${cy} L ${formatCoord(start.x)} ${formatCoord(start.y)} A ${radius} ${radius} 0 ${largeArcFlag} 1 ${formatCoord(end.x)} ${formatCoord(end.y)} Z`;
}

export function buildPieChartSlices(items: readonly DailySubjectBreakdown[]): PieChartSlice[] {
  const positiveItems = items.filter((item) => item.totalSeconds > 0);
  const totalSeconds = positiveItems.reduce((sum, item) => sum + item.totalSeconds, 0);
  if (positiveItems.length === 0 || totalSeconds <= 0) {
    return [];
  }

  const slices: PieChartSlice[] = [];
  let cursorAngle = 0;

  for (let i = 0; i < positiveItems.length; i += 1) {
    const item = positiveItems[i];
    if (!item) {
      continue;
    }
    const percentage = (item.totalSeconds / totalSeconds) * 100;
    const isLast = i === positiveItems.length - 1;
    const sweep = isLast ? 360 - cursorAngle : (percentage / 100) * 360;
    const startAngleDeg = cursorAngle;
    const endAngleDeg = startAngleDeg + sweep;
    const isFullCircle = positiveItems.length === 1 || percentage >= 99.99;

    slices.push({
      subjectId: item.subjectId,
      subjectName: item.subjectName,
      subjectColor: item.subjectColor,
      totalSeconds: item.totalSeconds,
      sessionsCount: item.sessionsCount,
      percentage,
      startAngleDeg,
      endAngleDeg,
      isFullCircle,
      pathData: isFullCircle
        ? ''
        : buildWedgePath(PIE_CENTER, PIE_CENTER, PIE_RADIUS, startAngleDeg, endAngleDeg),
    });

    cursorAngle = endAngleDeg;
  }

  return slices;
}

export function buildBarChartData(items: readonly DailySubjectBreakdown[]): BarChartDatum[] {
  const positiveItems = items.filter((item) => item.totalSeconds > 0);
  const totalSeconds = positiveItems.reduce((sum, item) => sum + item.totalSeconds, 0);
  if (positiveItems.length === 0 || totalSeconds <= 0) {
    return [];
  }

  const maxSeconds = Math.max(...positiveItems.map((item) => item.totalSeconds));

  return positiveItems.map((item) => ({
    subjectId: item.subjectId,
    subjectName: item.subjectName,
    subjectColor: item.subjectColor,
    totalSeconds: item.totalSeconds,
    sessionsCount: item.sessionsCount,
    percentageOfTotal: (item.totalSeconds / totalSeconds) * 100,
    barWidthPercent: maxSeconds > 0 ? (item.totalSeconds / maxSeconds) * 100 : 0,
  }));
}

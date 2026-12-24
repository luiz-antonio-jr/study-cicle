import { describe, expect, it } from 'vitest';
import { buildBarChartData, buildPieChartSlices, PIE_CENTER, PIE_RADIUS } from './charts';
import type { DailySubjectBreakdown } from './types';

function makeItem(
  overrides: Partial<DailySubjectBreakdown> &
    Pick<DailySubjectBreakdown, 'subjectId' | 'subjectName' | 'totalSeconds'>,
): DailySubjectBreakdown {
  return {
    subjectColor: '#4f46e5',
    sessionsCount: 1,
    ...overrides,
  };
}

describe('buildPieChartSlices', () => {
  it('returns an empty array when items are empty or all durations are zero', () => {
    expect(buildPieChartSlices([])).toEqual([]);
    expect(
      buildPieChartSlices([
        makeItem({ subjectId: 'a', subjectName: 'A', totalSeconds: 0 }),
        makeItem({ subjectId: 'b', subjectName: 'B', totalSeconds: -10 }),
      ]),
    ).toEqual([]);
  });

  it('marks a single positive subject as a full circle without degenerate arc path', () => {
    const slices = buildPieChartSlices([
      makeItem({ subjectId: 'math', subjectName: 'Matemática', totalSeconds: 1800 }),
      makeItem({ subjectId: 'zero', subjectName: 'Zero', totalSeconds: 0 }),
    ]);

    expect(slices).toHaveLength(1);
    expect(slices[0]).toEqual({
      subjectId: 'math',
      subjectName: 'Matemática',
      subjectColor: '#4f46e5',
      totalSeconds: 1800,
      sessionsCount: 1,
      percentage: 100,
      startAngleDeg: 0,
      endAngleDeg: 360,
      isFullCircle: true,
      pathData: '',
    });
  });

  it('computes accurate SVG wedge paths and large-arc flags for multiple subjects', () => {
    const slices = buildPieChartSlices([
      makeItem({
        subjectId: 'math',
        subjectName: 'Matemática',
        subjectColor: '#4f46e5',
        totalSeconds: 3000,
      }),
      makeItem({
        subjectId: 'hist',
        subjectName: 'História',
        subjectColor: '#0d9488',
        totalSeconds: 1000,
      }),
    ]);

    expect(slices).toHaveLength(2);

    const first = slices[0];
    const second = slices[1];
    expect(first?.percentage).toBeCloseTo(75, 5);
    expect(first?.startAngleDeg).toBeCloseTo(0, 5);
    expect(first?.endAngleDeg).toBeCloseTo(270, 5);
    expect(first?.isFullCircle).toBe(false);
    // 270 deg > 180 deg -> large-arc-flag must be 1
    expect(first?.pathData).toContain(`A ${PIE_RADIUS} ${PIE_RADIUS} 0 1 1 `);
    expect(first?.pathData).toMatch(new RegExp(`^M ${PIE_CENTER} ${PIE_CENTER} L `));
    expect(first?.pathData.endsWith(' Z')).toBe(true);

    expect(second?.percentage).toBeCloseTo(25, 5);
    expect(second?.startAngleDeg).toBeCloseTo(270, 5);
    expect(second?.endAngleDeg).toBeCloseTo(360, 5);
    expect(second?.isFullCircle).toBe(false);
    // 90 deg <= 180 deg -> large-arc-flag must be 0
    expect(second?.pathData).toContain(`A ${PIE_RADIUS} ${PIE_RADIUS} 0 0 1 `);
  });
});

describe('buildBarChartData', () => {
  it('returns an empty array when items are empty or non-positive', () => {
    expect(buildBarChartData([])).toEqual([]);
    expect(
      buildBarChartData([makeItem({ subjectId: 'a', subjectName: 'A', totalSeconds: 0 })]),
    ).toEqual([]);
  });

  it('computes percentageOfTotal and barWidthPercent relative to the largest item', () => {
    const data = buildBarChartData([
      makeItem({
        subjectId: 'math',
        subjectName: 'Matemática',
        totalSeconds: 3600,
        sessionsCount: 2,
      }),
      makeItem({
        subjectId: 'hist',
        subjectName: 'História',
        subjectColor: '#0d9488',
        totalSeconds: 1800,
        sessionsCount: 1,
      }),
      makeItem({
        subjectId: 'zero',
        subjectName: 'Ignorada',
        totalSeconds: 0,
      }),
    ]);

    expect(data).toHaveLength(2);
    expect(data[0]?.barWidthPercent).toBeCloseTo(100, 5);
    expect(data[0]?.percentageOfTotal).toBeCloseTo(66.6667, 3);
    expect(data[1]?.barWidthPercent).toBeCloseTo(50, 5);
    expect(data[1]?.percentageOfTotal).toBeCloseTo(33.3333, 3);
  });
});

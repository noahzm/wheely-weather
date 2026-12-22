import { describe, it, expect } from 'vitest';
import type { HourlyWeather } from '@/types/weather';
import {
  CHART_HEIGHT,
  CHART_HOUR_LABEL_Y,
  CHART_PLOT_BOTTOM,
  CHART_WINDOW_LABEL_BOTTOM,
  chartOpeningIndex,
  chartWindowBand,
  chartWindowIndexes,
  chartWindowLabel,
  CHART_SCROLL_UNSET,
  CHART_X_ORIGIN,
  CHART_X_STEP,
  chartClampScrollOffset,
  chartCenterXFromClampedScroll,
  chartInterpolateAtCenter,
  chartLabelOpacity,
  chartContentPadding,
  chartDayOffsets,
  chartDotOpacity,
  chartDotRadius,
  chartDotRadiusAtCenter,
  chartGlideDuration,
  chartIndexFromScrollOffset,
  chartMaxScrollOffset,
  chartNearestSnapOffset,
  chartScrollOffsetForIndex,
  chartScrollOffsetOrInitial,
  chartShortcuts,
  chartSnapOffsets,
  chartX,
  chartY,
  chartSmoothYAtSegments,
  chartSmoothPath,
  buildChartSpline,
  buildHourlyChart,
  type ChartSplineSegment,
} from './hourlyChart';

describe('chartX', () => {
  it('offsets by 24px + 44px per index', () => {
    expect(CHART_X_ORIGIN).toBe(24);
    expect(CHART_X_STEP).toBe(44);
    expect(chartX(0)).toBe(24);
    expect(chartX(1)).toBe(68);
    expect(chartX(10)).toBe(464);
  });
});

describe('chart scroll picker', () => {
  const viewportWidth = 320;
  const maxIndex = 35;

  it('centers index 0 at scroll offset 0', () => {
    expect(chartContentPadding(viewportWidth)).toBe(136);
    expect(chartScrollOffsetForIndex(0, viewportWidth, maxIndex)).toBe(0);
    expect(chartIndexFromScrollOffset(0, viewportWidth, maxIndex)).toBe(0);
  });

  it('round-trips scroll offset and index for Now-like middle hours', () => {
    const idx = 12;
    const offset = chartScrollOffsetForIndex(idx, viewportWidth, maxIndex);
    expect(chartIndexFromScrollOffset(offset, viewportWidth, maxIndex)).toBe(idx);
  });

  it('clamps index at the ends', () => {
    const maxOffset = chartScrollOffsetForIndex(maxIndex, viewportWidth, maxIndex);
    expect(chartIndexFromScrollOffset(maxOffset + 200, viewportWidth, maxIndex)).toBe(maxIndex);
    expect(chartIndexFromScrollOffset(-50, viewportWidth, maxIndex)).toBe(0);
  });

  it('builds one snap offset per hour', () => {
    const offsets = chartSnapOffsets(36, viewportWidth);
    expect(offsets).toHaveLength(36);
    expect(offsets[0]).toBe(0);
    expect(offsets.at(-1)).toBe(chartScrollOffsetForIndex(35, viewportWidth, 35));
  });

  it('clamps overscroll offsets to valid scroll range', () => {
    const maxOffset = chartMaxScrollOffset(maxIndex, viewportWidth);
    expect(chartClampScrollOffset(-40, viewportWidth, maxIndex)).toBe(0);
    expect(chartClampScrollOffset(maxOffset + 80, viewportWidth, maxIndex)).toBe(maxOffset);
  });

  it('clamps viewport center X to chart data bounds during overscroll', () => {
    expect(chartCenterXFromClampedScroll(-40, viewportWidth, maxIndex)).toBe(chartX(0));
    const maxOffset = chartMaxScrollOffset(maxIndex, viewportWidth);
    expect(chartCenterXFromClampedScroll(maxOffset + 80, viewportWidth, maxIndex)).toBe(
      chartX(maxIndex),
    );
  });

  it('finds nearest magnet snap offset', () => {
    const offsets = chartSnapOffsets(36, viewportWidth);
    expect(chartNearestSnapOffset(10, offsets)).toBe(0);
    expect(chartNearestSnapOffset(550, offsets)).toBe(offsets[12]);
  });
});

describe('chartScrollOffsetOrInitial', () => {
  it('substitutes the initial offset while unset', () => {
    expect(chartScrollOffsetOrInitial(CHART_SCROLL_UNSET, 550)).toBe(550);
  });

  it('passes real offsets through, including overscroll negatives', () => {
    expect(chartScrollOffsetOrInitial(0, 550)).toBe(0);
    expect(chartScrollOffsetOrInitial(-42.5, 550)).toBe(-42.5);
    expect(chartScrollOffsetOrInitial(1234, 550)).toBe(1234);
  });
});

describe('chartY', () => {
  it('maps "good" to top (small y)', () => {
    expect(chartY('good')).toBe(22);
  });
  it('maps "bad" to bottom (large y)', () => {
    expect(chartY('bad')).toBe(CHART_PLOT_BOTTOM);
    expect(CHART_PLOT_BOTTOM).toBe(78);
  });
  it('steps evenly between ratings', () => {
    expect(chartY('fair')).toBe(36);
    expect(chartY('marginal')).toBe(50);
    expect(chartY('poor')).toBe(64);
  });
  it('defaults unknown condition to "marginal" mid-point', () => {
    expect(chartY('unknown')).toBe(chartY('marginal'));
  });
});

describe('chartInterpolateAtCenter', () => {
  const values = [60, 80];

  it('returns the first value when centered on an hour', () => {
    expect(chartInterpolateAtCenter(chartX(0), values)).toBe(60);
  });

  it('interpolates midway between hours', () => {
    const mid = chartInterpolateAtCenter(chartX(0) + CHART_X_STEP / 2, values);
    expect(mid).toBeGreaterThan(60);
    expect(mid).toBeLessThan(80);
  });

  it('returns a single value for length-1 arrays', () => {
    expect(chartInterpolateAtCenter(chartX(0), [42])).toBe(42);
  });
});

describe('chartDotRadius', () => {
  it('gives the Now dot a slightly larger radius', () => {
    expect(chartDotRadius(true)).toBe(7);
    expect(chartDotRadius(false)).toBe(5);
  });
});

describe('chartDotRadiusAtCenter', () => {
  it('maxes the selected hour dot when centered exactly on an hour', () => {
    expect(chartDotRadiusAtCenter(3, false, chartX(3), 10)).toBe(8);
    expect(chartDotRadiusAtCenter(3, true, chartX(3), 10)).toBe(8);
  });

  it('blends swell between neighboring dots while crossing hour boundaries', () => {
    const mid = chartX(3) + CHART_X_STEP / 2;
    const left = chartDotRadiusAtCenter(3, false, mid, 10);
    const right = chartDotRadiusAtCenter(4, false, mid, 10);
    expect(left).toBeGreaterThan(5);
    expect(left).toBeLessThan(8);
    expect(right).toBeGreaterThan(5);
    expect(right).toBeLessThan(8);
  });

  it('keeps non-neighbor dots at base radius', () => {
    const mid = chartX(3) + CHART_X_STEP / 2;
    expect(chartDotRadiusAtCenter(0, false, mid, 10)).toBe(5);
    expect(chartDotRadiusAtCenter(0, true, mid, 10)).toBe(7);
  });
});

describe('chartDotOpacity', () => {
  it('mutes past non-Now dots', () => {
    expect(chartDotOpacity(true, false)).toBeCloseTo(0.58);
    expect(chartDotOpacity(true, true)).toBe(1);
    expect(chartDotOpacity(false, false)).toBe(1);
  });
});

describe('chartContentPadding', () => {
  it('returns 0 if viewport is very narrow', () => {
    // viewportWidth = 20 -> viewportWidth/2 = 10. 10 - 24 (CHART_X_ORIGIN) = -14. Math.max(0, -14) = 0.
    expect(chartContentPadding(20)).toBe(0);
  });
});

describe('chartMaxScrollOffset', () => {
  it('calculates maximum scroll offset based on maxIndex and viewportWidth', () => {
    // chartX(10) = 24 + 10*44 = 464. viewportWidth = 400. padding = 400/2 - 24 = 176.
    // padding + chartX(10) - viewportWidth / 2 = 176 + 464 - 200 = 440.
    expect(chartMaxScrollOffset(10, 400)).toBe(440);
  });

  it('returns 0 when viewport is wider than content', () => {
    expect(chartMaxScrollOffset(0, 1000)).toBe(0);
  });
});

describe('chartSmoothYAtSegments', () => {
  it('returns 90 for empty segments', () => {
    expect(chartSmoothYAtSegments([], 100)).toBe(90);
  });

  it('clamps to first.y0 when x <= first.x0', () => {
    const segments: ChartSplineSegment[] = [
      { x0: 10, y0: 20, cp1x: 15, cp1y: 20, cp2x: 15, cp2y: 30, x1: 20, y1: 30 },
    ];
    expect(chartSmoothYAtSegments(segments, 5)).toBe(20);
    expect(chartSmoothYAtSegments(segments, 10)).toBe(20);
  });

  it('clamps to last.y1 when x >= last.x1', () => {
    const segments: ChartSplineSegment[] = [
      { x0: 10, y0: 20, cp1x: 15, cp1y: 20, cp2x: 15, cp2y: 30, x1: 20, y1: 30 },
    ];
    expect(chartSmoothYAtSegments(segments, 25)).toBe(30);
    expect(chartSmoothYAtSegments(segments, 20)).toBe(30);
  });

  it('evaluates cubic bezier curve smoothly within segment range', () => {
    const data = [
      { idx: 0, condition: 'good' }, // y = 24
      { idx: 1, condition: 'bad' }, // y = 120
    ];
    const segments = buildChartSpline(data);
    expect(segments).toHaveLength(1);
    const [segment] = segments;
    if (!segment) throw new Error('expected a segment');
    const midX = (segment.x0 + segment.x1) / 2;
    const midY = chartSmoothYAtSegments(segments, midX);
    expect(midY).toBeGreaterThan(24);
    expect(midY).toBeLessThan(120);
  });

  it('returns last y1 if x falls in a gap between segments', () => {
    const segments: ChartSplineSegment[] = [
      { x0: 0, y0: 10, cp1x: 5, cp1y: 10, cp2x: 5, cp2y: 10, x1: 10, y1: 10 },
      { x0: 20, y0: 20, cp1x: 25, cp1y: 20, cp2x: 25, cp2y: 20, x1: 30, y1: 20 },
    ];
    // x = 15 is > first.x0 (0) and < last.x1 (30), but not in any segment's [x0, x1] range.
    expect(chartSmoothYAtSegments(segments, 15)).toBe(20); // last.y1
  });
});

describe('chartSmoothPath', () => {
  it('returns empty string for empty data', () => {
    expect(chartSmoothPath([])).toBe('');
  });

  it('returns move command for single data point', () => {
    const data = [{ idx: 0, condition: 'good' }];
    expect(chartSmoothPath(data)).toMatch(/^M 24\.0,22\.0$/);
  });

  it('returns path with curve commands for multiple data points', () => {
    const data = [
      { idx: 0, condition: 'good' },
      { idx: 1, condition: 'bad' },
    ];
    const path = chartSmoothPath(data);
    expect(path).toContain('M 24.0,22.0');
    expect(path).toContain('C'); // Should contain a curve command
  });
});

describe('chartWindowBand', () => {
  // Two past hours (7, 8 AM), then now (9 AM) through 2 PM.
  const data = [7, 8, 9, 10, 11, 12, 13, 14].map((hour, idx) => ({
    idx,
    hour,
    isPast: idx < 2,
  }));

  it('spans the window’s hours, edge to edge', () => {
    const band = chartWindowBand(data, { startHour: 12, endHour: 15 });
    expect(band).toEqual({ left: chartX(5) - CHART_X_STEP / 2, width: 3 * CHART_X_STEP });
  });

  it('ignores past hours that share the window’s hour of day', () => {
    const band = chartWindowBand(data, { startHour: 7, endHour: 10 });
    expect(band).toEqual({ left: chartX(2) - CHART_X_STEP / 2, width: CHART_X_STEP });
  });

  it('is null without a window or when its hours are off the chart', () => {
    expect(chartWindowBand(data, null)).toBeNull();
    expect(chartWindowBand(data, { startHour: 17, endHour: 20 })).toBeNull();
  });

  it('highlights only tomorrow’s hours when tomorrow is true and evening hours overlap', () => {
    // Starts at 4 PM (16) today and runs 24 hours through 3 PM (15) tomorrow, plus 4 PM (16) tomorrow.
    const rollover = Array.from({ length: 26 }, (_, idx) => ({
      idx,
      hour: (16 + idx) % 24,
      isPast: false,
    }));
    const tomorrowBand = chartWindowBand(rollover, {
      startHour: 15,
      endHour: 17,
      tomorrow: true,
    });
    // Tomorrow's 15 and 16 are at indices 23 and 24, not today's 16 at index 0.
    expect(tomorrowBand).toEqual({
      left: chartX(23) - CHART_X_STEP / 2,
      width: 2 * CHART_X_STEP,
    });
  });

  it('does not bleed into day+2 when a 36-hour chart crosses two midnights', () => {
    // Starts at 11 PM (23) today: idx 0 is today, idx 1..24 are tomorrow (0..23),
    // and idx 25..35 are day+2 (0..10). Tomorrow 8–10 AM is idx 9..10, never idx 33..34.
    const twoMidnights = Array.from({ length: 36 }, (_, idx) => ({
      idx,
      hour: (23 + idx) % 24,
      isPast: false,
    }));
    expect(chartWindowIndexes(twoMidnights, { startHour: 8, endHour: 10, tomorrow: true })).toEqual(
      { first: 9, last: 10 },
    );
  });
});

describe('chart vertical layout', () => {
  it('stacks the rows, the window label, then the hour labels, inside the chart', () => {
    // The worst row's dot (radius 8) clears the window label's 16px line (Type.micro).
    expect(CHART_PLOT_BOTTOM + 8).toBeLessThanOrEqual(CHART_WINDOW_LABEL_BOTTOM - 16);
    // 13px hour labels rise about 10px above their baseline.
    expect(CHART_WINDOW_LABEL_BOTTOM).toBeLessThan(CHART_HOUR_LABEL_Y - 10);
    expect(CHART_HOUR_LABEL_Y).toBeLessThan(CHART_HEIGHT);
  });
});

describe('chartWindowIndexes', () => {
  const data = [7, 8, 9, 10, 11, 12, 13, 14].map((hour, idx) => ({
    idx,
    hour,
    isPast: idx < 2,
  }));

  it('returns the first and last charted hour of the window', () => {
    expect(chartWindowIndexes(data, { startHour: 12, endHour: 15 })).toEqual({ first: 5, last: 7 });
  });

  it('is null without a window or when its hours are off the chart', () => {
    expect(chartWindowIndexes(data, null)).toBeNull();
    expect(chartWindowIndexes(data, { startHour: 17, endHour: 20 })).toBeNull();
  });
});

describe('chartOpeningIndex', () => {
  it('opens on Now without a window, or when the window starts now', () => {
    expect(chartOpeningIndex(3, null)).toBe(3);
    expect(chartOpeningIndex(3, { first: 3, last: 5 })).toBe(3);
  });

  it('opens on the window’s first hour when it starts later', () => {
    expect(chartOpeningIndex(3, { first: 6, last: 8 })).toBe(6);
  });
});

describe('buildHourlyChart', () => {
  const forecastHour = (hour: number): HourlyWeather => ({
    hour,
    temperature: 65,
    feelsLike: 65,
    windSpeed: 5,
    windGust: null,
    rainChance: 0,
    dewpoint: 48,
    weatherCode: 0,
    condition: 'good',
  });

  it('keeps the same ride hour selected as its forecast index changes', () => {
    const window = { startHour: 14, endHour: 16 };
    const before = buildHourlyChart(
      [11, 12, 13, 14, 15].map((hour) => forecastHour(hour)),
      [forecastHour(10)],
      window,
    );
    const after = buildHourlyChart(
      [12, 13, 14, 15, 16].map((hour) => forecastHour(hour)),
      [forecastHour(11)],
      window,
    );

    expect(before.openingIdx - before.nowIdx).toBe(3);
    expect(after.openingIdx - after.nowIdx).toBe(2);
    expect(before.data[before.openingIdx]?.hour).toBe(14);
    expect(after.data[after.openingIdx]?.hour).toBe(14);
    expect(after.data[0]).toMatchObject({ hour: 11, idx: 0, isPast: true });
    expect(after.bestRideIdx).toBe(after.openingIdx);
  });

  it('charts only the 4 most recent past hours and up to 36 future hours', () => {
    const past = Array.from({ length: 12 }, (_, i) => forecastHour(i));
    const future = Array.from({ length: 40 }, (_, i) => forecastHour((12 + i) % 24));
    const chart = buildHourlyChart(future, past, null);

    expect(chart.nowIdx).toBe(4);
    expect(chart.data).toHaveLength(40);
    expect(chart.data.slice(0, 4).map((h) => h.hour)).toEqual([8, 9, 10, 11]);
    expect(chart.data[4]?.hour).toBe(12);
    expect(chart.data[4]?.isPast).toBe(false);
  });
});

describe('chartWindowLabel', () => {
  it('spells the label out when the band is three hours or wider', () => {
    expect(chartWindowLabel(4 * CHART_X_STEP)).toBe('Ride window');
    expect(chartWindowLabel(3 * CHART_X_STEP)).toBe('Ride window');
    expect(chartWindowLabel(2 * CHART_X_STEP)).toBe('Ride');
  });
});

describe('chartLabelOpacity', () => {
  it('hides a label until all of it fits inside the chart', () => {
    const width = 300;
    expect(chartLabelOpacity(5, chartX(5), width)).toBe(1);
    expect(chartLabelOpacity(5, chartX(5) - width / 2, width)).toBe(0);
    expect(chartLabelOpacity(5, chartX(5) - width / 2 + 22, width)).toBe(0);
    expect(chartLabelOpacity(5, chartX(5) - width / 2 + 25, width)).toBeCloseTo(0.5);
    expect(chartLabelOpacity(5, 0, 0)).toBe(1);
  });
});

describe('chartDayOffsets', () => {
  it('counts calendar days from now in both directions', () => {
    const hours = [22, 23, 0, 1, 12, 23, 0].map((hour) => ({ hour }));
    expect(chartDayOffsets(hours, 3)).toEqual([-1, -1, 0, 0, 0, 0, 1]);
    expect(chartDayOffsets(hours, 0)).toEqual([0, 0, 1, 1, 1, 1, 2]);
    expect(chartDayOffsets([], 0)).toEqual([]);
  });
});

describe('chartGlideDuration', () => {
  it('takes longer over more hours, up to a ceiling', () => {
    expect(chartGlideDuration(0, 0)).toBe(340);
    expect(chartGlideDuration(0, CHART_X_STEP)).toBe(370);
    expect(chartGlideDuration(10 * CHART_X_STEP, 0)).toBe(640);
    expect(chartGlideDuration(0, 36 * CHART_X_STEP)).toBe(900);
  });
});

describe('chartShortcuts', () => {
  const labels = (best: number | null, selected: number) =>
    chartShortcuts(4, best, selected).map(({ label }) => label);

  it('offers both when the best ride is later', () => {
    expect(chartShortcuts(4, 7, 7)).toEqual([
      { label: 'Now', index: 4 },
      { label: 'Best ride', index: 7 },
    ]);
  });

  it('offers only a way back when the best ride is now, or there is none', () => {
    for (const best of [4, null]) {
      expect(labels(best, 4)).toEqual([]);
      expect(labels(best, 6)).toEqual(['Now']);
    }
  });
});

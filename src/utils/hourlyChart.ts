/**
 * Pure geometry helpers for the hourly ride-condition chart.
 * Keeping these out of the render component lets them be unit-tested and
 * prevents the component from holding domain knowledge (condition → score).
 */
import type { Condition, HourlyWeather } from '@/types/weather';

/** Numeric score for each ride condition (higher = better). */
const CONDITION_SCORE: Record<Condition, number> = {
  bad: 1,
  poor: 2,
  marginal: 3,
  fair: 4,
  good: 5,
};

/**
 * Reads an array value that is in-bounds by construction, throwing loudly on a
 * future off-by-one rather than silently producing NaN downstream.
 */
function elementAt(arr: number[], i: number): number {
  const v = arr[i];
  if (v === undefined) throw new RangeError(`hourlyChart: index ${i} out of range`);
  return v;
}

export const CHART_X_ORIGIN = 24;
export const CHART_X_STEP = 44;

const DOT_RADIUS_MAX = 8;
const DOT_RADIUS_MIN = 5;
const DOT_RADIUS_NOW_FLOOR = 7;
const DOT_OPACITY_MUTED = 0.58;

/**
 * Sentinel for "no scroll offset received yet". Must sit far below any real
 * offset: iOS rubber-band overscroll reports small negative offsets, and those
 * must not be mistaken for the unset state (consumers clamp them instead).
 */
export const CHART_SCROLL_UNSET = -1e9;

/**
 * Resolves a raw scroll offset, substituting the initial offset until the
 * first real scroll event arrives. Overscroll negatives pass through so
 * rubber-banding doesn't snap consumers back to the initial position.
 * Worklet-safe.
 */
export function chartScrollOffsetOrInitial(offset: number, initialScrollX: number): number {
  'worklet';
  return offset <= CHART_SCROLL_UNSET ? initialScrollX : offset;
}

/** Horizontal pixel offset for a given data index. Worklet-safe. */
export function chartX(idx: number): number {
  'worklet';
  return CHART_X_ORIGIN + idx * CHART_X_STEP;
}

/** Side padding so the first/last hour can scroll to the viewport center. Worklet-safe. */
export function chartContentPadding(viewportWidth: number): number {
  'worklet';
  return Math.max(0, viewportWidth / 2 - CHART_X_ORIGIN);
}

/** Maximum scroll offset for a chart with `maxIndex` as the last data index. Worklet-safe. */
export function chartMaxScrollOffset(maxIndex: number, viewportWidth: number): number {
  'worklet';
  const padding = chartContentPadding(viewportWidth);
  return Math.max(0, padding + chartX(maxIndex) - viewportWidth / 2);
}

/** Clamps a scroll offset to the valid range (guards web overscroll). Worklet-safe. */
export function chartClampScrollOffset(
  scrollX: number,
  viewportWidth: number,
  maxIndex: number,
): number {
  'worklet';
  if (viewportWidth <= 0) return Math.max(0, scrollX);
  return Math.min(Math.max(0, scrollX), chartMaxScrollOffset(maxIndex, viewportWidth));
}

/** Scroll offset that centers `idx` in a viewport of the given width. */
export function chartScrollOffsetForIndex(
  idx: number,
  viewportWidth: number,
  maxIndex: number,
): number {
  const padding = chartContentPadding(viewportWidth);
  const raw = padding + chartX(idx) - viewportWidth / 2;
  return Math.min(Math.max(0, raw), chartMaxScrollOffset(maxIndex, viewportWidth));
}

/** Nearest data index to the viewport center at `scrollX`. Worklet-safe. */
export function chartIndexFromScrollOffset(
  scrollX: number,
  viewportWidth: number,
  maxIndex: number,
): number {
  'worklet';
  const padding = chartContentPadding(viewportWidth);
  const centerChart = scrollX + viewportWidth / 2 - padding;
  const idx = Math.round((centerChart - CHART_X_ORIGIN) / CHART_X_STEP);
  return Math.min(Math.max(0, idx), maxIndex);
}

/** Snap offsets for a magnetized horizontal hour picker. */
export function chartSnapOffsets(count: number, viewportWidth: number): number[] {
  if (count <= 0 || viewportWidth <= 0) return [];
  const maxIndex = count - 1;
  return Array.from({ length: count }, (_, idx) =>
    chartScrollOffsetForIndex(idx, viewportWidth, maxIndex),
  );
}

const GLIDE_MIN_MS = 340;
const GLIDE_MAX_MS = 900;
const GLIDE_MS_PER_HOUR = 30;

/**
 * How long a tapped hour takes to glide to the center. Longer trips take longer,
 * so a jump from tonight to tomorrow's ride visibly passes the hours between.
 */
export function chartGlideDuration(fromX: number, toX: number): number {
  const hours = Math.abs(toX - fromX) / CHART_X_STEP;
  return Math.min(GLIDE_MAX_MS, GLIDE_MIN_MS + hours * GLIDE_MS_PER_HOUR);
}

/** Nearest magnet snap offset to a raw scroll position. */
export function chartNearestSnapOffset(offsetX: number, offsets: readonly number[]): number {
  let nearest = offsetX;
  let minDist = Infinity;
  for (const offset of offsets) {
    const dist = Math.abs(offsetX - offset);
    if (dist < minDist) {
      minDist = dist;
      nearest = offset;
    }
  }
  return nearest;
}

// Vertical layout, top to bottom: the five rating rows (good at the top, room
// above it for the selection ring), the ride window's label under the worst
// row, then the hour labels. The rows sit close together: on a steady day the
// line runs flat along one of them, and wide spacing left a tall empty card.
const CHART_LEVEL_TOP = 22;
const CHART_LEVEL_STEP = 14;
/** The worst ("bad") row; the deepest the line goes. */
export const CHART_PLOT_BOTTOM = CHART_LEVEL_TOP + 4 * CHART_LEVEL_STEP;
/** Bottom edge of the ride window's label, clear of the line and the hour labels. */
export const CHART_WINDOW_LABEL_BOTTOM = CHART_PLOT_BOTTOM + 24;
/** Baseline of the hour labels along the bottom. */
export const CHART_HOUR_LABEL_Y = CHART_PLOT_BOTTOM + 38;
export const CHART_HEIGHT = CHART_HOUR_LABEL_Y + 6;

/** Vertical pixel offset for a given condition string (good at the top). */
export function chartY(condition: string): number {
  const score = (CONDITION_SCORE as Record<string, number>)[condition] ?? 3;
  return CHART_PLOT_BOTTOM - (score - 1) * CHART_LEVEL_STEP;
}

export interface ChartSplineSegment {
  x0: number;
  y0: number;
  cp1x: number;
  cp1y: number;
  cp2x: number;
  cp2y: number;
  x1: number;
  y1: number;
}

function cubicBezierComponent(t: number, p0: number, p1: number, p2: number, p3: number): number {
  'worklet';
  const u = 1 - t;
  return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
}

/** Chart-space X at the horizontal center of the scroll viewport. Worklet-safe. */
export function chartCenterXFromScroll(scrollX: number, viewportWidth: number): number {
  'worklet';
  const padding = Math.max(0, viewportWidth / 2 - CHART_X_ORIGIN);
  return scrollX + viewportWidth / 2 - padding;
}

/** Viewport-center chart X from a scroll offset, clamped to the data domain. Worklet-safe. */
export function chartCenterXFromClampedScroll(
  scrollX: number,
  viewportWidth: number,
  maxIndex: number,
): number {
  'worklet';
  const clamped = chartClampScrollOffset(scrollX, viewportWidth, maxIndex);
  const centerX = chartCenterXFromScroll(clamped, viewportWidth);
  return Math.min(Math.max(chartX(0), centerX), chartX(maxIndex));
}

/** Smooth 0→1 easing for scroll-linked badge motion. Worklet-safe. */
function chartSmoothStep(t: number): number {
  'worklet';
  const clamped = Math.min(1, Math.max(0, t));
  return (1 - Math.cos(clamped * Math.PI)) / 2;
}

/** Fractional index blend between adjacent hours at viewport center. Worklet-safe. */
export function chartScrollBlendAtCenter(centerX: number, count: number): { i: number; t: number } {
  'worklet';
  if (count <= 1) return { i: 0, t: 0 };
  const fracIndex = (centerX - CHART_X_ORIGIN) / CHART_X_STEP;
  const i = Math.min(Math.max(0, Math.floor(fracIndex)), count - 2);
  return { i, t: chartSmoothStep(fracIndex - i) };
}

/** Linearly interpolate a numeric series at viewport center. Worklet-safe. */
export function chartInterpolateAtCenter(centerX: number, values: readonly number[]): number {
  'worklet';
  if (values.length === 0) return 0;
  if (values.length === 1) return values[0] ?? 0;
  const { i, t } = chartScrollBlendAtCenter(centerX, values.length);
  const v0 = values[i] ?? values[0] ?? 0;
  const v1 = values[i + 1] ?? v0;
  return v0 + (v1 - v0) * t;
}

/** Static dot radius: "now" gets a slightly larger dot. Worklet-safe. */
export function chartDotRadius(isNow: boolean): number {
  'worklet';
  return isNow ? DOT_RADIUS_NOW_FLOOR : DOT_RADIUS_MIN;
}

/** Dot radius blended at viewport center for per-hour swell/shrink motion. Worklet-safe. */
export function chartDotRadiusAtCenter(
  idx: number,
  isNow: boolean,
  centerX: number,
  count: number,
): number {
  'worklet';
  const base = chartDotRadius(isNow);
  if (count <= 1) return DOT_RADIUS_MAX;

  const { i, t } = chartScrollBlendAtCenter(centerX, count);
  if (idx === i) {
    return base + (DOT_RADIUS_MAX - base) * (1 - t);
  }
  if (idx === i + 1) {
    return base + (DOT_RADIUS_MAX - base) * t;
  }
  return base;
}

// Half the widest hour label ("10 AM"), then the stretch it fades in over.
const HOUR_LABEL_HALF_WIDTH = 22;
const HOUR_LABEL_FADE = 6;

/**
 * Hour label opacity: 0 until the whole label fits inside the viewport, so a
 * resting chart never shows a sliced time at its edges. Worklet-safe.
 */
export function chartLabelOpacity(idx: number, centerX: number, viewportWidth: number): number {
  'worklet';
  if (viewportWidth <= 0) return 1;
  const room = viewportWidth / 2 - Math.abs(chartX(idx) - centerX) - HOUR_LABEL_HALF_WIDTH;
  return Math.min(1, Math.max(0, room / HOUR_LABEL_FADE));
}

/** Static dot opacity: past hours are muted, except the "now" dot. */
export function chartDotOpacity(isPast: boolean, isNow: boolean): number {
  return isPast && !isNow ? DOT_OPACITY_MUTED : 1;
}

/** Builds monotone cubic bezier segments for the condition line. */
export function buildChartSpline(data: { idx: number; condition: string }[]): ChartSplineSegment[] {
  if (data.length === 0) return [];
  const xs = data.map((d) => chartX(d.idx));
  const ys = data.map((d) => chartY(d.condition));
  const n = data.length;

  if (n === 1) {
    const x = elementAt(xs, 0);
    const y = elementAt(ys, 0);
    return [{ x0: x, y0: y, cp1x: x, cp1y: y, cp2x: x, cp2y: y, x1: x, y1: y }];
  }

  const delta: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    delta.push(
      (elementAt(ys, i + 1) - elementAt(ys, i)) / (elementAt(xs, i + 1) - elementAt(xs, i)),
    );
  }

  const m: number[] = Array.from({ length: n }, () => 0);
  m[0] = elementAt(delta, 0);
  for (let i = 1; i < n - 1; i++) m[i] = (elementAt(delta, i - 1) + elementAt(delta, i)) / 2;
  m[n - 1] = elementAt(delta, n - 2);

  for (let i = 0; i < n - 1; i++) {
    if (elementAt(delta, i) === 0) {
      m[i] = 0;
      m[i + 1] = 0;
    } else {
      const alpha = elementAt(m, i) / elementAt(delta, i);
      const beta = elementAt(m, i + 1) / elementAt(delta, i);
      const h = alpha * alpha + beta * beta;
      if (h > 9) {
        const t = 3 / Math.sqrt(h);
        m[i] = t * alpha * elementAt(delta, i);
        m[i + 1] = t * beta * elementAt(delta, i);
      }
    }
  }

  const segments: ChartSplineSegment[] = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = elementAt(xs, i + 1) - elementAt(xs, i);
    segments.push({
      x0: elementAt(xs, i),
      y0: elementAt(ys, i),
      cp1x: elementAt(xs, i) + dx / 3,
      cp1y: elementAt(ys, i) + (elementAt(m, i) * dx) / 3,
      cp2x: elementAt(xs, i + 1) - dx / 3,
      cp2y: elementAt(ys, i + 1) - (elementAt(m, i + 1) * dx) / 3,
      x1: elementAt(xs, i + 1),
      y1: elementAt(ys, i + 1),
    });
  }
  return segments;
}

function yOnSegment(segment: ChartSplineSegment, x: number): number {
  'worklet';
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2;
    const mx = cubicBezierComponent(mid, segment.x0, segment.cp1x, segment.cp2x, segment.x1);
    if (mx < x) lo = mid;
    else hi = mid;
  }
  const t = (lo + hi) / 2;
  return cubicBezierComponent(t, segment.y0, segment.cp1y, segment.cp2y, segment.y1);
}

function lastChartSegment(segments: ChartSplineSegment[]): ChartSplineSegment | undefined {
  'worklet';
  const n = segments.length;
  return n > 0 ? segments[n - 1] : undefined;
}

/** Evaluates Y on precomputed spline segments at chart-space X. Worklet-safe. */
export function chartSmoothYAtSegments(segments: ChartSplineSegment[], x: number): number {
  'worklet';
  if (segments.length === 0) return 90;
  const first = segments[0];
  const last = lastChartSegment(segments);
  if (first == null || last == null) return 90;
  if (x <= first.x0) return first.y0;
  if (x >= last.x1) return last.y1;

  for (const segment of segments) {
    if (x >= segment.x0 && x <= segment.x1) {
      return yOnSegment(segment, x);
    }
  }
  return last.y1;
}

/**
 * Builds a smooth SVG path using Fritsch-Carlson monotone cubic interpolation —
 * same algorithm as Apple Charts' `.interpolationMethod(.monotone)`.
 */
export function chartSmoothPath(data: { idx: number; condition: string }[]): string {
  const segments = buildChartSpline(data);
  if (segments.length === 0) return '';
  const first = segments[0];
  if (!first) return '';
  if (segments.length === 1 && first.x0 === first.x1) {
    return `M ${first.x0.toFixed(1)},${first.y0.toFixed(1)}`;
  }

  const parts = [`M ${first.x0.toFixed(1)},${first.y0.toFixed(1)}`];
  for (const segment of segments) {
    parts.push(
      `C ${segment.cp1x.toFixed(1)},${segment.cp1y.toFixed(1)} ${segment.cp2x.toFixed(1)},${segment.cp2y.toFixed(1)} ${segment.x1.toFixed(1)},${segment.y1.toFixed(1)}`,
    );
  }
  return parts.join(' ');
}

interface ChartWindowHour {
  idx: number;
  hour: number;
  isPast: boolean;
}

export type ChartHour = HourlyWeather &
  ChartWindowHour & {
    /** Calendar days from Now: 0 today, 1 tomorrow, -1 yesterday. */
    dayOffset: number;
  };

interface ChartRideWindow {
  startHour: number;
  endHour: number;
  tomorrow?: boolean;
}

/** Past hours charted for curve continuity; full pastHourly still feeds wet-road detection. */
export const CHART_PAST_HOURS = 4;
/** Future hours charted: 36 covers tomorrow's afternoon window even after an early winter sunset. */
export const CHART_FUTURE_HOURS = 36;

/**
 * The first and last chart indexes of the verdict's ride window
 * ([startHour, endHour)), or null when none of its hours are charted. Only
 * future hours on the target day (today = dayOffset 0, tomorrow = dayOffset 1)
 * count: the chart spans 36 hours ahead, so the same clock hour can repeat
 * across two midnights.
 */
export function chartWindowIndexes(
  data: readonly ChartWindowHour[],
  window: ChartRideWindow | null,
): { first: number; last: number } | null {
  if (!window) return null;
  const future: { idx: number; hour: number; dayOffset: number }[] = [];
  let dayOffset = 0;
  let prevHour: number | null = null;
  for (const d of data) {
    if (d.isPast) continue;
    if (prevHour != null && d.hour < prevHour) dayOffset += 1;
    prevHour = d.hour;
    future.push({ idx: d.idx, hour: d.hour, dayOffset });
  }
  const matchesTargetDay = (targetDay: number) =>
    future
      .filter(
        (d) => d.dayOffset === targetDay && d.hour >= window.startHour && d.hour < window.endHour,
      )
      .map((d) => d.idx);

  let idxs: number[];
  if (window.tomorrow) {
    idxs = matchesTargetDay(1);
  } else {
    const todayMatches = matchesTargetDay(0);
    idxs = todayMatches.length > 0 ? todayMatches : matchesTargetDay(1);
  }
  if (idxs.length === 0) return null;
  return { first: Math.min(...idxs), last: Math.max(...idxs) };
}

/** The chart-space extent of the verdict's ride window (see `chartWindowIndexes`). */
export function chartWindowBand(
  data: readonly ChartWindowHour[],
  window: ChartRideWindow | null,
): { left: number; width: number } | null {
  const range = chartWindowIndexes(data, window);
  if (!range) return null;
  return {
    left: chartX(range.first) - CHART_X_STEP / 2,
    width: (range.last - range.first + 1) * CHART_X_STEP,
  };
}

/**
 * The hour the chart opens on: Now, unless the verdict's ride window starts
 * later, in which case its first hour. The verdict then names the same hour
 * the chart shows ("Ride at 1 PM"), and a window of up to four hours fits in
 * view to the right of center instead of running off the card's edge.
 */
export function chartOpeningIndex(
  nowIdx: number,
  windowRange: { first: number; last: number } | null,
): number {
  return windowRange != null && windowRange.first > nowIdx ? windowRange.first : nowIdx;
}

/** Each hour's calendar day relative to the hour at `nowIdx`, from where the clock wraps. */
export function chartDayOffsets(hours: readonly { hour: number }[], nowIdx: number): number[] {
  let day = 0;
  const days = hours.map(({ hour }, i) => {
    const prev = hours[i - 1];
    if (prev && hour < prev.hour) day += 1;
    return day;
  });
  const today = days[nowIdx] ?? 0;
  return days.map((d) => d - today);
}

export function buildHourlyChart(
  hourly: HourlyWeather[],
  pastHourly: HourlyWeather[],
  rideWindow: ChartRideWindow | null,
) {
  const recentPast = pastHourly.slice(-CHART_PAST_HOURS);
  const nowIdx = recentPast.length;
  const hours = [...recentPast, ...hourly.slice(0, CHART_FUTURE_HOURS)];
  const dayOffsets = chartDayOffsets(hours, nowIdx);
  const data: ChartHour[] = hours.map((hour, idx) => ({
    ...hour,
    idx,
    isPast: idx < nowIdx,
    dayOffset: dayOffsets[idx] ?? 0,
  }));
  const windowIndexes = chartWindowIndexes(data, rideWindow);
  return {
    data,
    nowIdx,
    openingIdx: chartOpeningIndex(nowIdx, windowIndexes),
    bestRideIdx: windowIndexes?.first ?? null,
    windowBand: chartWindowBand(data, rideWindow),
  };
}

/** The ride window band's label: spelled out when it fits (three hours at 13pt), else "Ride". */
export function chartWindowLabel(bandWidth: number): string {
  return bandWidth >= 3 * CHART_X_STEP ? 'Ride window' : 'Ride';
}

export interface ChartShortcut {
  label: 'Now' | 'Best ride';
  index: number;
}

/**
 * The chart's jump buttons. With a later best ride both show, the selected one
 * lit. Otherwise there's only Now to go back to, so its button shows only once
 * another hour is picked: a lit "Now" beside a lit "Best ride" for the same
 * hour, or a lone lit one, did nothing.
 */
export function chartShortcuts(
  nowIdx: number,
  bestRideIdx: number | null,
  selectedIdx: number,
): ChartShortcut[] {
  const now: ChartShortcut = { label: 'Now', index: nowIdx };
  if (bestRideIdx != null && bestRideIdx !== nowIdx) {
    return [now, { label: 'Best ride', index: bestRideIdx }];
  }
  return selectedIdx === nowIdx ? [] : [now];
}

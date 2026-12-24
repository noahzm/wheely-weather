import { useState } from 'react';
import type { SharedValue } from 'react-native-reanimated';

import type { DailyWeather } from '@/types/weather';
import { getHourConditionReasons } from '@/utils';
import { hourDayLabel } from '@/utils/forecastHelpers';
import { fullHourLabel } from '@/utils/timeFormat';
import { useResolvedTempUnit } from '@/hooks/settings-context';
import { useWheelyColors } from '@/hooks/use-theme';
import { type Thresholds } from '@/domain/constants';
import {
  CHART_X_ORIGIN,
  buildChartSpline,
  chartScrollOffsetForIndex,
  chartSmoothPath,
  chartX,
  type ChartHour,
} from '@/utils/hourlyChart';
import { CONDITION_DISPLAY } from '@/domain';

import type { ChipLayoutSize } from './animated-condition-chip';
import { useExpandAnimation } from './animated-expand';
import { asCondition } from './primitives';
import { useHourlyScrollPicker } from './use-hourly-scroll-picker';

export function useHourlyForecastChart(
  data: ChartHour[],
  hours: Readonly<{
    nowIdx: number;
    /** The hour centered and selected on mount: Now, or the ride window's start. */
    openingIdx: number;
    onSelectHour?: (hourlyIndex: number | null) => void;
    /** The hour a tap set the chart gliding to, then null once it stops. */
    onGlideToHour?: (hourlyIndex: number | null) => void;
  }>,
  thresholds: Thresholds,
  daily: readonly DailyWeather[],
) {
  const { nowIdx, openingIdx, onSelectHour, onGlideToHour } = hours;
  const {
    scrollRef,
    scrollX,
    liveScrollX,
    isScrollIdle,
    selectedIdx,
    glideTargetIdx,
    viewportWidth,
    contentPadding,
    snapOffsets,
    scrollHandler,
    onWebScroll,
    onViewportLayout,
    onContentSizeChange,
    scrollToIndex,
    onScrollBeginDrag,
    onScrollEndDrag,
    onMomentumScrollEnd,
  } = useHourlyScrollPicker(
    openingIdx,
    data.length,
    onSelectHour
      ? (nextIdx) => {
          const clamped = Math.max(nowIdx, nextIdx);
          onSelectHour(clamped === openingIdx ? null : clamped - nowIdx);
        }
      : undefined,
    onGlideToHour
      ? (targetIdx) => {
          onGlideToHour(targetIdx == null ? null : Math.max(nowIdx, targetIdx) - nowIdx);
        }
      : undefined,
  );

  const tempUnit = useResolvedTempUnit();
  const selected = data[selectedIdx] ?? data[openingIdx];
  const selectedReasons =
    selected == null ? [] : getHourConditionReasons(selected, tempUnit, thresholds, { limit: 1 });
  const selectedReason = selectedReasons.join(' • ') || null;
  const reasonOpen = selectedReason != null;
  const reasonOpenProgress = useExpandAnimation(reasonOpen);

  const chartWidth = data.length > 0 ? chartX(data.length - 1) + CHART_X_ORIGIN : CHART_X_ORIGIN;
  const splineSegments = buildChartSpline(data);
  const smoothPath = chartSmoothPath(data);

  // All hooks above run unconditionally. `data` is guaranteed non-empty by the
  // caller (HourlyForecast bails out when there are no hours), so `selected` is
  // always defined here; the guard narrows the type and documents the invariant.
  if (selected == null) {
    throw new Error('useHourlyForecastChart requires at least one hour');
  }

  const hourLabelText = selectedIdx === nowIdx ? 'Now' : fullHourLabel(selected.hour);
  const dayLabelText = hourDayLabel(selected.dayOffset, daily);
  const conditionLabel = CONDITION_DISPLAY[asCondition(selected.condition)];
  const initialScrollX =
    viewportWidth > 0
      ? chartScrollOffsetForIndex(openingIdx, viewportWidth, Math.max(0, data.length - 1))
      : 0;

  return {
    scrollRef,
    scrollX,
    liveScrollX,
    isScrollIdle,
    selectedIdx,
    glideTargetIdx,
    viewportWidth,
    contentPadding,
    snapOffsets,
    scrollHandler,
    onWebScroll,
    onViewportLayout,
    onContentSizeChange,
    scrollToIndex,
    chartWidth,
    splineSegments,
    smoothPath,
    selected,
    selectedReason,
    reasonOpen,
    reasonOpenProgress,
    hourLabelText,
    dayLabelText,
    conditionLabel,
    initialScrollX,
    onScrollBeginDrag,
    onScrollEndDrag,
    onMomentumScrollEnd,
  };
}

export function useHourlyChipScroll({
  data,
  c,
  bgColors,
  scrollX,
  liveScrollX,
  viewportWidth,
  initialScrollX,
  maxIndex,
}: Readonly<{
  data: ChartHour[];
  c: ReturnType<typeof useWheelyColors>;
  bgColors: readonly string[];
  scrollX: SharedValue<number>;
  liveScrollX: number;
  viewportWidth: number;
  initialScrollX: number;
  maxIndex: number;
}>) {
  const [chipLayouts, setChipLayouts] = useState<ChipLayoutSize[] | null>(null);
  const conditionLabels = data.map((hour) => CONDITION_DISPLAY[asCondition(hour.condition)]);
  const handleChipLayouts = (layouts: ChipLayoutSize[]) => {
    setChipLayouts(layouts);
  };

  const conditions = data.map((hour) => hour.condition);
  const inkColors = data.map((hour) => c.condition[asCondition(hour.condition)].ink);
  const chartScroll = {
    scrollX,
    liveScrollX,
    viewportWidth,
    initialScrollX,
    maxIndex,
    conditions,
    bgColors,
    inkColors,
    chipLayoutWidths: chipLayouts?.map((layout) => layout.width) ?? [],
    chipLayoutHeights: chipLayouts?.map((layout) => layout.height) ?? [],
  };

  return { conditionLabels, handleChipLayouts, chartScroll };
}

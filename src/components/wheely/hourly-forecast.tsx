import { useCallback, useMemo } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, type SharedValue } from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { CONDITION_DISPLAY } from '@/domain';
import { useWheelyColors } from '@/hooks/use-theme';
import { useTemperatureDisplay } from '@/hooks/use-temperature-display';
import {
  Fonts,
  PosterText,
  Spacing,
  Type,
  type WheelyPalette,
  FontWeightSemibold,
  TabularNumbers,
} from '@/constants/theme';
import type { Thresholds } from '@/domain/constants';
import { AnimatedConditionChip, ConditionChipWidthProbe } from './animated-condition-chip';
import { HourlyShortcutButtons } from './hourly-shortcut-buttons';
import { BrutalCard, HapticPressable, asCondition } from './primitives';
import {
  HourlyChartEdgeFades,
  HourlyChartGraphic,
  HourlyChartGridlines,
  SelectionMarker,
} from './hourly-chart-graphic';
import {
  CHART_HEIGHT,
  CHART_WINDOW_LABEL_BOTTOM,
  CHART_X_STEP,
  type buildHourlyChart,
  type ChartHour,
  chartWindowBand,
  chartWindowLabel,
  chartX,
  chartY,
} from '@/utils/hourlyChart';
import { withAlpha } from '@/utils/colors';
import { useHourlyChipScroll, useHourlyForecastChart } from './use-hourly-forecast-chart';

/** How far web may shrink the hour's reason line before it ellipsizes. */
const HOUR_REASON_MIN_FONT_SCALE = 0.85;

function makeStyles(c: WheelyPalette) {
  return StyleSheet.create({
    hourlyWrap: {
      position: 'relative',
      overflow: 'visible',
    },
    hourlyCard: {
      position: 'relative',
      overflow: 'visible',
      paddingHorizontal: Spacing.two,
      paddingVertical: Spacing.two,
    },
    shortcutRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: Spacing.two,
      marginTop: Spacing.two,
      marginBottom: Spacing.two,
      paddingHorizontal: Spacing.one,
    },
    hourlyBody: {
      position: 'relative',
      overflow: 'visible',
    },
    chartShell: {
      position: 'relative',
      overflow: 'visible',
    },
    conditionSummary: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.two,
      paddingHorizontal: Spacing.one,
    },
    // Sticker overhang: pulled past the card's padding (Spacing.two) and
    // border so the badge straddles the bottom-left corner.
    conditionSticker: {
      position: 'absolute',
      left: -(Spacing.three + Spacing.one),
      bottom: -(Spacing.three + Spacing.one),
      zIndex: 5,
    },
    reasonWrap: {
      flex: 1,
    },
    hourReasonPanel: {
      // Clears the corner sticker's horizontal reach and keeps a steady footer height
      // so scrubbing between Good and Fair/Poor hours never bounces the page layout.
      paddingLeft: Spacing.six + Spacing.three,
      paddingTop: Spacing.one,
      paddingBottom: Spacing.half,
      minHeight: Type.small.lineHeight + Spacing.one + Spacing.half,
      justifyContent: 'center',
    },
    hourChart: {
      position: 'relative',
    },
    hourTapTarget: {
      position: 'absolute',
      top: 0,
      width: CHART_X_STEP,
      height: CHART_HEIGHT,
      ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null),
    },
    scrollContent: {
      flexDirection: 'row',
    },
    // Tinted in the accent pink, which marks "when to go" across the app (the
    // wait card, the week's Best tag). Drawn under the line, so it never hides data.
    windowBand: {
      position: 'absolute',
      top: 0,
      height: CHART_HEIGHT,
      paddingBottom: CHART_HEIGHT - CHART_WINDOW_LABEL_BOTTOM,
      backgroundColor: withAlpha(c.accent, 0.35),
      alignItems: 'center',
      justifyContent: 'flex-end',
      pointerEvents: 'none',
    },
    // Sits under the worst row, just above the hour labels: a recommended
    // window never dips that low, and up top the hourly note stickers, which
    // straddle the card's top edge, covered it.
    windowBandLabel: {
      color: c.ink,
      fontFamily: Fonts.bold,
      fontWeight: FontWeightSemibold,
      ...Type.micro,
      letterSpacing: 0.4,
      textTransform: 'uppercase',
    },
    hourReason: {
      color: c.mutedInk,
      ...Type.small,
      ...TabularNumbers,
      textAlign: 'right',
    },
    // Poster type a step up from the readout, so the hour reads as its title.
    hourReadoutLead: {
      color: c.ink,
      ...PosterText,
      fontSize: Type.body.fontSize,
    },
    emptyCard: {
      minHeight: 160,
      justifyContent: 'center',
      alignItems: 'center',
    },
    alertTitle: {
      color: c.ink,
      fontFamily: Fonts.bold,
      fontWeight: FontWeightSemibold,
      ...Type.body,
    },
    muted: {
      color: c.mutedInk,
      ...Type.small,
    },
  });
}

function useStyles() {
  const c = useWheelyColors();
  const styles = useMemo(() => makeStyles(c), [c]);
  return { c, styles };
}

function preventOrphans(text: string): string {
  const glued = text
    .replaceAll(' mph', '\u00A0mph')
    .replaceAll(' km/h', '\u00A0km/h')
    .replaceAll(' kph', '\u00A0kph')
    .replaceAll(' AM', '\u00A0AM')
    .replaceAll(' PM', '\u00A0PM')
    .replaceAll('• ', '•\u00A0');
  const lastSpaceIdx = glued.lastIndexOf(' ');
  if (lastSpaceIdx === -1) return glued;
  return `${glued.slice(0, lastSpaceIdx)}\u00A0${glued.slice(lastSpaceIdx + 1)}`;
}

function HourlyReasonFooter({
  selected,
  hourLabelText,
  selectedReason,
  condition,
  conditionLabel,
  chartScroll,
}: Readonly<{
  selected: ChartHour;
  hourLabelText: string;
  selectedReason: string | null;
  condition: string;
  conditionLabel: string;
  chartScroll: {
    scrollX: SharedValue<number>;
    liveScrollX: number;
    viewportWidth: number;
    initialScrollX: number;
    maxIndex: number;
    conditions: readonly string[];
    bgColors: readonly string[];
    inkColors: readonly string[];
    chipLayoutWidths: readonly number[];
    chipLayoutHeights: readonly number[];
  };
}>) {
  const { styles } = useStyles();
  const { format: formatTemp, formatWind } = useTemperatureDisplay();

  const tempStr = formatTemp(selected.temperature);
  const detailText =
    selectedReason == null
      ? preventOrphans(`${formatWind(selected.windSpeed)} wind`)
      : preventOrphans(selectedReason);
  const leadIncludesTemp = !selectedReason?.includes(tempStr);
  const leadText = leadIncludesTemp
    ? `${hourLabelText.replaceAll(' ', '\u00A0')}\u00A0·\u00A0${tempStr}`
    : hourLabelText.replaceAll(' ', '\u00A0');

  return (
    <View style={styles.conditionSummary}>
      <View style={[styles.conditionSticker, { pointerEvents: 'none' }]}>
        <AnimatedConditionChip condition={asCondition(condition)} chartScroll={chartScroll} large>
          {conditionLabel}
        </AnimatedConditionChip>
      </View>
      <View style={styles.reasonWrap}>
        <View style={styles.hourReasonPanel}>
          <Animated.View key={selected.idx} entering={FadeIn.duration(140)}>
            {/* On a phone a long reason runs a few pixels past the line; web
                shrinks it to fit rather than cut off the number it ends on. */}
            <ThemedText
              style={styles.hourReason}
              numberOfLines={1}
              adjustsFontSizeToFit={Platform.OS === 'web'}
              minimumFontScale={HOUR_REASON_MIN_FONT_SCALE}
            >
              <ThemedText style={styles.hourReadoutLead}>{leadText}</ThemedText>
              {` · ${detailText}`}
            </ThemedText>
          </Animated.View>
        </View>
      </View>
    </View>
  );
}

type WindowBand = ReturnType<typeof chartWindowBand>;

function HourlyForecastBody({
  data,
  nowIdx,
  openingIdx,
  bestRideIdx,
  thresholds,
  windowBand,
  onSelectHour,
}: Readonly<{
  data: ChartHour[];
  nowIdx: number;
  /** The hour selected on mount (see `chartOpeningIndex`). */
  openingIdx: number;
  bestRideIdx: number | null;
  thresholds: Thresholds;
  windowBand: WindowBand;
  onSelectHour?: (hourlyIndex: number | null) => void;
}>) {
  const { styles } = useStyles();
  const c = useWheelyColors();
  const chart = useHourlyForecastChart(data, { nowIdx, openingIdx, onSelectHour }, thresholds);
  const maxIndex = Math.max(0, data.length - 1);

  // Shared by the sticker chip and the chart's selection marker so both blend
  // through the same per-hour condition colors.
  const bgColors = useMemo(
    () => data.map((hour) => c.condition[asCondition(hour.condition)].bg),
    [c, data],
  );

  const { conditionLabels, handleChipLayouts, chartScroll } = useHourlyChipScroll({
    data,
    c,
    bgColors,
    scrollX: chart.scrollX,
    liveScrollX: chart.liveScrollX,
    viewportWidth: chart.viewportWidth,
    initialScrollX: chart.initialScrollX,
    maxIndex,
  });

  return (
    <View style={styles.hourlyBody}>
      <View style={styles.shortcutRow}>
        <ThemedText style={[styles.muted, { ...Type.micro }]}>Swipe or tap to explore</ThemedText>
        <HourlyShortcutButtons
          nowIdx={nowIdx}
          bestRideIdx={bestRideIdx}
          selectedIdx={chart.selectedIdx}
          onSelectIndex={chart.scrollToIndex}
        />
      </View>
      <ConditionChipWidthProbe labels={conditionLabels} large onLayouts={handleChipLayouts} />
      <HourlyChartShell
        chart={chart}
        data={data}
        nowIdx={nowIdx}
        maxIndex={maxIndex}
        windowBand={windowBand}
      />
      <HourlyReasonFooter
        selected={chart.selected}
        hourLabelText={chart.hourLabelText}
        selectedReason={chart.selectedReason}
        condition={chart.selected.condition}
        conditionLabel={chart.conditionLabel}
        chartScroll={chartScroll}
      />
    </View>
  );
}

function nextTargetIndex(actionName: string, selectedIdx: number, maxIndex: number): number {
  if (actionName === 'increment') return Math.min(selectedIdx + 1, maxIndex);
  if (actionName === 'decrement') return Math.max(selectedIdx - 1, 0);
  return selectedIdx;
}

function useChartAccessibilityAction(
  selectedIdx: number,
  maxIndex: number,
  scrollToIndex: (idx: number) => void,
) {
  return useCallback(
    (event: { nativeEvent: { actionName: string } }) => {
      const targetIdx = nextTargetIndex(event.nativeEvent.actionName, selectedIdx, maxIndex);
      if (targetIdx !== selectedIdx) {
        scrollToIndex(targetIdx);
      }
    },
    [maxIndex, scrollToIndex, selectedIdx],
  );
}

interface WebKeyDownEvent {
  key: string;
  preventDefault: () => void;
}

function useChartWebKeyDown(
  selectedIdx: number,
  maxIndex: number,
  scrollToIndex: (idx: number) => void,
) {
  return useCallback(
    (event: WebKeyDownEvent) => {
      let targetIdx: number | null = null;
      switch (event.key) {
        case 'ArrowRight':
        case 'ArrowUp': {
          targetIdx = Math.min(selectedIdx + 1, maxIndex);
          break;
        }
        case 'ArrowLeft':
        case 'ArrowDown': {
          targetIdx = Math.max(selectedIdx - 1, 0);
          break;
        }
        case 'Home': {
          targetIdx = 0;
          break;
        }
        case 'End': {
          targetIdx = maxIndex;
          break;
        }
        default: {
          return;
        }
      }
      event.preventDefault();
      if (targetIdx !== selectedIdx) scrollToIndex(targetIdx);
    },
    [maxIndex, scrollToIndex, selectedIdx],
  );
}

function chartAccessibilityText(
  hourLabelText: string,
  conditionLabel: string,
  selectedReason: string | null,
): string {
  return selectedReason
    ? `${hourLabelText}, ${conditionLabel}, ${selectedReason}`
    : `${hourLabelText}, ${conditionLabel}`;
}

function HourlyChartTapOverlay({
  data,
  scrollToIndex,
  tapTargetStyle,
}: Readonly<{
  data: ChartHour[];
  scrollToIndex: (idx: number) => void;
  tapTargetStyle: object;
}>) {
  // Screen readers scrub the parent ScrollView via accessibilityRole="adjustable";
  // exposing 24+ narrow tap targets would force VoiceOver through every hour.
  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="box-none"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
    >
      {data.map((d) => (
        <HapticPressable
          key={`tap-hour-${d.idx}`}
          onPress={() => {
            scrollToIndex(d.idx);
          }}
          accessible={false}
          {...(Platform.OS === 'web' ? ({ tabIndex: -1 } as object) : null)}
          style={[
            tapTargetStyle,
            {
              left: chartX(d.idx) - CHART_X_STEP / 2,
            },
          ]}
        />
      ))}
    </View>
  );
}

function HourlyChartScroller({
  chart,
  data,
  nowIdx,
  maxIndex,
  windowBand,
  styles,
}: Readonly<{
  chart: ReturnType<typeof useHourlyForecastChart>;
  data: ChartHour[];
  nowIdx: number;
  maxIndex: number;
  windowBand: WindowBand;
  styles: ReturnType<typeof makeStyles>;
}>) {
  const {
    scrollRef,
    scrollX,
    liveScrollX,
    isScrollIdle,
    viewportWidth,
    contentPadding,
    snapOffsets,
    scrollHandler,
    onWebScroll,
    onContentSizeChange,
    onScrollBeginDrag,
    onScrollEndDrag,
    onMomentumScrollEnd,
    chartWidth,
    smoothPath,
    hourLabelText,
    conditionLabel,
    selectedReason,
    initialScrollX,
    selectedIdx,
    scrollToIndex,
  } = chart;
  const isWeb = Platform.OS === 'web';
  const snapToOffsets = isWeb || snapOffsets.length === 0 ? undefined : snapOffsets;
  const accessibilityText = chartAccessibilityText(hourLabelText, conditionLabel, selectedReason);

  const handleAccessibilityAction = useChartAccessibilityAction(
    selectedIdx,
    maxIndex,
    scrollToIndex,
  );
  const handleWebKeyDown = useChartWebKeyDown(selectedIdx, maxIndex, scrollToIndex);
  const webKeyboardProps = isWeb
    ? ({ tabIndex: 0, onKeyDown: handleWebKeyDown } as Record<string, unknown>)
    : undefined;

  return (
    <Animated.ScrollView
      ref={scrollRef}
      horizontal
      showsHorizontalScrollIndicator={false}
      decelerationRate="fast"
      snapToOffsets={snapToOffsets}
      scrollEventThrottle={16}
      onScroll={onWebScroll ?? scrollHandler}
      onContentSizeChange={onContentSizeChange}
      onScrollBeginDrag={onScrollBeginDrag}
      onScrollEndDrag={onScrollEndDrag}
      onMomentumScrollEnd={onMomentumScrollEnd}
      accessibilityRole="adjustable"
      accessibilityLabel="Hourly ride-condition chart"
      accessibilityValue={{ text: accessibilityText }}
      aria-valuetext={accessibilityText}
      accessibilityActions={[
        { name: 'increment', label: 'Next hour' },
        { name: 'decrement', label: 'Previous hour' },
      ]}
      onAccessibilityAction={handleAccessibilityAction}
      {...webKeyboardProps}
    >
      <View
        style={[
          styles.scrollContent,
          {
            width: chartWidth + 2 * contentPadding,
            height: CHART_HEIGHT,
          },
        ]}
      >
        <View style={{ width: contentPadding }} />
        <View style={[styles.hourChart, { width: chartWidth, height: CHART_HEIGHT }]}>
          {windowBand && (
            <View style={[styles.windowBand, { left: windowBand.left, width: windowBand.width }]}>
              <ThemedText style={styles.windowBandLabel} numberOfLines={1}>
                {chartWindowLabel(windowBand.width)}
              </ThemedText>
            </View>
          )}
          <HourlyChartGraphic
            data={data}
            nowIdx={nowIdx}
            width={chartWidth}
            height={CHART_HEIGHT}
            smoothPath={smoothPath}
            scrollX={scrollX}
            liveScrollX={liveScrollX}
            isScrollIdle={isScrollIdle}
            snapOffsets={snapOffsets}
            viewportWidth={viewportWidth}
            maxIndex={maxIndex}
            initialScrollX={initialScrollX}
          />
          <HourlyChartTapOverlay
            data={data}
            scrollToIndex={scrollToIndex}
            tapTargetStyle={styles.hourTapTarget}
          />
        </View>
        <View style={{ width: contentPadding }} />
      </View>
    </Animated.ScrollView>
  );
}

function HourlyChartShell({
  chart,
  data,
  nowIdx,
  maxIndex,
  windowBand,
}: Readonly<{
  chart: ReturnType<typeof useHourlyForecastChart>;
  data: ChartHour[];
  nowIdx: number;
  maxIndex: number;
  windowBand: WindowBand;
}>) {
  const { styles } = useStyles();
  const {
    scrollX,
    liveScrollX,
    isScrollIdle,
    viewportWidth,
    snapOffsets,
    onViewportLayout,
    splineSegments,
    selected,
    initialScrollX,
  } = chart;

  return (
    <View style={{ flexDirection: 'row' }}>
      <View style={{ width: 46 }} accessible={false} accessibilityElementsHidden>
        {(['good', 'marginal', 'bad'] as const).map((condition) => (
          <ThemedText
            key={condition}
            maxFontSizeMultiplier={1.2}
            style={[
              styles.muted,
              {
                position: 'absolute',
                top: chartY(condition) - Type.micro.lineHeight / 2,
                ...Type.micro,
              },
            ]}
          >
            {CONDITION_DISPLAY[condition]}
          </ThemedText>
        ))}
      </View>
      <View
        style={[styles.chartShell, { flex: 1 }]}
        onLayout={(event) => {
          onViewportLayout(event.nativeEvent.layout.width);
        }}
      >
        <HourlyChartGridlines width={viewportWidth} />
        <HourlyChartScroller
          chart={chart}
          data={data}
          nowIdx={nowIdx}
          maxIndex={maxIndex}
          windowBand={windowBand}
          styles={styles}
        />
        <HourlyChartEdgeFades />
        <SelectionMarker
          segments={splineSegments}
          scrollX={scrollX}
          liveScrollX={liveScrollX}
          isScrollIdle={isScrollIdle}
          snapOffsets={snapOffsets}
          viewportWidth={viewportWidth}
          maxIndex={maxIndex}
          initialScrollX={initialScrollX}
          selectedCondition={selected.condition}
        />
      </View>
    </View>
  );
}

export function HourlyForecast({
  chart,
  thresholds,
  selectionKey,
  onSelectHour,
}: Readonly<{
  chart: ReturnType<typeof buildHourlyChart>;
  thresholds: Thresholds;
  selectionKey: string;
  /** Called with an index in `hourly` when scrubbed away from opening, or `null` at opening. */
  onSelectHour?: (hourlyIndex: number | null) => void;
}>) {
  const { styles } = useStyles();
  const { data, nowIdx, openingIdx, bestRideIdx, windowBand } = chart;

  if (data.length === nowIdx) {
    return (
      <BrutalCard style={styles.emptyCard}>
        <ThemedText style={styles.alertTitle}>Hourly forecast unavailable.</ThemedText>
        <ThemedText style={styles.muted}>Try refreshing the forecast.</ThemedText>
      </BrutalCard>
    );
  }

  return (
    <View style={styles.hourlyWrap}>
      <BrutalCard style={styles.hourlyCard}>
        {/* Use the same reset key as the kit and specs so they recenter together. */}
        <HourlyForecastBody
          key={selectionKey}
          data={data}
          nowIdx={nowIdx}
          openingIdx={openingIdx}
          bestRideIdx={bestRideIdx}
          thresholds={thresholds}
          windowBand={windowBand}
          onSelectHour={onSelectHour}
        />
      </BrutalCard>
    </View>
  );
}

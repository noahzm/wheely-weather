import { useRef } from 'react';
import { Platform, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  type SharedValue,
} from 'react-native-reanimated';

import { LabelText, Radius, Spacing, Type } from '@/constants/theme';
import { useWheelyColors } from '@/hooks/use-theme';
import type { Condition } from '@/types/weather';
import {
  chartCenterXFromClampedScroll,
  chartCenterXFromScroll,
  chartInterpolateAtCenter,
  chartScrollBlendAtCenter,
  chartScrollOffsetOrInitial,
} from '@/utils/hourlyChart';

const AnimatedText = Animated.createAnimatedComponent(Text);

export type ChipLayoutSize = Readonly<{ width: number; height: number }>;

type ChartScrollProps = Readonly<{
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
}>;

function linkedChipAppearance(
  chartScroll: ChartScrollProps,
  fallbackBg: string,
  fallbackInk: string,
) {
  if (chartScroll.viewportWidth <= 0) {
    return { fill: fallbackBg, color: fallbackInk, width: undefined, height: undefined };
  }

  const centerX = chartCenterXFromClampedScroll(
    chartScroll.liveScrollX >= 0 ? chartScroll.liveScrollX : chartScroll.initialScrollX,
    chartScroll.viewportWidth,
    chartScroll.maxIndex,
  );
  const { i, t } = chartScrollBlendAtCenter(centerX, chartScroll.bgColors.length);
  const fromBg = chartScroll.bgColors[i] ?? fallbackBg;
  const toBg = chartScroll.bgColors[i + 1] ?? fromBg;
  const fromInk = chartScroll.inkColors[i] ?? fallbackInk;
  const toInk = chartScroll.inkColors[i + 1] ?? fromInk;
  const hasWidths = chartScroll.chipLayoutWidths.length > 0;

  return {
    fill: interpolateColor(t, [0, 1], [fromBg, toBg]),
    color: interpolateColor(t, [0, 1], [fromInk, toInk]),
    width: hasWidths ? chartInterpolateAtCenter(centerX, chartScroll.chipLayoutWidths) : undefined,
    height: hasWidths
      ? chartInterpolateAtCenter(centerX, chartScroll.chipLayoutHeights)
      : undefined,
  };
}

function scrollCenterX(chartScroll: ChartScrollProps): number {
  'worklet';
  const offsetX = chartScrollOffsetOrInitial(chartScroll.scrollX.value, chartScroll.initialScrollX);
  return chartCenterXFromScroll(offsetX, chartScroll.viewportWidth);
}

function useChartLinkedBadgeStyle(
  chartScroll: ChartScrollProps | undefined,
  fallbackBg: string,
  fallbackInk: string,
) {
  const reduceMotion = useReducedMotion();

  const containerStyle = useAnimatedStyle(() => {
    if (chartScroll == null || reduceMotion || chartScroll.viewportWidth <= 0) {
      return { backgroundColor: fallbackBg };
    }

    const centerX = scrollCenterX(chartScroll);
    const { i, t } = chartScrollBlendAtCenter(centerX, chartScroll.bgColors.length);
    const fromBg = chartScroll.bgColors[i] ?? fallbackBg;
    const toBg = chartScroll.bgColors[i + 1] ?? fromBg;
    const size =
      chartScroll.chipLayoutWidths.length > 0
        ? {
            width: chartInterpolateAtCenter(centerX, chartScroll.chipLayoutWidths),
            height: chartInterpolateAtCenter(centerX, chartScroll.chipLayoutHeights),
          }
        : {};
    return {
      ...size,
      backgroundColor: interpolateColor(t, [0, 1], [fromBg, toBg]),
    };
  }, [chartScroll, fallbackBg, reduceMotion]);

  const labelStyle = useAnimatedStyle(() => {
    if (chartScroll == null || reduceMotion || chartScroll.viewportWidth <= 0) {
      return { color: fallbackInk };
    }

    const centerX = scrollCenterX(chartScroll);
    const { i, t } = chartScrollBlendAtCenter(centerX, chartScroll.inkColors.length);
    const fromInk = chartScroll.inkColors[i] ?? fallbackInk;
    const toInk = chartScroll.inkColors[i + 1] ?? fromInk;
    return { color: interpolateColor(t, [0, 1], [fromInk, toInk]) };
  }, [chartScroll, fallbackInk, reduceMotion]);

  return { containerStyle, labelStyle };
}

/** Off-screen probe that measures stamp container size for each label. */
export function ConditionChipWidthProbe({
  labels,
  onLayouts,
}: Readonly<{
  labels: readonly string[];
  large?: boolean;
  onLayouts: (layouts: ChipLayoutSize[]) => void;
}>) {
  const pendingRef = useRef<Map<number, ChipLayoutSize>>(new Map());

  const handleLayout = (index: number, width: number, height: number) => {
    pendingRef.current.set(index, { width, height });
    if (pendingRef.current.size === labels.length) {
      onLayouts(labels.map((_, i) => pendingRef.current.get(i) ?? { width: 0, height: 0 }));
    }
  };

  if (labels.length === 0) return null;

  return (
    <View
      style={[
        styles.widthProbe,
        Platform.OS === 'web' && styles.widthProbeWeb,
        { pointerEvents: 'none' },
      ]}
      accessibilityElementsHidden
    >
      {labels.map((probeLabel, index) => (
        <View
          key={`${index}-${probeLabel}`}
          style={styles.stamp}
          onLayout={(event) => {
            const { width, height } = event.nativeEvent.layout;
            handleLayout(index, width, height);
          }}
        >
          <Text numberOfLines={1} ellipsizeMode="clip" style={styles.stampText}>
            {probeLabel}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** Flat ink-stamped condition badge that blends colors smoothly as the hourly chart scrubs. */
export function AnimatedConditionChip({
  condition,
  children,
  chartScroll,
  large = true,
  style,
}: Readonly<{
  condition: Condition;
  children: string;
  chartScroll?: ChartScrollProps;
  large?: boolean;
  style?: StyleProp<ViewStyle>;
}>) {
  const reduceMotion = useReducedMotion();
  const useWebLinked =
    Platform.OS === 'web' &&
    !reduceMotion &&
    chartScroll != null &&
    chartScroll.liveScrollX >= 0 &&
    chartScroll.viewportWidth > 0;

  if (useWebLinked) {
    return (
      <AnimatedConditionChipWeb
        condition={condition}
        chartScroll={chartScroll}
        large={large}
        style={style}
      >
        {children}
      </AnimatedConditionChipWeb>
    );
  }

  return (
    <AnimatedConditionChipNative
      condition={condition}
      chartScroll={chartScroll}
      large={large}
      style={style}
    >
      {children}
    </AnimatedConditionChipNative>
  );
}

function AnimatedConditionChipWeb({
  condition,
  children,
  chartScroll,
  style,
}: Readonly<{
  condition: Condition;
  children: string;
  chartScroll: ChartScrollProps;
  large?: boolean;
  style?: StyleProp<ViewStyle>;
}>) {
  const c = useWheelyColors();
  const backgroundColor = c.condition[condition].bg;
  const color = c.condition[condition].ink;
  const appearance = linkedChipAppearance(chartScroll, backgroundColor, color);
  const hasScrollSize = appearance.width != null && appearance.height != null;

  return (
    <View
      style={[
        styles.stamp,
        { backgroundColor: appearance.fill, borderColor: c.border },
        hasScrollSize ? { width: appearance.width, height: appearance.height } : null,
        style,
      ]}
    >
      <Text
        numberOfLines={1}
        ellipsizeMode="clip"
        style={[styles.stampText, { color: appearance.color }]}
        accessibilityLabel={children}
      >
        {children}
      </Text>
    </View>
  );
}

function AnimatedConditionChipNative({
  condition,
  children,
  chartScroll,
  style,
}: Readonly<{
  condition: Condition;
  children: string;
  chartScroll?: ChartScrollProps;
  large?: boolean;
  style?: StyleProp<ViewStyle>;
}>) {
  const c = useWheelyColors();
  const backgroundColor = c.condition[condition].bg;
  const color = c.condition[condition].ink;
  const { containerStyle, labelStyle } = useChartLinkedBadgeStyle(
    chartScroll,
    backgroundColor,
    color,
  );

  return (
    <Animated.View style={[styles.stamp, { borderColor: c.border }, containerStyle, style]}>
      <AnimatedText
        numberOfLines={1}
        ellipsizeMode="clip"
        style={[styles.stampText, labelStyle]}
        accessibilityLabel={children}
      >
        {children}
      </AnimatedText>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  stamp: {
    alignSelf: 'flex-start',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.small,
    borderWidth: 1.5,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
    overflow: 'hidden',
  },
  stampText: {
    ...LabelText,
    ...Type.micro,
    // The measured chip can be a fraction of a pixel narrower than its label, and
    // an ellipsis then eats two letters ("GO…"). react-native-web ignores ellipsizeMode.
    ...(Platform.OS === 'web' ? ({ textOverflow: 'clip' } as object) : null),
  },
  widthProbe: {
    position: 'absolute',
    opacity: 0,
    left: -9999,
    top: 0,
  },
  widthProbeWeb: {
    height: 0,
    overflow: 'hidden',
  },
});

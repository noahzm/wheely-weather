import { Platform } from 'react-native';
import Animated, { useAnimatedProps, type SharedValue } from 'react-native-reanimated';
import { Text as SvgText } from 'react-native-svg';

import { LabelText, Type } from '@/constants/theme';
import {
  CHART_HOUR_LABEL_Y,
  chartCenterXFromClampedScroll,
  chartLabelOpacity,
  chartScrollOffsetOrInitial,
  chartX,
} from '@/utils/hourlyChart';

const AnimatedSvgText = Animated.createAnimatedComponent(SvgText);

/**
 * One hour under the chart, hidden whenever the card's edge would cut it off.
 * Like the dots, web gets its position from JS scroll state and native reads
 * the shared scroll position on the UI thread.
 */
export function HourlyChartLabel({
  idx,
  text,
  fill,
  centerX,
  scrollX,
  viewportWidth,
  initialScrollX,
  maxIndex,
}: Readonly<{
  idx: number;
  text: string;
  fill: string;
  /** Web only: the chart X at the viewport's center, null until the first scroll event. */
  centerX: number | null;
  scrollX: SharedValue<number>;
  viewportWidth: number;
  initialScrollX: number;
  maxIndex: number;
}>) {
  const animatedProps = useAnimatedProps(() => {
    const offsetX = chartScrollOffsetOrInitial(scrollX.value, initialScrollX);
    const center = chartCenterXFromClampedScroll(offsetX, viewportWidth, maxIndex);
    return { opacity: chartLabelOpacity(idx, center, viewportWidth) };
  });

  const props = {
    x: chartX(idx),
    y: CHART_HOUR_LABEL_Y,
    fontFamily: LabelText.fontFamily,
    fontSize: Type.micro.fontSize,
    fontWeight: LabelText.fontWeight,
    letterSpacing: LabelText.letterSpacing,
    textAnchor: 'middle' as const,
    fill,
  };
  const label = text.toLocaleUpperCase();

  if (Platform.OS === 'web') {
    const center =
      centerX ?? chartCenterXFromClampedScroll(initialScrollX, viewportWidth, maxIndex);
    return (
      <SvgText {...props} opacity={chartLabelOpacity(idx, center, viewportWidth)}>
        {label}
      </SvgText>
    );
  }
  return (
    <AnimatedSvgText {...props} animatedProps={animatedProps}>
      {label}
    </AnimatedSvgText>
  );
}

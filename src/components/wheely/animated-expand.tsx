import { useEffect, useRef, type ReactNode } from 'react';
import { Platform, View, type StyleProp, type ViewInstance, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

const EXPAND_DURATION = 280;
const EXPAND_EASING = Easing.out(Easing.cubic);

export function useExpandAnimation(open: boolean) {
  const reduceMotion = useReducedMotion();
  const openProgress = useSharedValue(open ? 1 : 0);
  const isFirstRender = useRef(true);

  useEffect(() => {
    const target = open ? 1 : 0;
    if (isFirstRender.current) {
      isFirstRender.current = false;
      openProgress.value = target;
      return;
    }

    openProgress.value = reduceMotion
      ? target
      : withTiming(target, { duration: EXPAND_DURATION, easing: EXPAND_EASING });
  }, [open, openProgress, reduceMotion]);

  return openProgress;
}

function setWebInert(node: unknown, inert: boolean) {
  if (Platform.OS !== 'web' || !node || typeof node !== 'object') return;
  if ('inert' in node) {
    (node as { inert: boolean }).inert = inert;
  }
}

export function AnimatedExpand({
  open,
  openProgress,
  style,
  children,
}: Readonly<{
  open: boolean;
  openProgress: SharedValue<number>;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}>) {
  const contentHeight = useSharedValue(0);
  const measureRef = useRef<ViewInstance>(null);
  const visibleRef = useRef<Animated.View>(null);
  const hasContent = children != null && children !== false;

  useEffect(() => {
    setWebInert(measureRef.current, true);
  }, [hasContent]);

  useEffect(() => {
    setWebInert(visibleRef.current, !open);
  }, [open, hasContent]);

  const animatedStyle = useAnimatedStyle(() => {
    const measured = contentHeight.value;
    const progress = openProgress.value;
    if (progress <= 0) return { height: 0, opacity: 0 };
    if (measured <= 0) return { height: 0, opacity: 0 };
    return {
      height: measured * progress,
      opacity: progress,
    };
  }, [contentHeight, openProgress]);

  const innerAnimatedStyle = useAnimatedStyle(() => {
    const progress = openProgress.value;
    return {
      transform: [{ translateY: (1 - progress) * -6 }],
    };
  }, [openProgress]);

  const onMeasureLayout = (height: number) => {
    if (!hasContent) {
      contentHeight.value = 0;
    } else if (height > 0) {
      contentHeight.value = height;
    }
  };

  return (
    <View style={styles.expandRoot}>
      {hasContent ? (
        <View
          ref={measureRef}
          accessible={false}
          accessibilityElementsHidden
          aria-hidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.hiddenMeasure, { pointerEvents: 'none' }]}
          onLayout={(event) => {
            onMeasureLayout(event.nativeEvent.layout.height);
          }}
        >
          <View style={style}>{children}</View>
        </View>
      ) : null}
      <Animated.View
        ref={visibleRef}
        accessibilityElementsHidden={!open}
        aria-hidden={!open}
        importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
        style={[animatedStyle, styles.expandClip]}
      >
        {hasContent ? (
          <Animated.View style={[style, innerAnimatedStyle]}>{children}</Animated.View>
        ) : null}
      </Animated.View>
    </View>
  );
}

const styles = {
  expandRoot: {
    position: 'relative' as const,
  },
  hiddenMeasure: {
    position: 'absolute' as const,
    opacity: 0,
    left: 0,
    right: 0,
    zIndex: -1,
  },
  expandClip: {
    overflow: 'hidden' as const,
  },
};

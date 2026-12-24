// Native hourly chart scrolling: the ScrollView snaps to hours itself
// (`snapToOffsets`), and a UI-thread worklet tracks the hour under the needle.
// Web drives scrolling from JS instead (use-hourly-scroll-picker.web.ts).
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  scrollTo,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type AnimatedRef,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import {
  CHART_SCROLL_UNSET,
  chartGlideDuration,
  chartIndexFromScrollOffset,
  chartScrollOffsetForIndex,
} from '@/utils/hourlyChart';
import { selectionFeedback } from '@/utils/haptics';
import {
  useChartViewport,
  useScrollSelection,
  type HourlyScrollPicker,
} from './hourly-scroll-selection';

/**
 * Centers the opening hour once on mount. iOS can apply the first scrollTo
 * against a stale content size and land short, so the initial offset is
 * re-asserted on content-size changes until the user scrolls themselves.
 */
function useInitialChartScroll(params: {
  openingIdx: number;
  count: number;
  maxIndex: number;
  viewportWidth: number;
  scrollRef: AnimatedRef<Animated.ScrollView>;
  scrollX: SharedValue<number>;
  lastNotifiedIdx: SharedValue<number>;
  syncSelectionFromScroll: (offsetX: number, haptic: boolean) => void;
  selectionHapticEnabledRef: RefObject<boolean>;
}) {
  const {
    openingIdx,
    count,
    maxIndex,
    viewportWidth,
    scrollRef,
    scrollX,
    lastNotifiedIdx,
    syncSelectionFromScroll,
    selectionHapticEnabledRef,
  } = params;
  const hasInitialScroll = useRef(false);

  const applyInitialScroll = useCallback(() => {
    if (viewportWidth <= 0 || count === 0) return;
    const x = chartScrollOffsetForIndex(openingIdx, viewportWidth, maxIndex);
    scrollRef.current?.scrollTo({ x, animated: false });
    scrollX.set(x);
    lastNotifiedIdx.set(openingIdx);
    syncSelectionFromScroll(x, false);
  }, [
    viewportWidth,
    openingIdx,
    maxIndex,
    count,
    syncSelectionFromScroll,
    scrollRef,
    scrollX,
    lastNotifiedIdx,
  ]);

  useEffect(() => {
    if (viewportWidth <= 0 || count === 0 || hasInitialScroll.current) return;
    hasInitialScroll.current = true;
    applyInitialScroll();
  }, [viewportWidth, count, applyInitialScroll]);

  return useCallback(() => {
    if (!hasInitialScroll.current || selectionHapticEnabledRef.current) return;
    applyInitialScroll();
  }, [applyInitialScroll, selectionHapticEnabledRef]);
}

/**
 * Glides the chart to a tapped hour. The ScrollView's own animated scroll takes
 * the same third of a second however far it goes, which read as a jump between
 * Now and a ride tomorrow, so the UI thread drives the offset instead.
 */
function useGlide(params: {
  scrollRef: AnimatedRef<Animated.ScrollView>;
  scrollX: SharedValue<number>;
  syncSelectionFromScroll: (offsetX: number, haptic: boolean) => void;
  beginGlide: (targetIdx: number) => void;
  endGlide: () => void;
}) {
  const { scrollRef, scrollX, syncSelectionFromScroll, beginGlide, endGlide } = params;
  const reduceMotion = useReducedMotion();
  const glideX = useSharedValue(0);
  const gliding = useSharedValue(false);

  useAnimatedReaction(
    () => (gliding.get() ? glideX.get() : null),
    (x) => {
      if (x != null) scrollTo(scrollRef, x, 0, false);
    },
  );

  const settle = useCallback(
    (x: number) => {
      syncSelectionFromScroll(x, false);
      endGlide();
    },
    [endGlide, syncSelectionFromScroll],
  );

  const glideTo = useCallback(
    (targetIdx: number, x: number) => {
      if (reduceMotion) {
        scrollRef.current?.scrollTo({ x, animated: false });
        settle(x);
        return;
      }
      beginGlide(targetIdx);
      const from = scrollX.get();
      glideX.set(from);
      gliding.set(true);
      glideX.set(
        withTiming(
          x,
          { duration: chartGlideDuration(from, x), easing: Easing.inOut(Easing.cubic) },
          (finished) => {
            // Cancelled by a drag or by the next tap, which take over from here.
            if (!finished) return;
            gliding.set(false);
            scrollTo(scrollRef, x, 0, false);
            scheduleOnRN(settle, x);
          },
        ),
      );
    },
    [beginGlide, glideX, gliding, reduceMotion, scrollRef, scrollX, settle],
  );

  const cancelGlide = useCallback(() => {
    gliding.set(false);
    cancelAnimation(glideX);
    endGlide();
  }, [endGlide, glideX, gliding]);

  return { glideTo, cancelGlide };
}

/** Drag and momentum callbacks: they re-sync the selection as a safety net. */
function useDragHandlers(
  syncSelectionFromScroll: (offsetX: number, haptic: boolean) => void,
  selectionHapticEnabledRef: RefObject<boolean>,
  cancelGlide: () => void,
) {
  const [isScrolling, setIsScrolling] = useState(false);

  const onScrollBeginDrag = useCallback(() => {
    selectionHapticEnabledRef.current = true;
    cancelGlide();
    setIsScrolling(true);
  }, [cancelGlide, selectionHapticEnabledRef]);

  const onScrollEndDrag = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      syncSelectionFromScroll(event.nativeEvent.contentOffset.x, false);
      const velocityX = event.nativeEvent.velocity?.x ?? 0;
      if (Math.abs(velocityX) < 0.01) setIsScrolling(false);
    },
    [syncSelectionFromScroll],
  );

  const onMomentumScrollEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      syncSelectionFromScroll(event.nativeEvent.contentOffset.x, false);
      setIsScrolling(false);
    },
    [syncSelectionFromScroll],
  );

  return { isScrolling, onScrollBeginDrag, onScrollEndDrag, onMomentumScrollEnd };
}

export function useHourlyScrollPicker(
  openingIdx: number,
  count: number,
  onSelectedChange?: (nextIdx: number, prevIdx: number) => void,
  onGlideChange?: (targetIdx: number | null) => void,
): HourlyScrollPicker {
  const { viewportWidth, onViewportLayout, maxIndex, contentPadding, snapOffsets } =
    useChartViewport(count);
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const scrollX = useSharedValue(CHART_SCROLL_UNSET);
  // Last index dispatched to React from the scroll worklet, so the UI→JS hop
  // happens once per hour-crossing instead of on every scroll frame.
  const lastNotifiedIdx = useSharedValue(-1);

  const {
    selectedIdx,
    glideTargetIdx,
    syncSelectionFromScroll,
    selectionHapticEnabledRef,
    beginGlide,
    endGlide,
  } = useScrollSelection(openingIdx, maxIndex, viewportWidth, onSelectedChange, onGlideChange);

  const onContentSizeChange = useInitialChartScroll({
    openingIdx,
    count,
    maxIndex,
    viewportWidth,
    scrollRef,
    scrollX,
    lastNotifiedIdx,
    syncSelectionFromScroll,
    selectionHapticEnabledRef,
  });

  const { glideTo, cancelGlide } = useGlide({
    scrollRef,
    scrollX,
    syncSelectionFromScroll,
    beginGlide,
    endGlide,
  });
  const dragHandlers = useDragHandlers(
    syncSelectionFromScroll,
    selectionHapticEnabledRef,
    cancelGlide,
  );

  const scrollToIndex = useCallback(
    (targetIdx: number) => {
      if (viewportWidth <= 0) return;
      const clamped = Math.min(Math.max(0, targetIdx), maxIndex);
      selectionFeedback();
      glideTo(clamped, chartScrollOffsetForIndex(clamped, viewportWidth, maxIndex));
    },
    [glideTo, maxIndex, viewportWidth],
  );

  const scrollHandler = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollX.set(event.contentOffset.x);
      if (viewportWidth <= 0) return;
      // Only hop to the JS thread when the hour under the needle changes; the
      // end-drag/momentum handlers re-sync unconditionally as a safety net.
      const idx = chartIndexFromScrollOffset(event.contentOffset.x, viewportWidth, maxIndex);
      if (idx === lastNotifiedIdx.get()) return;
      lastNotifiedIdx.set(idx);
      scheduleOnRN(syncSelectionFromScroll, event.contentOffset.x, true);
    },
  });

  return {
    scrollRef,
    scrollX,
    liveScrollX: -1,
    isScrollIdle: true,
    selectedIdx,
    glideTargetIdx,
    viewportWidth,
    contentPadding,
    snapOffsets,
    scrollHandler,
    onWebScroll: undefined,
    onViewportLayout,
    onContentSizeChange,
    scrollToIndex,
    ...dragHandlers,
  };
}

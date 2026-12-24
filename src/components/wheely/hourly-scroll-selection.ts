// Pieces of the hourly chart's scroll picker shared by the native
// (use-hourly-scroll-picker.ts) and web (use-hourly-scroll-picker.web.ts) hooks.
import { useCallback, useRef, useState, type RefObject } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import type Animated from 'react-native-reanimated';
import type { AnimatedRef, SharedValue, useAnimatedScrollHandler } from 'react-native-reanimated';

import {
  chartContentPadding,
  chartIndexFromScrollOffset,
  chartSnapOffsets,
} from '@/utils/hourlyChart';
import { selectionFeedback } from '@/utils/haptics';

type ScrollEventHandler = (event: NativeSyntheticEvent<NativeScrollEvent>) => void;

/** What both platform hooks return; each leaves the other platform's handlers undefined. */
export interface HourlyScrollPicker {
  scrollRef: RefObject<Animated.ScrollView | null> | AnimatedRef<Animated.ScrollView>;
  scrollX: SharedValue<number>;
  /** Web's JS-side scroll offset; -1 on native, which animates from `scrollX`. */
  liveScrollX: number;
  /** Web: false while scrolling or gliding. Always true on native. */
  isScrollIdle: boolean;
  selectedIdx: number;
  /** The hour a tap is gliding to; null when the chart isn't gliding. */
  glideTargetIdx: number | null;
  viewportWidth: number;
  contentPadding: number;
  snapOffsets: number[];
  /** Native: the UI-thread scroll worklet. */
  scrollHandler: ReturnType<typeof useAnimatedScrollHandler> | undefined;
  /** Web: the JS scroll listener that drives selection and the magnet snap. */
  onWebScroll: ScrollEventHandler | undefined;
  onViewportLayout: (width: number) => void;
  onContentSizeChange: (() => void) | undefined;
  scrollToIndex: (targetIdx: number) => void;
  onScrollBeginDrag: () => void;
  onScrollEndDrag: ScrollEventHandler;
  onMomentumScrollEnd: ScrollEventHandler;
  isScrolling: boolean;
}

/** Viewport width (set from layout), and the padding and snap points it implies. */
export function useChartViewport(count: number) {
  const [viewportWidth, setViewportWidth] = useState(0);
  const onViewportLayout = useCallback((width: number) => {
    if (width > 0) {
      setViewportWidth((prev) => (prev === width ? prev : width));
    }
  }, []);
  return {
    viewportWidth,
    onViewportLayout,
    maxIndex: Math.max(0, count - 1),
    contentPadding: viewportWidth > 0 ? chartContentPadding(viewportWidth) : 0,
    snapOffsets: chartSnapOffsets(count, viewportWidth),
  };
}

/**
 * The hour under the needle. Selection haptics stay off until the rider first
 * drags, so the initial centering and relayouts don't buzz.
 *
 * A glide to a tapped hour passes over every hour between. The chart's own
 * readout follows along, but `onSelectedChange` waits for `endGlide`, so the kit,
 * weather details change once instead of flickering through them all. The
 * scene takes a while to change, so `onGlideChange` names the hour up front.
 */
export function useScrollSelection(
  openingIdx: number,
  maxIndex: number,
  viewportWidth: number,
  onSelectedChange?: (nextIdx: number, prevIdx: number) => void,
  onGlideChange?: (targetIdx: number | null) => void,
) {
  const [selectedIdx, setSelectedIdx] = useState(openingIdx);
  const selectedIdxRef = useRef(openingIdx);
  const selectionHapticEnabledRef = useRef(false);
  const reportedIdxRef = useRef(openingIdx);
  const glidingRef = useRef(false);
  const [glideTargetIdx, setGlideTargetIdx] = useState<number | null>(null);

  const reportSelection = useCallback(() => {
    const idx = selectedIdxRef.current;
    const prevIdx = reportedIdxRef.current;
    if (glidingRef.current || idx === prevIdx) return;
    reportedIdxRef.current = idx;
    onSelectedChange?.(idx, prevIdx);
  }, [onSelectedChange]);

  const beginGlide = useCallback(
    (targetIdx: number) => {
      glidingRef.current = true;
      setGlideTargetIdx(targetIdx);
      onGlideChange?.(targetIdx);
    },
    [onGlideChange],
  );

  /** Ends a glide, finished or interrupted, and reports the hour it stopped on. */
  const endGlide = useCallback(() => {
    if (glidingRef.current) onGlideChange?.(null);
    glidingRef.current = false;
    setGlideTargetIdx(null);
    reportSelection();
  }, [onGlideChange, reportSelection]);

  const applySelection = useCallback(
    (idx: number, haptic: boolean) => {
      const clamped = Math.min(Math.max(0, idx), maxIndex);
      if (clamped === selectedIdxRef.current) return;
      selectedIdxRef.current = clamped;
      setSelectedIdx(clamped);
      reportSelection();
      if (haptic && !glidingRef.current) selectionFeedback();
    },
    [maxIndex, reportSelection],
  );

  const syncSelectionFromScroll = useCallback(
    (offsetX: number, haptic: boolean) => {
      if (viewportWidth <= 0) return;
      applySelection(
        chartIndexFromScrollOffset(offsetX, viewportWidth, maxIndex),
        haptic && selectionHapticEnabledRef.current,
      );
    },
    [applySelection, maxIndex, viewportWidth],
  );

  return {
    selectedIdx,
    glideTargetIdx,
    syncSelectionFromScroll,
    selectionHapticEnabledRef,
    beginGlide,
    endGlide,
  };
}

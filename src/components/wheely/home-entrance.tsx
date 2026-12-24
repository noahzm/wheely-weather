// Home's entrance, played over the scene's own (the hills rolling up, the sun
// rising, the clouds drifting in): the verdict card slaps on like a sticker,
// then a thump and its stars (RideVerdict), then the sections rise up out of the hills
// one by one. On iOS it starts from the launch screen's bare sky
// (scripts/render-launch-sky.mjs), so the app opening reads as the scene
// coming to life.
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { Platform } from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

const isWeb = Platform.OS === 'web';

// Web tab switches remount Home, so the entrance plays only on the first home
// mount per session there; native tabs keep the screen mounted.
let hasPlayedWebEntrance = false;

/** The longest the content waits for the scene, which itself starts by then if it can. */
const LONGEST_HOLD_MS = 1200;
const VERDICT_DELAY_MS = 260;
const VERDICT_DURATION_MS = 560;
/** How far into its slap the card meets the page: its smallest, before it settles. */
const VERDICT_IMPACT = 0.6;
/** When the first section after the verdict (the alerts, else Hour by hour) starts to rise. */
const SECTIONS_START_MS = 520;
const STAGGER_STEP_MS = 100;
const STAGGER_DURATION_MS = 480;
const STAGGER_RISE = 28;

/**
 * Whether Home's content makes its entrance: on its first mount, which on web
 * is once per session, and never under Reduce Motion.
 */
export function useHomeEntrance(): boolean {
  const reduceMotion = useReducedMotion();
  const [skipEntrance] = useState(() => isWeb && hasPlayedWebEntrance);
  useEffect(() => {
    hasPlayedWebEntrance = true;
  }, []);
  return !reduceMotion && !skipEntrance;
}

interface EntranceStart {
  started: boolean;
  /** Missing outside Home, where nothing waits. */
  start?: () => void;
}
const StartContext = createContext<EntranceStart>({ started: true });

/** Tells the rest of Home that the scene is on its way in. */
export const useStartEntrance = () => use(StartContext).start;

/**
 * Holds the verdict card and the sections until the scene starts to arrive, so a
 * launch that's slow to load the art never slaps the card onto an empty sky.
 */
export function HomeEntrance({
  waits,
  children,
}: Readonly<{ /** There is a scene to wait for. */ waits: boolean; children: ReactNode }>) {
  const [begun, setBegun] = useState(false);
  const start = useCallback(() => {
    setBegun(true);
  }, []);
  // The content can't depend on the scene turning up.
  useEffect(() => {
    if (begun || !waits) return;
    const timer = setTimeout(start, LONGEST_HOLD_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [begun, waits, start]);
  const started = begun || !waits;
  const value = useMemo(() => ({ started, start }), [started, start]);
  return <StartContext value={value}>{children}</StartContext>;
}

const LandedContext = createContext(true);

/** Whether the verdict card has hit the page: from the start when there's no entrance. */
export const useVerdictLanded = (): boolean => use(LandedContext);

/** The verdict card's `slap` or a section's `rise`; order 0 (a status line) rises at once. */
function staggerDelay(order: number, variant: 'slap' | 'rise'): number {
  if (variant === 'slap') return VERDICT_DELAY_MS;
  return order === 0 ? 0 : SECTIONS_START_MS + Math.max(0, order - 2) * STAGGER_STEP_MS;
}

/**
 * Staggered entrance for each home section.
 *
 * Driven by a shared value rather than reanimated's `entering` prop: layout
 * entering animations are fire-and-forget, so an interruption (a snapshot
 * re-render as the cache hydrates and the live fetch lands, or a tab
 * transition) strands the view at a partial opacity. That washes out the whole
 * card subtree uniformly — border, text, icons, and chart colors alike — and it
 * hits later sections hardest because their delay is longest. A value that is
 * always driven toward 1 settles no matter how often the tree re-renders.
 */
export function Stagger({
  order,
  variant = 'rise',
  children,
}: Readonly<{ order: number; variant?: 'slap' | 'rise'; children: ReactNode }>) {
  const animate = useHomeEntrance();
  const progress = useSharedValue(animate ? 0 : 1);
  const slap = variant === 'slap';
  const { started } = use(StartContext);
  const go = started || order === 0;

  useEffect(() => {
    if (!animate) {
      progress.value = 1;
      return;
    }
    if (!go) return;
    progress.value = withDelay(
      staggerDelay(order, slap ? 'slap' : 'rise'),
      withTiming(1, {
        duration: slap ? VERDICT_DURATION_MS : STAGGER_DURATION_MS,
        easing: Easing.out(Easing.cubic),
      }),
    );
  }, [animate, go, order, progress, slap]);

  // Read off the slap itself: a timer runs ahead of it when a busy launch holds it up.
  const [landed, setLanded] = useState(!animate);
  useAnimatedReaction(
    () => slap && progress.value >= VERDICT_IMPACT,
    (hit, wasHit) => {
      if (hit && !wasHit) scheduleOnRN(setLanded, true);
    },
  );

  const style = useAnimatedStyle(() => {
    const p = progress.value;
    // Clear the identity transform once settled: an active CSS `transform`
    // creates a WebKit backdrop root that blocks `backdrop-filter` blur on
    // Liquid Glass cards inside `Stagger`.
    if (p >= 1) {
      return { opacity: 1, transform: [] };
    }
    if (slap) {
      // Lands a touch big and tilted, overshoots, then settles flat.
      return {
        opacity: interpolate(p, [0, 0.3], [0, 1], Extrapolation.CLAMP),
        transform: [
          { scale: interpolate(p, [0, VERDICT_IMPACT, 1], [1.16, 0.97, 1]) },
          { rotate: `${interpolate(p, [0, VERDICT_IMPACT, 1], [-4, 0.8, 0])}deg` },
        ],
      };
    }
    return { opacity: p, transform: [{ translateY: (1 - p) * STAGGER_RISE }] };
  });

  if (!animate) {
    return <>{children}</>;
  }

  const content = <Animated.View style={style}>{children}</Animated.View>;
  return slap ? <LandedContext value={landed}>{content}</LandedContext> : content;
}

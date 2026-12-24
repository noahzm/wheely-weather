// The home scene's half of the entrance in home-entrance.tsx. The sky starts bare,
// as on the iOS launch screen; then the hills roll up, the sun rises or the clouds
// drift in, and the cat rides in, or comes up with the ground when it's parked.
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { useStartEntrance } from './home-entrance';

const ENTRANCE_MS = 1150;
/** Past this, the scenery comes in with whatever art has loaded. */
const LONGEST_WAIT_MS = 800;
const EASE = Easing.out(Easing.cubic);

/** Where each part starts from, and when it moves, as a share of the entrance. */
const PARTS = {
  // The far hills lead and the near ones follow; the low clouds rise behind them.
  clouds: { x: 0, y: 150, start: 0.1, end: 0.75 },
  ridge: { x: 0, y: 200, start: 0, end: 0.6 },
  field: { x: 0, y: 200, start: 0.08, end: 0.68 },
  track: { x: 0, y: 200, start: 0.14, end: 0.74 },
  upperSky: { x: 260, y: 0, start: 0.15, end: 1 },
  sun: { x: 0, y: 220, start: 0.2, end: 0.95 },
  cloud: { x: -170, y: 0, start: 0.15, end: 0.95 },
  rider: { x: -380, y: 0, start: 0.3, end: 1 },
  parked: { x: 0, y: 210, start: 0.08, end: 0.68 },
} as const;
export type ScenePart = keyof typeof PARTS;

/**
 * The scene's entrance, for one that is `entering` when it mounts: 0 until
 * `begin`, then 1 by the end. A shared value always driven to 1 can't be left
 * stranded halfway by a re-render, unlike an `entering` animation.
 */
export function useSceneEntrance(entering: boolean) {
  const [arriving, setArriving] = useState(entering);
  const progress = useSharedValue(entering ? 0 : 1);
  const [begun, setBegun] = useState(false);
  const begin = useCallback(() => {
    setBegun(true);
  }, []);
  // The verdict card and the sections follow the scene's lead.
  const startEntrance = useStartEntrance();
  useEffect(() => {
    if (begun || !entering) startEntrance?.();
  }, [begun, entering, startEntrance]);
  useEffect(() => {
    if (!arriving) return;
    if (!begun) {
      const timer = setTimeout(begin, LONGEST_WAIT_MS);
      return () => {
        clearTimeout(timer);
      };
    }
    progress.set(
      withTiming(1, { duration: ENTRANCE_MS, easing: Easing.linear }, () => {
        scheduleOnRN(setArriving, false);
      }),
    );
  }, [arriving, begun, begin, progress]);
  return { arriving, begin, progress };
}

/** One part of the scene on its way in. */
export function Arriving({
  part,
  progress,
  style,
  children,
}: Readonly<{
  part: ScenePart;
  progress: SharedValue<number>;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}>) {
  const { x, y, start, end } = PARTS[part];
  const animated = useAnimatedStyle(() => {
    const p = progress.get();
    // Until it starts, the art waits in place unseen: that's where iOS decodes it early.
    if (p === 0) return { opacity: 0, transform: [{ translateX: 0 }, { translateY: 0 }] };
    const left = 1 - EASE(interpolate(p, [start, end], [0, 1], 'clamp'));
    return { opacity: 1, transform: [{ translateX: x * left }, { translateY: y * left }] };
  });
  return <Animated.View style={[style, animated]}>{children}</Animated.View>;
}

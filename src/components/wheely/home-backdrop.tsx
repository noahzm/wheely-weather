import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  Image,
  Platform,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';

import grainTexture from '@/assets/images/scene-grain.png';
import { SceneColors } from '@/constants/theme';
import { useWheelyColors } from '@/hooks/use-theme';
import {
  keepScenes,
  sceneKey,
  settleScene,
  showScene,
  targetScene,
  type HomeScene,
  type SceneKind,
  type SceneLayer,
} from '@/utils/homeScene';
import type { Holiday } from '@/utils/holidays';

import { useHomeEntrance } from './home-entrance';
import { RisoSceneArt } from './riso-scene-art';

/**
 * How far the backdrop reaches above the scroll content: behind the iOS large
 * title and status bar, with matching Riso sky to spare during pull-to-refresh.
 */
const ABOVE = 900;
/** How far the Riso sky band tucks behind the top of the opaque verdict card. */
const CARD_OVERLAP = 28;
/** Fallback verdict-card offset before `onLayout` measures `groundTop`. */
const DEFAULT_GROUND_TOP = 196;

const SCENE_FADE_MS = 320;
const WIPE_MS = 560;
/** The ink line down the edge of a scene wiping in, like the side of a comic panel. */
const WIPE_EDGE = 3;
/** Lets the page finish arriving before the next scenes load behind it. */
const UPCOMING_DELAY_MS = 1500;
const SCENE_GRAIN_OPACITY = 0.24;
// The painted field extends 40 points below the tires. Leave a strip of
// grass visible above the card, then fade into the paper behind it.
const GROUND_GAP = 10;
const FADE_HEIGHT = GROUND_GAP + CARD_OVERLAP;

const SKY_COLORS: Readonly<Record<SceneKind, string>> = {
  clear: SceneColors.sky,
  partly: SceneColors.partlySky,
  overcast: SceneColors.rainSky,
  fog: SceneColors.snowSky,
  drizzle: SceneColors.rainSky,
  rain: SceneColors.rainSky,
  storm: SceneColors.stormSky,
  heat: SceneColors.heatSky,
  snow: SceneColors.snowSky,
  sleet: SceneColors.snowSky,
  'night-clear': SceneColors.nightSky,
  'night-partly': SceneColors.nightPartlySky,
  'night-overcast': SceneColors.nightRainSky,
  'night-fog': SceneColors.nightSnowSky,
  'night-drizzle': SceneColors.nightRainSky,
  'night-rain': SceneColors.nightRainSky,
  'night-storm': SceneColors.nightStormSky,
  'night-heat': SceneColors.nightHeatSky,
  'night-snow': SceneColors.nightSnowSky,
  'night-sleet': SceneColors.nightSnowSky,
};

/**
 * Which scenes are mounted, and which one shows. iOS decodes a scene's sheets
 * on the main thread the first time they reach the screen, which froze the app
 * for up to a second mid-switch. So the scenes the chart's buttons lead to load
 * ahead, hidden, and scenes already seen stay mounted. A new scene only takes
 * over once its art has loaded, so its sky never shows behind the old one's hills.
 */
function useSceneStack(current: HomeScene, upcoming: readonly HomeScene[], reduceMotion: boolean) {
  const currentKey = sceneKey(current);
  const [kept, setKept] = useState<HomeScene[]>([current]);
  const latest = kept.at(-1);
  if (!latest || sceneKey(latest) !== currentKey) setKept(keepScenes(kept, current));

  const [settled, setSettled] = useState(false);
  useEffect(() => {
    // Browsers decode off the main thread, so web skips the extra downloads.
    if (Platform.OS === 'web') return;
    const timer = setTimeout(() => {
      setSettled(true);
    }, UPCOMING_DELAY_MS);
    return () => {
      clearTimeout(timer);
    };
  }, []);

  const [ready, setReady] = useState<readonly string[]>([]);
  const [layers, setLayers] = useState<readonly SceneLayer[]>([{ scene: current, leaving: false }]);
  const target = targetScene(layers) ?? current;
  if (sceneKey(target) !== currentKey && ready.includes(currentKey)) {
    setLayers(reduceMotion ? [{ scene: current, leaving: false }] : showScene(layers, current));
  }

  const mounted = [...kept];
  // A scene can be dropped from `kept` while it still shows under a wipe.
  for (const scene of [...layers.map((layer) => layer.scene), ...(settled ? upcoming : [])]) {
    if (!mounted.some((other) => sceneKey(other) === sceneKey(scene))) mounted.push(scene);
  }
  const mountedKeys = new Set(mounted.map((scene) => sceneKey(scene)));
  return {
    mounted,
    keptKeys: new Set(kept.map((scene) => sceneKey(scene))),
    layers,
    targetKey: sceneKey(target),
    settle: (key: string) => {
      setLayers((shown) => settleScene(shown, key));
    },
    markReady: (key: string) => {
      setReady((keys) =>
        keys.includes(key) ? keys : [...keys.filter((k) => mountedKeys.has(k)), key],
      );
    },
  };
}

/**
 * One mounted scene over its own sky, wiped in from the right edge as if the
 * cat rode into it: the window slides over while its picture stays put.
 */
function SceneWipe({
  depth,
  leaving,
  skyColor,
  onSettled,
  children,
}: Readonly<{
  /** Its place in the layers on screen, or -1 while it waits, mounted but unseen. */
  depth: number;
  leaving: boolean;
  skyColor: string;
  onSettled: () => void;
  children: ReactNode;
}>) {
  const { width } = useWindowDimensions();
  const visible = depth >= 0;
  // The first scene is simply there; the ones on top of it wipe in.
  const progress = useSharedValue(depth === 0 ? 1 : 0);
  // Set together with `progress`, so a scene never flashes up whole before its wipe starts.
  const shown = useSharedValue(visible);
  const settleRef = useRef(onSettled);
  useEffect(() => {
    settleRef.current = onSettled;
  }, [onSettled]);
  const settle = useCallback(() => {
    settleRef.current();
  }, []);

  const covers = depth > 0;
  useEffect(() => {
    shown.set(visible);
    if (!visible) {
      progress.set(0);
      return;
    }
    // Nothing under it to wipe over. A scene that finished its wipe is already at 1.
    if (!covers) {
      progress.set(1);
      return;
    }
    progress.set(
      withTiming(
        leaving ? 0 : 1,
        { duration: WIPE_MS, easing: Easing.inOut(Easing.cubic) },
        (finished) => {
          if (finished) scheduleOnRN(settle);
        },
      ),
    );
  }, [visible, covers, leaving, progress, shown, settle]);

  const windowStyle = useAnimatedStyle(() => ({
    // Waiting scenes stay in place at zero opacity: that's where iOS decodes them early.
    opacity: shown.get() ? 1 : 0,
    transform: [{ translateX: shown.get() ? width * (1 - progress.get()) : 0 }],
  }));
  const pictureStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shown.get() ? -width * (1 - progress.get()) : 0 }],
  }));
  const edgeStyle = useAnimatedStyle(() => ({ opacity: progress.get() < 1 ? 1 : 0 }));

  return (
    <Animated.View style={[styles.layer, { zIndex: depth }, windowStyle]}>
      <Animated.View style={[styles.picture, { backgroundColor: skyColor }, pictureStyle]}>
        <View style={styles.panorama}>{children}</View>
      </Animated.View>
      <Animated.View style={[styles.wipeEdge, edgeStyle]} />
    </Animated.View>
  );
}

// The weather sits underneath both the location heading and the verdict.
export function HomeBackdrop({
  kind,
  parked = false,
  holiday = null,
  upcoming = [],
  offset = 0,
  skyWidth = 0,
  groundTop,
  offscreen = false,
  bare = false,
}: Readonly<{
  kind: SceneKind;
  /** Not a time to ride, so the cat stays off the bike whatever the sky. */
  parked?: boolean;
  /** Dresses the cat for the day. */
  holiday?: Holiday | null;
  /** Scenes one tap away, to load before they're needed. */
  upcoming?: readonly HomeScene[];
  offset?: number;
  skyWidth?: number;
  groundTop: number | null;
  offscreen?: boolean;
  bare?: boolean;
}>) {
  const c = useWheelyColors();
  const entrance = useHomeEntrance();
  const initialMotion = useReducedMotion();
  const [reduceMotion, setReduceMotion] = useState(initialMotion);
  useEffect(() => {
    // Reanimated only snapshots this preference at app startup. Recheck
    // on mount and honor changes while a forecast is open.
    let pending = true;
    const preference = AccessibilityInfo.addEventListener('reduceMotionChanged', (value) => {
      pending = false;
      setReduceMotion(value);
    });
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (pending) setReduceMotion(value);
      })
      .catch(() => {
        // Keep the startup preference when the native check is unavailable.
      });
    return () => {
      pending = false;
      preference.remove();
    };
  }, []);
  const { mounted, keptKeys, layers, targetKey, settle, markReady } = useSceneStack(
    { scene: kind, parked },
    upcoming,
    reduceMotion,
  );
  // Behind the bottom layer; each scene paints its own sky.
  const baseScene = layers[0]?.scene.scene ?? kind;
  const skyColor = SKY_COLORS[baseScene];

  const resolvedGround = groundTop ?? DEFAULT_GROUND_TOP;
  const activeOffset = Math.max(0, offset);
  const plateBottom = ABOVE + resolvedGround - activeOffset + CARD_OVERLAP;

  const showScene = !bare && groundTop != null;

  return (
    <View
      // Report the displayed scene only after a switch has completed.
      testID={showScene && layers.length === 1 ? `verdict-scene-${baseScene}` : undefined}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.backdrop,
        { top: activeOffset - ABOVE, height: plateBottom, backgroundColor: skyColor },
      ]}
    >
      {showScene && (
        <Animated.View
          entering={reduceMotion || entrance ? undefined : FadeIn.duration(SCENE_FADE_MS)}
          style={styles.scenes}
        >
          {mounted.map((scene) => {
            const key = sceneKey(scene);
            const depth = layers.findIndex((layer) => sceneKey(layer.scene) === key);
            return (
              <SceneWipe
                key={key}
                depth={depth}
                leaving={layers[depth]?.leaving ?? false}
                skyColor={SKY_COLORS[scene.scene]}
                onSettled={() => {
                  settle(key);
                }}
              >
                <RisoSceneArt
                  kind={scene.scene}
                  parked={scene.parked}
                  holiday={holiday}
                  paused={key !== targetKey || offscreen || reduceMotion}
                  staged={!keptKeys.has(key)}
                  entering={entrance && !reduceMotion && depth === 0}
                  skyWidth={skyWidth}
                  titleBottom={resolvedGround - activeOffset - GROUND_GAP}
                  onReady={() => {
                    markReady(key);
                  }}
                />
              </SceneWipe>
            );
          })}
        </Animated.View>
      )}
      <Image source={grainTexture} resizeMode="repeat" style={styles.sceneGrain} />
      <Svg width="100%" height={FADE_HEIGHT} style={styles.fade}>
        <Defs>
          <LinearGradient id="groundFade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={c.background} stopOpacity={0} />
            <Stop offset="1" stopColor={c.background} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#groundFade)" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    position: 'absolute',
    left: 0,
    right: 0,
    overflow: 'hidden',
    pointerEvents: 'none',
  },
  // Its own stacking context, so a wiping layer stays under the fade and grain.
  scenes: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 0 },
  layer: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, overflow: 'hidden' },
  picture: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  wipeEdge: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: WIPE_EDGE,
    backgroundColor: SceneColors.outline,
  },
  panorama: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: FADE_HEIGHT,
  },
  fade: { position: 'absolute', bottom: 0, left: 0, zIndex: 1 },
  sceneGrain: {
    zIndex: 1,
    position: 'absolute',
    top: 0,
    left: 0,
    width: '100%',
    height: '100%',
    opacity: SCENE_GRAIN_OPACITY,
  },
});

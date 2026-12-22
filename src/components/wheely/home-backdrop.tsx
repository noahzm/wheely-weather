import { useEffect, useState } from 'react';
import { AccessibilityInfo, Image, Platform, StyleSheet } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import grainTexture from '@/assets/images/scene-grain.png';
import { SceneColors } from '@/constants/theme';
import { useWheelyColors } from '@/hooks/use-theme';
import { keepScenes, sceneKey, type HomeScene, type SceneKind } from '@/utils/homeScene';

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
function useSceneStack(current: HomeScene, upcoming: readonly HomeScene[]) {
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
  const [shownKey, setShownKey] = useState(currentKey);
  if (shownKey !== currentKey && ready.includes(currentKey)) setShownKey(currentKey);

  const mounted = [...kept];
  if (settled) {
    for (const scene of upcoming) {
      if (!mounted.some((other) => sceneKey(other) === sceneKey(scene))) mounted.push(scene);
    }
  }
  const mountedKeys = new Set(mounted.map((scene) => sceneKey(scene)));
  return {
    mounted,
    keptKeys: new Set(kept.map((scene) => sceneKey(scene))),
    // The scene on its way out can be dropped before the next one is ready.
    shownKey: mountedKeys.has(shownKey) ? shownKey : currentKey,
    markReady: (key: string) => {
      setReady((keys) =>
        keys.includes(key) ? keys : [...keys.filter((k) => mountedKeys.has(k)), key],
      );
    },
  };
}

// The weather sits underneath both the location heading and the verdict.
export function HomeBackdrop({
  kind,
  parked = false,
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
  /** Scenes one tap away, to load before they're needed. */
  upcoming?: readonly HomeScene[];
  offset?: number;
  skyWidth?: number;
  groundTop: number | null;
  offscreen?: boolean;
  bare?: boolean;
}>) {
  const c = useWheelyColors();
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
  const { mounted, keptKeys, shownKey, markReady } = useSceneStack(
    { scene: kind, parked },
    upcoming,
  );
  const shown = mounted.find((scene) => sceneKey(scene) === shownKey);
  const skyColor = SKY_COLORS[shown?.scene ?? kind];

  const resolvedGround = groundTop ?? DEFAULT_GROUND_TOP;
  const activeOffset = Math.max(0, offset);
  const plateBottom = ABOVE + resolvedGround - activeOffset + CARD_OVERLAP;

  const showScene = !bare && groundTop != null;

  return (
    <Animated.View
      testID={`verdict-scene-${kind}`}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.backdrop,
        { top: activeOffset - ABOVE, height: plateBottom, backgroundColor: skyColor },
        // Picking an hour on the chart can change the sky while it's in view.
        !reduceMotion && styles.skyChange,
      ]}
    >
      {showScene && (
        <Animated.View
          entering={reduceMotion ? undefined : FadeIn.duration(SCENE_FADE_MS)}
          style={styles.scenes}
        >
          {mounted.map((scene) => {
            const key = sceneKey(scene);
            const visible = key === shownKey;
            return (
              <Animated.View
                key={key}
                style={[
                  styles.panorama,
                  { opacity: visible ? 1 : 0 },
                  !reduceMotion && styles.sceneChange,
                ]}
              >
                <RisoSceneArt
                  kind={scene.scene}
                  parked={scene.parked}
                  paused={!visible || offscreen || reduceMotion}
                  staged={!keptKeys.has(key)}
                  skyWidth={skyWidth}
                  titleBottom={resolvedGround - activeOffset - GROUND_GAP}
                  onReady={() => {
                    markReady(key);
                  }}
                />
              </Animated.View>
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
    </Animated.View>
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
  skyChange: { transitionProperty: 'backgroundColor', transitionDuration: SCENE_FADE_MS },
  scenes: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  sceneChange: { transitionProperty: 'opacity', transitionDuration: SCENE_FADE_MS },
  panorama: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: FADE_HEIGHT,
  },
  // Over the outgoing scene too, which web moves to the front while it fades out.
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

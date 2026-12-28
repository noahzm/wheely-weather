import { useEffect, useRef } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { LARGE_TEXT_SCALE, Spacing } from '@/constants/theme';
import { useGearMode } from '@/hooks/settings-context';
import { useSelectedHomeKit, type HomeState } from '@/hooks/use-home-state';
import { useScenePreviewReport, type ScenePreview } from '@/hooks/use-scene-preview';
import type { AcclimatizationContext } from '@/services/forecastSnapshot';
import type { Weather } from '@/types/weather';
import { DailyForecast } from './daily-forecast';
import { GearStylePicker } from './gear-style-picker';
import { Stagger } from './home-entrance';
import { HourlyForecast } from './hourly-forecast';
import { HourlyNoteStickers } from './hourly-note-stickers';
import { KitGuide } from './kit-guide';
import { SectionTitle } from './primitives';
import { RideVerdict } from './ride-verdict';
import { WeatherAlerts } from './weather-alerts';

const PLACE_FADE_MS = 260;
// Space between card edges leaves room for stickers that hang below a card.
const SECTION_GAP = 28;

function KitSection({
  kit,
}: Readonly<{
  kit: HomeState['kit'];
}>) {
  const [mode, setMode] = useGearMode();
  return (
    <View style={styles.section}>
      <SectionTitle
        title={kit.title}
        rightAccessory={<GearStylePicker mode={mode} onModeChange={setMode} />}
      />
      <KitGuide
        weather={kit.weather}
        rideHours={kit.rideHours}
        thresholds={kit.thresholds}
        mode={mode}
        rideDuration={kit.rideDuration}
      />
    </View>
  );
}

export function HomeSections({
  weather,
  derived,
  thresholds,
  refreshing = false,
  placeKey,
  utcOffsetSeconds,
  onScenePreview,
}: Readonly<{
  weather: Weather;
  derived: HomeState;
  thresholds: AcclimatizationContext['thresholds'];
  refreshing?: boolean;
  /** The place the forecast is for; a change fades the new place's sections in. */
  placeKey: string;
  /** The place's UTC offset, so alert times read on its clock. */
  utcOffsetSeconds?: number;
  /** Called with the picked hour's sky, or null back on the opening hour. */
  onScenePreview: (preview: ScenePreview | null) => void;
}>) {
  const reduceMotion = useReducedMotion();
  const stackNotes = useWindowDimensions().fontScale > LARGE_TEXT_SCALE;
  const sectionsOpacity = useSharedValue(1);
  const prevPlaceRef = useRef(placeKey);

  const {
    activeScene,
    activeKit,
    activeDaylightWarning,
    hourlyChart,
    selectionKey,
    selectHour,
    gliding,
    glideToHour,
  } = useSelectedHomeKit(weather, derived, placeKey);

  useScenePreviewReport(activeScene, placeKey, gliding, onScenePreview);

  // Coordinate place-switch fade-in and refresh dimming in one effect so
  // switching to an uncached place (where `placeKey` and `refreshing` settle
  // in the same commit) never clobbers the fade-in, with no render side effects.
  useEffect(() => {
    const placeChanged = prevPlaceRef.current !== placeKey;
    prevPlaceRef.current = placeKey;
    if (reduceMotion) {
      sectionsOpacity.value = 1;
      return;
    }
    if (placeChanged) {
      sectionsOpacity.value = 0;
      sectionsOpacity.value = withTiming(refreshing ? 0.65 : 1, { duration: PLACE_FADE_MS });
      return;
    }
    sectionsOpacity.value = withTiming(refreshing ? 0.65 : 1, { duration: 180 });
  }, [placeKey, refreshing, reduceMotion, sectionsOpacity]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: sectionsOpacity.value,
  }));

  const hourlyNotes =
    weather.hourly.length > 0 ? (
      <HourlyNoteStickers
        rainTiming={derived.rainTiming}
        daylightWarning={activeDaylightWarning}
        stacked={stackNotes}
      />
    ) : null;

  return (
    <Animated.View style={[styles.sectionsWrap, animatedStyle]}>
      {/* Alerts belong to the verdict, so they group with it and skip the
          rhythm that separates the page's sections: a tighter margin of their own. */}
      <View>
        <Stagger order={1} variant="slap">
          <RideVerdict
            status={derived.status}
            score={derived.score}
            detail={derived.detail}
            note={derived.note}
            forTomorrow={derived.forTomorrow}
            label={derived.label}
            waiting={derived.waiting}
            condition={derived.condition}
          />
        </Stagger>
        {derived.alerts.length > 0 && (
          <Stagger order={2}>
            <View style={styles.alerts}>
              <WeatherAlerts alerts={derived.alerts} utcOffsetSeconds={utcOffsetSeconds} />
            </View>
          </Stagger>
        )}
      </View>

      <Stagger order={3}>
        <View style={styles.section}>
          {/* The notes ride in the title row (like the kit's style picker) and
              straddle the card's top edge, so they don't push the card down. Large
              text leaves no room beside the title, so there they get their own row. */}
          <View style={styles.overlappingTitle}>
            <SectionTitle title="Hour by hour" rightAccessory={stackNotes ? null : hourlyNotes} />
          </View>
          {stackNotes && hourlyNotes}
          <HourlyForecast
            chart={hourlyChart}
            weather={weather}
            thresholds={thresholds}
            selectionKey={selectionKey}
            onSelectHour={selectHour}
            onGlideToHour={glideToHour}
          />
        </View>
      </Stagger>

      <Stagger order={4}>
        <KitSection kit={activeKit} />
      </Stagger>

      <Stagger order={5}>
        <View style={styles.section}>
          <SectionTitle title="The week ahead" />
          <DailyForecast daily={weather.daily} thresholds={thresholds} />
        </View>
      </Stagger>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  sectionsWrap: {
    gap: SECTION_GAP,
  },
  alerts: {
    marginTop: Spacing.three,
  },
  section: {
    gap: Spacing.three,
  },
  // Paints the title row's straddling accessory above the card that follows it.
  overlappingTitle: {
    zIndex: 1,
  },
});

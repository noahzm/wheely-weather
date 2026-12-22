import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Image,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native';
import grainTexture from '@/assets/images/scene-grain.png';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { Stack, useIsFocused, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import Head from 'expo-router/head';
import { HomeCityHeading, skyInk, WEB_SKY_ROOM } from '@/components/wheely/home-city-heading';

import {
  CurrentLocationBadge,
  DailyForecast,
  ErrorState,
  HourlyForecast,
  KitGuide,
  LoadingState,
  LocationPromptState,
  PinnedLocationsBar,
  RideSpecs,
  RideVerdict,
  StaleDataNotice,
  WeatherAlerts,
  bottomNavBarHeight,
} from '@/components/wheely';
import { useSceneLayout } from '@/components/wheely/use-scene-layout';
import { HomeBackdrop } from '@/components/wheely/home-backdrop';
import { Stagger, useHomeEntrance } from '@/components/wheely/home-entrance';
import {
  WEB_TITLE_CONTENT_SPACING,
  WebCompactTitleBar,
  useWebTitleCollapse,
} from '@/components/wheely/web-screen-header';
import { SectionTitle } from '@/components/wheely/primitives';
import { PreviewResetButton } from '@/components/wheely/preview-reset-button';
import { ThemedText } from '@/components/themed-text';
import { getVerdictSky } from '@/domain/weather-codes';
import type { AcclimatizationContext } from '@/services/forecastSnapshot';
import { useForecast } from '@/hooks/forecast-context';
import { useGearMode, useResolvedTempUnit } from '@/hooks/settings-context';
import {
  deriveHomeState,
  getShortcutScenes,
  useSelectedHomeKit,
  type HomeSectionsData,
  type HomeState,
} from '@/hooks/use-home-state';
import { useLargeTitleScrollToTop } from '@/hooks/use-large-title-scroll-to-top';
import { useMinimumRefreshing } from '@/hooks/use-minimum-refreshing';
import { useScenePreviewReport, type ScenePreview } from '@/hooks/use-scene-preview';
import { useWheelyColors } from '@/hooks/use-theme';
import { GearStylePicker } from '@/components/wheely/gear-style-picker';
import { HourlyNoteStickers } from '@/components/wheely/hourly-note-stickers';
import { homeTitle, resolveHomeCity } from '@/utils/locationTitle';
import { formatTemperature } from '@/utils/temperature';
import { formatUpdatedAgo } from '@/utils/timeFormat';
import type { Weather } from '@/types/weather';
import { contentColumnStyle, screenGutterStyle } from '@/components/wheely/content-column';
import {
  LARGE_TEXT_SCALE,
  SceneColors,
  Spacing,
  TRANSPARENT,
  Type,
  type WheelyPalette,
} from '@/constants/theme';
import { isSkyUnderStatusBar, sceneKind, type HomeScene, type SceneKind } from '@/utils/homeScene';
import { largeTitleStyle } from '@/utils/large-title-stack-options';

const isWeb = Platform.OS === 'web';
const isIOS = Platform.OS === 'ios';
const PLACE_FADE_MS = 260;
const NO_SCENES: HomeScene[] = [];

// Home spacing system: 16 (Spacing.three) from any title to its card's edge —
// stickers and pills that straddle that edge rise into the gap rather than
// pushing the card down — and SECTION_GAP between sections, measured from the
// card edge. Not tighter: the
// stamps that hang off a card's bottom (the hourly "Poor" burst) need room
// above the next title.
const SECTION_GAP = 28;

function HomeSceneChrome({
  scene,
  skyUnderStatusBar,
}: Readonly<{ scene: SceneKind | null; skyUnderStatusBar: boolean }>) {
  const isFocused = useIsFocused();
  if (!isIOS) return null;
  const ink = skyInk(scene);
  return (
    <>
      <Stack.Screen options={{ headerLargeTitleStyle: largeTitleStyle(ink) }} />
      {ink && isFocused && skyUnderStatusBar && (
        <StatusBar style={ink === SceneColors.ink ? 'light' : 'dark'} />
      )}
    </>
  );
}

/** Tracks whether the scene's sky is behind the status bar as the page scrolls (iOS). */
function useSkyUnderStatusBar() {
  const insets = useSafeAreaInsets();
  const [skyUnder, setSkyUnder] = useState(true);
  const onScroll = isIOS
    ? (event: NativeSyntheticEvent<NativeScrollEvent>) => {
        setSkyUnder(isSkyUnderStatusBar(event.nativeEvent.contentOffset.y, insets.top));
      }
    : undefined;
  return { skyUnder, onScroll };
}

function KitSection({
  kit,
  styles,
}: Readonly<{
  kit: HomeState['kit'];
  styles: ReturnType<typeof makeStyles>;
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

function HomeSections({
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
  const c = useWheelyColors();
  const styles = makeStyles(c);
  const reduceMotion = useReducedMotion();
  const entrance = useHomeEntrance();
  const stackNotes = useWindowDimensions().fontScale > LARGE_TEXT_SCALE;
  const sectionsOpacity = useSharedValue(1);
  const prevPlaceRef = useRef(placeKey);

  const {
    activeScene,
    activeKit,
    activeDaylightWarning,
    activeSpecs,
    hourlyChart,
    selectionKey,
    selectHour,
    isCustomSelection,
    resetSelection,
    resetLabel,
  } = useSelectedHomeKit(weather, derived, placeKey);

  useScenePreviewReport(activeScene, placeKey, onScenePreview);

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
            rideWindow={derived.rideWindow}
            ratedWindow={derived.kit.rideHours}
            status={derived.status}
            score={derived.score}
            message={derived.message}
            label={derived.label}
            waiting={derived.waiting}
            condition={derived.condition}
            entrance={entrance}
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
            daily={weather.daily}
            thresholds={thresholds}
            selectionKey={selectionKey}
            onSelectHour={selectHour}
          />
        </View>
      </Stagger>

      <Stagger order={4}>
        <KitSection kit={activeKit} styles={styles} />
      </Stagger>

      <Stagger order={5}>
        <View style={styles.section}>
          <SectionTitle
            title={activeSpecs.title}
            rightAccessory={
              isCustomSelection ? (
                <PreviewResetButton label={resetLabel} onPress={resetSelection} />
              ) : null
            }
          />
          <RideSpecs weather={activeSpecs.weather} thresholds={thresholds} />
        </View>
      </Stagger>

      <Stagger order={6}>
        <View style={styles.section}>
          <SectionTitle title="The week ahead" />
          <DailyForecast daily={weather.daily} thresholds={thresholds} />
        </View>
      </Stagger>
    </Animated.View>
  );
}

export default function HomeScreen() {
  const forecast = useForecast();
  const router = useRouter();
  const [locating, setLocating] = useState(false);
  const [scenePreview, setScenePreview] = useState<ScenePreview | null>(null);

  const weather = forecast.snapshot?.weather ?? null;
  const location = forecast.snapshot?.location ?? '';
  const isMock = Boolean(forecast.snapshot?.mockScenario);
  const placeKey = `${forecast.snapshot?.mockScenario ?? ''}|${location}`;
  const city = resolveHomeCity(forecast.savedLocation?.name, location, isMock);
  const followingDevice =
    !isMock &&
    (forecast.savedLocation
      ? forecast.savedLocation.source === 'device'
      : forecast.snapshot?.isDeviceLocation === true);
  const acclimatization = forecast.snapshot?.acclimatization ?? null;
  const snapshotRideDuration = forecast.snapshot?.rideDuration;
  const tempUnit = useResolvedTempUnit();
  // Bundle the non-null trio so rendering needs a single presence check.
  const sections =
    weather && acclimatization
      ? {
          weather,
          thresholds: acclimatization.thresholds,
          derived: deriveHomeState(
            weather,
            location,
            acclimatization,
            tempUnit,
            snapshotRideDuration,
          ),
        }
      : null;

  const c = useWheelyColors();
  const styles = makeStyles(c);
  const insets = useSafeAreaInsets();
  const bottomNavInset = isWeb ? bottomNavBarHeight(insets.bottom) : Spacing.five;
  const sky = useSkyUnderStatusBar();
  // The scene shows only with the forecast itself, not error or location states;
  // on iOS a cold load keeps the bare fair-day launch sky until the forecast lands.
  const showLaunchSky = isIOS && forecast.loading;
  let scene: SceneKind | null = null;
  if (sections && !forecast.loading && !forecast.needsLocation) {
    const verdictSky =
      getVerdictSky(
        sections.derived.status,
        sections.derived.waiting,
        sections.derived.verdictWeatherCode,
        sections.derived.kit.weather,
        sections.thresholds,
      ) ??
      (sections.derived.waiting
        ? getVerdictSky(
            sections.derived.status,
            false,
            sections.weather.weatherCode ?? sections.derived.verdictWeatherCode,
            sections.weather,
            sections.thresholds,
          )
        : null);
    scene = verdictSky && sceneKind(verdictSky, sections.derived.dark);
  }
  let parked = sections?.derived.status === 'no' || sections?.derived.waiting;
  if (scene && scenePreview?.placeKey === placeKey) {
    scene = scenePreview.scene;
    parked = scenePreview.parked;
  }

  const title = city
    ? `${city} Ride Forecast — Wheely Weather`
    : 'Wheely Weather — Ride forecast for cyclists';
  const desc = city
    ? `Hourly weather scoring and kit guide for cycling in ${city}.`
    : "Scores how good today's weather is for a bike ride — hourly forecast, kit guide, and a plain-language ride verdict.";

  return (
    <>
      <Head>
        <title>{title}</title>
        <meta name="description" content={desc} />
      </Head>
      <HomeSceneChrome scene={showLaunchSky ? 'clear' : scene} skyUnderStatusBar={sky.skyUnder} />
      <HomeContent
        forecast={forecast}
        sections={sections}
        scene={scene}
        parked={parked}
        placeKey={placeKey}
        onScenePreview={setScenePreview}
        onScroll={sky.onScroll}
        city={city}
        temperature={weather && formatTemperature(weather.temperature, tempUnit)}
        followingDevice={followingDevice}
        locating={locating}
        setLocating={setLocating}
        router={router}
        styles={styles}
        bottomNavInset={bottomNavInset}
      />
    </>
  );
}

function getUpdatedLabels(snapshot: { lastUpdated: Date } | null, statusMessage: string) {
  const updatedText = snapshot ? formatUpdatedAgo(snapshot.lastUpdated) : '';
  const headerText = statusMessage || (!isIOS && !isWeb ? updatedText : '');
  const webUpdatedText = isWeb && updatedText ? updatedText : null;
  const refreshTitle = isIOS && updatedText ? updatedText : undefined;

  return { headerText, webUpdatedText, refreshTitle };
}

function HomeLocationPromptScreen({
  locating,
  setLocating,
  forecast,
  router,
  screenStyle,
  styles,
  bottomNavInset,
}: Readonly<{
  locating: boolean;
  setLocating: (val: boolean) => void;
  forecast: ReturnType<typeof useForecast>;
  router: ReturnType<typeof useRouter>;
  screenStyle: object;
  styles: ReturnType<typeof makeStyles>;
  bottomNavInset?: number;
}>) {
  const scrollHostStyle = isWeb ? styles.scrollHost : undefined;
  return (
    <View style={screenStyle}>
      <ScrollView
        style={[styles.scroll, scrollHostStyle]}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.scrollContent,
          bottomNavInset != null && { paddingBottom: bottomNavInset },
        ]}
      >
        <View style={styles.safeArea}>
          <View style={styles.content}>
            <LocationPromptState
              busy={locating}
              statusMessage={forecast.statusMessage}
              onUseDeviceLocation={() => {
                setLocating(true);
                void forecast.useDeviceLocation().finally(() => {
                  setLocating(false);
                });
              }}
              onChooseLocation={() => {
                router.navigate('/location');
              }}
            />
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

function homeRefreshControl({
  refreshing,
  onRefresh,
  title,
  sceneInk,
  c,
}: Readonly<{
  refreshing: boolean;
  onRefresh: () => void;
  title?: string;
  /** Set while the sky is behind the spinner. */
  sceneInk?: string;
  c: WheelyPalette;
}>) {
  return (
    <RefreshControl
      refreshing={refreshing}
      onRefresh={onRefresh}
      title={title}
      titleColor={sceneInk ?? c.mutedInk}
      tintColor={sceneInk}
      colors={[c.primary, c.accent]}
      progressBackgroundColor={c.paper}
    />
  );
}

/** The place line over the verdict: the pinned places bar, or the current-location line. */
function HomePlaceRow({
  forecast,
  followingDevice,
  scene,
}: Readonly<{
  forecast: ReturnType<typeof useForecast>;
  followingDevice: boolean;
  scene: SceneKind | null;
}>) {
  if (!forecast.snapshot?.mockScenario && forecast.pinnedLocations.length > 0) {
    return (
      <PinnedLocationsBar
        pinnedLocations={forecast.pinnedLocations}
        savedLocation={forecast.savedLocation}
        followingDevice={followingDevice}
        onScene={scene != null}
        sceneInk={skyInk(scene)}
        onSelectCurrentLocation={() => {
          void forecast.useDeviceLocation();
        }}
        onSelectPinnedLocation={(place) => {
          void forecast.setManualLocation(place);
        }}
      />
    );
  }
  // Web shows the arrow inline beside its own heading; the pinned bar has its own Current pill.
  if (followingDevice && !isWeb) return <CurrentLocationBadge color={skyInk(scene)} />;
  return null;
}

function HomeLoadingScreen({ styles }: Readonly<{ styles: ReturnType<typeof makeStyles> }>) {
  if (!isIOS) return <LoadingState />;
  return (
    <View style={styles.screen}>
      <ScrollView
        style={styles.scroll}
        contentInsetAdjustmentBehavior="automatic"
        scrollEnabled={false}
        contentContainerStyle={styles.scrollContent}
      >
        <HomeBackdrop kind="clear" groundTop={null} bare />
        <LoadingState />
      </ScrollView>
    </View>
  );
}

function HomeContent({
  forecast,
  sections,
  scene,
  parked,
  placeKey,
  onScenePreview,
  onScroll,
  city,
  temperature,
  followingDevice,
  locating,
  setLocating,
  router,
  styles,
  bottomNavInset,
}: Readonly<{
  forecast: ReturnType<typeof useForecast>;
  sections: HomeSectionsData | null;
  scene: SceneKind | null;
  parked?: boolean;
  placeKey: string;
  onScenePreview: (preview: ScenePreview | null) => void;
  onScroll?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  city: string;
  /** The current temperature, already in the rider's unit. */
  temperature: string | null;
  followingDevice: boolean;
  locating: boolean;
  setLocating: (val: boolean) => void;
  router: ReturnType<typeof useRouter>;
  styles: ReturnType<typeof makeStyles>;
  bottomNavInset?: number;
}>) {
  const c = useWheelyColors();
  const showRefreshing = useMinimumRefreshing(forecast.refreshing);
  const scrollRef = useRef<ScrollViewInstance>(null);
  // A repeat Weather tab tap scrolls past the collapsed title's edge to reopen it.
  const sceneLayout = useSceneLayout(onScroll);
  const [skyWidth, setSkyWidth] = useState(0);
  const scrollProps = useLargeTitleScrollToTop(scrollRef, showRefreshing, sceneLayout.onScroll);
  const titleCollapsed = useWebTitleCollapse(scene ? WEB_SKY_ROOM : 0);
  if (forecast.loading) {
    return <HomeLoadingScreen styles={styles} />;
  }
  // Only surface a full-page error when there is no content to show; with a
  // (possibly cached) snapshot on screen, a failed refresh keeps the content.
  if (forecast.errorKind && !forecast.snapshot) {
    return <ErrorState kind={forecast.errorKind} onRetry={forecast.refresh} />;
  }

  if (forecast.needsLocation) {
    return (
      <HomeLocationPromptScreen
        locating={locating}
        setLocating={setLocating}
        forecast={forecast}
        router={router}
        screenStyle={styles.screen}
        styles={styles}
        bottomNavInset={bottomNavInset}
      />
    );
  }

  const { headerText, webUpdatedText, refreshTitle } = getUpdatedLabels(
    forecast.snapshot,
    forecast.statusMessage,
  );
  const sceneInk = skyInk(scene);
  const headerContent: ReactNode = headerText ? (
    <ThemedText style={[styles.statusMessage, sceneInk != null && { color: sceneInk }]}>
      {headerText}
    </ThemedText>
  ) : null;

  const scrollHostStyle = isWeb ? styles.scrollHost : undefined;

  return (
    <View style={styles.screen} collapsable={false}>
      <ScrollView
        ref={scrollRef}
        style={[styles.scroll, scrollHostStyle]}
        contentInsetAdjustmentBehavior="automatic"
        {...scrollProps}
        refreshControl={homeRefreshControl({
          refreshing: showRefreshing,
          onRefresh: forecast.refresh,
          title: refreshTitle,
          sceneInk,
          c,
        })}
        contentContainerStyle={[
          styles.scrollContent,
          bottomNavInset != null && { paddingBottom: bottomNavInset },
        ]}
      >
        {scene && (
          <HomeBackdrop
            kind={scene}
            parked={parked}
            upcoming={sections ? getShortcutScenes(sections.weather, sections.derived) : NO_SCENES}
            skyWidth={skyWidth}
            offset={sceneLayout.offset}
            groundTop={sceneLayout.groundTop}
            offscreen={sceneLayout.offscreen}
          />
        )}
        <Image
          source={grainTexture}
          resizeMode="repeat"
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no"
          style={styles.pageGrain}
        />
        <View style={styles.safeArea}>
          <HomeCityHeading
            city={city}
            temperature={temperature}
            following={followingDevice}
            scene={scene}
            onSkyWidth={setSkyWidth}
          />
          <View style={styles.content} onLayout={sceneLayout.onContentLayout}>
            <HomePlaceRow forecast={forecast} followingDevice={followingDevice} scene={scene} />
            {forecast.errorKind && sections && (
              <StaleDataNotice kind={forecast.errorKind} onRetry={forecast.refresh} />
            )}
            {headerContent !== null && <Stagger order={0}>{headerContent}</Stagger>}
            {sections && (
              <View onLayout={sceneLayout.onSectionsLayout} style={scene && styles.sceneRoom}>
                <HomeSections
                  weather={sections.weather}
                  derived={sections.derived}
                  thresholds={sections.thresholds}
                  refreshing={forecast.refreshing}
                  placeKey={placeKey}
                  onScenePreview={onScenePreview}
                  utcOffsetSeconds={forecast.snapshot?.utcOffsetSeconds}
                />
              </View>
            )}
            {webUpdatedText !== null && (
              <Stagger order={7}>
                <ThemedText style={styles.statusMessage}>{webUpdatedText}</ThemedText>
              </Stagger>
            )}
          </View>
        </View>
      </ScrollView>
      {isWeb && city.length > 0 && (
        <WebCompactTitleBar title={homeTitle(city, temperature)} visible={titleCollapsed} />
      )}
    </View>
  );
}

function makeStyles(c: WheelyPalette) {
  return StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: TRANSPARENT,
    },
    scroll: {
      backgroundColor: TRANSPARENT,
    },
    scrollHost: {
      flex: 1,
      minHeight: 0,
    },
    scrollContent: {
      flexGrow: 1,
    },
    pageGrain: {
      position: 'absolute',
      top: 0,
      left: 0,
      width: '100%',
      height: '100%',
      opacity: 0.14,
      pointerEvents: 'none',
    },
    safeArea: {
      width: '100%',
      ...screenGutterStyle,
      paddingTop: 0,
      paddingBottom: Spacing.three,
    },
    content: {
      ...contentColumnStyle,
      // Native: breathing room between the large-title header and the verdict card.
      marginTop: Platform.OS === 'web' ? WEB_TITLE_CONTENT_SPACING : Spacing.three,
      // Title-to-content spacing, same as a section title to its card: the
      // verdict reserves its star pill's overhang, so this lands on the pill.
      gap: Spacing.three,
    },
    sceneRoom: { marginTop: 180 },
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
    statusMessage: {
      color: c.mutedInk,
      textAlign: 'center',
      ...Type.small,
    },
  });
}

import { useEffect, useRef, type ReactNode } from 'react';
import { Appearance, Platform, View } from 'react-native';
import { NationalPark_600SemiBold } from '@expo-google-fonts/national-park/600SemiBold';
import { NationalPark_700Bold } from '@expo-google-fonts/national-park/700Bold';
import { NationalPark_800ExtraBold } from '@expo-google-fonts/national-park/800ExtraBold';
import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, Slot, Stack, ThemeProvider } from 'expo-router';
import Head from 'expo-router/head';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import * as Sentry from '@sentry/react-native';

import { BottomNavBar } from '@/components/wheely';
import { webFixedPosition } from '@/components/wheely/content-column';
import { WebSafeAreaProvider } from '@/components/wheely/web-safe-area-provider';
import {
  HEADING_FONT,
  POSTER_FONT,
  POSTER_LIGHT_FONT,
  WheelyTheme,
  Fonts,
} from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { ColorSchemeOverrideContext } from '@/hooks/use-theme';
import { SettingsProvider, useAppearance, useSettingsHydrated } from '@/hooks/settings-context';
import { ForecastProvider, useForecast } from '@/hooks/forecast-context';
import { registerBackgroundRefresh } from '@/hooks/forecast/register-background-refresh';
import { useWebDocumentTheme } from '@/hooks/use-web-document-theme';
import { useWebScrollMemory } from '@/hooks/use-web-scroll-memory';
import { initSentry, sentryEnabled } from '@/services/telemetry';

// Runs once at module load, before the first render — a no-op until
// EXPO_PUBLIC_SENTRY_DSN is configured (see .env.example).
initSentry();
// iOS only: keeps the home screen widget on a recent forecast.
registerBackgroundRefresh();
if (Platform.OS !== 'web') {
  // Hold the native launch screen until local storage (and display fonts)
  // has hydrated; expo-router otherwise hides it on the first animation frame,
  // briefly exposing LoadingState before the cached forecast paints.
  void SplashScreen.preventAutoHideAsync().catch(() => {
    // Already prevented or unsupported in this environment.
  });
}

// PostScript names keep the runtime fonts and native headers in sync.
const DISPLAY_FONTS = {
  [HEADING_FONT]: NationalPark_700Bold,
  [POSTER_FONT]: NationalPark_800ExtraBold,
  [POSTER_LIGHT_FONT]: NationalPark_600SemiBold,
};

function navigationTheme(isDark: boolean) {
  const base = isDark ? DarkTheme : DefaultTheme;
  const palette = WheelyTheme[isDark ? 'dark' : 'light'];

  if (Platform.OS === 'web') {
    return {
      ...base,
      colors: {
        ...base.colors,
        background: 'transparent',
        card: 'transparent',
        primary: palette.ink,
      },
    };
  }

  return {
    ...base,
    colors: {
      ...base.colors,
      background: palette.background,
      card: palette.background,
      primary: palette.ink,
    },
  };
}

function stackScreenOptions(isDark: boolean) {
  const palette = WheelyTheme[isDark ? 'dark' : 'light'];

  return {
    contentStyle: { backgroundColor: palette.background },
    headerStyle: { backgroundColor: 'transparent' as const },
    headerTintColor: palette.ink,
    headerBackTitleStyle: { fontFamily: Fonts.heading },
  };
}

function WebRootChrome() {
  useWebScrollMemory();
  const bottomNavWrapStyle = {
    // Pinned to the window: the document scrolls, not a container.
    position: webFixedPosition,
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 10,
    // The floating bar leaves gaps beside it; taps there reach the page.
    pointerEvents: 'box-none' as const,
  };

  // Slot, not a Stack: a web stack wraps each screen in a window-height card,
  // and the page has to grow with its content for the document to scroll.
  return (
    <View style={{ flex: 1 }}>
      <WebSafeAreaProvider>
        <Slot />
        <View style={bottomNavWrapStyle}>
          <BottomNavBar />
        </View>
      </WebSafeAreaProvider>
    </View>
  );
}

function RootLayout() {
  return (
    <SettingsProvider>
      <ThemedRoot />
    </SettingsProvider>
  );
}

export { AppErrorBoundary as ErrorBoundary } from '@/components/wheely/app-error-boundary';

// Skip wrapping on web — Sentry.wrap injects a TouchEventBoundary wrapper view
// that causes a React hydration mismatch when a production export built with
// EXPO_PUBLIC_SENTRY_DSN is previewed on localhost (where sentryEnabled is
// false on the client but true during Node static rendering). initSentry()
// already captures web errors, breadcrumbs, and spans. On native, skip when
// Sentry is disabled so the app-start profiler never warns before init.
export default Platform.OS !== 'web' && sentryEnabled ? Sentry.wrap(RootLayout) : RootLayout;

function ThemedRoot() {
  const systemScheme = useColorScheme();
  const [appearance] = useAppearance();
  // `null` follows the system; an explicit scheme overrides it app-wide.
  const override = appearance === 'system' ? null : appearance;
  const isDark = (override ?? (systemScheme === 'dark' ? 'dark' : 'light')) === 'dark';
  const wheelyBg = WheelyTheme[isDark ? 'dark' : 'light'].background;
  // Register the heading fonts before mounting the native navigation bar.
  // Web renders straight away and swaps the face in without gating hydration.
  const [postersLoaded, posterError] = useFonts(DISPLAY_FONTS);
  const fontsReady = Platform.OS === 'web' || postersLoaded || posterError != null;

  useWebDocumentTheme(isDark);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    void SystemUI.setBackgroundColorAsync(wheelyBg).catch(() => {
      // Best-effort sync with the native root view background.
    });
  }, [wheelyBg]);

  // Drive the native UIKit trait too, not just the JS palette. Native surfaces
  // (the nav bar blur, expo-glass-effect, SwiftUI segmented pickers) follow the
  // window's userInterfaceStyle — without this, forcing an in-app appearance
  // only repaints JS-drawn colors and leaves those native views stale.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    Appearance.setColorScheme(override ?? 'unspecified');
  }, [override]);

  const navigator =
    Platform.OS === 'web' ? (
      <WebRootChrome />
    ) : (
      <Stack screenOptions={stackScreenOptions(isDark)}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="+not-found" options={{ title: 'Page not found' }} />
      </Stack>
    );

  return (
    <ColorSchemeOverrideContext.Provider value={override}>
      <ThemeProvider value={navigationTheme(isDark)}>
        <Head>
          <title>Wheely Weather — Ride forecast for cyclists</title>
          <meta
            name="description"
            content="Scores how good today's weather is for a bike ride — hourly forecast, kit guide, and a plain-language ride verdict."
          />
        </Head>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        {fontsReady && (
          <ForecastProvider>
            <NativeSplashGate>{navigator}</NativeSplashGate>
          </ForecastProvider>
        )}
      </ThemeProvider>
    </ColorSchemeOverrideContext.Provider>
  );
}

function NativeSplashGate({ children }: Readonly<{ children: ReactNode }>) {
  const settingsHydrated = useSettingsHydrated();
  const { cacheHydrated } = useForecast();
  const hiddenRef = useRef(false);
  const ready = settingsHydrated && cacheHydrated;

  useEffect(() => {
    if (Platform.OS === 'web' || !ready || hiddenRef.current) return;
    const frame = requestAnimationFrame(() => {
      hiddenRef.current = true;
      void SplashScreen.hideAsync().catch(() => {
        // Already hidden or no native splash registered.
      });
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [ready]);

  return children;
}

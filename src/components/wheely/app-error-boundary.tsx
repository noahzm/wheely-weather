import { useEffect } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SymbolView } from 'expo-symbols';

import { ThemedText } from '@/components/themed-text';
import { MaxContentWidth, Spacing, Type, type WheelyPalette } from '@/constants/theme';
import { useWheelyColors } from '@/hooks/use-theme';
import { captureError } from '@/services/telemetry';

import { AlertTriangle, RefreshCw } from './icons';
import {
  BrutalCard,
  HapticPressable,
  makeButtonStyles,
  PlatformIcon,
  SectionHeading,
} from './primitives';

function makeStyles(c: WheelyPalette) {
  return StyleSheet.create({
    container: {
      flex: 1,
      minHeight: 420,
      alignItems: 'center',
      justifyContent: 'center',
      padding: Spacing.four,
      backgroundColor: c.background,
    },
    card: {
      width: '100%',
      maxWidth: MaxContentWidth,
      alignItems: 'center',
    },
    icon: {
      marginBottom: Spacing.two,
    },
    heading: {
      textAlign: 'center',
    },
    message: {
      color: c.mutedInk,
      textAlign: 'center',
      ...Type.small,
    },
  });
}

/**
 * Root Expo Router ErrorBoundary fallback. Renders outside `SettingsProvider`,
 * `ForecastProvider`, and `WebSafeAreaProvider`, so it reads only the OS color
 * scheme via `useWheelyColors()` and avoids provider-dependent hooks.
 */
export function AppErrorBoundary({ error, retry }: Readonly<ErrorBoundaryProps>) {
  const c = useWheelyColors();
  const styles = makeStyles(c);
  const buttonStyles = makeButtonStyles(c);

  useEffect(() => {
    captureError(error, { where: 'ErrorBoundary' });
    if (Platform.OS !== 'web') {
      void SplashScreen.hideAsync().catch(() => {
        // Already hidden or no native splash registered.
      });
    }
  }, [error]);

  return (
    <View style={styles.container}>
      <BrutalCard style={styles.card}>
        {Platform.OS === 'ios' ? (
          <SymbolView
            name="exclamationmark.triangle.fill"
            size={42}
            tintColor={c.ink}
            style={styles.icon}
          />
        ) : (
          <PlatformIcon icon={AlertTriangle} size={42} color={c.ink} filled style={styles.icon} />
        )}
        <SectionHeading style={styles.heading}>Something went sideways</SectionHeading>
        <ThemedText style={styles.message}>
          An unexpected error interrupted the screen. Try reloading it.
        </ThemedText>
        <HapticPressable
          onPress={() => {
            void retry();
          }}
          accessibilityRole="button"
          accessibilityLabel="Try again"
          style={({ pressed }) => [
            buttonStyles.base,
            buttonStyles.primary,
            pressed && buttonStyles.pressed,
          ]}
        >
          <PlatformIcon icon={RefreshCw} size={14} color={c.primaryInk} strokeWidth={2.5} />
          <ThemedText style={[buttonStyles.label, buttonStyles.primaryLabel]}>Try again</ThemedText>
        </HapticPressable>
      </BrutalCard>
    </View>
  );
}

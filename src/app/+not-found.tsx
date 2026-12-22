import { Platform, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import Head from 'expo-router/head';
import { SymbolView } from 'expo-symbols';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { webBottomInset } from '@/components/wheely/bottom-nav-chrome';
import { House, MapPin } from '@/components/wheely/icons';
import {
  BrutalCard,
  HapticPressable,
  makeButtonStyles,
  PlatformIcon,
  SectionHeading,
} from '@/components/wheely/primitives';
import { MaxContentWidth, Spacing, TRANSPARENT, Type, type WheelyPalette } from '@/constants/theme';
import { useWheelyColors } from '@/hooks/use-theme';

function makeStyles(c: WheelyPalette, webPaddingBottom?: number) {
  return StyleSheet.create({
    container: {
      flex: 1,
      minHeight: 420,
      alignItems: 'center',
      justifyContent: 'center',
      padding: Spacing.four,
      paddingBottom: webPaddingBottom ?? Spacing.four,
      backgroundColor: TRANSPARENT,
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

export default function NotFoundScreen() {
  const c = useWheelyColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const webPaddingBottom =
    Platform.OS === 'web' ? webBottomInset(insets.bottom) + Spacing.four : undefined;
  const styles = makeStyles(c, webPaddingBottom);
  const buttonStyles = makeButtonStyles(c);

  return (
    <>
      <Head>
        <title>Page not found — Wheely Weather</title>
      </Head>
      <View style={styles.container}>
        <BrutalCard style={styles.card}>
          {Platform.OS === 'ios' ? (
            <SymbolView name="map.fill" size={42} tintColor={c.ink} style={styles.icon} />
          ) : (
            <PlatformIcon icon={MapPin} size={42} color={c.ink} filled style={styles.icon} />
          )}
          <SectionHeading style={styles.heading}>You missed the turn</SectionHeading>
          <ThemedText style={styles.message}>
            That route doesn&apos;t exist in Wheely Weather.
          </ThemedText>
          <HapticPressable
            onPress={() => {
              router.replace('/');
            }}
            accessibilityRole="button"
            accessibilityLabel="Back to forecast"
            style={({ pressed }) => [
              buttonStyles.base,
              buttonStyles.primary,
              pressed && buttonStyles.pressed,
            ]}
          >
            <PlatformIcon icon={House} size={14} color={c.primaryInk} filled />
            <ThemedText style={[buttonStyles.label, buttonStyles.primaryLabel]}>
              Back to forecast
            </ThemedText>
          </HapticPressable>
        </BrutalCard>
      </View>
    </>
  );
}

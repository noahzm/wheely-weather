import { useState } from 'react';
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import { AlertTriangle, ChevronDown, Thermometer, type IconComponent } from './icons';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import Animated, { type SharedValue, useAnimatedStyle } from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { ExternalLink } from '@/components/external-link';
import { useWheelyColors } from '@/hooks/use-theme';
import { Fonts, Spacing, Type, type WheelyPalette, FontWeightSemibold } from '@/constants/theme';
import { withAlpha } from '@/utils/colors';
import { formatAlertExpiry } from '@/utils/timeFormat';
import type { WeatherAlert } from '@/types/weather';
import { AnimatedExpand, useExpandAnimation } from './animated-expand';
import { BrutalCard, CardInnerRadius, HapticPressable, PlatformIcon } from './primitives';

function makeStyles(c: WheelyPalette) {
  return StyleSheet.create({
    alertStack: { gap: Spacing.three },
    alertCard: { padding: 1 },
    alertBody: {
      flexDirection: 'row',
      gap: Spacing.three,
      padding: Spacing.three,
      // Shift the row up a touch: equal padding reads bottom-heavy under the
      // accent stripe.
      paddingTop: Spacing.three - Spacing.one,
    },
    alertExtremeBody: { backgroundColor: withAlpha(c.error, 0.16) },
    alertContent: {
      // Aligns with alertTextWrap (16pt left padding + 20pt icon + 16pt gap).
      paddingLeft: Spacing.three * 2 + 20,
      paddingRight: Spacing.three,
      paddingBottom: Spacing.three,
      gap: Spacing.one,
    },
    alertTextWrap: { flex: 1, gap: Spacing.one },
    // Center the 20px icon on the title's first text line.
    alertIconWrap: {
      height: Type.body.lineHeight,
      justifyContent: 'center',
      alignSelf: 'flex-start',
    },
    alertTitle: {
      color: c.ink,
      fontFamily: Fonts.bold,
      fontWeight: FontWeightSemibold,
      ...Type.body,
    },
    muted: {
      color: c.mutedInk,
      ...Type.small,
    },
    linkWrap: { alignSelf: 'flex-start' },
    linkText: {
      color: c.ink,
      fontFamily: Fonts.body,
      ...Type.small,
      textDecorationLine: 'underline',
    },
    mutedExtreme: {
      color: c.ink,
    },
    chevronWrap: Platform.select({
      ios: {
        alignSelf: 'flex-start',
        marginTop: 3,
        width: 14,
        height: 14,
        alignItems: 'center',
        justifyContent: 'center',
      },
      default: {
        alignSelf: 'flex-start',
        marginTop: 1,
        width: 18,
        height: 18,
        alignItems: 'center',
        justifyContent: 'center',
      },
    }),
  });
}

// AlertCard renders the BrutalCard itself, so its styles use the card palette;
// components rendered inside the card (HazardStripe, SolidAccentBar) keep
// useWheelyColors, which resolves the same scheme.
function useStyles() {
  const c = useWheelyColors();
  const styles = makeStyles(c);
  return { c, styles };
}

function HazardStripe({ extreme }: Readonly<{ extreme?: boolean }>) {
  const c = useWheelyColors();
  return <View style={{ height: 6, backgroundColor: extreme ? c.error : c.warning }} />;
}

function SolidAccentBar({ extreme }: Readonly<{ extreme?: boolean }>) {
  const c = useWheelyColors();
  return <View style={{ height: 4, backgroundColor: extreme ? c.error : c.warning }} />;
}

function AlertLeadingIcon({
  sfIcon,
  Icon,
  color,
}: Readonly<{ sfIcon: SFSymbol; Icon: IconComponent; color: string }>) {
  return Platform.OS === 'ios' ? (
    <SymbolView name={sfIcon} size={20} tintColor={color} />
  ) : (
    <PlatformIcon icon={Icon} size={20} color={color} filled={sfIcon.endsWith('.fill')} />
  );
}

function AlertChevron({
  openProgress,
  color,
  style,
}: Readonly<{ openProgress: SharedValue<number>; color: string; style: ViewStyle }>) {
  const animatedStyle = useAnimatedStyle(
    () => ({
      transform: [{ rotate: `${openProgress.value * 180}deg` }],
    }),
    [openProgress],
  );

  return (
    <Animated.View style={[style, animatedStyle]}>
      {Platform.OS === 'ios' ? (
        <SymbolView name="chevron.down" size={14} tintColor={color} />
      ) : (
        <PlatformIcon icon={ChevronDown} size={18} color={color} />
      )}
    </Animated.View>
  );
}

function AlertDetails({
  alert,
  open,
  openProgress,
  extreme,
  expires,
  styles,
}: Readonly<{
  alert: WeatherAlert;
  open: boolean;
  openProgress: SharedValue<number>;
  extreme: boolean;
  expires: string | null;
  styles: ReturnType<typeof makeStyles>;
}>) {
  return (
    <AnimatedExpand
      open={open}
      openProgress={openProgress}
      style={[styles.alertContent, extreme && styles.alertExtremeBody]}
    >
      {!!alert.description && (
        <ThemedText style={[styles.muted, extreme && styles.mutedExtreme]}>
          {alert.description}
        </ThemedText>
      )}
      {!!alert.instruction && (
        <ThemedText style={[styles.muted, extreme && styles.mutedExtreme]}>
          {alert.instruction}
        </ThemedText>
      )}
      {!!expires && (
        <ThemedText style={[styles.muted, extreme && styles.mutedExtreme]}>
          Expires {expires}
        </ThemedText>
      )}
      {!!alert.detailsUrl && (
        <ExternalLink href={alert.detailsUrl} asChild>
          <HapticPressable style={styles.linkWrap} accessibilityRole="link">
            <ThemedText style={styles.linkText}>View full alert</ThemedText>
          </HapticPressable>
        </ExternalLink>
      )}
    </AnimatedExpand>
  );
}

function AlertCard({
  alert,
  primary,
  utcOffsetSeconds,
}: Readonly<{ alert: WeatherAlert; primary: boolean; utcOffsetSeconds?: number }>) {
  const { c, styles } = useStyles();
  const [open, setOpen] = useState(false);
  const openProgress = useExpandAnimation(open);
  const extreme = alert.severity === 'extreme';
  const Icon = alert.icon === 'thermometer' ? Thermometer : AlertTriangle;
  const sfIcon =
    alert.icon === 'thermometer' ? 'thermometer.medium' : 'exclamationmark.triangle.fill';
  const expires = alert.expires ? formatAlertExpiry(alert.expires, utcOffsetSeconds) : null;
  const title = alert.event ?? alert.message;
  const headline = alert.headline && alert.headline !== alert.event ? alert.headline : null;
  const hasDetails = !!alert.description || !!alert.instruction || !!expires || !!alert.detailsUrl;

  return (
    <BrutalCard style={styles.alertCard}>
      <View style={{ borderRadius: CardInnerRadius, overflow: 'hidden' }}>
        {primary ? <HazardStripe extreme={extreme} /> : <SolidAccentBar extreme={extreme} />}
        <HapticPressable
          disabled={!hasDetails}
          onPress={() => {
            setOpen((prev) => !prev);
          }}
          accessibilityRole={hasDetails ? 'button' : undefined}
          accessibilityState={hasDetails ? { expanded: open } : undefined}
          // Set, or VoiceOver reads the icons' symbol names out with the text.
          accessibilityLabel={headline ? `${title}. ${headline}` : title}
          style={({ pressed }) => [
            styles.alertBody,
            extreme && styles.alertExtremeBody,
            hasDetails && pressed && { backgroundColor: withAlpha(c.ink, 0.06) },
          ]}
        >
          <View style={styles.alertIconWrap}>
            <AlertLeadingIcon sfIcon={sfIcon} Icon={Icon} color={c.ink} />
          </View>
          <View style={styles.alertTextWrap}>
            <ThemedText style={styles.alertTitle}>{title}</ThemedText>
            {headline && (
              <ThemedText
                style={[styles.muted, extreme && styles.mutedExtreme]}
                numberOfLines={open ? undefined : 3}
              >
                {headline}
              </ThemedText>
            )}
          </View>
          {hasDetails && (
            <AlertChevron
              openProgress={openProgress}
              color={extreme ? c.ink : c.mutedInk}
              style={styles.chevronWrap}
            />
          )}
        </HapticPressable>
        {hasDetails && (
          <AlertDetails
            alert={alert}
            open={open}
            openProgress={openProgress}
            extreme={extreme}
            expires={expires}
            styles={styles}
          />
        )}
      </View>
    </BrutalCard>
  );
}

// Only the single most-severe alert gets the full hazard-tape treatment; a
// stack of several "extreme"/"warning" cards in identical loud stripes reads
// as repetitive noise rather than layered severity.
function findPrimaryAlertIndex(alerts: WeatherAlert[]): number {
  const extremeIndex = alerts.findIndex((a) => a.severity === 'extreme');
  return extremeIndex === -1 ? 0 : extremeIndex;
}

export function WeatherAlerts({
  alerts,
  utcOffsetSeconds,
}: Readonly<{
  alerts: WeatherAlert[];
  /** The forecast place's UTC offset; without it, times use the alert's own. */
  utcOffsetSeconds?: number;
}>) {
  const { styles } = useStyles();
  if (alerts.length === 0) return null;
  const primaryIndex = findPrimaryAlertIndex(alerts);
  return (
    <View style={styles.alertStack} accessibilityLabel="Weather alerts">
      {alerts.map((alert, index) => (
        <AlertCard
          key={`${alert.type}-${alert.event ?? alert.message}-${index}`}
          alert={alert}
          primary={index === primaryIndex}
          utcOffsetSeconds={utcOffsetSeconds}
        />
      ))}
    </View>
  );
}

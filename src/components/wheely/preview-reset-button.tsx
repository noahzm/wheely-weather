import { Platform, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, Type, type WheelyPalette } from '@/constants/theme';
import { useWheelyColors } from '@/hooks/use-theme';

import { RefreshCw } from './icons';
import { HapticPressable, PlatformIcon, PressedOpacity } from './primitives';

function makeStyles(c: WheelyPalette) {
  return StyleSheet.create({
    pill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.one + 2,
      minHeight: 32,
      paddingHorizontal: Spacing.two + Spacing.half,
      paddingVertical: Spacing.half,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: Radius.pill,
      backgroundColor: c.paper,
      ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null),
    },
    label: {
      color: c.ink,
      ...Type.micro,
    },
  });
}

/** Pill button shown when the user scrubs the hourly chart away from its opening hour. */
export function PreviewResetButton({
  label,
  onPress,
}: Readonly<{ label: string; onPress: () => void }>) {
  const c = useWheelyColors();
  const styles = makeStyles(c);
  return (
    <HapticPressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Return the hourly preview, kit, and conditions to the default hour"
      hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
      style={({ pressed }) => [styles.pill, pressed && { opacity: PressedOpacity }]}
    >
      <PlatformIcon icon={RefreshCw} sf="arrow.uturn.backward" size={12} color={c.ink} />
      <ThemedText style={styles.label}>{label}</ThemedText>
    </HapticPressable>
  );
}

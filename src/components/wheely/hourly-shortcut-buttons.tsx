import { Platform, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import {
  Fonts,
  FontWeightSemibold,
  Radius,
  Spacing,
  Type,
  type WheelyPalette,
} from '@/constants/theme';
import { useWheelyColors } from '@/hooks/use-theme';
import { chartShortcuts } from '@/utils/hourlyChart';
import { HapticPressable, PressedOpacity } from './primitives';

function makeStyles(c: WheelyPalette) {
  return StyleSheet.create({
    row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
    shortcut: {
      justifyContent: 'center',
      minHeight: 36,
      paddingHorizontal: Spacing.two + Spacing.one,
      paddingVertical: Spacing.half,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: Radius.pill,
      ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null),
    },
    shortcutSelected: { backgroundColor: c.accent },
    shortcutText: {
      color: c.ink,
      fontFamily: Fonts.bold,
      fontWeight: FontWeightSemibold,
      ...Type.micro,
    },
    shortcutSelectedText: { color: c.accentInk },
  });
}

export function HourlyShortcutButtons({
  nowIdx,
  bestRideIdx,
  selectedIdx,
  onSelectIndex,
}: Readonly<{
  nowIdx: number;
  bestRideIdx: number | null;
  selectedIdx: number;
  onSelectIndex: (index: number) => void;
}>) {
  const c = useWheelyColors();
  const styles = makeStyles(c);
  const shortcuts = chartShortcuts(nowIdx, bestRideIdx, selectedIdx);
  if (shortcuts.length === 0) return null;

  return (
    <View style={styles.row}>
      {shortcuts.map(({ label, index }) => (
        <HapticPressable
          key={label}
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityState={{ selected: selectedIdx === index }}
          accessibilityHint="Center this hour on the riding conditions chart"
          hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
          onPress={() => {
            onSelectIndex(index);
          }}
          style={({ pressed }) => [
            styles.shortcut,
            selectedIdx === index && styles.shortcutSelected,
            pressed && { opacity: PressedOpacity },
          ]}
        >
          <ThemedText
            style={[styles.shortcutText, selectedIdx === index && styles.shortcutSelectedText]}
          >
            {label}
          </ThemedText>
        </HapticPressable>
      ))}
    </View>
  );
}

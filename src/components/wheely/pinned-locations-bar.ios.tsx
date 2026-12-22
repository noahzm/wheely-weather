import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Host, HStack, ScrollView, useNativeState } from '@expo/ui/swift-ui';
import {
  accessibilityAddTraits,
  accessibilityLabel,
  buttonBorderShape,
  buttonStyle,
  controlSize,
  foregroundStyle,
  id,
  padding,
  scrollIndicators,
  scrollPosition,
  scrollTargetLayout,
  tint,
} from '@expo/ui/swift-ui/modifiers';

import { Spacing, WheelyTheme } from '@/constants/theme';
import { useColorSchemeName, useWheelyColors } from '@/hooks/use-theme';
import type { RecentLocation, SavedLocation } from '@/services/locationStorage';
import { selectionFeedback } from '@/utils/haptics';
import { CURRENT_PILL_ID, pinPillId, sameCoords, selectedPillId } from '@/utils/locationRows';
import { resolveLocationChipName } from '@/utils/locationTitle';

const styles = StyleSheet.create({
  container: {
    marginBottom: Spacing.two,
  },
  host: {
    width: '100%',
  },
});

export function PinnedLocationsBar({
  pinnedLocations,
  savedLocation,
  followingDevice,
  onScene = false,
  sceneInk,
  onSelectCurrentLocation,
  onSelectPinnedLocation,
}: Readonly<{
  pinnedLocations: RecentLocation[];
  savedLocation: SavedLocation | null;
  followingDevice: boolean;
  /** Painted daylight sky behind the bar: keep light-mode contrast in dark mode too. */
  onScene?: boolean;
  /** Lettering readable on that sky: these pills are translucent, so it shows through them. */
  sceneInk?: string;
  onSelectCurrentLocation: () => void;
  onSelectPinnedLocation: (place: RecentLocation) => void;
}>) {
  const c = useWheelyColors();
  const scheme = useColorSchemeName();
  const palette = onScene ? WheelyTheme.light : c;
  const inactiveInk = sceneInk ?? palette.ink;
  const hostScheme = onScene ? 'light' : scheme;
  const selected = selectedPillId({ pinnedLocations, savedLocation, followingDevice });
  // Starts empty: SwiftUI ignores a position it already holds when the pills
  // first lay out, so on a cold launch only a later change scrolls the bar.
  const scrolledTo = useNativeState<string | null>(null);

  // Keeps the selected place in sight at launch, and when it's chosen in Search
  // or from a pill at the bar's edge. A place that isn't pinned leaves the bar
  // where it is.
  useEffect(() => {
    if (!selected) return;
    const frame = requestAnimationFrame(() => {
      scrolledTo.set(selected);
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [selected, scrolledTo]);

  if (pinnedLocations.length === 0) {
    return null;
  }

  return (
    <View
      style={styles.container}
      accessibilityRole="tablist"
      accessibilityLabel="Pinned locations"
    >
      <Host matchContents={{ vertical: true }} colorScheme={hostScheme} style={styles.host}>
        <ScrollView
          axes="horizontal"
          showsIndicators={false}
          modifiers={[
            scrollIndicators('never', 'horizontal'),
            scrollPosition(scrolledTo, { anchor: 'center' }),
          ]}
        >
          <HStack
            spacing={8}
            modifiers={[scrollTargetLayout(), padding({ vertical: 2, trailing: 8 })]}
          >
            <Button
              label="Current"
              systemImage="location.fill"
              onPress={() => {
                selectionFeedback();
                onSelectCurrentLocation();
              }}
              modifiers={[
                id(CURRENT_PILL_ID),
                buttonStyle(followingDevice ? 'borderedProminent' : 'bordered'),
                buttonBorderShape('capsule'),
                controlSize('small'),
                tint(followingDevice ? palette.primary : inactiveInk),
                foregroundStyle(followingDevice ? palette.primaryInk : inactiveInk),
                accessibilityLabel('Current location'),
                ...(followingDevice ? [accessibilityAddTraits(['isSelected'])] : []),
              ]}
            />

            {pinnedLocations.map((place) => {
              const active = !followingDevice && sameCoords(place, savedLocation);
              const name = resolveLocationChipName(place);
              return (
                <Button
                  key={pinPillId(place)}
                  label={name}
                  systemImage="pin.fill"
                  onPress={() => {
                    selectionFeedback();
                    onSelectPinnedLocation(place);
                  }}
                  modifiers={[
                    id(pinPillId(place)),
                    buttonStyle(active ? 'borderedProminent' : 'bordered'),
                    buttonBorderShape('capsule'),
                    controlSize('small'),
                    tint(active ? palette.primary : inactiveInk),
                    foregroundStyle(active ? palette.primaryInk : inactiveInk),
                    accessibilityLabel(`Location: ${name}`),
                    ...(active ? [accessibilityAddTraits(['isSelected'])] : []),
                  ]}
                />
              );
            })}
          </HStack>
        </ScrollView>
      </Host>
    </View>
  );
}

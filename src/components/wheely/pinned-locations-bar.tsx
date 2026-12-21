import { useEffect, useRef } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type ScrollViewInstance,
} from 'react-native';
import { Navigation, Pin } from './icons';
import { SymbolView } from 'expo-symbols';

import { ThemedText } from '@/components/themed-text';
import { useWheelyColors } from '@/hooks/use-theme';
import { resolveLocationChipName } from '@/utils/locationTitle';
import { CURRENT_PILL_ID, pinPillId, sameCoords, selectedPillId } from '@/utils/locationRows';
import {
  Fonts,
  Radius,
  Spacing,
  Type,
  WheelyTheme,
  type WheelyPalette,
  FontWeightSemibold,
} from '@/constants/theme';
import type { RecentLocation, SavedLocation } from '@/services/locationStorage';
import { withAlpha } from '@/utils/colors';
import { HapticPressable, PlatformIcon } from './primitives';

function makeStyles(c: WheelyPalette) {
  return StyleSheet.create({
    container: {
      marginBottom: Spacing.two,
    },
    scrollContent: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.two,
      paddingVertical: 4,
      paddingRight: Spacing.two,
    },
    pill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      minHeight: 36,
      backgroundColor: withAlpha(c.paper, 0.72),
      borderWidth: 1,
      borderColor: withAlpha(c.paper, 0.6),
      borderRadius: Radius.pill,
      paddingHorizontal: Spacing.two + 2,
      paddingVertical: 6,
      ...(Platform.OS === 'web'
        ? ({
            cursor: 'pointer',
            backdropFilter: 'blur(14px) saturate(180%)',
            WebkitBackdropFilter: 'blur(14px) saturate(180%)',
            boxShadow: '0 2px 8px rgba(0, 0, 0, 0.08)',
          } as object)
        : null),
    },
    pillActive: {
      backgroundColor: c.primary,
      borderColor: withAlpha(c.primary, 0.8),
    },
    pillPressed: {
      opacity: 0.85,
      transform: [{ scale: 0.97 }],
    },
    pillText: {
      color: c.ink,
      fontFamily: Fonts.body,
      ...Type.small,
      fontWeight: '400',
    },
    pillTextActive: {
      color: c.primaryInk,
      fontFamily: Fonts.bold,
      fontWeight: FontWeightSemibold,
    },
    iconWrap: {
      width: 14,
      height: 14,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
}

function useStyles(onScene: boolean) {
  const c = useWheelyColors();
  const palette = onScene ? WheelyTheme.light : c;
  const styles = makeStyles(palette);
  return { c: palette, styles };
}

/** Scrolls the bar so the pill for the place on screen is in sight. */
function useSelectedPillInView(selected: string | null) {
  const scrollRef = useRef<ScrollViewInstance>(null);
  const viewportRef = useRef(0);
  const pillsRef = useRef(new Map<string, { x: number; width: number }>());

  function reveal(animated: boolean) {
    const pill = selected ? pillsRef.current.get(selected) : undefined;
    if (!pill || viewportRef.current === 0) return;
    const x = Math.max(0, pill.x + pill.width / 2 - viewportRef.current / 2);
    scrollRef.current?.scrollTo({ x, animated });
  }

  useEffect(() => {
    reveal(true);
    // Only a new selection moves the bar; layout changes call reveal themselves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);

  return {
    scrollRef,
    onBarLayout: (event: LayoutChangeEvent) => {
      viewportRef.current = event.nativeEvent.layout.width;
      reveal(false);
    },
    onPillLayout: (id: string) => (event: LayoutChangeEvent) => {
      const { x, width } = event.nativeEvent.layout;
      pillsRef.current.set(id, { x, width });
      if (id === selected) reveal(false);
    },
  };
}

export function PinnedLocationsBar({
  pinnedLocations,
  savedLocation,
  followingDevice,
  onScene = false,
  onSelectCurrentLocation,
  onSelectPinnedLocation,
}: Readonly<{
  pinnedLocations: RecentLocation[];
  savedLocation: SavedLocation | null;
  followingDevice: boolean;
  /** Painted daylight sky behind the bar: keep light-mode chrome in dark mode too. */
  onScene?: boolean;
  /** iOS only: these pills have their own paper behind the lettering. */
  sceneInk?: string;
  onSelectCurrentLocation: () => void;
  onSelectPinnedLocation: (place: RecentLocation) => void;
}>) {
  const { c, styles } = useStyles(onScene);
  const { scrollRef, onBarLayout, onPillLayout } = useSelectedPillInView(
    selectedPillId({ pinnedLocations, savedLocation, followingDevice }),
  );

  if (pinnedLocations.length === 0) {
    return null;
  }

  return (
    <View style={styles.container}>
      <ScrollView
        ref={scrollRef}
        onLayout={onBarLayout}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        accessibilityRole="tablist"
        accessibilityLabel="Pinned locations"
      >
        <HapticPressable
          onLayout={onPillLayout(CURRENT_PILL_ID)}
          onPress={() => {
            onSelectCurrentLocation();
          }}
          accessibilityRole="tab"
          accessibilityLabel="Current location"
          accessibilityState={{ selected: followingDevice }}
          hitSlop={{ top: 4, bottom: 4 }}
          style={({ pressed }) => [
            styles.pill,
            followingDevice && styles.pillActive,
            pressed && styles.pillPressed,
          ]}
        >
          <View style={styles.iconWrap}>
            {Platform.OS === 'ios' ? (
              <SymbolView
                name="location.fill"
                size={12}
                tintColor={followingDevice ? c.primaryInk : c.ink}
              />
            ) : (
              <PlatformIcon
                icon={Navigation}
                size={12}
                color={followingDevice ? c.primaryInk : c.ink}
                filled
              />
            )}
          </View>
          <ThemedText style={[styles.pillText, followingDevice && styles.pillTextActive]}>
            Current
          </ThemedText>
        </HapticPressable>

        {pinnedLocations.map((place) => {
          const active = !followingDevice && sameCoords(place, savedLocation);
          const name = resolveLocationChipName(place);
          return (
            <HapticPressable
              key={pinPillId(place)}
              onLayout={onPillLayout(pinPillId(place))}
              onPress={() => {
                onSelectPinnedLocation(place);
              }}
              accessibilityRole="tab"
              accessibilityLabel={`Location: ${name}`}
              accessibilityState={{ selected: active }}
              hitSlop={{ top: 4, bottom: 4 }}
              style={({ pressed }) => [
                styles.pill,
                active && styles.pillActive,
                pressed && styles.pillPressed,
              ]}
            >
              <View style={styles.iconWrap}>
                {Platform.OS === 'ios' ? (
                  <SymbolView
                    name="pin.fill"
                    size={12}
                    tintColor={active ? c.primaryInk : c.mutedInk}
                  />
                ) : (
                  <PlatformIcon
                    icon={Pin}
                    size={12}
                    color={active ? c.primaryInk : c.mutedInk}
                    filled
                  />
                )}
              </View>
              <ThemedText style={[styles.pillText, active && styles.pillTextActive]}>
                {name}
              </ThemedText>
            </HapticPressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

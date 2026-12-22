import { Platform, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';

import { SceneColors, SectionText, Spacing, Type } from '@/constants/theme';
import { useWheelyColors } from '@/hooks/use-theme';
import type { SceneKind } from '@/utils/homeScene';
import { homeTitle } from '@/utils/locationTitle';

import { Navigation } from './icons';
import { PlatformIcon } from './primitives';
import { WebScreenHeader, WebScreenTitle } from './web-screen-header';

/**
 * Web has no navigation bar over its title, so while the scene shows, this
 * keeps the city heading tucked cleanly inside the calm upper-left sky.
 */
export const WEB_SKY_ROOM = Spacing.four;

const headingStyles = StyleSheet.create({
  titleBand: {
    columnGap: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
  },
  nativeBand: {
    position: 'absolute',
    bottom: '100%',
    marginBottom: Spacing.two,
    left: 0,
    right: 0,
    width: 'auto',
    paddingLeft: Spacing.four,
  },
  titleMeasure: { ...SectionText, ...Type.subtitle, letterSpacing: 0, opacity: 0 },
  cloudSlot: { flex: 1, marginLeft: 'auto', height: Type.subtitle.lineHeight },
  cityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    maxWidth: '100%',
  },
  heading: {
    alignSelf: 'stretch',
  },
  skyRoom: {
    paddingTop: WEB_SKY_ROOM,
  },
});

// Use dark lettering on the lighter inks, including the heat and alert skies.
// Every night sky is dark enough for the light lettering.
export function skyInk(scene: SceneKind | null) {
  if (scene == null) return;
  return scene === 'heat' || scene === 'partly' || scene === 'storm'
    ? SceneColors.outline
    : SceneColors.ink;
}

export function HomeCityHeading({
  city,
  temperature,
  following,
  scene,
  onSkyWidth,
}: Readonly<{
  city: string;
  /** The current temperature, shown before the city. */
  temperature: string | null;
  following: boolean;
  scene: SceneKind | null;
  onSkyWidth: (width: number) => void;
}>) {
  const c = useWheelyColors();
  if (city.length === 0) return null;
  const title = homeTitle(city, temperature);
  function measureSky(event: LayoutChangeEvent) {
    onSkyWidth(event.nativeEvent.layout.width);
  }
  const slot = scene && scene !== 'heat' && scene !== 'night-heat' && (
    <View style={headingStyles.cloudSlot} onLayout={measureSky} />
  );
  if (Platform.OS !== 'web') {
    if (Platform.OS !== 'ios' || !slot) return null;
    // UIKit owns the visible title. Reserve its text width in the sky so the
    // clouds move aside before reaching the letters, even for wide glyphs.
    // UIKit's title ignores the text size setting, so this must too.
    return (
      <View
        style={[headingStyles.titleBand, headingStyles.nativeBand]}
        pointerEvents="none"
        aria-hidden
      >
        <Text allowFontScaling={false} numberOfLines={1} style={headingStyles.titleMeasure}>
          {title}
        </Text>
        {slot}
      </View>
    );
  }
  const ink = skyInk(scene) ?? c.ink;
  return (
    <View style={[headingStyles.heading, scene && headingStyles.skyRoom]}>
      <WebScreenHeader
        variant="title"
        withScreenGutter={false}
        title={
          <View style={headingStyles.titleBand}>
            <View
              accessibilityRole="header"
              accessibilityLabel={[
                `Location: ${city}`,
                ...(following ? ['following your current location'] : []),
                ...(temperature ? [`${temperature} now`] : []),
              ].join(', ')}
              style={headingStyles.cityRow}
            >
              <WebScreenTitle color={ink}>{title}</WebScreenTitle>
              {following && <PlatformIcon icon={Navigation} size={20} color={ink} filled />}
            </View>
            {slot}
          </View>
        }
      />
    </View>
  );
}

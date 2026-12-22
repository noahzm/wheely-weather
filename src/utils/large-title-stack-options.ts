import { Platform } from 'react-native';

import { Fonts, SectionText, Type } from '@/constants/theme';
import type { WheelyPalette } from '@/constants/theme';

// iOS 26 auto-applies the header blur; pre-26 needs an explicit blur effect on
// the collapsed regular title, and explicitly setting it on 26 hides the large
// title behind the blur. See https://amanhimself.dev/blog/large-header-title-in-expo-router/
function isIOS26OrLater(): boolean {
  if (Platform.OS !== 'ios') return false;
  const version = Platform.Version;
  return (typeof version === 'string' ? Number.parseInt(version, 10) : version) >= 26;
}

// UIKit picks the family member nearest the weight it's given, and "400" lands
// on National Park SemiBold, so iOS headers must ask for bold by number. Android
// loads the bold cut under its own name, where 700 would embolden it twice.
function titleFontWeight() {
  return Platform.OS === 'ios' ? ('700' as const) : SectionText.fontWeight;
}

// Use the same static family as web. Native headers accept a subset of
// text styles, so leave letter spacing to UIKit.
export function largeTitleStyle(color?: string) {
  return {
    fontFamily: SectionText.fontFamily,
    fontWeight: titleFontWeight(),
    fontSize: Type.subtitle.fontSize,
    ...(color != null && { color }),
  };
}

export function largeTitleStackOptions(c: WheelyPalette, title: string) {
  return {
    headerTransparent: Platform.OS === 'ios',
    headerBlurEffect: isIOS26OrLater() ? undefined : ('regular' as const),
    headerTintColor: c.ink,
    headerTitle: title,
    // Collapsed, the title is the same face at the size of iOS's inline titles.
    headerTitleStyle: {
      fontFamily: SectionText.fontFamily,
      fontWeight: titleFontWeight(),
      fontSize: Type.dayTitle.fontSize,
    },
    headerLargeTitleEnabled: true,
    headerLargeTitleStyle: largeTitleStyle(),
    headerBackTitleStyle: { fontFamily: Fonts.heading },
    headerShadowVisible: false,
  };
}

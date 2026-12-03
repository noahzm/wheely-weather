import { type ReactNode } from 'react';
import {
  Platform,
  StyleSheet,
  View,
  type StyleProp,
  type ViewProps,
  type ViewStyle,
} from 'react-native';
import { GlassView, isLiquidGlassAvailable, type GlassColorScheme } from 'expo-glass-effect';

import { useColorSchemeName } from '@/hooks/use-theme';
import { Radius, Spacing, WheelyTheme, type WheelyPalette } from '@/constants/theme';
import { withAlpha } from '@/utils/colors';

type ResolvedScheme = 'light' | 'dark';

const WEB_GLASS_FILL: Record<ResolvedScheme, string> = {
  light: withAlpha(WheelyTheme.light.paper, 0.6),
  dark: withAlpha(WheelyTheme.dark.paper, 0.52),
};

const ANDROID_GLASS_FILL: Record<ResolvedScheme, string> = {
  light: withAlpha(WheelyTheme.light.paper, 0.9),
  dark: withAlpha(WheelyTheme.dark.paper, 0.88),
};

const SPECULAR_RIM: Record<ResolvedScheme, string> = {
  light: withAlpha(WheelyTheme.light.paper, 0.82),
  dark: withAlpha(WheelyTheme.light.paper, 0.16),
};

const WEB_AMBIENT_SHADOW: Record<ResolvedScheme, string> = {
  light: '0 8px 28px rgba(0, 0, 0, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.72)',
  dark: '0 8px 28px rgba(0, 0, 0, 0.42), inset 0 1px 0 rgba(255, 255, 255, 0.12)',
};

const WEB_PILL_SHADOW: Record<ResolvedScheme, string> = {
  light: '0 3px 12px rgba(0, 0, 0, 0.10), inset 0 1px 0 rgba(255, 255, 255, 0.78)',
  dark: '0 3px 12px rgba(0, 0, 0, 0.40), inset 0 1px 0 rgba(255, 255, 255, 0.14)',
};

/** True when iOS 26+ native UIGlassEffect is supported on this device. */
export const nativeLiquidGlass = Platform.OS === 'ios' && isLiquidGlassAvailable();

function useGlassChromeStyle(style?: StyleProp<ViewStyle>): StyleProp<ViewStyle> {
  const scheme = useColorSchemeName();

  if (Platform.OS === 'web') {
    return StyleSheet.compose(style, {
      backgroundColor: WEB_GLASS_FILL[scheme],
      backdropFilter: 'blur(24px) saturate(200%)',
      WebkitBackdropFilter: 'blur(24px) saturate(200%)',
    } as ViewStyle);
  }

  if (Platform.OS === 'android') {
    return StyleSheet.compose(style, { backgroundColor: ANDROID_GLASS_FILL[scheme] });
  }

  return style;
}

export function GlassChrome({
  children,
  style,
}: Readonly<{
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}>) {
  const chromeStyle = useGlassChromeStyle(style);

  return (
    <GlassView glassEffectStyle="regular" style={chromeStyle}>
      {children}
    </GlassView>
  );
}

export function resolveGlassScheme(
  override: GlassColorScheme | undefined,
  active: ResolvedScheme,
): ResolvedScheme {
  if (override === 'light' || override === 'dark') return override;
  return active;
}

function webBackdropStyle(
  paper: string,
  scheme: ResolvedScheme,
  borderRadius: number,
  compact: boolean,
): ViewStyle {
  const alpha = scheme === 'dark' ? 0.52 : 0.62;
  const blur = compact ? 'blur(18px) saturate(200%)' : 'blur(24px) saturate(200%)';
  const boxShadow = compact ? WEB_PILL_SHADOW[scheme] : WEB_AMBIENT_SHADOW[scheme];
  return {
    borderRadius,
    backgroundColor: withAlpha(paper, alpha),
    borderWidth: 1,
    borderColor: SPECULAR_RIM[scheme],
    boxShadow,
    backdropFilter: blur,
    WebkitBackdropFilter: blur,
  } as ViewStyle;
}

function fallbackBackdropStyle(
  paper: string,
  scheme: ResolvedScheme,
  borderRadius: number,
  compact: boolean,
): ViewStyle {
  // Shadow lives strictly on this filled backdrop view (never on the parent
  // container wrapping text) so CoreAnimation shadows the card silhouette
  // instead of casting a fuzzy halo behind every text glyph.
  const alpha = Platform.OS === 'android' ? 0.92 : 0.72;
  const lightOpacity = compact ? 0.1 : 0.08;
  const shadowOpacity = scheme === 'dark' ? 0.3 : lightOpacity;
  return {
    borderRadius,
    backgroundColor: withAlpha(paper, alpha),
    borderWidth: 1,
    borderColor: SPECULAR_RIM[scheme],
    shadowColor: WheelyTheme.light.shadow,
    shadowOffset: { width: 0, height: compact ? 2 : 4 },
    shadowOpacity,
    shadowRadius: compact ? 6 : 12,
    ...(Platform.OS === 'android' ? { elevation: compact ? 2 : 3 } : null),
  };
}

/**
 * Absolute-fill clear Liquid Glass background layer.
 *
 * Keeping `<GlassView>` as an empty sibling behind the content (rather than
 * mounting text inside `UIVisualEffectView.contentView`) prevents iOS 26/27's
 * `UIGlassEffect` from adding its automatic legibility drop shadow behind card
 * text, while keeping real native refraction and allowing overhanging badges.
 */
export function GlassSurfaceBackdrop({
  borderRadius = Radius.card,
  colorScheme,
  compact = false,
}: Readonly<{
  borderRadius?: number;
  colorScheme?: GlassColorScheme;
  compact?: boolean;
}>) {
  const activeScheme = useColorSchemeName();
  const effectiveScheme = resolveGlassScheme(colorScheme, activeScheme);
  const paper = WheelyTheme[effectiveScheme].paper;

  if (nativeLiquidGlass) {
    return (
      <GlassView
        glassEffectStyle="regular"
        colorScheme={colorScheme ?? effectiveScheme}
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { borderRadius }]}
      />
    );
  }

  const surfaceStyle =
    Platform.OS === 'web'
      ? webBackdropStyle(paper, effectiveScheme, borderRadius, compact)
      : fallbackBackdropStyle(paper, effectiveScheme, borderRadius, compact);

  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, surfaceStyle]} />;
}

// ─── Glass Pills & Cards ─────────────────────────────────────────────────────

export const StickerOutlineWidth = 1;
export const StickerShadowOffset = 0;

/** Subtle glass frame kept for callers that override tag styling. */
export function stickerFrame(c: WheelyPalette) {
  return {
    borderWidth: StickerOutlineWidth,
    borderColor: withAlpha(c.paper, 0.5),
  };
}

const stickerTagStyles = StyleSheet.create({
  tag: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.two + Spacing.half,
    paddingVertical: Spacing.one,
  },
  solidPill: {
    borderWidth: 1,
    borderColor: withAlpha(WheelyTheme.light.paper, 0.55),
    ...(Platform.OS === 'web'
      ? {
          boxShadow: '0 3px 10px rgba(0, 0, 0, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.45)',
        }
      : {
          shadowColor: WheelyTheme.light.shadow,
          shadowOffset: { width: 0, height: 2 },
          shadowOpacity: 0.16,
          shadowRadius: 5,
          ...(Platform.OS === 'android' ? { elevation: 3 } : null),
        }),
  },
});

/**
 * A pill badge for scores, notes, and layer timing.
 * Pass `solidColor` for full-saturation status/accent pills (star score, kit
 * timing); omit it for pure clear Liquid Glass.
 */
export function StickerTag({
  children,
  tilt = 0,
  solidColor,
  glassColorScheme,
  style,
  ...accessibility
}: Readonly<
  {
    children: ReactNode;
    tilt?: number;
    /** Full-saturation status/accent fill with a crisp specular glass rim. */
    solidColor?: string;
    glassColorScheme?: GlassColorScheme;
    style?: StyleProp<ViewStyle>;
  } & Pick<ViewProps, 'accessibilityRole' | 'accessibilityLabel'>
>) {
  if (solidColor) {
    return (
      <View
        {...accessibility}
        style={[
          stickerTagStyles.tag,
          stickerTagStyles.solidPill,
          { backgroundColor: solidColor },
          tilt !== 0 && { transform: [{ rotate: `${tilt}deg` }] },
          style,
        ]}
      >
        {children}
      </View>
    );
  }

  return (
    <View
      {...accessibility}
      style={[stickerTagStyles.tag, tilt !== 0 && { transform: [{ rotate: `${tilt}deg` }] }, style]}
    >
      <GlassSurfaceBackdrop borderRadius={Radius.pill} colorScheme={glassColorScheme} compact />
      {children}
    </View>
  );
}

export const CardBorderWidth = 1;

/**
 * Concentric radius for edge-to-edge children that clip themselves inside a
 * card: the card's radius minus its 1px glass rim, so clipped content follows
 * the inner curve smoothly.
 */
export const CardInnerRadius = Radius.card - CardBorderWidth;

const cardLayoutStyles = StyleSheet.create({
  featured: {
    position: 'relative',
    borderRadius: Radius.card,
    padding: Spacing.three,
    gap: Spacing.three,
  },
  standard: {
    position: 'relative',
    borderRadius: Radius.card,
    padding: Spacing.three,
    gap: Spacing.three,
  },
  subtle: {
    position: 'relative',
    borderRadius: Radius.card,
    padding: Spacing.three,
  },
});

export function BrutalCard({
  children,
  small = false,
  variant,
  glassColorScheme,
  style,
}: Readonly<{
  children: ReactNode;
  small?: boolean;
  variant?: 'featured' | 'standard' | 'subtle';
  /** Override the glass color scheme (e.g. 'light' over the daylight sky). */
  glassColorScheme?: GlassColorScheme;
  style?: StyleProp<ViewStyle>;
}>) {
  const resolvedVariant = variant ?? (small ? 'subtle' : 'standard');

  return (
    <View style={[cardLayoutStyles[resolvedVariant], style]}>
      <GlassSurfaceBackdrop
        borderRadius={Radius.card}
        colorScheme={glassColorScheme}
        compact={resolvedVariant === 'subtle'}
      />
      {children}
    </View>
  );
}

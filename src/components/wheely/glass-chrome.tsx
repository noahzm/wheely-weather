import { type ReactNode } from 'react';
import {
  Platform,
  StyleSheet,
  View,
  type StyleProp,
  type ViewProps,
  type ViewStyle,
} from 'react-native';
import type { GlassColorScheme } from 'expo-glass-effect';

import { useColorSchemeName, useWheelyColors } from '@/hooks/use-theme';
import { Radius, Spacing, WheelyTheme, type WheelyPalette } from '@/constants/theme';

type ResolvedScheme = 'light' | 'dark';

/** Cards use opaque ink-ruled paper stock rather than native Liquid Glass. */
export const nativeLiquidGlass = false;

export function resolveGlassScheme(
  override: GlassColorScheme | undefined,
  active: ResolvedScheme,
): ResolvedScheme {
  if (override === 'light' || override === 'dark') return override;
  return active;
}

export const CardBorderWidth = 1.5;

/**
 * Concentric radius for edge-to-edge children that clip themselves inside a
 * card: the card's radius minus its ink border width.
 */
export const CardInnerRadius = Math.max(0, Radius.card - CardBorderWidth);

export const StickerOutlineWidth = 1.5;
export const StickerShadowOffset = 2;

function inkOffsetShadow(color: string, offset: number): ViewStyle {
  if (offset <= 0) return {};
  return Platform.OS === 'web'
    ? { boxShadow: `${offset}px ${offset}px 0px ${color}` }
    : {
        shadowColor: color,
        shadowOffset: { width: offset, height: offset },
        shadowOpacity: 1,
        shadowRadius: 0,
        ...(Platform.OS === 'android' ? { elevation: 2 } : null),
      };
}

/** Opaque ink-ruled paper chrome used by floating web nav capsules. */
export function GlassChrome({
  children,
  style,
}: Readonly<{
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}>) {
  const c = useWheelyColors();
  return (
    <View
      style={[
        {
          backgroundColor: c.paper,
          borderWidth: CardBorderWidth,
          borderColor: c.border,
          ...inkOffsetShadow(c.shadow, 2),
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

/**
 * Absolute-fill opaque paper backdrop with a crisp 1.5px ink rule and 2px flat
 * ink offset. Keeps the offset shadow strictly on the card silhouette.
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
  const palette = WheelyTheme[effectiveScheme];

  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        {
          borderRadius,
          backgroundColor: palette.paper,
          borderWidth: CardBorderWidth,
          borderColor: palette.border,
          ...inkOffsetShadow(palette.shadow, compact ? 1 : 2),
        },
      ]}
    />
  );
}

/** Crisp ink frame kept for callers that override tag styling. */
export function stickerFrame(c: WheelyPalette) {
  return {
    borderWidth: StickerOutlineWidth,
    borderColor: c.border,
  };
}

const stickerTagStyles = StyleSheet.create({
  tag: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    borderRadius: Radius.small,
    paddingHorizontal: Spacing.two + Spacing.half,
    paddingVertical: Spacing.one,
  },
});

/**
 * A flat ink-ruled print stamp for scores, notes, and layer timing.
 * Pass `solidColor` for full-saturation pigment fills; omit for warm paper.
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
    /** Full-saturation pigment fill with a crisp ink border. */
    solidColor?: string;
    glassColorScheme?: GlassColorScheme;
    style?: StyleProp<ViewStyle>;
  } & Pick<ViewProps, 'accessibilityRole' | 'accessibilityLabel'>
>) {
  const activeScheme = useColorSchemeName();
  const palette = WheelyTheme[resolveGlassScheme(glassColorScheme, activeScheme)];

  if (solidColor) {
    return (
      <View
        {...accessibility}
        style={[
          stickerTagStyles.tag,
          {
            backgroundColor: solidColor,
            borderWidth: StickerOutlineWidth,
            borderColor: palette.border,
          },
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
      style={[
        stickerTagStyles.tag,
        {
          backgroundColor: palette.paper,
          borderWidth: StickerOutlineWidth,
          borderColor: palette.border,
        },
        tilt !== 0 && { transform: [{ rotate: `${tilt}deg` }] },
        style,
      ]}
    >
      {children}
    </View>
  );
}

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
  /** Override the paper scheme when needed. */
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

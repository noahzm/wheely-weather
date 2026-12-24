import { useEffect, type ReactNode } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
} from 'react-native-reanimated';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { Star } from './icons';

import { useWheelyColors } from '@/hooks/use-theme';
import { Spacing } from '@/constants/theme';
import { withAlpha } from '@/utils/colors';
import { starFillAt, STAR_COUNT, type StarFill } from '@/utils/starRating';

/** A beat before the first star pops on. */
const STAR_POP_MS = 60;
const STAR_STEP_MS = 50;

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
  },
  halfWrap: {
    position: 'relative',
  },
  halfClip: {
    position: 'absolute',
    top: 0,
    left: 0,
    overflow: 'hidden',
  },
});

/** A solid star glyph: native SF Symbol on iOS, Bootstrap Icons elsewhere. */
function SolidStar({
  sfSymbol,
  size,
  color,
}: Readonly<{ sfSymbol: SFSymbol; size: number; color: string }>) {
  return Platform.OS === 'ios' ? (
    <SymbolView name={sfSymbol} size={size} tintColor={color} />
  ) : (
    <Star size={size} color={color} fill={color} strokeWidth={2} />
  );
}

/** An outlined/empty star glyph: native SF Symbol on iOS, Bootstrap Icons elsewhere. */
function EmptyStar({ size, color }: Readonly<{ size: number; color: string }>) {
  return Platform.OS === 'ios' ? (
    <SymbolView name="star" size={size} tintColor={color} />
  ) : (
    <Star size={size} color={color} fill="none" strokeWidth={1.5} />
  );
}

/**
 * One star of the rating (full, half, or empty).
 * A half star renders the left half filled and the right half outlined.
 */
function RatingStar({
  fill,
  size,
  filledColor,
  emptyColor,
}: Readonly<{
  fill: StarFill;
  size: number;
  filledColor: string;
  emptyColor: string;
}>) {
  if (fill === 'empty') {
    return <EmptyStar size={size} color={emptyColor} />;
  }
  if (fill === 'half') {
    return Platform.OS === 'ios' ? (
      <SymbolView name="star.leadinghalf.filled" size={size} tintColor={filledColor} />
    ) : (
      <View style={[styles.halfWrap, { width: size, height: size }]}>
        <Star size={size} color={emptyColor} fill="none" strokeWidth={1.5} />
        <View style={[styles.halfClip, { width: size / 2, height: size }]}>
          <Star size={size} color={filledColor} fill={filledColor} strokeWidth={2} />
        </View>
      </View>
    );
  }
  return <SolidStar sfSymbol="star.fill" size={size} color={filledColor} />;
}

/**
 * Pops a star on when `shown` turns true. An `entering` animation can draw its
 * view at full size for a frame or two before a busy launch gets to it, so the
 * star is held at nothing here instead.
 */
function Pop({
  shown,
  delay,
  children,
}: Readonly<{ shown: boolean; delay: number; children: ReactNode }>) {
  const scale = useSharedValue(0);
  useEffect(() => {
    scale.set(
      shown ? withDelay(delay, withSpring(1, { mass: 1, damping: 14, stiffness: 180 })) : 0,
    );
  }, [shown, delay, scale]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

/** 0–5 star rating in half-star steps; displays all 5 stars for consistent baseline. */
export function StarRating({
  rating,
  size = 24,
  color,
  emptyColor,
  shown = true,
}: Readonly<{
  rating: number;
  size?: number;
  color?: string;
  emptyColor?: string;
  /** False holds the stars back, keeping their room; they pop on once it turns true. */
  shown?: boolean;
}>) {
  const c = useWheelyColors();
  const starColor = color ?? c.ink;
  const starEmptyColor = emptyColor ?? withAlpha(starColor, 0.32);
  const stars = Array.from({ length: STAR_COUNT }, (_, i) => starFillAt(i, rating));
  return (
    <View
      style={[styles.row, { minHeight: size }]}
      accessible={true}
      accessibilityLabel={`${rating} out of 5 stars`}
    >
      {stars.map((fill, i) => (
        <View key={i} style={{ width: size, height: size }}>
          <Pop key={fill} shown={shown} delay={STAR_POP_MS + i * STAR_STEP_MS}>
            <RatingStar
              fill={fill}
              size={size}
              filledColor={starColor}
              emptyColor={starEmptyColor}
            />
          </Pop>
        </View>
      ))}
    </View>
  );
}

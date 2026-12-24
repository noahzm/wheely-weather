// The home screen's kit card: the ride's hours and temperatures, then what to
// wear head to toe, why each add-on is there, and when layers come off, with
// what to pack and do before setting out at the bottom. The plan comes from
// getKitPlan; this file only lays it out.
import { useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, FadeInUp } from 'react-native-reanimated';
import Svg, { Line } from 'react-native-svg';
import { RideLengthControl } from './ride-length-picker';
import type { SFSymbol } from 'expo-symbols';

import { ThemedText } from '@/components/themed-text';
import {
  KIT_ZONE_LABELS,
  RIDE_LENGTH_MESSAGES,
  formatKitReason,
  formatKitTiming,
  getKitPlan,
  type KitPlanHour,
  type KitPlanItem,
  type RideHours,
} from '@/domain';
import type { Thresholds } from '@/domain/constants';
import type { KitReason } from '@/domain/kit-plan';
import { useResolvedTempUnit, useRideDuration } from '@/hooks/settings-context';
import { useWheelyColors } from '@/hooks/use-theme';
import {
  Fonts,
  FontWeightSemibold,
  LabelText,
  FontWeightBold,
  LARGE_TEXT_SCALE,
  Radius,
  Spacing,
  Type,
  type WheelyPalette,
} from '@/constants/theme';
import { RIDE_DURATION_HOURS, type GearMode, type RideDuration } from '@/types/settings';
import type { Weather } from '@/types/weather';
import { withAlpha } from '@/utils/colors';
import { formatTemperature, type TempUnit } from '@/utils/temperature';
import { formatHourSpan, fullHourLabel } from '@/utils/timeFormat';
import { Droplet, Sun, Thermometer, Umbrella, Wind, type IconComponent } from './icons';
import { BrutalCard, CardInnerRadius, KitGearIcon, PlatformIcon, StickerTag } from './primitives';

// The timeline's time and temperature labels are wider than an hour's column
// on long rides; only spaced-out hours are labeled, so they may overhang.
const TIMELINE_LABEL_WIDTH = 56;
const DOT_BOX = 14;
// Center of the dots: the time label's line, the gap, then half a dot box.
const TIMELINE_LINE_TOP = Type.micro.lineHeight + Spacing.one + 2 + DOT_BOX / 2 - 1;
// Longer than any card and clipped by its canvas. On iOS react-native-svg keeps a
// "100%" line at the width it was first drawn, so a new ride length, which moves
// the outer dots, left the line short of the last one.
const TIMELINE_LINE_LENGTH = 2000;
const ICON_SIZE = 36;
/** Clothes that join the list drop in from above, one after another, with a small bounce. */
const dropIn = (order: number) =>
  FadeInUp.delay(order * 30)
    .duration(320)
    .easing(Easing.out(Easing.back(1.8)));
// Wide enough for "Before you go" to wrap as two words.
const ZONE_LABEL_WIDTH = 62;

const REASON_GLYPHS: Record<KitReason['kind'], { icon: IconComponent; sf: SFSymbol }> = {
  cold: { icon: Thermometer, sf: 'thermometer.medium' },
  swing: { icon: Thermometer, sf: 'thermometer.medium' },
  rain: { icon: Umbrella, sf: 'umbrella.fill' },
  wetRoads: { icon: Droplet, sf: 'drop.fill' },
  wind: { icon: Wind, sf: 'wind' },
  uv: { icon: Sun, sf: 'sun.max.fill' },
  muggy: { icon: Droplet, sf: 'drop.fill' },
};

function makeHeaderStyles(c: WheelyPalette) {
  return StyleSheet.create({
    cardPanel: {
      padding: 0,
      gap: 0,
    },
    cardClip: {
      borderRadius: CardInnerRadius,
      overflow: 'hidden',
    },
    header: {
      paddingHorizontal: Spacing.three,
      paddingTop: Spacing.two + Spacing.one,
      paddingBottom: Spacing.three - Spacing.half,
      gap: Spacing.two + Spacing.half,
      borderBottomWidth: 1,
      borderColor: c.divider,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: Spacing.two,
    },
    headerStacked: { flexDirection: 'column', alignItems: 'flex-start' },
    spanText: {
      flexShrink: 1,
      color: c.ink,
      fontFamily: Fonts.bold,
      fontWeight: FontWeightSemibold,
      ...Type.small,
    },
    timeline: {
      flexDirection: 'row',
    },
    timelineLine: {
      position: 'absolute',
      top: TIMELINE_LINE_TOP,
      height: 2,
    },
    timelineColumn: {
      flex: 1,
      minWidth: 0,
      alignItems: 'center',
      gap: Spacing.one + 2,
    },
    timelineTime: {
      width: TIMELINE_LABEL_WIDTH,
      textAlign: 'center',
      color: c.mutedInk,
      ...LabelText,
      ...Type.micro,
    },
    dotBox: {
      width: DOT_BOX,
      height: DOT_BOX,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dot: {
      borderRadius: Radius.pill,
    },
    dotPlain: {
      width: 6,
      height: 6,
      backgroundColor: c.ink,
    },
    dotLabeled: {
      width: 12,
      height: 12,
      borderWidth: 2,
      borderColor: c.ink,
      backgroundColor: c.paper,
    },
    dotChange: {
      width: DOT_BOX,
      height: DOT_BOX,
      borderWidth: 2,
      borderColor: c.border,
      backgroundColor: c.accent,
    },
    timelineTemp: {
      width: TIMELINE_LABEL_WIDTH,
      minHeight: 24,
      textAlign: 'center',
      color: c.ink,
      fontFamily: Fonts.bold,
      fontWeight: FontWeightBold,
      fontSize: 20,
      lineHeight: 24,
    },
  });
}

function makeRowStyles(c: WheelyPalette) {
  return StyleSheet.create({
    zoneRow: {
      flexDirection: 'row',
      gap: Spacing.two + Spacing.half,
      paddingHorizontal: Spacing.three,
      paddingVertical: Spacing.two + Spacing.half,
    },
    // Large text: the zone's name goes above its items; beside them it broke mid-word.
    zoneRowStacked: { flexDirection: 'column', gap: Spacing.one },
    zoneLabelStacked: { width: 'auto' },
    zoneItemsStacked: { flex: 0 },
    zoneRowSoftDivider: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderColor: withAlpha(c.ink, 0.2),
    },
    zoneRowDivider: {
      borderTopWidth: 1,
      borderColor: c.divider,
    },
    shelfRow: {
      backgroundColor: withAlpha(c.ink, 0.035),
    },
    zoneLabel: {
      width: ZONE_LABEL_WIDTH,
      paddingTop: Spacing.one + 2,
      color: c.mutedInk,
      ...LabelText,
      letterSpacing: 0.6,
      ...Type.micro,
    },
    zoneItems: {
      flex: 1,
      minWidth: 0,
      gap: Spacing.two + Spacing.half,
    },
    itemRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.two + Spacing.half,
    },
    itemText: {
      flex: 1,
      minWidth: 0,
      gap: Spacing.one,
    },
    itemLabel: {
      color: c.ink,
      fontFamily: Fonts.body,
      fontWeight: '400',
      ...Type.body,
    },
    itemMeta: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      columnGap: Spacing.two,
      rowGap: Spacing.one + 2,
    },
    reason: {
      flexShrink: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.one,
    },
    reasonText: {
      flexShrink: 1,
      color: c.mutedInk,
      fontFamily: Fonts.body,
      fontWeight: '400',
      ...Type.micro,
    },
    timingSticker: {
      paddingHorizontal: Spacing.two,
      paddingVertical: Spacing.half,
    },
    timingText: {
      color: c.accentInk,
      fontWeight: '400',
      ...Type.micro,
    },
  });
}

function makeStyles(c: WheelyPalette) {
  return { ...makeHeaderStyles(c), ...makeRowStyles(c) };
}

type Styles = ReturnType<typeof makeStyles>;

function rideLengthChip(rideDuration: RideDuration): string {
  return RIDE_LENGTH_MESSAGES.CHIP(
    rideDuration === 'allDay' ? 'allDay' : RIDE_DURATION_HOURS[rideDuration],
  );
}

/** "9 AM–12 PM", plus the temperature when a one-hour ride has no timeline. */
function spanLabel(hours: KitPlanHour[], unit: TempUnit): string | null {
  const first = hours[0];
  const last = hours.at(-1);
  if (!first || !last) return null;
  if (hours.length === 1) {
    return `${formatHourSpan(first.hour, (first.hour + 1) % 24)} · ${formatTemperature(first.temperature, unit)}`;
  }
  return formatHourSpan(first.hour, last.hour || 24);
}

function KitTimeline({
  hours,
  unit,
  c,
  styles,
}: Readonly<{ hours: KitPlanHour[]; unit: TempUnit; c: WheelyPalette; styles: Styles }>) {
  const { fontScale } = useWindowDimensions();
  if (fontScale > 1.15) {
    return (
      <View style={{ gap: Spacing.two }} accessibilityLabel="Ride temperatures">
        {hours
          .filter((hour) => hour.labeled)
          .map((hour, index) => (
            <ThemedText key={`${index}-${hour.hour}`} style={styles.spanText}>
              {fullHourLabel(hour.hour)} · {formatTemperature(hour.temperature, unit)}
            </ThemedText>
          ))}
      </View>
    );
  }
  // From the first column's center to the last one's.
  const inset = `${50 / hours.length}%` as const;
  const description = hours
    .map((hour) => `${fullHourLabel(hour.hour)} ${formatTemperature(hour.temperature, unit)}`)
    .join(', ');
  return (
    <View
      style={styles.timeline}
      accessible
      accessibilityLabel={`Ride temperatures: ${description}`}
    >
      <View style={[styles.timelineLine, { left: inset, right: inset }]} pointerEvents="none">
        <Svg width="100%" height={2}>
          <Line
            x1="0"
            y1="1"
            x2={TIMELINE_LINE_LENGTH}
            y2="1"
            stroke={c.ink}
            strokeWidth={2}
            strokeDasharray="0.1 5"
            strokeLinecap="round"
          />
        </Svg>
      </View>
      {hours.map((hour, index) => {
        let dot = styles.dotPlain;
        if (hour.change) dot = styles.dotChange;
        else if (hour.labeled) dot = styles.dotLabeled;
        return (
          <View key={`${index}-${hour.hour}`} style={styles.timelineColumn}>
            <ThemedText style={styles.timelineTime} numberOfLines={1}>
              {hour.labeled ? fullHourLabel(hour.hour) : ''}
            </ThemedText>
            <View style={styles.dotBox}>
              <View style={[styles.dot, dot]} />
            </View>
            <ThemedText style={styles.timelineTemp} numberOfLines={1}>
              {hour.labeled ? formatTemperature(hour.temperature, unit) : ''}
            </ThemedText>
          </View>
        );
      })}
    </View>
  );
}

function KitHeader({
  hours,
  rideDuration,
  unit,
  c,
  styles,
}: Readonly<{
  hours: KitPlanHour[];
  rideDuration: RideDuration;
  unit: TempUnit;
  c: WheelyPalette;
  styles: Styles;
}>) {
  const { width, fontScale } = useWindowDimensions();
  const stacked = width < 380 || fontScale > 1.15;
  const span = spanLabel(hours, unit);
  const chip = rideLengthChip(rideDuration);
  return (
    <View style={styles.header}>
      <View style={[styles.headerRow, stacked && styles.headerStacked]}>
        {span && <ThemedText style={styles.spanText}>{span}</ThemedText>}
        <RideLengthControl chip={chip} stacked={stacked} />
      </View>
      {hours.length > 1 && <KitTimeline hours={hours} unit={unit} c={c} styles={styles} />}
    </View>
  );
}

function KitItemRow({
  item,
  unit,
  order,
  c,
  styles,
}: Readonly<{
  item: KitPlanItem;
  unit: TempUnit;
  /** Its turn among the clothes just added to the list, or -1 if it was there already. */
  order: number;
  c: WheelyPalette;
  styles: Styles;
}>) {
  const reason = item.reason ? formatKitReason(item.reason, unit) : null;
  const glyph = item.reason ? REASON_GLYPHS[item.reason.kind] : null;
  const timing = item.timing ? formatKitTiming(item.timing) : null;
  const description = [item.label, reason, timing].filter(Boolean).join('. ');
  return (
    <Animated.View
      entering={order >= 0 ? dropIn(order) : undefined}
      style={styles.itemRow}
      accessible
      accessibilityLabel={description}
    >
      <KitGearIcon iconKey={item.icon} size={ICON_SIZE} color={c.ink} />
      <View style={styles.itemText}>
        <ThemedText style={styles.itemLabel}>{item.label}</ThemedText>
        {(reason ?? timing) && (
          <View style={styles.itemMeta}>
            {reason && glyph && (
              <View style={styles.reason}>
                <PlatformIcon icon={glyph.icon} sf={glyph.sf} size={12} color={c.mutedInk} />
                <ThemedText style={styles.reasonText}>{reason}</ThemedText>
              </View>
            )}
            {timing && (
              <StickerTag solidColor={c.accent} style={styles.timingSticker}>
                <ThemedText style={styles.timingText}>{timing}</ThemedText>
              </StickerTag>
            )}
          </View>
        )}
      </View>
    </Animated.View>
  );
}

interface ZoneRowData {
  key: string;
  label: string;
  items: KitPlanItem[];
  shelf: boolean;
}

/** The card's rows: body zones, then the shelves. */
function buildRows(plan: ReturnType<typeof getKitPlan>): ZoneRowData[] {
  const groups = [
    ...plan.zones.map((zone) => ({
      key: zone.zone,
      label: KIT_ZONE_LABELS[zone.zone],
      items: zone.items,
      shelf: false,
    })),
    { key: 'pack', label: KIT_ZONE_LABELS.pack, items: plan.pack, shelf: true },
    { key: 'prep', label: KIT_ZONE_LABELS.prep, items: plan.prep, shelf: true },
  ].filter((group) => group.items.length > 0);
  return groups;
}

export function KitGuide({
  weather,
  rideHours = null,
  thresholds,
  mode,
  rideDuration,
}: Readonly<{
  weather: Weather;
  /** The verdict's window to dress for; without one, the next few hours. */
  rideHours?: RideHours | null;
  thresholds: Thresholds;
  mode: GearMode;
  /** The ride length `weather` was built for; falls back to the active setting. */
  rideDuration?: RideDuration;
}>) {
  const c = useWheelyColors();
  const styles = makeStyles(c);
  const unit = useResolvedTempUnit();
  const [settingRideDuration] = useRideDuration();
  const activeRideDuration = rideDuration ?? settingRideDuration;
  // Stagger brings the whole section in on launch. After that only new rows move:
  // the whole kit when the rider flips Casual/Roadie, and otherwise just what a new
  // hour or ride length adds, while the clothes that carry over stay put.
  const plan = getKitPlan(
    weather,
    mode,
    rideHours,
    thresholds,
    RIDE_DURATION_HOURS[activeRideDuration],
  );
  const rows = buildRows(plan);
  const itemKey = (item: KitPlanItem) => `${mode}-${item.icon}-${item.label}`;
  const keys = rows.flatMap((row) => row.items.map((item) => itemKey(item)));
  const [listed, setListed] = useState<{ keys: string[]; added: string[] }>({ keys, added: [] });
  if (listed.keys.join('\n') !== keys.join('\n')) {
    setListed({ keys, added: keys.filter((key) => !listed.keys.includes(key)) });
  }
  const { added } = listed;
  const stacked = useWindowDimensions().fontScale > LARGE_TEXT_SCALE;

  return (
    <BrutalCard style={styles.cardPanel}>
      <View style={styles.cardClip} accessibilityLiveRegion="polite">
        <KitHeader
          hours={plan.hours}
          rideDuration={activeRideDuration}
          unit={unit}
          c={c}
          styles={styles}
        />
        {rows.map((row, index) => {
          const previous = rows[index - 1];
          // A soft line between body zones, the card's divider where the shelves start.
          let divider = null;
          if (previous)
            divider =
              row.shelf && !previous.shelf ? styles.zoneRowDivider : styles.zoneRowSoftDivider;
          return (
            <View
              key={row.key}
              style={[
                styles.zoneRow,
                stacked && styles.zoneRowStacked,
                divider,
                row.shelf && styles.shelfRow,
              ]}
            >
              <ThemedText style={[styles.zoneLabel, stacked && styles.zoneLabelStacked]}>
                {row.label}
              </ThemedText>
              <View style={[styles.zoneItems, stacked && styles.zoneItemsStacked]}>
                {row.items.map((item) => (
                  <KitItemRow
                    // Remount on a rider-style switch so the new kit animates in.
                    key={itemKey(item)}
                    item={item}
                    unit={unit}
                    order={added.indexOf(itemKey(item))}
                    c={c}
                    styles={styles}
                  />
                ))}
              </View>
            </View>
          );
        })}
      </View>
    </BrutalCard>
  );
}

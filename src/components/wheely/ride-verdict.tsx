import { useEffect } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { useWheelyColors } from '@/hooks/use-theme';
import {
  Fonts,
  FontWeightSemibold,
  LabelText,
  PosterText,
  Spacing,
  TabularNumbers,
  Type,
  type WheelyPalette,
} from '@/constants/theme';
import { verdictFeedback } from '@/utils/haptics';
import { scoreToStars } from '@/utils/starRating';
import type { Condition } from '@/types/weather';
import { CONDITION_DISPLAY, type VerdictDetail } from '@/domain';
import { withAlpha } from '@/utils/colors';
import { Clock } from './icons';
import { BrutalCard, CardBorderWidth, CardInnerRadius, PlatformIcon } from './primitives';
import { StarRating } from './star-rating';
import { useVerdictLanded } from './home-entrance';

type VerdictStatus = 'yes' | 'maybe' | 'no';

function makeStyles(c: WheelyPalette) {
  return StyleSheet.create({
    verdictWrap: {
      position: 'relative',
    },
    verdictCard: {
      padding: 1,
      gap: 0,
    },
    verdictClip: {
      borderRadius: CardInnerRadius,
      overflow: 'hidden',
    },
    headerBand: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: Spacing.two,
      paddingHorizontal: Spacing.three,
      paddingVertical: Spacing.two + Spacing.half,
      borderBottomWidth: CardBorderWidth,
      borderBottomColor: c.border,
    },
    windowRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.two,
      marginTop: Spacing.one,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: c.divider,
      paddingTop: Spacing.two + Spacing.one,
    },
    conditionLabel: {
      ...LabelText,
      ...Type.micro,
    },
    windowLabel: {
      flexShrink: 1,
      fontFamily: Fonts.bold,
      fontWeight: FontWeightSemibold,
      ...Type.small,
      ...TabularNumbers,
    },
    body: {
      paddingHorizontal: Spacing.three,
      paddingVertical: Spacing.three,
      gap: Spacing.two,
    },
    leadText: {
      color: c.ink,
      ...PosterText,
      ...Type.headline,
    },
    issueSentenceText: {
      color: c.mutedInk,
      fontFamily: Fonts.body,
      ...Type.body,
    },
    detailTime: {
      color: c.ink,
      fontFamily: Fonts.bold,
      fontWeight: FontWeightSemibold,
      ...Type.body,
      ...TabularNumbers,
    },
  });
}

function useStyles() {
  const c = useWheelyColors();
  const styles = makeStyles(c);
  return { c, styles };
}

function preventOrphans(text: string): string {
  const glued = text
    .replaceAll(' mph', '\u00A0mph')
    .replaceAll(' km/h', '\u00A0km/h')
    .replaceAll(' kph', '\u00A0kph')
    .replaceAll(' AM', '\u00A0AM')
    .replaceAll(' PM', '\u00A0PM')
    // A word joiner keeps "2 PM–5 PM" from breaking after the dash.
    .replaceAll('–', '–\u2060')
    .replaceAll('dew ', 'dew\u00A0')
    .replaceAll('AQI ', 'AQI\u00A0');
  const lastSpaceIdx = glued.lastIndexOf(' ');
  if (lastSpaceIdx <= 0 || glued.indexOf(' ') === lastSpaceIdx) return glued;
  return `${glued.slice(0, lastSpaceIdx)}\u00A0${glued.slice(lastSpaceIdx + 1)}`;
}

const BY_STATUS = {
  yes: { defaultLabel: 'Ride day', rating: 'good' },
  maybe: { defaultLabel: 'Mixed conditions', rating: 'marginal' },
  no: { defaultLabel: 'Rest day', rating: 'bad' },
} as const satisfies Record<VerdictStatus, { defaultLabel: string; rating: Condition }>;

export function RideVerdict({
  status,
  detail,
  note,
  label,
  score,
  condition,
  waiting = false,
  forTomorrow = false,
}: Readonly<{
  status: VerdictStatus;
  /** The rating behind `status`; colors the card like the week list. Defaults per status. */
  condition?: Condition;
  /** The sentence under the headline, led by the hours it describes. */
  detail: VerdictDetail;
  /** A last line of its own: on a no-go day, the next good ride. */
  note?: string | null;
  label: string;
  score?: number;
  /** Bad now, good later: the accent pink sets it apart from a go-now verdict. */
  waiting?: boolean;
  /** The verdict rates tomorrow, which the colored strip says first. */
  forTomorrow?: boolean;
}>) {
  const { c, styles } = useStyles();
  const landed = useVerdictLanded();

  // One thump as the card lands, and again if a refresh changes its mind.
  useEffect(() => {
    if (landed) verdictFeedback();
  }, [landed, status]);

  const { defaultLabel, rating } = BY_STATUS[status];
  const resolvedCondition = condition ?? rating;
  const meta = waiting
    ? { defaultLabel: 'Ride later', stamp: 'Ride later', bg: c.accent, ink: c.accentInk }
    : {
        defaultLabel,
        stamp: CONDITION_DISPLAY[resolvedCondition],
        ...c.condition[resolvedCondition],
      };

  const time = detail.time == null ? '' : `${detail.time}: `;
  const stars = score == null ? 0 : scoreToStars(score);

  const spokenMessage = [
    forTomorrow ? 'Tomorrow.' : '',
    meta.defaultLabel,
    label,
    score == null ? '' : `Ride score ${stars} out of 5 stars.`,
    detail.now,
    `${time}${detail.text}`,
    note,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <View
      style={styles.verdictWrap}
      accessibilityLiveRegion="polite"
      accessibilityRole={Platform.OS === 'web' ? 'region' : undefined}
      accessibilityLabel={Platform.OS === 'web' ? spokenMessage : undefined}
    >
      <BrutalCard variant="featured" style={styles.verdictCard}>
        <View style={styles.verdictClip}>
          <View style={[styles.headerBand, { backgroundColor: meta.bg }]}>
            <ThemedText style={[styles.conditionLabel, { color: meta.ink }]}>
              {forTomorrow ? `Tomorrow · ${meta.stamp}` : meta.stamp}
            </ThemedText>
            {score != null && (
              <StarRating
                rating={stars}
                shown={landed}
                size={17}
                color={meta.ink}
                emptyColor={withAlpha(meta.ink, 0.58)}
              />
            )}
          </View>

          <View style={styles.body}>
            <ThemedText accessibilityHint={meta.defaultLabel} style={styles.leadText}>
              {preventOrphans(label)}
            </ThemedText>
            <ThemedText style={styles.issueSentenceText}>
              {detail.now != null && `${preventOrphans(detail.now)} `}
              {time !== '' && (
                <ThemedText style={styles.detailTime}>{preventOrphans(time)}</ThemedText>
              )}
              {preventOrphans(detail.text)}
            </ThemedText>
            {note != null && (
              <View style={styles.windowRow}>
                <PlatformIcon icon={Clock} sf="clock" size={16} color={c.ink} />
                <ThemedText style={styles.windowLabel}>{preventOrphans(note)}</ThemedText>
              </View>
            )}
          </View>
        </View>
      </BrutalCard>
    </View>
  );
}

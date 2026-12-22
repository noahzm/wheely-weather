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
import { formatHourSpan } from '@/utils/timeFormat';
import { scoreToStars } from '@/utils/starRating';
import type { Condition, VerdictMessage } from '@/types/weather';
import { CONDITION_DISPLAY, formatIssuesAsSentence, formatVerdictDetail } from '@/domain';
import { withAlpha } from '@/utils/colors';
import { Clock } from './icons';
import { BrutalCard, CardBorderWidth, CardInnerRadius, PlatformIcon } from './primitives';
import { StarRating } from './star-rating';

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
    .replaceAll('dew ', 'dew\u00A0')
    .replaceAll('AQI ', 'AQI\u00A0');
  const lastSpaceIdx = glued.lastIndexOf(' ');
  if (lastSpaceIdx <= 0 || glued.indexOf(' ') === lastSpaceIdx) return glued;
  return `${glued.slice(0, lastSpaceIdx)}\u00A0${glued.slice(lastSpaceIdx + 1)}`;
}

function formatRecommendedTime(
  rideWindow: { startHour: number; endHour: number; tomorrow?: boolean } | null | undefined,
  timing?: string | null,
  ratedWindow?: { startHour: number; endHour: number; tomorrow?: boolean } | null,
): string | null {
  if (rideWindow) {
    const timeLabel = rideWindow.tomorrow ? 'Tomorrow' : 'Best ride';
    return `${timeLabel} · ${formatHourSpan(rideWindow.startHour, rideWindow.endHour)}`;
  }
  if (!timing && ratedWindow) {
    const prefix = ratedWindow.tomorrow ? 'Tomorrow' : 'Rated window';
    return `${prefix} · ${formatHourSpan(ratedWindow.startHour, ratedWindow.endHour)}`;
  }
  return timing ?? null;
}

const BY_STATUS = {
  yes: { defaultLabel: 'Ride day', rating: 'good' },
  maybe: { defaultLabel: 'Mixed conditions', rating: 'marginal' },
  no: { defaultLabel: 'Rest day', rating: 'bad' },
} as const satisfies Record<VerdictStatus, { defaultLabel: string; rating: Condition }>;

export function RideVerdict({
  status,
  message,
  label,
  score,
  condition,
  waiting = false,
  rideWindow,
  ratedWindow,
}: Readonly<{
  rideWindow?: { startHour: number; endHour: number; tomorrow?: boolean } | null;
  /** The hours the verdict was rated over (used to label no-go windows cleanly). */
  ratedWindow?: { startHour: number; endHour: number; tomorrow?: boolean } | null;
  status: VerdictStatus;
  /** The rating behind `status`; colors the card like the week list. Defaults per status. */
  condition?: Condition;
  message: VerdictMessage;
  label?: string;
  score?: number;
  /** Bad now, good later: the accent pink sets it apart from a go-now verdict. */
  waiting?: boolean;
  /** Kept for caller compatibility; entrance is driven by the parent Stagger wrapper. */
  entrance?: boolean;
}>) {
  const { c, styles } = useStyles();

  useEffect(() => {
    verdictFeedback(status);
  }, [status]);

  const { defaultLabel, rating } = BY_STATUS[status];
  const resolvedCondition = condition ?? rating;
  const meta = waiting
    ? { defaultLabel: 'Ride later', stamp: 'Ride later', bg: c.accent, ink: c.accentInk }
    : {
        defaultLabel,
        stamp: CONDITION_DISPLAY[resolvedCondition],
        ...c.condition[resolvedCondition],
      };

  const forTomorrow = !waiting && (rideWindow ?? ratedWindow)?.tomorrow === true;
  const headlineText = (label ?? message.lead).replace(/(, but|:)$/i, '').trim();
  const issuesSentence = formatIssuesAsSentence(message.issues);
  const detailSentence = label ? formatVerdictDetail(status, message) : issuesSentence;
  const recommendedTime = formatRecommendedTime(rideWindow, message.timing, ratedWindow);
  const stars = score == null ? 0 : scoreToStars(score);

  const spokenMessage = [
    forTomorrow ? 'Tomorrow.' : '',
    meta.defaultLabel,
    headlineText,
    score == null ? '' : `Ride score ${stars} out of 5 stars.`,
    detailSentence,
    recommendedTime ?? message.timing,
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
                size={17}
                color={meta.ink}
                emptyColor={withAlpha(meta.ink, 0.58)}
              />
            )}
          </View>

          <View style={styles.body}>
            <ThemedText accessibilityHint={meta.defaultLabel} style={styles.leadText}>
              {preventOrphans(headlineText)}
            </ThemedText>
            {detailSentence.length > 0 && (
              <ThemedText style={styles.issueSentenceText}>
                {preventOrphans(detailSentence)}
              </ThemedText>
            )}
            {recommendedTime != null && (
              <View style={styles.windowRow}>
                <PlatformIcon icon={Clock} sf="clock" size={16} color={c.ink} />
                <ThemedText style={styles.windowLabel}>
                  {preventOrphans(recommendedTime)}
                </ThemedText>
              </View>
            )}
          </View>
        </View>
      </BrutalCard>
    </View>
  );
}

/**
 * Centralized copywriting for the Wheely Weather app.
 * Separates human-readable strings from core weather logic.
 */

import { formatTemperature, formatWindSpeed, type TempUnit } from '../utils/temperature';
import { formatPercent, normalizePercent } from '../utils/percent';
import { fullHourLabel } from '../utils/timeFormat';
import type { KitReason, KitTiming, KitZone } from './kit-plan';

import type { Condition, RideStatus } from '@/types/weather';

/** djb2-style hash for deterministic, seed-varied picks. */
function seededHash(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    // `| 0` is an intentional 32-bit wrap (not Math.trunc) and charCodeAt hashes
    // per UTF-16 code unit — both are required for stable djb2 hash values.
    // eslint-disable-next-line unicorn/prefer-math-trunc, unicorn/prefer-code-point
    hash = (Math.imul(31, hash) + str.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

const VERDICT_LABELS: Record<RideStatus, readonly string[]> = {
  yes: [
    'Send it',
    'Party pace',
    'Go get lost',
    'Free miles',
    'Call in sick',
    'Take the long way',
    'Perfect, no notes',
    'Skip the meeting',
    'Go the pretty way',
    'Pack a sandwich and go',
  ],
  maybe: [
    'Character building',
    'Sketchy but doable',
    'For the devoted',
    'Flip a coin',
    'Type 2 fun',
    'Rideable, kinda',
    'It’s fine, kinda',
    'Definitely optional',
  ],
  // Only committed labels here: hedged phrasing ("Probably shouldn't") reads
  // wrong next to the definitive "Sit this one out" message body.
  no: [
    'Couch miles',
    'Wrench day',
    'Trainer weather',
    'Hard pass',
    'Stay in, wax your chain',
    'Keep it parked',
    'Not today',
    'The bike can wait',
  ],
};

/** The no-go headlines for dangerous days: ice, a storm or serious heat is no time for a joke. */
const HAZARD_LABELS: readonly string[] = ['Not today', 'Keep it parked', 'Hard pass'];

/** Headlines that only make sense on a workday, left out when the rated day is a weekend. */
const WEEKDAY_LABELS: ReadonlySet<string> = new Set(['Skip the meeting']);

/**
 * Headlines for the wait state: bad right now, but a rideable window later
 * today. The start time is in the headline so it can't read as "go now".
 */
const WAIT_LABELS: Record<Exclude<RideStatus, 'no'>, readonly ((time: string) => string)[]> = {
  yes: [
    (t) => `Roll out at ${t}`,
    (t) => `Coffee till ${t}`,
    (t) => `Snacks till ${t}`,
    (t) => `Wrench till ${t}`,
    (t) => `Putter till ${t}`,
  ],
  maybe: [
    (t) => `Coffee till ${t}`,
    (t) => `Snacks till ${t}`,
    (t) => `Wrench till ${t}`,
    (t) => `Putter till ${t}`,
  ],
};

/**
 * Picks a verdict badge label from a per-status pool, seeded by location and
 * day so different locations show different labels. Held for the whole day: an
 * hourly rotation changed the headline with no change in conditions, and left
 * the home screen widget (which keeps the label it was written with) out of
 * step with the app after the hour rolled over. `daysAhead` is how far off the
 * rated day is (1 when the verdict is for tomorrow), so a workday joke can skip
 * the weekend. `hazardous` keeps a dangerous no-go to the plain headlines.
 */
export function getVerdictLabel(
  status: RideStatus,
  location = '',
  {
    waitFrom = null,
    daysAhead = 0,
    hazardous = false,
  }: Readonly<{ waitFrom?: string | null; daysAhead?: number; hazardous?: boolean }> = {},
): string {
  const now = new Date();
  const day = Math.floor((now.getTime() - new Date(now.getFullYear(), 0, 1).getTime()) / 864e5);
  const seed = `${status}|${location}|${now.getFullYear()}|${day}`;
  if (waitFrom && status !== 'no') {
    const waitPool = WAIT_LABELS[status];
    return waitPool[seededHash(seed) % waitPool.length]?.(waitFrom) ?? '';
  }
  if (status === 'no' && hazardous) {
    return HAZARD_LABELS[seededHash(seed) % HAZARD_LABELS.length] ?? '';
  }
  const weekday = (now.getDay() + daysAhead) % 7;
  const isWeekend = weekday === 0 || weekday === 6;
  const pool = VERDICT_LABELS[status].filter((label) => !isWeekend || !WEEKDAY_LABELS.has(label));
  return pool[seededHash(seed) % pool.length] ?? '';
}

export const WEATHER_DESCRIPTIONS: Record<number, string> = {
  0: 'Clear skies',
  1: 'Mostly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Foggy',
  // Freezing fog leaves rime ice on the road, so it's named as such.
  48: 'Freezing fog',
  51: 'Light drizzle',
  53: 'Drizzle',
  55: 'Heavy drizzle',
  56: 'Light freezing drizzle',
  57: 'Freezing drizzle',
  61: 'Light rain',
  63: 'Rain',
  65: 'Heavy rain',
  66: 'Light freezing rain',
  67: 'Freezing rain',
  71: 'Light snow',
  73: 'Snow',
  75: 'Heavy snow',
  77: 'Snow grains',
  80: 'Light showers',
  81: 'Showers',
  82: 'Heavy showers',
  85: 'Light snow showers',
  86: 'Snow showers',
  95: 'Thunderstorm',
  96: 'Thunderstorm with hail',
  99: 'Severe thunderstorm',
};

/**
 * Phrase tiers are the condition ratings minus `good` — a good metric is not an
 * issue and has nothing to phrase. Deriving this from `Condition` rather than
 * restating it means a new rating cannot be added without the phrase tables
 * failing to compile.
 */
export type IssueTier = Exclude<Condition, 'good'>;

/**
 * The single rating -> phrase-tier mapping. Both issue-phrase call sites (the
 * verdict hero's chips in `ride-factors.ts` and the hourly drawer's reasons in
 * `forecastHelpers.ts`) must route through this, or the same rating ends up
 * described with different words in the two places — `fair` humidity reading
 * "Muggy" in the hero and "Humid" in the drawer. Returns null for `good`, which
 * callers use as the "no issue to report" signal.
 */
export const issuePhraseTier = (rating: Condition): IssueTier | null =>
  rating === 'good' ? null : rating;

const windLabel = (speed: number | string): string =>
  typeof speed === 'number' ? `${speed} mph` : speed;

// The National Weather Service calls 30–50% a "chance" and 60–70% "likely"; the
// marginal rain band (40–65%) straddles the two.
const LIKELY_CHANCE = 60;
const isLikely = (chance: number): boolean => normalizePercent(chance) >= LIKELY_CHANCE;

/**
 * Shared per-metric severity phrasing. Both the verdict hero's issue chips and
 * the hourly chart's reason drawer build from this table so the same metric is
 * always described with the same words.
 */
export const ISSUE_PHRASES = {
  ICY_ROADS: 'Icy roads',
  // Each tier's wording is calibrated to the numeric band that produces it (see
  // THRESHOLDS): the marginal band is the "caution" zone, so it must not share a
  // word with fair, or 24 mph sustained wind reads as "Breezy".
  WIND: (speed: number | string, tier: IssueTier): string => {
    const label = windLabel(speed);
    return {
      bad: `Dangerous wind (${label})`,
      poor: `Very windy (${label})`,
      marginal: `Windy (${label})`,
      fair: `Breezy (${label})`,
    }[tier];
  },
  GUSTS: (speed: number | string, tier: IssueTier): string => {
    const label = windLabel(speed);
    return {
      bad: `Dangerous gusts (${label})`,
      poor: `Strong gusts (${label})`,
      marginal: `Gusty (${label})`,
      fair: `Gusty (${label})`,
    }[tier];
  },
  RAIN: (chance: number, tier: IssueTier): string => {
    const pct = formatPercent(chance);
    return {
      bad: `Rain expected (${pct})`,
      poor: `Rain very likely (${pct})`,
      marginal: isLikely(chance) ? `Rain likely (${pct})` : `Chance of rain (${pct})`,
      fair: `Rain possible (${pct})`,
    }[tier];
  },
  // Used when the expected amount, not the chance, set the rating: a 70%
  // chance of a trace amount reads as sprinkles, not "Rain likely".
  LIGHT_RAIN: (chance: number, tier: IssueTier): string => {
    const pct = formatPercent(chance);
    if (tier === 'fair') return `Sprinkles possible (${pct})`;
    return isLikely(chance) ? `Light rain likely (${pct})` : `Chance of light rain (${pct})`;
  },
  // RAIN and LIGHT_RAIN for precipitation that falls as snow (isSnowy).
  SNOW: (chance: number, tier: IssueTier): string => {
    const pct = formatPercent(chance);
    return {
      bad: `Snow expected (${pct})`,
      poor: `Snow very likely (${pct})`,
      marginal: isLikely(chance) ? `Snow likely (${pct})` : `Chance of snow (${pct})`,
      fair: `Snow possible (${pct})`,
    }[tier];
  },
  LIGHT_SNOW: (chance: number, tier: IssueTier): string => {
    const pct = formatPercent(chance);
    if (tier === 'fair') return `Flurries possible (${pct})`;
    return isLikely(chance) ? `Light snow likely (${pct})` : `Chance of light snow (${pct})`;
  },
  HEAT: (tempLabel: string, tier: IssueTier): string =>
    ({
      bad: `Dangerous heat (${tempLabel})`,
      poor: `Very hot (${tempLabel})`,
      marginal: `Hot (${tempLabel})`,
      fair: `Warm (${tempLabel})`,
    })[tier],
  COLD: (tempLabel: string, tier: IssueTier): string =>
    ({
      bad: `Freezing (${tempLabel})`,
      poor: `Cold (${tempLabel})`,
      marginal: `Chilly (${tempLabel})`,
      fair: `Cool (${tempLabel})`,
    })[tier],
  // Rated bad from 40°F down. Not "freezing rain": that's rain freezing on
  // contact, which the weather codes report (and rate) separately. Snow from
  // freezing up melts on contact and soaks like rain, so it's named wet snow.
  COLD_RAIN: (tempLabel: string, pct: string, tier: IssueTier, snowy = false): string => {
    if (snowy) return `Wet snow (${tempLabel}, ${pct})`;
    return tier === 'bad'
      ? `Near-freezing rain (${tempLabel}, ${pct})`
      : `Cold rain risk (${tempLabel}, ${pct})`;
  },
  // The heat index hazard (heat and humidity together), which only rates poor:
  // from 103°F, where the NWS "danger" band starts, hence the word.
  HEAT_INDEX: (indexLabel: string): string => `Dangerous heat index (${indexLabel})`,
  HUMIDITY: (dewLabel: string, tier: IssueTier): string =>
    ({
      bad: `Oppressive humidity (dew ${dewLabel})`,
      poor: `Very humid (dew ${dewLabel})`,
      marginal: `Muggy (dew ${dewLabel})`,
      fair: `Humid (dew ${dewLabel})`,
    })[tier],
  // The US EPA's category names for each band (getAqiLabel), shortened to fit.
  AQI: (aqi: number, tier: IssueTier): string =>
    ({
      bad: aqi > 300 ? `Hazardous air (AQI ${aqi})` : `Very unhealthy air (AQI ${aqi})`,
      poor: `Unhealthy air (AQI ${aqi})`,
      marginal: `Air unhealthy for some (AQI ${aqi})`,
      fair: `Moderate air quality (AQI ${aqi})`,
    })[tier],
};

const GOOD_WIND_CLAUSE: Record<Condition, string> = {
  good: 'and the wind is behaving',
  fair: 'and breezy',
  marginal: 'and windy',
  poor: 'and windy',
  bad: 'and windy',
};

export const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

/** A day name inside a sentence: "tomorrow" and "next Tuesday", but still "Saturday". */
const midSentenceDay = (day: string): string =>
  /^(Tomorrow|Next)/.test(day) ? lowerFirst(day) : day;

export const STATUS_MESSAGES = {
  // Not "today": the verdict can be rating tomorrow's window after dark.
  THUNDERSTORM: 'Thunderstorms expected. Stay off the road.',
  // Only for the issuer's top severity: a tornado warning, not a flood watch.
  EXTREME_ALERT: (event: string) => `${event} in effect. Stay off the road.`,
  EXTREME_ALERT_NOW: 'Extreme weather alert',
  // The wind clause follows the wind's own rating, so a ride day with a fair
  // breeze doesn't claim a calm one above a chart that says "Breezy".
  GOOD: (tempLabel: string, cond: string, wind: Condition) =>
    `${tempLabel}, ${cond.toLowerCase()}, ${GOOD_WIND_CLAUSE[wind]}.`,
  MAYBE_IDEAL: 'On the edge of comfortable.',
  MAYBE_LEAD: 'Rideable, but:',
  LATER_GOOD: (time: string) => `Improves around ${time}`,
  NO_IDEAL: 'No good ride window right now.',
  NO_LEAD: 'Sit this one out:',
  CLEAR_UP: (time: string) => `Clears by ${time}`,
  BEST_WINDOW: (range: string) => `Best ${range}`,
  LEAST_BAD_WINDOW: (range: string) => `Least bad ${range}`,
  BETTER_TOMORROW: (range: string) => `Better tomorrow ${range}`,
  UNTIL: (time: string) => `Until ${time}`,
  NOW_TILL: (time: string) => `Now till ${time}`,
  // The rating is the hour outside, so a good later window doesn't read as "wait".
  NOW_BUT_BEST: (rating: string, range: string) => `${rating} now, best ${range}`,
  NEXT_GOOD_RIDE: (day: string, range: string) =>
    `Next good ride: ${midSentenceDay(day)}, ${range}`,
  RIGHT_NOW: (issue: string) => `Right now: ${issue}.`,
  KIT_TODAY: 'Today’s kit',
  KIT_TOMORROW: 'Tomorrow’s kit',
  // KIT_SICKOS is for unpleasant days only; KIT_ANYWAY covers the dangerous ones.
  KIT_ANYWAY: 'If you go anyway',
  KIT_SICKOS: 'For the sickos',
  KIT_FOR_HOUR: (time: string) => `Kit for ${time}`,
  KIT_ANYWAY_AT: (time: string) => `If you go at ${time}`,
  // Past today the day matters most, and the card under the heading has the hours.
  KIT_FOR_DAY: (day: string) => `${day}’s kit`,
  KIT_ANYWAY_ON: (day: string) => `If you go ${midSentenceDay(day)}`,
  TOMORROW_WINDOW: (range: string) => `Tomorrow ${range}`,
};

/**
 * Gear tips return a structured shape so the UI can render glanceable rows.
 * Each tip yields { items: [{ icon, label }] }.
 * Ride Kit is clothing-only: no hydration, food, or route guidance. Sleeve
 * and leg lengths are made explicit in labels so the rider sees the decision
 * at a glance. `outer` marks the warmth and wind layers, of which a kit takes
 * one (see mergeTipItems in gear.ts); rain layers aren't marked, since a
 * jacket worn for warmth doesn't keep the rain out.
 */
export const GEAR_TIPS = {
  CASUAL: {
    FREEZING: {
      items: [
        { slot: 'top', icon: 'LongSleeveShirt', label: 'Thermal base layer' },
        { icon: 'Jacket', label: 'Insulated jacket', outer: true },
        { slot: 'bottom', icon: 'Pants', label: 'Long pants' },
        { icon: 'Hand', label: 'Insulated gloves' },
        { icon: 'WoolCap', label: 'Wool cap and ear coverage' },
      ],
    },
    COLD: {
      items: [
        { slot: 'top', icon: 'LongSleeveShirt', label: 'Long-sleeve top' },
        { icon: 'Jacket', label: 'Jacket', outer: true },
        { slot: 'bottom', icon: 'Pants', label: 'Long pants' },
        { icon: 'Hand', label: 'Gloves' },
        { icon: 'WoolCap', label: 'Wool cap' },
      ],
    },
    COOL: {
      items: [
        { slot: 'top', icon: 'LongSleeveShirt', label: 'Long sleeves or hoodie' },
        { slot: 'bottom', icon: 'Pants', label: 'Pants or heavier shorts' },
        // Under 55°F a rider's own speed makes bare fingers numb.
        { icon: 'Hand', label: 'Light gloves' },
      ],
    },
    MILD_COOL: {
      items: [
        {
          slot: 'top',
          icon: 'Shirt',
          label: 'Short or light long sleeve',
        },
        { slot: 'bottom', icon: 'CasualShorts', label: 'Shorts or light pants' },
      ],
    },
    HOT: {
      items: [
        { slot: 'top', icon: 'Shirt', label: 'Short-sleeve top' },
        { slot: 'bottom', icon: 'CasualShorts', label: 'Shorts' },
      ],
    },
    SCORCHING: {
      items: [
        { slot: 'top', icon: 'Shirt', label: 'Light short-sleeve top' },
        { slot: 'bottom', icon: 'CasualShorts', label: 'Shorts' },
      ],
    },
    NEUTRAL: {
      items: [
        { slot: 'top', icon: 'Shirt', label: 'Short-sleeve top' },
        { slot: 'bottom', icon: 'CasualShorts', label: 'Shorts' },
      ],
    },
    TEMP_SWING: {
      items: [{ icon: 'Thermometer', label: 'Removable layer', outer: true }],
    },
    RAIN_HIGH: {
      items: [{ icon: 'Jacket', label: 'Rain jacket' }],
    },
    RAIN_POSSIBLE: {
      items: [{ icon: 'Jacket', label: 'Quick-dry layer' }],
    },
    WET_ROADS: {
      items: [{ icon: 'Jacket', label: 'Splash jacket' }],
    },
    WINDY: {
      items: [{ icon: 'Jacket', label: 'Windbreaker', outer: true }],
    },
    UV_EXTREME: {
      items: [
        { icon: 'Sunscreen', label: 'Sunscreen' },
        { icon: 'Glasses', label: 'Sunglasses' },
      ],
    },
    UV_HIGH: {
      items: [{ icon: 'Sunscreen', label: 'Sunscreen' }],
    },
    MUGGY: {
      items: [{ slot: 'top', icon: 'Shirt', label: 'Wicking top' }],
    },
  },
  PRO: {
    FREEZING: {
      items: [
        { icon: 'LongSleeveShirt', label: 'Thermal base layer' },
        { icon: 'CyclingJacket', label: 'Insulated jacket', outer: true },
        { slot: 'bottom', icon: 'BibTights', label: 'Winter bib tights' },
        { icon: 'ShoeCovers', label: 'Shoe covers' },
        { icon: 'CyclingGloves', label: 'Heavy full-finger gloves' },
        { icon: 'Balaclava', label: 'Ear and face coverage' },
      ],
    },
    COLD: {
      items: [
        { icon: 'LongSleeveShirt', label: 'Long-sleeve base layer' },
        { slot: 'top', icon: 'LongSleeveJersey', label: 'Long-sleeve jersey' },
        { slot: 'bottom', icon: 'BibTights', label: 'Thermal bib tights' },
        { icon: 'CyclingGloves', label: 'Full-finger gloves' },
        { icon: 'CyclingJacket', label: 'Vest or jacket', outer: true },
        // Ears go first at speed in the cold; a thin cap fits under a helmet.
        { icon: 'WoolCap', label: 'Skull cap or headband' },
      ],
    },
    COOL: {
      items: [
        { slot: 'top', icon: 'Jersey', label: 'Short-sleeve jersey' },
        { slot: 'bottom', icon: 'BibShorts', label: 'Bib shorts' },
        { icon: 'ArmWarmers', label: 'Arm warmers' },
        { icon: 'KneeWarmers', label: 'Knee warmers' },
        { icon: 'Gilet', label: 'Gilet', outer: true },
        { icon: 'CyclingGloves', label: 'Light full-finger gloves' },
      ],
    },
    MILD_COOL: {
      items: [
        { slot: 'top', icon: 'Jersey', label: 'Short-sleeve jersey' },
        { slot: 'bottom', icon: 'BibShorts', label: 'Bib shorts' },
        { icon: 'ArmWarmers', label: 'Arm warmers' },
      ],
    },
    HOT: {
      items: [
        { slot: 'top', icon: 'Jersey', label: 'Lightweight jersey' },
        { slot: 'bottom', icon: 'BibShorts', label: 'Bib shorts' },
      ],
    },
    SCORCHING: {
      items: [
        { slot: 'top', icon: 'Jersey', label: 'Lightweight jersey' },
        { slot: 'bottom', icon: 'BibShorts', label: 'Bib shorts' },
      ],
    },
    NEUTRAL: {
      items: [
        { slot: 'top', icon: 'Jersey', label: 'Short-sleeve jersey' },
        { slot: 'bottom', icon: 'BibShorts', label: 'Bib shorts' },
      ],
    },
    TEMP_SWING: {
      items: [{ icon: 'Gilet', label: 'Gilet', outer: true }],
    },
    RAIN_HIGH: {
      items: [
        { icon: 'CyclingJacket', label: 'Rain jacket' },
        { icon: 'ShoeCovers', label: 'Shoe covers' },
      ],
    },
    RAIN_POSSIBLE: {
      items: [{ icon: 'CyclingJacket', label: 'Packable rain shell' }],
    },
    WET_ROADS: {
      items: [
        { icon: 'ShoeCovers', label: 'Shoe covers' },
        { icon: 'CyclingJacket', label: 'Rain shell' },
      ],
    },
    WINDY: {
      items: [{ icon: 'Gilet', label: 'Wind vest', outer: true }],
    },
    UV_EXTREME: {
      items: [
        { icon: 'Sunscreen', label: 'Sunscreen' },
        { icon: 'CyclingGlasses', label: 'Sunglasses' },
      ],
    },
    UV_HIGH: {
      items: [{ icon: 'Sunscreen', label: 'Sunscreen' }],
    },
    MUGGY: {
      items: [{ icon: 'BaseLayer', label: 'Mesh base layer' }],
    },
  },
};

/** What's falling, for the precipitation sticker: snow when every hour of it is snowy. */
export type PrecipKind = 'Rain' | 'Snow';

// Rain and daylight notes render as stickers beside the "Hour by hour" title, so
// keep each to ~20 characters: longer ones wrap and push the chart down.
export const RAIN_MESSAGES = {
  CLEARING: (time: string) => `Clears by ${time}`,
  CLEARING_TOMORROW: (time: string) => `Clears tomorrow ${time}`,
  THROUGHOUT: (kind: PrecipKind) => `${kind} throughout`,
  WINDOW: (start: string, end: string, kind: PrecipKind) => `${kind} ${start}–${end}`,
  WINDOW_TOMORROW: (start: string, end: string, kind: PrecipKind) =>
    `${kind} tomorrow ${start}–${end}`,
  LATER: (time: string, kind: PrecipKind) => `${kind} after ${time}`,
  LATER_TOMORROW: (time: string, kind: PrecipKind) => `${kind} after ${time} tomorrow`,
};

export const DAYLIGHT_MESSAGES = {
  DARK_WARNING: 'After dark: lights on',
  BEFORE_SUNRISE: 'Before sunrise: lights on',
  // The week list's Today pill once no daylight is left to ride in.
  DAY_DONE: 'Done',
  DAY_DONE_A11Y: 'no daylight left to ride',
};

export const ALERT_MESSAGES = {
  // Worded after the NWS heat index bands: from 103°F heat exhaustion is likely
  // and heat stroke possible; 90–103°F, exhaustion is possible with exertion.
  // The alert reads the current conditions, while the verdict may rate a
  // cooler window later ("Ride at 7 PM"), so it says to wait, not "no ride".
  HEAT_EXTREME: (indexLabel: string) =>
    `Heat index ${indexLabel}. Heat exhaustion likely and heat stroke possible. Don’t ride until it cools.`,
  HEAT_WARNING: (indexLabel: string) =>
    `Heat index ${indexLabel}. Heat exhaustion possible on a hard ride. Wait for it to cool, or ride indoors.`,
};

/** Capitalizes the first character of a string, preserving the remainder. */
function capitalizeFirst(text: string): string {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
}

/**
 * Formats a list of verdict issue phrases into a natural-language sentence,
 * capitalizing the first letter, lowercasing non-initial phrases, and joining
 * with commas and an Oxford comma before the final "and".
 *
 * Examples:
 * - `['fog']` -> `"Fog."`
 * - `['fog', 'rain likely']` -> `"Fog and rain likely."`
 * - `['fog', 'windy', 'rain likely']` -> `"Fog, windy, and rain likely."`
 */
export function formatIssuesAsSentence(issues: readonly string[]): string {
  const first = issues[0];
  if (!first) return '';
  if (issues.length === 1) {
    return `${capitalizeFirst(first)}.`;
  }
  // Capitalize the first item for sentence start, and lowercase leading letters
  // of subsequent items (e.g. "Dangerous heat" -> "dangerous heat").
  const formatted = issues.map((item, idx) => {
    if (idx === 0) return capitalizeFirst(item);
    return item.charAt(0).toLowerCase() + item.slice(1);
  });
  if (formatted.length === 2) {
    return `${formatted[0]} and ${formatted[1]}.`;
  }
  const last = formatted.at(-1);
  const rest = formatted.slice(0, -1).join(', ');
  return `${rest}, and ${last}.`;
}

/** Ride length settings copy, shared by the iOS and web forms. */
export const RIDE_LENGTH_MESSAGES = {
  // The section holds night riding too, so only the row is named for the length.
  SECTION: 'Your ride',
  ROW: 'Ride length',
  NIGHT_RIDING: 'Night riding',
  FOOTER: (nightRiding = false) =>
    nightRiding
      ? 'Includes hours before sunrise and after sunset in each day’s recommended ride window and kit guide. Bring front and rear lights after dark.'
      : 'Sets how long each day’s ride window is, and the hours your kit covers. All day uses every daylight hour, for tours and bikepacking. Turn on night riding to include hours after dark.',
  /** The kit card's link to the setting: "3-hour ride", "All-day ride". */
  CHIP: (hours: number | 'allDay') => (hours === 'allDay' ? 'All-day ride' : `${hours}-hour ride`),
};

/** Row labels down the kit card: body zones head to toe, then the shelves. */
export const KIT_ZONE_LABELS: Record<KitZone | 'pack' | 'prep', string> = {
  head: 'Head',
  torso: 'Torso',
  arms: 'Arms',
  hands: 'Hands',
  legs: 'Legs',
  feet: 'Feet',
  pack: 'Pack',
  prep: 'Before you go',
};

/** Why an item is in the kit: "46° start", "17 mph wind", "40% chance of rain". */
export function formatKitReason(reason: KitReason, unit: TempUnit): string {
  switch (reason.kind) {
    case 'cold': {
      const temperature = formatTemperature(reason.temperature, unit);
      if (reason.when === 'low') return `Low of ${temperature}`;
      return `${temperature} ${reason.when}`;
    }
    case 'swing': {
      // A difference, not a reading: no 32° offset in Celsius.
      const degrees = unit === 'celsius' ? (reason.degrees * 5) / 9 : reason.degrees;
      return `${Math.round(degrees)}° swing`;
    }
    case 'rain': {
      return `${Math.round(reason.chance)}% chance of ${reason.snow ? 'snow' : 'rain'}`;
    }
    case 'wetRoads': {
      return 'Wet roads';
    }
    case 'wind': {
      return `${formatWindSpeed(reason.speed, unit)} ${reason.gusts ? 'gusts' : 'wind'}`;
    }
    case 'uv': {
      return `UV ${Math.round(reason.index)}`;
    }
    case 'muggy': {
      return `${formatTemperature(reason.dewpoint, unit)} dew point`;
    }
  }
}

/** When a removable piece is worn: "Off by 11 AM", "Off 10 AM–5 PM". */
export function formatKitTiming(timing: KitTiming): string {
  switch (timing.kind) {
    case 'offBy': {
      return `Off by ${fullHourLabel(timing.hour)}`;
    }
    case 'offBetween': {
      return `Off ${fullHourLabel(timing.from)}–${fullHourLabel(timing.to)}`;
    }
    case 'onBy': {
      return `On by ${fullHourLabel(timing.hour)}`;
    }
    case 'only': {
      return `${fullHourLabel(timing.from)}–${fullHourLabel(timing.to)} only`;
    }
  }
}

/**
 * Home climate settings copy, shared by the iOS and web forms so they can't
 * drift apart. Ranges are the temperatures that still rate a ride day.
 */
export const PIN_MESSAGES = {
  FULL_TITLE: (max: number) => `All ${max} pins are taken.`,
  FULL_HINT: 'Unpin a place to make room.',
};

export const CLIMATE_MESSAGES = {
  // The section is titled "Home climate", so rows don't repeat "home".
  TOGGLE: 'Adapt ratings',
  LOCATION: 'Location',
  // Under the saved places in Search, where the house button had no explanation.
  HOUSE_NOTE: 'Tap the house to make a place your home climate. It tunes every rating.',
  QUESTION: 'How often do you ride outside?',
  // Names the place turning it on would use: "current location" read as GPS,
  // but it's whatever place the forecast is showing.
  HINT_OFF: (place: string | null) =>
    place
      ? `Tunes ratings to ${place}’s climate, hot or cold. How much depends on how often you ride outside.`
      : 'Tunes ratings to your climate, hot or cold. Pick a place first, then turn this on.',
  BASIS: (place: string) => `Based on the last 30 days in ${place}.`,
  AUTO_FROM_SEARCH: 'Set from the first place you searched. Tap Location to change it.',
  STANDARD: (range: string) => `The standard range applies: ride days run ${range}.`,
  NO_SHIFT: (range: string) =>
    `Your home’s weather is close to the standard, so ride days run ${range}.`,
  SHIFTED: (range: string, normal: string) =>
    `Ride days run ${range} for you (normally ${normal}).`,
  HUMIDITY: (dew: string, normal: string) =>
    `Humid days stay rideable up to a ${dew} dew point (normally ${normal}).`,
};

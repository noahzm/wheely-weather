import '@/global.css';

import { Platform } from 'react-native';

// Body text is the system font (San Francisco on iOS), matching native
// chrome; bold comes from FontWeightBold, not a separate family.
const SANS_FONT = 'System';
const SANS_BOLD_FONT = 'System';

// Runtime family names also match the PostScript names used by UIKit.
export const HEADING_FONT = 'NationalPark-Bold';
export const POSTER_FONT = 'NationalPark-ExtraBold';
export const POSTER_LIGHT_FONT = 'NationalPark-SemiBold';

interface WheelyConditionColors {
  good: { bg: string; ink: string };
  fair: { bg: string; ink: string };
  marginal: { bg: string; ink: string };
  poor: { bg: string; ink: string };
  bad: { bg: string; ink: string };
}

export interface WheelyPalette {
  background: string;
  paper: string;
  ink: string;
  mutedInk: string;
  /** Outlines: cards, chips, pills, buttons. */
  border: string;
  /** Hairlines inside a card: row and tile separators, chart gridlines. */
  divider: string;
  /** The hard offset shadow under cards, badges and stickers. */
  shadow: string;
  primary: string;
  primaryInk: string;
  accent: string;
  /** Text/icon color for content rendered on an `accent` background. */
  accentInk: string;
  success: string;
  warning: string;
  error: string;
  link: string;
  condition: WheelyConditionColors;
}

/**
 * Authentic Risograph ink palette (stencil.wiki/wiki/Category:Riso_inks):
 * uncoated warm cotton paper (`#F9F5EB` page, `#FFFDF8` card stock) with Riso
 * Black (`#1A1A1A`) keylines and a 2px flat ink offset. Dark mode uses matte
 * charcoal (`#151513` page, `#1F1E1A` card stock) with warm bone ink.
 *
 * Condition fills map directly to standard Riso drum inks with Riso Black ink
 * overprinted on top (all passing WCAG AA):
 * - Good: Green `#00A95C`
 * - Fair: Cornflower `#62A8E5`
 * - Iffy: Sunflower `#FFB511`
 * - Poor: Orange `#FF6C2F`
 * - Bad: Bright Red `#F15060`
 * - Accent ("when to go" / best bet / wait): Fluorescent Pink `#FF48B0`
 *
 * The home screen widget keeps a copy in targets/widget/WidgetTheme.swift.
 */
export const WheelyTheme: { light: WheelyPalette; dark: WheelyPalette } = {
  light: {
    background: '#F9F5EB',
    paper: '#FFFDF8',
    ink: '#1A1A1A',
    mutedInk: '#545149',
    border: '#1A1A1A',
    divider: '#DDD6C5',
    shadow: '#1A1A1A',
    primary: '#1A1A1A',
    primaryInk: '#FFFDF8',
    accent: '#FF48B0',
    accentInk: '#1A1A1A',
    success: '#00A95C',
    warning: '#FFB511',
    error: '#F15060',
    link: '#3255A4',
    condition: {
      good: { bg: '#00A95C', ink: '#1A1A1A' },
      fair: { bg: '#62A8E5', ink: '#1A1A1A' },
      marginal: { bg: '#FFB511', ink: '#1A1A1A' },
      poor: { bg: '#FF6C2F', ink: '#1A1A1A' },
      bad: { bg: '#F15060', ink: '#1A1A1A' },
    },
  },
  dark: {
    background: '#151513',
    paper: '#1F1E1A',
    ink: '#F5EFE0',
    mutedInk: '#A8A292',
    border: '#4D4A40',
    divider: '#312F28',
    shadow: '#4D4A40',
    primary: '#F5EFE0',
    primaryInk: '#151513',
    accent: '#FF48B0',
    accentInk: '#151513',
    success: '#00A95C',
    warning: '#FFB511',
    error: '#F15060',
    link: '#62A8E5',
    condition: {
      good: { bg: '#00A95C', ink: '#151513' },
      fair: { bg: '#62A8E5', ink: '#151513' },
      marginal: { bg: '#FFB511', ink: '#151513' },
      poor: { bg: '#FF6C2F', ink: '#151513' },
      bad: { bg: '#F15060', ink: '#151513' },
    },
  },
};

/**
 * Colors for the home screen's animated vector Risograph scenes, drawn from
 * official Stencil Wiki Riso drum inks (Medium Blue, Federal Blue, Violet,
 * Fluorescent Pink, Green, Teal, Sunflower, Orange, Bright Red, Black).
 *
 * The home screen widget keeps a copy in targets/widget/WidgetScene.swift.
 */
export const SceneColors = {
  /** Riso Medium Blue (`#3255A4`): clear ride day sky. */
  skyTop: '#3255A4',
  sky: '#3255A4',
  skyHorizon: '#3255A4',
  /** Riso Violet (`#9D7AD2`): partly cloudy / breezy sky. */
  partlySky: '#9D7AD2',
  /** Riso Federal Blue (`#3D5588`): rain / overcast sky. */
  rainSkyTop: '#3D5588',
  rainSky: '#3D5588',
  rainSkyHorizon: '#3D5588',
  /** Riso Orange (`#FF6C2F`): scorching heat sky. */
  heatSkyTop: '#FF6C2F',
  heatSky: '#FF6C2F',
  heatSkyHorizon: '#FF6C2F',
  /** Riso Sunflower & Kelly/Olive accents for parched heat hills. */
  heatHillsTop: '#FFB511',
  heatHillsBottom: '#D48A08',
  /** Riso Cornflower (`#62A8E5`): secondary blue accent. */
  cornflower: '#62A8E5',
  /** Riso Bright Red (`#F15060`): caps, bike frames, storm sky. */
  brightRed: '#F15060',
  /** Riso Kelly Green (`#67B346`): bright tree foliage & hill highlight. */
  kellyGreen: '#67B346',
  road: '#1A1A1A',
  roadMarking: '#F9F5EB',
  wetRoad: '#252B36',
  roadReflection: '#DDD6C5',
  /** Riso Black keyline and halftone ink. */
  outline: '#1A1A1A',
  /** Riso Fluorescent Pink (`#FF48B0`): distant mountain ridge. */
  ridgePink: '#FF48B0',
  /** Riso Sunflower (`#FFB511`): sun, lightning, warm doorway. */
  sunCore: '#FFE800',
  sun: '#FFB511',
  sunEdge: '#FF6C2F',
  sunGlowCore: '#FFE800',
  sunGlow: '#FF6C2F',
  cloud: '#F9F5EB',
  cloudRim: '#EFE8D6',
  cloudShade: '#DDD6C5',
  rainCloud: '#F9F5EB',
  rainCloudRim: '#E5DEC9',
  rainCloudShade: '#3D5588',
  rain: '#F9F5EB',
  /** Riso Green (`#00A95C`) hills. */
  hillsTop: '#00A95C',
  hillsBottom: '#00838A',
  /** Riso Teal (`#00838A`) wet hills. */
  wetHillsTop: '#00838A',
  wetHillsBottom: '#006268',
  /** Fog: Riso Federal Blue sky with uncoated cream mist. */
  fogSkyTop: '#3D5588',
  fogSky: '#3D5588',
  fogSkyHorizon: '#3D5588',
  fog: '#F9F5EB',
  fogHillsTop: '#00838A',
  fogHillsBottom: '#3D5588',
  /** Riso Bright Red (`#F15060`) storm sky. */
  stormSkyTop: '#F15060',
  stormSky: '#F15060',
  stormSkyHorizon: '#F15060',
  stormCloud: '#F9F5EB',
  stormCloudRim: '#EFE8D6',
  stormCloudShade: '#1A1A1A',
  lightningGlow: '#FFE800',
  /** Riso Federal Blue (`#3D5588`) snow sky and uncoated cream hills. */
  snowSkyTop: '#3D5588',
  snowSky: '#3D5588',
  snowSkyHorizon: '#3D5588',
  snowCloud: '#F9F5EB',
  snowCloudRim: '#EFE8D6',
  snowCloudShade: '#62A8E5',
  snow: '#FFFDF8',
  snowHillsTop: '#F9F5EB',
  snowHillsBottom: '#DDD6C5',
  /** Night skies: each day ink printed over black, dark enough for `ink` lettering. */
  nightSky: '#2C3270',
  nightPartlySky: '#4B3B7C',
  nightRainSky: '#2F3C62',
  nightSnowSky: '#34466F',
  nightStormSky: '#6B2A45',
  nightHeatSky: '#7A3036',
  /** Text on the saturated Riso print sky: warm uncoated paper cream. */
  ink: '#FFFDF8',
  mutedInk: '#F5EFE0',
} as const;

/**
 * Keys of WheelyPalette that resolve to a single color string (excludes the
 * nested `condition` map). Use this as the prop type for components that accept
 * a palette color by name (e.g. ThemedText).
 */
export type ThemeColor = keyof Omit<WheelyPalette, 'condition'>;

// Keep controls and forecast details in the system sans. Reserve italic for the verdict.
export const Fonts = Platform.select({
  web: {
    body: 'var(--font-body)',
    heading: 'var(--font-heading)',
    display: 'var(--font-display)',
    city: 'var(--font-city)',
    bold: 'var(--font-bold)',
    section: 'var(--font-section)',
    poster: 'var(--font-poster)',
    posterLight: 'var(--font-poster-light)',
  },
  default: {
    body: SANS_FONT,
    heading: SANS_FONT,
    display: SANS_FONT,
    city: SANS_BOLD_FONT,
    bold: SANS_BOLD_FONT,
    section: HEADING_FONT,
    poster: POSTER_FONT,
    posterLight: POSTER_LIGHT_FONT,
  },
});

/**
 * The two emphasis weights; everything else is regular ('400'). The system
 * font picks its face from the weight alone, so every Fonts.bold and
 * Fonts.city use must set one.
 *
 * Bold is for what a screen is about: page titles, section titles, the
 * verdict headline. Semibold is for emphasis inside a section: day names,
 * temperatures, values, rating chips, readout leads, small-caps labels.
 * Bolding both tiers flattened the hierarchy.
 */
export const FontWeightBold = '700' as const;
export const FontWeightSemibold = '600' as const;

// Each static cut is registered separately. Use its own weight without synthesis.
export const SectionText = {
  fontFamily: Fonts.section,
  fontWeight: '400',
  letterSpacing: -0.35,
} as const;

export const PosterText = {
  fontFamily: Fonts.poster,
  fontWeight: '400',
  letterSpacing: -0.65,
} as const;

export const PosterLightText = {
  ...SectionText,
  fontFamily: Fonts.posterLight,
  letterSpacing: 0,
} as const;

/**
 * Field names, rating words and hour ticks: small bold capitals, tracked out
 * so they read as labels beside the poster type. Pair with Type.micro.
 */
export const LabelText = {
  fontFamily: Fonts.bold,
  fontWeight: FontWeightBold,
  textTransform: 'uppercase',
  letterSpacing: 1,
} as const;

/**
 * Lines numbers up in columns (week temperatures, Right now values) and keeps
 * a readout from shifting width as its digits change while the chart scrubs.
 */
export const TabularNumbers = { fontVariant: ['tabular-nums'] } as const;

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

/**
 * Typography scale. Text sizes follow iOS's own text styles so the home screen
 * sits flush with the native Settings and Search screens. Every
 * on-screen fontSize/lineHeight pairs one of these — do not hardcode sizes in
 * component styles. Sizes rank by role: the verdict headline outranks section
 * titles, which outrank the Right now values beneath them.
 */
export const Type = {
  /** stickers, hour ticks, compact chips, small-caps labels, list footers (iOS footnote) */
  micro: { fontSize: 13, lineHeight: 16 },
  /** secondary text: labels, notes, readouts, buttons (iOS subheadline) */
  small: { fontSize: 15, lineHeight: 20 },
  /** body text, list rows, week rating chips (iOS body) */
  body: { fontSize: 17, lineHeight: 22 },
  /** display: the week's day names */
  dayTitle: { fontSize: 18, lineHeight: 22 },
  /** display: section titles */
  heading: { fontSize: 22, lineHeight: 26 },
  /** display: big numerics, the Right now values */
  stat: { fontSize: 28, lineHeight: 34 },
  /** display: the verdict headline */
  headline: { fontSize: 36, lineHeight: 40 },
  /** display: page titles (web; native sets the same size on its large title) */
  subtitle: { fontSize: 34, lineHeight: 40 },
  display: { fontSize: 42, lineHeight: 46 },
} as const;

/**
 * Corner radius scale for crisp ink-ruled paper cards: `card` is a tight
 * bookplate corner (`10px`), `small` is for stamps and nested pills (`6px`),
 * and `pill` covers round buttons and bottom nav capsules.
 */
export const Radius = {
  none: 0,
  /** nested elements and stamps inside a card */
  small: 6,
  card: 10,
  pill: 999,
} as const;

export const MaxContentWidth = 800;

/** Font scale past which side-by-side labels stack, before they break mid-word. */
export const LARGE_TEXT_SCALE = 1.3;
export const TRANSPARENT = 'transparent' as const;

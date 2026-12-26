import { StyleSheet, View } from 'react-native';
import {
  Button,
  ContentUnavailableView,
  Host,
  HStack,
  Image,
  Label,
  List,
  ProgressView,
  Section,
  Spacer,
  SwipeActions,
  Text,
  VStack,
} from '@expo/ui/swift-ui';
import {
  accessibilityAddTraits,
  accessibilityHidden,
  Animation,
  animation,
  background,
  bold,
  buttonStyle,
  contentShape,
  controlSize,
  disabled,
  foregroundStyle,
  labelStyle,
  lineLimit,
  listStyle,
  scrollContentBackground,
  scrollDismissesKeyboard,
  shapes,
  tag,
} from '@expo/ui/swift-ui/modifiers';

import { Spacing, TRANSPARENT } from '@/constants/theme';
import { CLIMATE_MESSAGES, PIN_MESSAGES } from '@/domain';
import { PINS_MAX } from '@/services/locationStorage';
import { useColorSchemeName, useWheelyColors } from '@/hooks/use-theme';

import {
  homeAccessibilityLabel,
  houseNoteSection,
  isActive,
  isHome,
  isPinned,
  pinAccessibilityLabel,
  placeKey,
  type LocationSection,
  type RowItem,
} from '@/utils/locationRows';
import type { PlaceVerdict } from '@/services/placeVerdict';

import { type LocationSearchListProps } from './location-search-list.types';

function hasSubtitle(item: RowItem): boolean {
  return !!item.displayName && !item.displayName.startsWith(item.label);
}

function LocationRowTexts({
  item,
  active = false,
  withSubtitle = false,
}: Readonly<{
  item: RowItem;
  /** The location the forecast is showing; carried by weight as well as colour. */
  active?: boolean;
  /**
   * Only search results show the subtitle. It disambiguates two same-named
   * cities while you are choosing between them; once a place is saved you
   * picked it deliberately, and "United States" under every US row is noise.
   */
  withSubtitle?: boolean;
}>) {
  const labelModifiers = active ? [bold()] : [];

  if (withSubtitle && hasSubtitle(item)) {
    return (
      <VStack alignment="leading" spacing={2}>
        <Text modifiers={labelModifiers}>{item.label}</Text>
        <Text modifiers={[foregroundStyle({ type: 'hierarchical', style: 'secondary' })]}>
          {item.displayName}
        </Text>
      </VStack>
    );
  }

  return <Text modifiers={labelModifiers}>{item.label}</Text>;
}

/**
 * A saved place's verdict at a glance: a dot in the card's color (pink while
 * waiting) and its headline. Color is never the only cue; the label says it.
 */
function PlaceVerdictBadge({ verdict }: Readonly<{ verdict: PlaceVerdict | null }>) {
  const c = useWheelyColors();
  // Rendered unconditionally (SwiftUI Button children can't be conditional);
  // a place with no cached forecast simply shows nothing.
  if (!verdict) return null;
  const dot = verdict.waiting ? c.accent : c.condition[verdict.condition].bg;
  return (
    <HStack spacing={5}>
      <Image
        systemName="circle.fill"
        size={9}
        modifiers={[foregroundStyle(dot), accessibilityHidden(true)]}
      />
      <Text
        modifiers={[foregroundStyle({ type: 'hierarchical', style: 'secondary' }), lineLimit(1)]}
      >
        {verdict.label}
      </Text>
    </HStack>
  );
}

/**
 * A saved place: tap to show its forecast; house and pin buttons set it as the
 * home climate and keep it in the list. Home is set here, where places are
 * managed (as on web), and Settings › Home climate links back to it. Both stay
 * inline rather than behind a swipe because a swipe action's glyph is forced
 * white by SwiftUI, and white cannot sit on the accent (1.6:1); on the row
 * itself the accent reads at ~11.8:1. Removing a recent place is a swipe, as
 * in Apple's lists: white on the system red reads, and a third button left no
 * room for the verdict.
 */
function PinnableRow({
  item,
  busy,
  pinned,
  home,
  active,
  verdict,
  onSelect,
  onTogglePin,
  onToggleHome,
  onRemoveRecent,
}: Readonly<{
  item: RowItem;
  busy: boolean;
  pinned: boolean;
  home: boolean;
  active: boolean;
  verdict: PlaceVerdict | null;
  onSelect: () => void;
  onTogglePin: () => void;
  onToggleHome: () => void;
  onRemoveRecent?: () => void;
}>) {
  const c = useWheelyColors();
  const scheme = useColorSchemeName();
  // On dark backgrounds, c.accent (#F1BDF2) provides ~13:1 contrast.
  // On light backgrounds (#FFFFFF), c.accent has only 1.58:1 contrast (fails Apple HIG 3:1+);
  // c.ink (#000000) provides crisp 21:1 contrast for active checkmark and pinned pin.
  const activeGlyphColor = scheme === 'dark' ? c.accent : c.ink;

  const row = (
    <HStack alignment="center">
      <Button
        modifiers={[
          buttonStyle('plain'),
          disabled(busy),
          ...(active ? [accessibilityAddTraits(['isSelected'])] : []),
        ]}
        onPress={onSelect}
      >
        <HStack alignment="center" modifiers={[contentShape(shapes.rectangle())]}>
          <LocationRowTexts item={item} active={active} />
          <Spacer />
          <PlaceVerdictBadge verdict={verdict} />
          {/* A checkmark is the native idiom for the selected row, and it does not
              fight the group's own rounding or separators the way a stroked
              outline does. Always rendered so rows keep a stable width; it is
              simply invisible for the locations that are not on screen. */}
          <Image
            systemName="checkmark"
            size={15}
            modifiers={[
              foregroundStyle(active ? activeGlyphColor : TRANSPARENT),
              accessibilityHidden(true),
            ]}
          />
        </HStack>
      </Button>
      {/* No controlSize('small') here: at the default size these clear the 44pt
          minimum, which the previous 15pt icon buttons did not. Colour carries
          the state alongside the fill, since fill alone was near-invisible. */}
      <Button
        label={homeAccessibilityLabel(home)}
        systemImage={home ? 'house.fill' : 'house'}
        modifiers={[
          labelStyle('iconOnly'),
          buttonStyle('plain'),
          disabled(busy),
          foregroundStyle(
            home
              ? activeGlyphColor
              : { type: 'hierarchical' as const, style: 'secondary' as const },
          ),
          ...(home ? [accessibilityAddTraits(['isSelected'])] : []),
        ]}
        onPress={onToggleHome}
      />
      <Button
        label={pinAccessibilityLabel(pinned)}
        systemImage={pinned ? 'pin.fill' : 'pin'}
        modifiers={[
          labelStyle('iconOnly'),
          buttonStyle('plain'),
          disabled(busy),
          foregroundStyle(
            pinned
              ? activeGlyphColor
              : { type: 'hierarchical' as const, style: 'secondary' as const },
          ),
          ...(pinned ? [accessibilityAddTraits(['isSelected'])] : []),
        ]}
        onPress={onTogglePin}
      />
    </HStack>
  );
  if (!onRemoveRecent) return row;
  return (
    <SwipeActions>
      {row}
      <SwipeActions.Actions edge="trailing">
        <Button
          role="destructive"
          label={`Remove ${item.label} from Recent`}
          systemImage="trash"
          modifiers={[labelStyle('iconOnly'), disabled(busy)]}
          onPress={onRemoveRecent}
        />
      </SwipeActions.Actions>
    </SwipeActions>
  );
}

/**
 * Search results are tap-to-select only. Their coordinates are unresolved until
 * the row is picked, so pinning one would save a placeless entry — and the
 * home/pin actions only mean anything once a place already matters to you.
 */
function ResultRow({
  item,
  busy,
  onSelect,
}: Readonly<{
  item: RowItem;
  busy: boolean;
  onSelect: (item: RowItem) => void;
}>) {
  return (
    <Button
      modifiers={[buttonStyle('plain'), disabled(busy)]}
      onPress={() => {
        onSelect(item);
      }}
    >
      <HStack modifiers={[contentShape(shapes.rectangle())]}>
        <LocationRowTexts item={item} withSubtitle />
        <Spacer />
      </HStack>
    </Button>
  );
}

function OptionsRow({
  item,
  busy,
  onSelect,
}: Readonly<{
  item: RowItem;
  busy: boolean;
  onSelect: (item: RowItem) => void;
}>) {
  return (
    <Button
      modifiers={[buttonStyle('plain'), disabled(busy)]}
      onPress={() => {
        onSelect(item);
      }}
    >
      <HStack modifiers={[contentShape(shapes.rectangle())]}>
        <Label title={item.label} systemImage="location.fill" modifiers={[tag(placeKey(item))]} />
        <Spacer />
      </HStack>
    </Button>
  );
}

function LocationSectionView({
  section,
  houseNote,
  busy,
  message,
  deviceMessage,
  recentMessage,
  pinsFull,
  pinnedLocations,
  homeLocation,
  activeLocation,
  verdictFor,
  onSelect,
  onTogglePin,
  onToggleHome,
  onRemoveRecent,
}: Readonly<{
  section: LocationSection;
  /** Explain the house button under this section. */
  houseNote: boolean;
  busy: boolean;
  message: string;
  deviceMessage: string;
  recentMessage: string;
  /** A pin in this section was just refused because all are taken. */
  pinsFull: boolean;
  pinnedLocations: LocationSearchListProps['pinnedLocations'];
  homeLocation: LocationSearchListProps['homeLocation'];
  activeLocation: LocationSearchListProps['activeLocation'];
  verdictFor: LocationSearchListProps['verdictFor'];
  onSelect: (item: RowItem) => void;
  onTogglePin: (item: RowItem) => void;
  onToggleHome: (item: RowItem) => void;
  onRemoveRecent?: (item: RowItem) => void;
}>) {
  if (section.id === 'options') {
    return (
      <Section
        title={section.title === '' ? undefined : section.title}
        footer={deviceMessage ? <Text>{deviceMessage}</Text> : undefined}
      >
        {section.data.map((item) => (
          <OptionsRow key={placeKey(item)} item={item} busy={busy} onSelect={onSelect} />
        ))}
      </Section>
    );
  }

  if (section.id === 'results') {
    return (
      <Section title={section.title} footer={message ? <Text>{message}</Text> : undefined}>
        {section.data.map((item) => (
          <ResultRow key={placeKey(item)} item={item} busy={busy} onSelect={onSelect} />
        ))}
      </Section>
    );
  }

  // One footer per section: what just went wrong outranks the note about the house.
  let footer: string | null = houseNote ? CLIMATE_MESSAGES.HOUSE_NOTE : null;
  if (section.id === 'recent' && recentMessage) footer = recentMessage;
  if (pinsFull) footer = PIN_MESSAGES.FULL(PINS_MAX);

  return (
    <Section title={section.title} footer={footer ? <Text>{footer}</Text> : undefined}>
      <List.ForEach data={section.data} keyExtractor={placeKey} recycling={false}>
        {({ item }) => (
          <PinnableRow
            item={item}
            busy={busy}
            pinned={isPinned(item, pinnedLocations)}
            home={isHome(item, homeLocation)}
            active={isActive(item, activeLocation)}
            verdict={verdictFor(item)}
            onSelect={() => {
              onSelect(item);
            }}
            onTogglePin={() => {
              onTogglePin(item);
            }}
            onToggleHome={() => {
              onToggleHome(item);
            }}
            onRemoveRecent={
              section.id === 'recent' && onRemoveRecent
                ? () => {
                    onRemoveRecent(item);
                  }
                : undefined
            }
          />
        )}
      </List.ForEach>
    </Section>
  );
}

/**
 * iOS location search list — native SwiftUI List with inline home and pin buttons.
 */
export function LocationSearchList({
  sections,
  busy,
  message,
  deviceMessage,
  recentMessage,
  pinsFullIn,
  isLoading,
  isSearching,
  resultsCount,
  pinnedLocations,
  homeLocation,
  activeLocation,
  verdictFor,
  onSelect,
  onTogglePin,
  onToggleHome,
  onRemoveRecent,
}: Readonly<LocationSearchListProps>) {
  const c = useWheelyColors();
  const houseNoteId = houseNoteSection(sections);
  const showProgress = isSearching && isLoading;
  // ContentUnavailableView is for "nothing to show" — no matches, or a failed
  // search. Using it for the in-flight state made a heavy placeholder card
  // flash on every debounce cycle, so loading gets the quiet inline row below.
  const showUnavailable = isSearching && !!message && resultsCount === 0 && !isLoading;

  return (
    <View style={styles.container}>
      <Host style={styles.listHost}>
        <List
          modifiers={[
            listStyle('insetGrouped'),
            // The app's paper instead of the system's grouped grey.
            scrollContentBackground('hidden'),
            background(c.background),
            // Scrolling puts the keyboard away so results under it can be reached;
            // the search field's X would clear the query instead.
            scrollDismissesKeyboard('immediately'),
            animation(Animation.spring({ duration: 0.35 }), pinnedLocations.length),
          ]}
        >
          {showProgress && (
            <HStack spacing={Spacing.two}>
              <Spacer />
              <ProgressView modifiers={[controlSize('small')]} />
              <Text modifiers={[foregroundStyle({ type: 'hierarchical', style: 'secondary' })]}>
                {message}
              </Text>
              <Spacer />
            </HStack>
          )}
          {showUnavailable && (
            <ContentUnavailableView title={message} systemImage="magnifyingglass" />
          )}
          {sections.map((section) => (
            <LocationSectionView
              key={section.id}
              section={section}
              houseNote={section.id === houseNoteId}
              busy={busy}
              message={isLoading ? '' : message}
              deviceMessage={deviceMessage}
              recentMessage={recentMessage}
              pinsFull={section.id === pinsFullIn}
              pinnedLocations={pinnedLocations}
              homeLocation={homeLocation}
              activeLocation={activeLocation}
              verdictFor={verdictFor}
              onSelect={onSelect}
              onTogglePin={onTogglePin}
              onToggleHome={onToggleHome}
              onRemoveRecent={onRemoveRecent}
            />
          ))}
        </List>
      </Host>
      {busy && (
        <View style={styles.progressBar}>
          <Host matchContents style={styles.progressHost}>
            <ProgressView />
          </Host>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: TRANSPARENT,
  },
  listHost: {
    flex: 1,
    backgroundColor: TRANSPARENT,
  },
  progressHost: {
    backgroundColor: TRANSPARENT,
  },
  progressBar: {
    position: 'absolute',
    bottom: Spacing.four,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
});

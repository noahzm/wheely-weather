import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type TextInputInstance,
} from 'react-native';
import { Stack } from 'expo-router';
import type { SearchBarCommands } from 'react-native-screens';
import Head from 'expo-router/head';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Search, X } from '@/components/wheely/icons';

import {
  WebContentColumn,
  WebScreenHeader,
  WebScreenTitle,
  bottomNavBarHeight,
} from '@/components/wheely';
import {
  WEB_TITLE_CONTENT_SPACING,
  WebCompactTitleBar,
  useWebTitleCollapse,
} from '@/components/wheely/web-screen-header';
import { ScreenGutter } from '@/components/wheely/content-column';
import { HapticPressable, PlatformIcon } from '@/components/wheely/primitives';
import { ThemedText } from '@/components/themed-text';
import { LocationSearchList } from '@/components/wheely/location-search-list';
import { MIN_SEARCH_QUERY_LENGTH } from '@/hooks/use-location-search';
import { useLocationSearchScreen } from '@/hooks/use-location-search-screen';
import { useWheelyColors } from '@/hooks/use-theme';
import { Fonts, FontWeightSemibold, Radius, Spacing, TRANSPARENT, Type } from '@/constants/theme';
import { withAlpha } from '@/utils/colors';

const isWeb = Platform.OS === 'web';
const isIOS = Platform.OS === 'ios';
const SEARCH_FIELD_HEIGHT = 44;
// The geocoding Worker rejects anything longer.
const MAX_QUERY_LENGTH = 200;

// MapKit has native autocomplete. Web and Android need a visible submit action.
function SearchField({
  query,
  onQueryChange,
  onSubmit,
}: Readonly<{
  query: string;
  onQueryChange: (text: string) => void;
  onSubmit: () => void;
}>) {
  const c = useWheelyColors();
  const inputRef = useRef<TextInputInstance>(null);
  const [focused, setFocused] = useState(false);
  const canSearch = query.trim().length >= MIN_SEARCH_QUERY_LENGTH;
  return (
    <View style={styles.searchBar}>
      <View
        style={[
          styles.searchField,
          { backgroundColor: c.paper, borderColor: focused ? c.ink : c.divider },
        ]}
      >
        <PlatformIcon icon={Search} size={17} color={c.mutedInk} strokeWidth={2.5} />
        <TextInput
          ref={inputRef}
          value={query}
          onChangeText={onQueryChange}
          onSubmitEditing={onSubmit}
          onKeyPress={({ nativeEvent }) => {
            if (nativeEvent.key === 'Escape') {
              onQueryChange('');
              inputRef.current?.blur();
            }
          }}
          placeholder="City or place"
          maxLength={MAX_QUERY_LENGTH}
          placeholderTextColor={c.mutedInk}
          style={[styles.searchInput, { color: c.ink }]}
          autoCapitalize="words"
          autoCorrect={false}
          returnKeyType="search"
          enterKeyHint="search"
          accessibilityLabel="Search for a location"
          underlineColorAndroid="transparent"
          cursorColor={c.accent}
          selectionColor={c.accent}
          onFocus={() => {
            setFocused(true);
          }}
          onBlur={() => {
            setFocused(false);
          }}
        />
        {query.length > 0 && (
          <HapticPressable
            onPress={() => {
              onQueryChange('');
              inputRef.current?.focus();
            }}
            accessibilityRole="button"
            accessibilityLabel="Clear search"
            hitSlop={{ top: 13, bottom: 13, left: 13, right: 13 }}
            style={[styles.clearButton, { backgroundColor: withAlpha(c.ink, 0.4) }]}
          >
            <PlatformIcon icon={X} size={10} color={c.background} strokeWidth={3} />
          </HapticPressable>
        )}
      </View>
      <HapticPressable
        onPress={onSubmit}
        accessibilityRole="button"
        accessibilityLabel="Search places"
        disabled={!canSearch}
        accessibilityState={{ disabled: !canSearch }}
        style={({ pressed }) => [
          styles.submit,
          { backgroundColor: canSearch ? c.primary : c.divider, opacity: pressed ? 0.75 : 1 },
        ]}
      >
        <ThemedText style={[styles.submitText, { color: canSearch ? c.primaryInk : c.mutedInk }]}>
          Search
        </ThemedText>
      </HapticPressable>
    </View>
  );
}

// iOS search bar config. The ref is attached where the options are built in
// JSX: the React Compiler lint rejects passing a ref into a helper at render.
function iosSearchBarOptions(setQuery: (val: string) => void) {
  return {
    placeholder: 'Search a city or place',
    autoCapitalize: 'words' as const,
    hideWhenScrolling: false,
    onChangeText: (e: { nativeEvent: { text: string } }) => {
      setQuery(e.nativeEvent.text);
    },
  };
}

export default function LocationSearchScreen() {
  const c = useWheelyColors();
  const insets = useSafeAreaInsets();
  const titleCollapsed = useWebTitleCollapse();
  // Closes the native search bar once a place loads, so Search opens fresh.
  const searchBarRef = useRef<SearchBarCommands>(null);
  const {
    query,
    setQuery,
    submitSearch,
    busy,
    message,
    deviceMessage,
    recentMessage,
    pinsFullIn,
    pinsFullAttempt,
    isLoading,
    isSearching,
    resultsCount,
    sections,
    pinnedLocations,
    homeLocation,
    activeLocation,
    verdictFor,
    handleSelect,
    handleTogglePin,
    handleToggleHome,
    handleRemoveRecent,
  } = useLocationSearchScreen(() => searchBarRef.current?.cancelSearch());

  const listProps = {
    sections,
    busy,
    message,
    deviceMessage,
    recentMessage,
    pinsFullIn,
    pinsFullAttempt,
    isLoading,
    isSearching,
    resultsCount,
    pinnedLocations,
    homeLocation,
    activeLocation,
    verdictFor,
    onSelect: handleSelect,
    onTogglePin: handleTogglePin,
    onToggleHome: handleToggleHome,
    onRemoveRecent: handleRemoveRecent,
  };

  return (
    <>
      <Head>
        <title>Search Location — Wheely Weather</title>
        <meta
          name="description"
          content="Search for a city or location to get today's cycling weather forecast."
        />
      </Head>
      <Stack.Screen
        options={
          isIOS
            ? { headerSearchBarOptions: { ...iosSearchBarOptions(setQuery), ref: searchBarRef } }
            : { headerShown: !isWeb }
        }
      />
      <View style={styles.screen} collapsable={false}>
        {isIOS ? (
          <LocationSearchList {...listProps} />
        ) : (
          <ScrollView
            style={styles.scroll}
            contentInsetAdjustmentBehavior="automatic"
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={
              isWeb
                ? [styles.scrollContentWeb, { paddingBottom: bottomNavBarHeight(insets.bottom) }]
                : styles.scrollContent
            }
          >
            <WebContentColumn innerStyle={styles.scrollInner}>
              {isWeb && (
                <WebScreenHeader
                  variant="title"
                  withScreenGutter={false}
                  title={<WebScreenTitle>Search</WebScreenTitle>}
                />
              )}
              <SearchField query={query} onQueryChange={setQuery} onSubmit={submitSearch} />
              <LocationSearchList {...listProps} />
            </WebContentColumn>
          </ScrollView>
        )}
        {isWeb && <WebCompactTitleBar title="Search" visible={titleCollapsed} />}
        {busy && !isIOS && (
          <View style={[styles.busyOverlay, { backgroundColor: withAlpha(c.ink, 0.15) }]}>
            <ActivityIndicator color={c.accent} size="large" />
          </View>
        )}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: TRANSPARENT,
  },
  scroll: {
    backgroundColor: TRANSPARENT,
  },
  scrollContent: {
    paddingHorizontal: ScreenGutter,
    paddingTop: Spacing.three,
    paddingBottom: Spacing.six,
    gap: Spacing.four,
  },
  scrollContentWeb: {
    width: '100%',
    alignItems: 'center',
  },
  scrollInner: {
    gap: WEB_TITLE_CONTENT_SPACING,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  searchField: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    height: SEARCH_FIELD_HEIGHT,
    borderWidth: 2,
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.three,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    height: '100%',
    fontSize: Type.body.fontSize,
    fontFamily: Fonts.body,
    ...(isWeb ? ({ outlineStyle: 'none' } as object) : null),
  },
  clearButton: {
    width: 18,
    height: 18,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submit: {
    minHeight: SEARCH_FIELD_HEIGHT,
    paddingHorizontal: Spacing.three,
    justifyContent: 'center',
    borderRadius: Radius.pill,
  },
  submitText: {
    fontFamily: Fonts.bold,
    fontWeight: FontWeightSemibold,
    ...Type.small,
  },
  busyOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
});

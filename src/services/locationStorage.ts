import AsyncStorage from '@react-native-async-storage/async-storage';

import { repairLegacyLocationLabel } from './locationLabelRepair';
import { captureError } from './telemetry';
import {
  DEFAULT_SETTINGS,
  normalizeLocationRecord,
  parseAppearance,
  parseExposureLevel,
  parseGearMode,
  parseHomeLocation,
  parseHomeLocationAuto,
  parseHomeLocationChosen,
  parseNightRiding,
  parseRideDuration,
  parseTempUnit,
  type PersistedSettings,
  type SavedLocation,
} from './settingsCodec';

import type {
  Appearance,
  ExposureLevel,
  GearMode,
  RideDuration,
  TempUnitPreference,
} from '@/types/settings';

export type { PersistedSettings } from './settingsCodec';
export type { LocationSource, SavedLocation } from './settingsCodec';

const LOCATION_KEY = 'ww_location';
const HOME_LOCATION_KEY = 'ww_home_location';
const RECENTS_KEY = 'ww_recent_locations';
const PINS_KEY = 'ww_pinned_locations';
const GEAR_MODE_KEY = 'gearMode';
const APPEARANCE_KEY = 'ww_appearance';
const TEMP_UNIT_KEY = 'ww_temp_unit';
const RIDE_DURATION_KEY = 'ww_ride_duration';
const NIGHT_RIDING_KEY = 'ww_night_riding';
const RECENTS_MAX = 4;
export const PINS_MAX = 8;

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

async function repairSavedName(location: SavedLocation | null): Promise<SavedLocation | null> {
  if (!location?.name) return location;
  return { ...location, name: await repairLegacyLocationLabel(location, location.name) };
}

async function repairListLabels(places: RecentLocation[]): Promise<RecentLocation[]> {
  return Promise.all(
    places.map(async (place) => ({
      ...place,
      label: await repairLegacyLocationLabel(place, place.label),
    })),
  );
}

// Read failures propagate: swallowing them into `null` was indistinguishable
// from "no location saved", which flipped the app to the location-prompt screen
// and latched it there with every automatic recovery path gated off. Callers
// catch and capture with their own context.
/** Reads the active saved location (device or manual) from storage. */
export async function loadSavedLocation() {
  return repairSavedName(await readStoredLocation());
}

/** Cache hydration must finish without waiting for Apple's geocoder. */
export async function readStoredLocation() {
  const raw = await AsyncStorage.getItem(LOCATION_KEY);
  return normalizeLocationRecord(raw ? JSON.parse(raw) : null);
}

/** Persists the active location to storage. */
export async function saveLocation(location: SavedLocation) {
  const normalized = normalizeLocationRecord(location);
  if (!normalized) throw new Error('Invalid location');
  await AsyncStorage.setItem(LOCATION_KEY, JSON.stringify({ version: 1, ...normalized }));
  return normalized;
}

/**
 * Persists the user's home location (used for climate acclimatization).
 * `auto` marks a home the app assigned rather than one the rider chose.
 */
export async function saveHomeLocation(location: SavedLocation, { auto = false } = {}) {
  const normalized = normalizeLocationRecord(location);
  if (!normalized) throw new Error('Invalid location');
  await AsyncStorage.setItem(
    HOME_LOCATION_KEY,
    JSON.stringify({ version: 1, ...normalized, ...(auto ? { auto: true } : {}) }),
  );
  return normalized;
}

/**
 * Clears the persisted home location. Writes a cleared marker rather than
 * removing the key, so a rider who turned home climate off isn't auto-assigned
 * a home again on the next load.
 */
export async function clearHomeLocation() {
  await AsyncStorage.setItem(HOME_LOCATION_KEY, JSON.stringify({ version: 1, cleared: true }));
}

export interface RecentLocation {
  lat: number;
  lon: number;
  label: string;
  displayName?: string;
}

export function normalizeRecentLocation(value: unknown): RecentLocation | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const lat = Number(record.lat);
  const lon = Number(record.lon);
  if (!isFiniteNumber(lat) || !isFiniteNumber(lon)) return null;
  if (typeof record.label !== 'string' || !record.label.trim()) return null;
  return {
    lat,
    lon,
    label: record.label.trim().slice(0, 96),
    displayName: typeof record.displayName === 'string' ? record.displayName.slice(0, 180) : '',
  };
}

/** Reads the list of recently picked locations from storage (capped at RECENTS_MAX). */
export async function loadRecentLocations() {
  try {
    return await repairListLabels(await readRecentLocations());
  } catch (error) {
    captureError(error, { where: 'loadRecentLocations' });
    return [];
  }
}

async function readRecentLocations() {
  const raw = await AsyncStorage.getItem(RECENTS_KEY);
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => normalizeRecentLocation(item))
      .filter((place): place is RecentLocation => !!place)
      .slice(0, RECENTS_MAX);
  } catch (error) {
    captureError(error, { where: 'loadRecentLocations' });
    return [];
  }
}

// Two edits to one list can overlap (a removal and a new selection, two quick
// pins). Finish each read/modify/write before the next one reads, even when an
// earlier write fails.
function createListUpdater(key: string, read: () => Promise<RecentLocation[]>) {
  let writes: Promise<unknown> = Promise.resolve();
  return (update: (current: RecentLocation[]) => RecentLocation[]) => {
    const write = writes.then(async () => {
      const current = await read();
      const next = update(current);
      if (next !== current) await AsyncStorage.setItem(key, JSON.stringify(next));
      return next;
    });
    writes = write.catch(() => null);
    return write;
  };
}

const updateRecentLocations = createListUpdater(RECENTS_KEY, readRecentLocations);
const updatePinnedLocations = createListUpdater(PINS_KEY, readPinnedLocations);

/** Prepend a place to the recents list, deduplicating coordinates and capping length. */
export async function saveRecentLocation(place: RecentLocation) {
  const normalized = normalizeRecentLocation(place);
  if (!normalized) return [];
  return updateRecentLocations((current) =>
    [
      normalized,
      ...current.filter((saved) => saved.lat !== normalized.lat || saved.lon !== normalized.lon),
    ].slice(0, RECENTS_MAX),
  );
}

/** Removes a place from Recent by coordinates. */
export async function removeRecentLocation(place: { lat: number; lon: number }) {
  await updateRecentLocations((current) => {
    const next = current.filter((saved) => saved.lat !== place.lat || saved.lon !== place.lon);
    return next.length === current.length ? current : next;
  });
}

const EXPOSURE_LEVEL_KEY = 'ww_exposure_level';

export async function saveGearMode(mode: GearMode) {
  await AsyncStorage.setItem(GEAR_MODE_KEY, mode);
}

export async function saveAppearance(value: Appearance) {
  await AsyncStorage.setItem(APPEARANCE_KEY, value);
}

export async function saveTempUnit(value: TempUnitPreference) {
  await AsyncStorage.setItem(TEMP_UNIT_KEY, value);
}

export async function saveExposureLevel(value: ExposureLevel) {
  await AsyncStorage.setItem(EXPOSURE_LEVEL_KEY, value);
}

export async function saveRideDuration(value: RideDuration) {
  await AsyncStorage.setItem(RIDE_DURATION_KEY, value);
}

export async function saveNightRiding(value: boolean) {
  await AsyncStorage.setItem(NIGHT_RIDING_KEY, String(value));
}

/**
 * Loads all persisted settings in a single storage round-trip so the provider
 * can hydrate them in one state commit (no per-setting flicker). Never
 * rejects — any failure falls back to the defaults, except that home counts as
 * chosen: "never set" would let the auto-assign overwrite a home we couldn't read.
 */
export async function loadAllSettings(): Promise<PersistedSettings> {
  try {
    const entries = await AsyncStorage.multiGet([
      GEAR_MODE_KEY,
      APPEARANCE_KEY,
      HOME_LOCATION_KEY,
      TEMP_UNIT_KEY,
      EXPOSURE_LEVEL_KEY,
      RIDE_DURATION_KEY,
      NIGHT_RIDING_KEY,
    ]);
    const byKey = new Map(entries);
    return {
      gearMode: parseGearMode(byKey.get(GEAR_MODE_KEY) ?? null),
      appearance: parseAppearance(byKey.get(APPEARANCE_KEY) ?? null),
      homeLocation: parseHomeLocation(byKey.get(HOME_LOCATION_KEY) ?? null),
      homeLocationChosen: parseHomeLocationChosen(byKey.get(HOME_LOCATION_KEY) ?? null),
      homeLocationAuto: parseHomeLocationAuto(byKey.get(HOME_LOCATION_KEY) ?? null),
      tempUnit: parseTempUnit(byKey.get(TEMP_UNIT_KEY) ?? null),
      exposureLevel: parseExposureLevel(byKey.get(EXPOSURE_LEVEL_KEY) ?? null),
      rideDuration: parseRideDuration(byKey.get(RIDE_DURATION_KEY) ?? null),
      nightRiding: parseNightRiding(byKey.get(NIGHT_RIDING_KEY) ?? null),
    };
  } catch (error) {
    captureError(error, { where: 'loadAllSettings' });
    return { ...DEFAULT_SETTINGS, homeLocationChosen: true };
  }
}

/** Reads the list of pinned locations from storage (capped at PINS_MAX). */
export async function loadPinnedLocations(): Promise<RecentLocation[]> {
  return repairListLabels(await readPinnedLocations());
}

async function readPinnedLocations(): Promise<RecentLocation[]> {
  try {
    const raw = await AsyncStorage.getItem(PINS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => normalizeRecentLocation(item))
      .filter((place): place is RecentLocation => !!place)
      .slice(0, PINS_MAX);
  } catch (error) {
    captureError(error, { where: 'loadPinnedLocations' });
    return [];
  }
}

/**
 * Adds a location to the pinned locations list, moving it to front if already
 * present. A full list is left as it is: a new pin never pushes out an old one.
 */
export async function addPinnedLocation(place: RecentLocation): Promise<RecentLocation[]> {
  const normalized = normalizeRecentLocation(place);
  if (!normalized) return [];
  const next = await updatePinnedLocations((current) => {
    const others = current.filter(
      (saved) => saved.lat !== normalized.lat || saved.lon !== normalized.lon,
    );
    return others.length < PINS_MAX ? [normalized, ...others] : current;
  });
  return repairListLabels(next);
}

/** Removes a location from the pinned locations list by coordinates. */
export async function removePinnedLocation(lat: number, lon: number): Promise<RecentLocation[]> {
  const next = await updatePinnedLocations((current) =>
    current.filter((saved) => saved.lat !== lat || saved.lon !== lon),
  );
  return repairListLabels(next);
}

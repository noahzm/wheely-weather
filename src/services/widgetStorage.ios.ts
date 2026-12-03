import { ExtensionStorage } from '@bacons/apple-targets';

import type { WidgetPinnedPlace, WidgetSnapshot } from '@/services/widgetSnapshot';

import { captureError } from './telemetry';

// Must match the App Group in app.json and WheelyWidget.swift's `appGroup`.
const APP_GROUP = 'group.app.wheelyweather';
// Read by WheelyWidget.swift's `SnapshotStore`.
const SNAPSHOT_KEY = 'widgetSnapshot';
const PINNED_PLACES_KEY = 'widgetPinnedPlaces';
const PLACE_SNAPSHOT_PREFIX = 'widgetPlace:';

const storage = new ExtensionStorage(APP_GROUP);

/**
 * Writes the verdict to the App Group the widget reads, then asks WidgetKit to
 * redraw. Stored as a JSON string so the widget can decode it with Codable.
 * Without a native rebuild the module is absent and ExtensionStorage no-ops.
 */
export function publishWidgetSnapshot(snapshot: WidgetSnapshot): void {
  try {
    storage.set(SNAPSHOT_KEY, JSON.stringify(snapshot));
    ExtensionStorage.reloadWidget();
  } catch (error) {
    captureError(error, { where: 'publishWidgetSnapshot' });
  }
}

/**
 * Writes a forecast snapshot under its pinned place ID so widgets configured
 * to follow a specific pinned city stay fresh even when the rider views
 * another city in the app.
 */
export function publishWidgetPlaceSnapshot(placeId: string, snapshot: WidgetSnapshot): void {
  try {
    storage.set(`${PLACE_SNAPSHOT_PREFIX}${placeId}`, JSON.stringify(snapshot));
    ExtensionStorage.reloadWidget();
  } catch (error) {
    captureError(error, { where: 'publishWidgetPlaceSnapshot' });
  }
}

/** Publishes the rider's pinned places for the widget's Edit Widget picker. */
export function publishWidgetPinnedPlaces(places: WidgetPinnedPlace[]): void {
  try {
    storage.set(PINNED_PLACES_KEY, JSON.stringify(places));
    ExtensionStorage.reloadWidget();
  } catch (error) {
    captureError(error, { where: 'publishWidgetPinnedPlaces' });
  }
}

import { useEffect } from 'react';
import { Platform } from 'react-native';

import { useGearMode, useResolvedTempUnit } from '@/hooks/settings-context';
import type { ForecastSnapshot } from '@/services/forecastSnapshot';
import type { RecentLocation, SavedLocation } from '@/services/locationStorage';
import {
  publishWidgetPinnedPlaces,
  publishWidgetPlaceSnapshot,
  publishWidgetSnapshot,
} from '@/services/widgetStorage';
import { buildWidgetSnapshot, widgetPlaceId } from '@/services/widgetSnapshot';
import { formatWidgetLocation } from '@/utils/locationTitle';
import { isPinned } from '@/utils/locationRows';

/**
 * Keeps the home screen widget on the forecast the app is showing, and keeps
 * pinned places published for widgets configured to a specific city. Unlike
 * the forecast cache, watching state is safe here: the payload comes only from
 * the snapshot (its weather and its own location label), never paired with
 * `savedLocation`, so a mid-switch render can't mislabel it. Mock previews are
 * dropped by `buildWidgetSnapshot`. Re-runs on unit and gear-mode changes so
 * the widget follows settings. iOS only: no other platform has a widget.
 */
export function useWidgetSync(
  snapshot: ForecastSnapshot | null,
  savedLocation: SavedLocation | null = null,
  pinnedLocations: RecentLocation[] = [],
): void {
  const tempUnit = useResolvedTempUnit();
  const [gearMode] = useGearMode();

  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    publishWidgetPinnedPlaces(
      pinnedLocations.map((pin) => ({
        id: widgetPlaceId(pin),
        name: formatWidgetLocation(pin.label),
      })),
    );
  }, [pinnedLocations]);

  useEffect(() => {
    if (Platform.OS !== 'ios' || !snapshot) return;
    const widget = buildWidgetSnapshot(snapshot, tempUnit, gearMode);
    if (!widget) return;
    publishWidgetSnapshot(widget);
    if (savedLocation && isPinned(savedLocation, pinnedLocations)) {
      publishWidgetPlaceSnapshot(widgetPlaceId(savedLocation), widget);
    }
  }, [snapshot, savedLocation, pinnedLocations, tempUnit, gearMode]);
}

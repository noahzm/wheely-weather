import { useEffect } from 'react';
import { Platform } from 'react-native';

import { useGearMode, useResolvedTempUnit } from '@/hooks/settings-context';
import { getMemoryCachedForecast, setMemoryCachedForecast } from '@/services/forecastCache';
import { getForecastSnapshot } from '@/services/forecastSnapshot';
import type { RecentLocation, SavedLocation } from '@/services/locationStorage';
import { publishWidgetPlaceSnapshot } from '@/services/widgetStorage';
import { buildWidgetSnapshot, widgetPlaceId } from '@/services/widgetSnapshot';
import {
  DEFAULT_NIGHT_RIDING,
  DEFAULT_RIDE_DURATION,
  type ExposureLevel,
  type RideDuration,
} from '@/types/settings';

import { applyExtras } from './merge-extras';
import { STALE_REFRESH_MS } from './stale-refresh';

interface PrefetchPinSettings {
  homeLocation: SavedLocation | null;
  exposureLevel: ExposureLevel;
  rideDuration?: RideDuration;
  nightRiding?: boolean;
}

/**
 * Silently prefetches forecast snapshots for pinned locations in the background
 * so that switching between pins is instantaneous and pinned-city iOS widgets
 * stay up to date.
 */
export function usePrefetchPins(
  pinnedLocations: RecentLocation[],
  {
    homeLocation,
    exposureLevel,
    rideDuration = DEFAULT_RIDE_DURATION,
    nightRiding = DEFAULT_NIGHT_RIDING,
  }: PrefetchPinSettings,
  mockScenario: string | null,
): void {
  const tempUnit = useResolvedTempUnit();
  const [gearMode] = useGearMode();

  useEffect(() => {
    if (mockScenario || pinnedLocations.length === 0) return;
    let cancelled = false;
    const isCancelled = () => cancelled;
    const settings = { homeLocation, exposureLevel, rideDuration, nightRiding };
    const publishPin = (pin: RecentLocation, snap: Parameters<typeof buildWidgetSnapshot>[0]) => {
      if (Platform.OS !== 'ios') return;
      const widget = buildWidgetSnapshot(snap, tempUnit, gearMode);
      if (widget) publishWidgetPlaceSnapshot(widgetPlaceId(pin), widget);
    };
    const timer = setTimeout(() => {
      for (const pin of pinnedLocations) {
        const cached = getMemoryCachedForecast(pin, undefined, settings);
        if (cached) {
          publishPin(pin, cached.snapshot);
          continue;
        }
        const target: SavedLocation = {
          lat: pin.lat,
          lon: pin.lon,
          name: pin.label,
          source: 'manual',
        };
        void getForecastSnapshot({
          savedLocation: target,
          homeLocation,
          exposureLevel,
          rideDuration,
          nightRiding,
          maxAgeMs: STALE_REFRESH_MS,
        })
          .then(async ({ snapshot, extras }) => {
            if (isCancelled()) return;
            setMemoryCachedForecast(target, snapshot);
            publishPin(pin, snapshot);
            // Keep the alerts and AQI already fetched, so a switch to this pin
            // shows them at once instead of after its reload. A load of the pin
            // since then owns the entry; leave its newer snapshot alone.
            const merged = applyExtras(snapshot, await extras);
            if (
              !isCancelled() &&
              merged &&
              getMemoryCachedForecast(target)?.snapshot === snapshot
            ) {
              setMemoryCachedForecast(target, merged);
              publishPin(pin, merged);
            }
          })
          .catch(() => {
            /* best-effort background prefetch */
          });
      }
    }, 1000);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    pinnedLocations,
    homeLocation,
    exposureLevel,
    mockScenario,
    rideDuration,
    nightRiding,
    tempUnit,
    gearMode,
  ]);
}

import { useState } from 'react';

import {
  getCustomKitTitle,
  getDaylightWarning,
  getHourScene,
  getRainTiming,
  getRideKitTitle,
  getRideVerdict,
  getRideVerdictLabel,
  getWeatherAlerts,
  isDarkHour,
  rideHoursFromIndex,
  type RideHours,
} from '@/domain';
import { getWeatherDescription, isThunderstorm } from '@/domain/weather-codes';
import { useRideDuration } from '@/hooks/settings-context';
import type { AcclimatizationContext } from '@/services/forecastSnapshot';
import { RIDE_DURATION_HOURS, type RideDuration } from '@/types/settings';
import type { HourlyWeather, Weather } from '@/types/weather';
import { sceneKind, type HomeScene } from '@/utils/homeScene';
import { buildHourlyChart } from '@/utils/hourlyChart';
import type { TempUnit } from '@/utils/temperature';
import { fullHourLabel } from '@/utils/timeFormat';

export function deriveHomeState(
  weather: Weather,
  location: string,
  acclimatization: AcclimatizationContext,
  tempUnit: TempUnit,
  rideDuration?: RideDuration,
) {
  const { thresholds } = acclimatization;
  // Rates the day's best ride window (tomorrow's after dark), not this hour.
  const verdict = getRideVerdict(weather, thresholds, tempUnit);
  const windowWithDay: RideHours | null = verdict.window
    ? { ...verdict.window, tomorrow: verdict.when === 'tomorrow' }
    : null;
  // Shaded on the chart when it's a recommendation; the best of a no-go day isn't.
  const rideWindow = verdict.status === 'no' ? null : windowWithDay;
  return {
    status: verdict.status,
    condition: verdict.condition,
    score: verdict.score,
    message: verdict.message,
    label: getRideVerdictLabel(verdict, location),
    verdictWeatherCode: verdict.weatherCode,
    waiting: verdict.when === 'wait',
    // The scene shows the rated window's sky, or the one outside now while waiting.
    dark: isDarkHour(
      verdict.when === 'wait' || !verdict.window
        ? weather.hourly[0]?.hour
        : verdict.window.startHour,
      weather.daylight,
    ),
    rideWindow,
    // Dress for the window the verdict rates, not the current hour.
    kit: {
      title: getRideKitTitle(verdict, thresholds),
      weather: verdict.rated,
      rideHours: windowWithDay,
      thresholds,
      rideDuration,
    },
    rainTiming: getRainTiming(weather.hourly),
    daylightWarning: getDaylightWarning(weather.hourly, weather.daylight, rideWindow),
    alerts: getWeatherAlerts(weather, tempUnit),
  };
}

export type HomeState = ReturnType<typeof deriveHomeState>;

export interface HomeSectionsData {
  weather: Weather;
  thresholds: AcclimatizationContext['thresholds'];
  derived: HomeState;
}

function isHourlyIndexTomorrow(hourly: HourlyWeather[], targetIdx: number): boolean {
  let prevHour: number | null = null;
  for (const h of hourly.slice(0, targetIdx + 1)) {
    if (prevHour !== null && h.hour < prevHour) return true;
    prevHour = h.hour;
  }
  return false;
}

export function weatherAtHour(
  weather: Weather,
  hour: HourlyWeather | undefined,
  isTomorrow = false,
): Weather {
  if (!hour) return weather;
  return {
    ...weather,
    temperature: hour.temperature,
    feelsLike: hour.feelsLike,
    windSpeed: hour.windSpeed,
    windGust: hour.windGust,
    windDirection: hour.windDirection ?? null,
    rainChance: hour.rainChance,
    precipitation: hour.precipitation,
    dewpoint: hour.dewpoint ?? weather.dewpoint,
    heatIndex: undefined,
    aqi: isTomorrow ? (hour.aqi ?? null) : (hour.aqi ?? weather.aqi),
    uvIndex: hour.uv ?? null,
    weatherCode: hour.weatherCode,
    hasThunderstorms: isThunderstorm(hour.weatherCode),
    condition:
      hour.weatherCode == null ? weather.condition : getWeatherDescription(hour.weatherCode),
  };
}

/** The scene for one hour of the chart, counted from the current hour. */
function sceneAtHour(
  weather: Weather,
  hourlyIdx: number,
  thresholds: AcclimatizationContext['thresholds'],
) {
  const hour = weather.hourly[hourlyIdx];
  if (!hour) return null;
  // The current hour is painted from the live conditions, not its forecast.
  const conditions = hourlyIdx > 0 ? weatherAtHour(weather, hour) : weather;
  return {
    ...getHourScene(hour.condition, conditions, thresholds),
    dark: isDarkHour(hour.hour, weather.daylight),
  };
}

/** The scenes behind the chart's Now and Best ride buttons, to load before they're tapped. */
export function getShortcutScenes(weather: Weather, derived: HomeState): HomeScene[] {
  const { nowIdx, openingIdx } = buildHourlyChart(
    weather.hourly,
    weather.pastHourly,
    derived.rideWindow,
  );
  if (openingIdx === nowIdx) return [];
  return [0, openingIdx - nowIdx].flatMap((idx) => {
    const scene = sceneAtHour(weather, idx, derived.kit.thresholds);
    return scene?.sky ? [{ scene: sceneKind(scene.sky, scene.dark), parked: scene.parked }] : [];
  });
}

/** Tracks custom hour selection on the hourly chart and updates the kit, daylight warning, and specs. */
export function useSelectedHomeKit(weather: Weather, derived: HomeState, placeKey: string) {
  const [settingRideDuration] = useRideDuration();
  const activeRideDuration = derived.kit.rideDuration ?? settingRideDuration;
  const { rideWindow } = derived;
  const hourlyChart = buildHourlyChart(weather.hourly, weather.pastHourly, rideWindow);
  const { nowIdx, openingIdx, data } = hourlyChart;
  const selectionKey = [
    placeKey,
    weather.daily[0]?.date,
    weather.hourly[0]?.hour,
    nowIdx,
    openingIdx,
    data.length,
    rideWindow?.startHour,
    rideWindow?.endHour,
    rideWindow?.tomorrow,
    activeRideDuration,
  ].join('|');
  const [selectedHourlyIdx, setSelectedHourlyIdx] = useState<number | null>(null);
  const [hasPicked, setHasPicked] = useState(false);
  const [resetCount, setResetCount] = useState(0);
  const [shownSelectionKey, setShownSelectionKey] = useState(selectionKey);
  if (shownSelectionKey !== selectionKey) {
    setShownSelectionKey(selectionKey);
    setSelectedHourlyIdx(null);
    setHasPicked(false);
  }
  const selectHour = (hourlyIndex: number | null) => {
    setSelectedHourlyIdx(hourlyIndex);
    setHasPicked(true);
  };
  const isCustomSelection = selectedHourlyIdx !== null;
  const resetSelection = () => {
    setSelectedHourlyIdx(null);
    setResetCount((count) => count + 1);
  };
  const resetLabel = openingIdx === nowIdx ? 'Back to now' : 'Back to best';

  const windowHours = RIDE_DURATION_HOURS[activeRideDuration];
  const customRideHours =
    selectedHourlyIdx === null
      ? null
      : rideHoursFromIndex(weather.hourly, selectedHourlyIdx, windowHours);
  const activeKit: HomeState['kit'] = customRideHours
    ? {
        ...derived.kit,
        title: getCustomKitTitle(weather, customRideHours, windowHours),
        weather,
        rideHours: customRideHours,
      }
    : derived.kit;
  const activeDaylightWarning = customRideHours
    ? getDaylightWarning(weather.hourly, weather.daylight, customRideHours)
    : derived.daylightWarning;

  const activeHourlyIdx = selectedHourlyIdx ?? openingIdx - nowIdx;
  const selectedHour = activeHourlyIdx > 0 ? weather.hourly[activeHourlyIdx] : undefined;
  const activeSpecs = {
    title: selectedHour ? `At ${fullHourLabel(selectedHour.hour)}` : 'Right now',
    weather: weatherAtHour(
      weather,
      selectedHour,
      selectedHour ? isHourlyIndexTomorrow(weather.hourly, activeHourlyIdx) : false,
    ),
  };

  // Null while the scene is the verdict's own: on the opening hour. A "wait" verdict
  // paints the sky outside now, though, so once the rider has used the chart, coming
  // back to the best ride shows that hour's sky instead.
  const openingSceneIdx = hasPicked && derived.waiting ? activeHourlyIdx : null;
  const activeScene = sceneAtHour(
    weather,
    selectedHourlyIdx ?? openingSceneIdx ?? -1,
    derived.kit.thresholds,
  );

  return {
    activeScene,
    activeKit,
    activeDaylightWarning,
    activeSpecs,
    hourlyChart,
    selectionKey: `${selectionKey}|${resetCount}`,
    selectHour,
    isCustomSelection,
    resetSelection,
    resetLabel,
  };
}

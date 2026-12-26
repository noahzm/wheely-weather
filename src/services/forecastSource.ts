import {
  fetchOpenMeteoData,
  fetchWeatherExtras,
  type OpenMeteoData,
} from '@/services/weatherService';
import type { ForecastExtras } from '@/types/weather';

/** What the network returned for a place, before any of the rider's settings are applied. */
export interface ForecastSource {
  data: Promise<OpenMeteoData>;
  /** AQI and alerts. Never rejects. */
  extras: Promise<ForecastExtras>;
  fetchedAt: number;
}

// Eight pins, the home place and a few recents.
const MAX_SOURCES = 12;
const sources = new Map<string, ForecastSource>();

async function fetchSafeExtras(lat: number, lon: number): Promise<ForecastExtras> {
  try {
    return await fetchWeatherExtras(lat, lon);
  } catch {
    return { aqi: null, nwsAlerts: [] };
  }
}

/**
 * The raw forecast for a place, reusing one fetched (or still being fetched)
 * within `maxAgeMs`. Settings only change how a forecast is rated, so a new
 * ride length or home needs no new download. The default of 0 always fetches.
 */
export function getForecastSource(lat: number, lon: number, maxAgeMs = 0): ForecastSource {
  const key = `${lat},${lon}`;
  const now = Date.now();
  const recent = sources.get(key);
  if (recent) {
    const age = now - recent.fetchedAt;
    if (age >= 0 && age < maxAgeMs) return recent;
  }

  const source: ForecastSource = {
    extras: fetchSafeExtras(lat, lon),
    data: fetchOpenMeteoData(lat, lon),
    fetchedAt: now,
  };
  // Re-inserting moves the place to the end, so the oldest fetch is evicted first.
  sources.delete(key);
  sources.set(key, source);
  for (const oldest of sources.keys()) {
    if (sources.size <= MAX_SOURCES) break;
    sources.delete(oldest);
  }

  // Don't hold on to a failure, or to a forecast whose AQI (and so perhaps its
  // alerts) didn't arrive: the next load should try again.
  const forget = () => {
    if (sources.get(key) === source) sources.delete(key);
  };
  source.data.catch(forget);
  void source.extras.then(({ aqi }) => {
    if (aqi === null) forget();
  });
  return source;
}

export function clearForecastSources(): void {
  sources.clear();
}

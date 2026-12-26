import { fetchAqi, type ForecastBundle } from '../src/services/weatherFetch';
import {
  fetchWeatherKitForecast,
  hasWeatherKitCredentials,
  type WeatherKitSecrets,
} from './weatherkit';

const NOMINATIM_SEARCH = 'https://nominatim.openstreetmap.org/search';
const NOMINATIM_REVERSE = 'https://nominatim.openstreetmap.org/reverse';
export { NominatimProxy } from './nominatim';

const GEOCODE_CACHE_CONTROL = 'public, max-age=86400';
// Nominatim's usage policy requires caching results. Its answers are cached at
// the edge for as long as browsers keep them, so a place looked up by one rider
// is answered from the cache for the next.
// Without a language Nominatim answers in each place's own (Munich as München),
// and the app is in English.
const NOMINATIM_PARAMS = 'format=json&accept-language=en';
// Reverse lookups only name the town: round to ~100 m so nearby riders share
// cache entries and Nominatim never sees a precise position.
const REVERSE_COORD_DECIMALS = 3;
// Forecasts change slowly; a shared edge cache keeps WeatherKit calls within
// the developer-account quota. A bundle missing its AQI (Open-Meteo timed out)
// is kept only briefly so the next visitor gets another try.
const FORECAST_CACHE_CONTROL = 'public, max-age=600';
const PARTIAL_FORECAST_CACHE_CONTROL = 'public, max-age=60';
// Those TTLs are for the edge only. Cloudflare's zone Browser Cache TTL (4 h
// by default) raises any shorter max-age on a response read back from the
// cache, which pinned browsers to one bundle for hours: reloads, stale
// refreshes and pull-to-refresh all got it back. Browsers revalidate instead,
// and the edge cache answers.
const BROWSER_FORECAST_CACHE_CONTROL = 'no-cache';

// Production web uses its own origin; geocoding also permits loopback dev origins.
// Android also calls geocoding here; native fetch is not subject to CORS.
const ALLOWED_ORIGIN = 'https://wheelyweather.app';
// Nominatim place queries are short; cap input size to blunt proxy abuse.
const MAX_QUERY_LENGTH = 200;

/** The part of the Workers `ExecutionContext` the API uses. */
interface Context {
  waitUntil(promise: Promise<unknown>): void;
}

/** Bindings from wrangler.jsonc, plus the WeatherKit secrets. */
export interface Env extends WeatherKitSecrets {
  ASSETS: { fetch(request: Request): Promise<Response> };
  GEOCODER?: {
    idFromName(name: string): unknown;
    get(id: unknown): { fetch(request: Request): Promise<Response> };
  };
  FORECAST_RATE_LIMITER?: {
    limit(options: { key: string }): Promise<{ success: boolean }>;
  };
}

const SECURITY_HEADERS = {
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(self)',
};

export default {
  async fetch(request: Request, env: Env, ctx?: Context): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/geocode/search' || url.pathname === '/api/geocode/reverse') {
      const search = url.pathname.endsWith('/search');
      const response = await handleGeocode(
        request,
        search ? buildSearchUrl(url) : buildReverseUrl(url),
        env,
      );
      // Local Expo web clients use this deployed proxy too, so they cannot
      // bypass the global limit. No cookies or credentialed CORS are allowed.
      const origin = request.headers.get('Origin');
      if (origin && /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(origin)) {
        const local = new Response(response.body, response);
        local.headers.set('Access-Control-Allow-Origin', origin);
        local.headers.set('Vary', 'Origin');
        return local;
      }
      return response;
    }
    if (url.pathname === '/api/forecast') {
      return handleForecast(request, url, env, ctx);
    }

    // Only /api/* runs the Worker first (wrangler.jsonc); pages and files are
    // served from dist/ directly, with headers from public/_headers. An unknown
    // /api/ path falls through to the assets' SPA fallback.
    return env.ASSETS.fetch(request);
  },
};

/** The Nominatim URL to proxy, or why the request can't be proxied. */
type GeocodeTarget = { url: string } | { error: string };

function buildSearchUrl(url: URL): GeocodeTarget {
  const q = url.searchParams.get('q')?.trim();
  if (!q) return { error: 'Missing q parameter' };
  if (q.length > MAX_QUERY_LENGTH) return { error: 'Query too long' };
  // Nominatim ignores case, so "Boston" and "boston " can share a cache entry.
  const query = encodeURIComponent(q.toLowerCase().replaceAll(/\s+/g, ' '));
  return {
    url: `${NOMINATIM_SEARCH}?q=${query}&${NOMINATIM_PARAMS}&addressdetails=1&limit=5`,
  };
}

type Coordinates = { lat: number; lon: number } | { error: string };

function parseCoordinates(url: URL): Coordinates {
  const latStr = url.searchParams.get('lat');
  const lonStr = url.searchParams.get('lon');
  if (!latStr || !lonStr) return { error: 'Missing lat or lon parameter' };
  const lat = Number(latStr);
  const lon = Number(lonStr);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    return { error: 'Invalid coordinates' };
  }
  return { lat, lon };
}

function buildReverseUrl(url: URL): GeocodeTarget {
  const coords = parseCoordinates(url);
  if ('error' in coords) return coords;
  const lat = coords.lat.toFixed(REVERSE_COORD_DECIMALS);
  const lon = coords.lon.toFixed(REVERSE_COORD_DECIMALS);
  return { url: `${NOMINATIM_REVERSE}?lat=${lat}&lon=${lon}&${NOMINATIM_PARAMS}` };
}

/** Workers' shared edge cache; absent outside the Workers runtime (tests). */
function edgeCache(): Cache | null {
  const storage = (globalThis as { caches?: CacheStorage & { default?: Cache } }).caches;
  return storage?.default ?? null;
}

/**
 * One response with everything the web app's forecast needs: WeatherKit's
 * forecast and alerts (a single Apple request) plus Open-Meteo's AQI, fetched
 * side by side at the edge and cached together.
 */
async function handleForecast(
  request: Request,
  url: URL,
  env: Env,
  ctx?: Context,
): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') return methodNotAllowed();
  const coords = parseCoordinates(url);
  if ('error' in coords) return badRequest(coords.error);
  if (!hasWeatherKitCredentials(env)) {
    return errorResponse(503, 'WeatherKit is not configured');
  }

  // Round to ~1 km so nearby riders share cache entries; WeatherKit's grid
  // is coarser than that anyway.
  const lat = Math.round(coords.lat * 100) / 100;
  const lon = Math.round(coords.lon * 100) / 100;
  const cacheKey = new Request(`${url.origin}/api/forecast?lat=${lat}&lon=${lon}`);
  const cache = edgeCache();
  const cached = await cache?.match(cacheKey);
  if (cached) {
    const response = new Response(cached.body, cached);
    response.headers.set('Cache-Control', BROWSER_FORECAST_CACHE_CONTROL);
    return response;
  }

  // Only rate-limit cache misses so repeated riders in cached cities never burn
  // quota, while coordinate-sweeping clients are throttled before calling Apple.
  if (env.FORECAST_RATE_LIMITER) {
    const clientIp = request.headers.get('CF-Connecting-IP') ?? 'unknown';
    const { success } = await env.FORECAST_RATE_LIMITER.limit({ key: clientIp });
    if (!success) {
      const response = errorResponse(429, 'Rate limited. Try again shortly.');
      response.headers.set('Retry-After', '60');
      return response;
    }
  }

  try {
    // AQI never rejects; it resolves null on failure or after its timeout.
    const [{ forecast, alerts }, aqi] = await Promise.all([
      fetchWeatherKitForecast(env, lat, lon),
      fetchAqi(lat, lon),
    ]);
    const bundle: ForecastBundle = { forecast, alerts, aqi };
    const body = JSON.stringify(bundle);
    if (cache) {
      const edgeCacheControl =
        aqi == null ? PARTIAL_FORECAST_CACHE_CONTROL : FORECAST_CACHE_CONTROL;
      const stored = cache
        .put(
          cacheKey,
          new Response(body, { headers: { ...jsonHeaders(), 'Cache-Control': edgeCacheControl } }),
        )
        .catch(() => null);
      // Store after responding; outside the Workers runtime there's no context.
      if (ctx) ctx.waitUntil(stored);
      else await stored;
    }
    return new Response(body, {
      headers: { ...jsonHeaders(), 'Cache-Control': BROWSER_FORECAST_CACHE_CONTROL },
    });
  } catch (error) {
    console.error('WeatherKit forecast failed', error);
    return errorResponse(502, 'Weather service unavailable');
  }
}

async function handleGeocode(request: Request, target: GeocodeTarget, env: Env): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') return methodNotAllowed();
  if ('error' in target) return badRequest(target.error);

  try {
    const cache = edgeCache();
    const cacheKey = new Request(
      `${new URL(request.url).origin}/api/geocode/cache?target=${encodeURIComponent(target.url)}`,
    );
    const cached = await cache?.match(cacheKey);
    if (cached) return cached;
    // Fail closed if the binding is missing; never bypass the shared limit.
    if (!env.GEOCODER) return errorResponse(503, 'Geocoding is not configured');
    const proxy = env.GEOCODER.get(env.GEOCODER.idFromName('public-nominatim'));
    const res = await proxy.fetch(new Request(target.url));

    if (res.status === 429) {
      const response = errorResponse(429, 'Rate limited. Try again shortly.');
      response.headers.set('Retry-After', res.headers.get('Retry-After') ?? '2');
      return response;
    }

    if (!res.ok) {
      return errorResponse(res.status, 'Upstream geocoding error');
    }

    const body = await res.text();
    const response = new Response(body, {
      status: res.status,
      headers: {
        ...jsonHeaders(),
        'Cache-Control': GEOCODE_CACHE_CONTROL,
      },
    });
    // The object handles all misses; successful answers remain cached at each
    // edge for the policy-required TTL. Cache errors must not discard results.
    if (cache) {
      await cache.put(cacheKey, response.clone()).catch(() => null);
    }
    return response;
  } catch {
    return new Response(JSON.stringify({ error: 'Geocoding service unavailable' }), {
      status: 502,
      headers: {
        ...jsonHeaders(),
        'Cache-Control': 'no-store',
      },
    });
  }
}

function methodNotAllowed() {
  return new Response(JSON.stringify({ error: 'Method not allowed' }), {
    status: 405,
    headers: {
      ...jsonHeaders(),
      'Cache-Control': 'no-store',
      Allow: 'GET, HEAD, OPTIONS',
    },
  });
}

function errorResponse(status: number, message: string) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { ...jsonHeaders(), 'Cache-Control': 'no-store' },
  });
}

function badRequest(message: string) {
  return new Response(JSON.stringify({ error: message }), {
    status: 400,
    headers: jsonHeaders(),
  });
}

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    ...SECURITY_HEADERS,
  };
}

function jsonHeaders() {
  return {
    ...corsHeaders(),
    'Content-Type': 'application/json',
  };
}

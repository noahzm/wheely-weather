import { describe, it, expect, vi, afterEach } from 'vitest';
import worker, { type Env } from './index';
import { NominatimProxy } from './nominatim';
import * as weatherkit from './weatherkit';

// API routes must never fall through to static assets.
const apiEnv: Env = {
  GEOCODER: {
    idFromName: (name) => name,
    get: () => ({ fetch: (request) => globalThis.fetch(request.url) }),
  },
  ASSETS: {
    fetch: () => Promise.reject(new Error('API route reached ASSETS')),
  },
};

describe('Cloudflare Worker geocode proxy', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe('OPTIONS preflight', () => {
    it('returns 204 with CORS headers', async () => {
      const request = new Request('https://wheelyweather.app/api/geocode/search?q=Boston', {
        method: 'OPTIONS',
      });
      const response = await worker.fetch(request, apiEnv);
      expect(response.status).toBe(204);
      expect(response.headers.get('Access-Control-Allow-Origin')).toBe('https://wheelyweather.app');
      expect(response.headers.get('Access-Control-Allow-Methods')).toContain('GET');
    });
  });

  it.each(['http://localhost:8081', 'http://127.0.0.1:8082'])(
    'allows the local development origin %s through the shared proxy',
    async (origin) => {
      const response = await worker.fetch(
        new Request('https://wheelyweather.app/api/geocode/search?q=Boston', {
          method: 'OPTIONS',
          headers: { Origin: origin },
        }),
        apiEnv,
      );
      expect(response.status).toBe(204);
      expect(response.headers.get('Access-Control-Allow-Origin')).toBe(origin);
      expect(response.headers.get('Vary')).toBe('Origin');
      expect(response.headers.get('Access-Control-Allow-Credentials')).toBeNull();
    },
  );

  it('does not reflect arbitrary website origins', async () => {
    const response = await worker.fetch(
      new Request('https://wheelyweather.app/api/geocode/search?q=Boston', {
        method: 'OPTIONS',
        headers: { Origin: 'https://unrelated.example' },
      }),
      apiEnv,
    );
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('https://wheelyweather.app');
  });

  describe('/api/geocode/search', () => {
    it('rejects unsupported HTTP methods with 405', async () => {
      const request = new Request('https://wheelyweather.app/api/geocode/search?q=Boston', {
        method: 'POST',
      });
      const response = await worker.fetch(request, apiEnv);
      expect(response.status).toBe(405);
      expect(response.headers.get('Allow')).toBe('GET, HEAD, OPTIONS');
      const body: unknown = await response.json();
      expect(body).toEqual({ error: 'Method not allowed' });
    });

    it('rejects missing q parameter with 400', async () => {
      const request = new Request('https://wheelyweather.app/api/geocode/search');
      const response = await worker.fetch(request, apiEnv);
      expect(response.status).toBe(400);
      const body: unknown = await response.json();
      expect(body).toEqual({ error: 'Missing q parameter' });
    });

    it('rejects overly long queries with 400', async () => {
      const longQuery = 'a'.repeat(201);
      const request = new Request(`https://wheelyweather.app/api/geocode/search?q=${longQuery}`);
      const response = await worker.fetch(request, apiEnv);
      expect(response.status).toBe(400);
      const body: unknown = await response.json();
      expect(body).toEqual({ error: 'Query too long' });
    });

    it('proxies valid search and applies cache headers on 200', async () => {
      const mockNominatimResponse = [{ lat: '42.36', lon: '-71.05', display_name: 'Boston, MA' }];
      globalThis.fetch = vi.fn().mockResolvedValue(
        new Response(JSON.stringify(mockNominatimResponse), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

      const request = new Request('https://wheelyweather.app/api/geocode/search?q=Boston');
      const response = await worker.fetch(request, apiEnv);
      expect(response.status).toBe(200);
      expect(response.headers.get('Cache-Control')).toBe('public, max-age=86400');
      expect(response.headers.get('Access-Control-Allow-Origin')).toBe('https://wheelyweather.app');
      expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
      expect(response.headers.get('X-Frame-Options')).toBe('DENY');
      expect(response.headers.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
      expect(response.headers.get('Permissions-Policy')).toBe(
        'camera=(), microphone=(), geolocation=(self)',
      );
      const data: unknown = await response.json();
      expect(data).toEqual(mockNominatimResponse);
    });

    it('fails closed if the global throttle is not configured', async () => {
      globalThis.fetch = vi.fn();
      const response = await worker.fetch(
        new Request('https://wheelyweather.app/api/geocode/search?q=Boston'),
        { ASSETS: apiEnv.ASSETS },
      );
      expect(response.status).toBe(503);
      expect(globalThis.fetch).not.toHaveBeenCalled();
    });

    it('serves cached searches without consuming another global request', async () => {
      const entries = new Map<string, Response>();
      vi.stubGlobal('caches', {
        default: {
          match: (key: Request) => Promise.resolve(entries.get(key.url)?.clone()),
          put: (key: Request, response: Response) => {
            entries.set(key.url, response);
            return Promise.resolve();
          },
        },
      });
      const proxyFetch = vi.fn((_request: Request) => Promise.resolve(new Response('[]')));
      const env = {
        ...apiEnv,
        GEOCODER: { idFromName: (name: string) => name, get: () => ({ fetch: proxyFetch }) },
      };
      const search = (q: string) =>
        worker.fetch(new Request(`https://wheelyweather.app/api/geocode/search?q=${q}`), env);
      const first = await search('New%20York');
      expect(first.status).toBe(200);
      // Case and spacing don't change what Nominatim returns.
      const second = await search('new%20%20york%20');
      expect(await second.json()).toEqual([]);
      expect(proxyFetch).toHaveBeenCalledTimes(1);
      expect(
        new URL(proxyFetch.mock.calls[0]?.[0].url ?? '').searchParams.get('accept-language'),
      ).toBe('en');
      expect(second.headers.get('Cache-Control')).toBe('public, max-age=86400');
    });

    it('handles 429 rate limit with no-store', async () => {
      globalThis.fetch = vi
        .fn()
        .mockResolvedValue(new Response('Too Many Requests', { status: 429 }));

      const request = new Request('https://wheelyweather.app/api/geocode/search?q=Boston');
      const response = await worker.fetch(request, apiEnv);
      expect(response.status).toBe(429);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      const body: unknown = await response.json();
      expect(body).toEqual({ error: 'Rate limited. Try again shortly.' });
    });

    it('sets no-store and returns JSON error on upstream server errors (e.g. 500)', async () => {
      globalThis.fetch = vi
        .fn()
        .mockResolvedValue(new Response('Internal Server Error', { status: 500 }));

      const request = new Request('https://wheelyweather.app/api/geocode/search?q=Boston');
      const response = await worker.fetch(request, apiEnv);
      expect(response.status).toBe(500);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      const body: unknown = await response.json();
      expect(body).toEqual({ error: 'Upstream geocoding error' });
    });

    it('catches network exceptions and returns 502 with no-store', async () => {
      globalThis.fetch = vi.fn().mockRejectedValue(new Error('Connection reset'));

      const request = new Request('https://wheelyweather.app/api/geocode/search?q=Boston');
      const response = await worker.fetch(request, apiEnv);
      expect(response.status).toBe(502);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      const body: unknown = await response.json();
      expect(body).toEqual({ error: 'Geocoding service unavailable' });
    });
  });

  describe('/api/geocode/reverse', () => {
    it('rejects missing lat or lon with 400', async () => {
      const request = new Request('https://wheelyweather.app/api/geocode/reverse?lat=42.36');
      const response = await worker.fetch(request, apiEnv);
      expect(response.status).toBe(400);
      const body: unknown = await response.json();
      expect(body).toEqual({ error: 'Missing lat or lon parameter' });
    });

    it('rejects invalid coordinates with 400', async () => {
      const request = new Request(
        'https://wheelyweather.app/api/geocode/reverse?lat=invalid&lon=-71.05',
      );
      const response = await worker.fetch(request, apiEnv);
      expect(response.status).toBe(400);
      const body: unknown = await response.json();
      expect(body).toEqual({ error: 'Invalid coordinates' });
    });

    it('rejects out of range coordinates with 400', async () => {
      const request = new Request(
        'https://wheelyweather.app/api/geocode/reverse?lat=95&lon=-71.05',
      );
      const response = await worker.fetch(request, apiEnv);
      expect(response.status).toBe(400);
      const body: unknown = await response.json();
      expect(body).toEqual({ error: 'Invalid coordinates' });
    });

    it('proxies valid reverse geocode and applies cache headers on 200', async () => {
      const mockResult = { address: { city: 'Boston', state: 'Massachusetts' } };
      globalThis.fetch = vi.fn().mockResolvedValue(
        new Response(JSON.stringify(mockResult), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

      const request = new Request(
        'https://wheelyweather.app/api/geocode/reverse?lat=42.360081&lon=-71.058884',
      );
      const response = await worker.fetch(request, apiEnv);
      expect(response.status).toBe(200);
      expect(response.headers.get('Cache-Control')).toBe('public, max-age=86400');
      // Rounded to ~100 m before it leaves for Nominatim, and cached for a day.
      const [upstream] = vi.mocked(globalThis.fetch).mock.calls[0] ?? [];
      expect(upstream).toBe(
        'https://nominatim.openstreetmap.org/reverse?lat=42.360&lon=-71.059&format=json&accept-language=en',
      );
      const data: unknown = await response.json();
      expect(data).toEqual(mockResult);
    });
  });

  describe('/api/forecast', () => {
    const weatherEnv: Env = {
      ...apiEnv,
      WEATHERKIT_TEAM_ID: 'TEAM123',
      WEATHERKIT_SERVICE_ID: 'app.wheelyweather.weatherkit',
      WEATHERKIT_KEY_ID: 'KEY456',
      WEATHERKIT_PRIVATE_KEY: 'unused: fetchWeatherKitForecast is mocked',
    };

    it('returns 503 until the WeatherKit secrets are set', async () => {
      const request = new Request('https://wheelyweather.app/api/forecast?lat=35.78&lon=-78.64');
      const response = await worker.fetch(request, apiEnv);
      expect(response.status).toBe(503);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
    });

    it('rejects invalid coordinates with 400', async () => {
      const request = new Request('https://wheelyweather.app/api/forecast?lat=95&lon=-78.64');
      const response = await worker.fetch(request, weatherEnv);
      expect(response.status).toBe(400);
    });

    it('rejects unsupported HTTP methods with 405', async () => {
      const request = new Request('https://wheelyweather.app/api/forecast?lat=35.78&lon=-78.64', {
        method: 'POST',
      });
      const response = await worker.fetch(request, weatherEnv);
      expect(response.status).toBe(405);
    });

    const forecast = { hourly: {}, daily: {} };
    const alerts = [{ type: 'weatherkit', severity: 'warning', event: 'Flood Watch' }];

    function stubAqi(body: unknown, ok = true) {
      globalThis.fetch = vi.fn(() =>
        Promise.resolve(new Response(JSON.stringify(body), { status: ok ? 200 : 500 })),
      );
    }

    /** A stand-in for Workers' `caches.default`, keyed by URL. */
    function stubEdgeCache() {
      const entries = new Map<string, Response>();
      const cache = {
        match: vi.fn((key: Request) => Promise.resolve(entries.get(key.url)?.clone())),
        put: vi.fn((key: Request, response: Response) => {
          entries.set(key.url, response);
          return Promise.resolve();
        }),
      };
      vi.stubGlobal('caches', { default: cache });
      return { cache, entries };
    }

    it('bundles forecast, alerts and AQI for rounded coordinates', async () => {
      const fetchForecast = vi
        .spyOn(weatherkit, 'fetchWeatherKitForecast')
        .mockResolvedValue({ forecast, alerts } as never);
      stubAqi({ current: { us_aqi: 37 } });
      const request = new Request(
        'https://wheelyweather.app/api/forecast?lat=35.7796&lon=-78.6382',
      );
      const response = await worker.fetch(request, weatherEnv);
      expect(response.status).toBe(200);
      expect(response.headers.get('Cache-Control')).toBe('no-cache');
      expect(response.headers.get('Access-Control-Allow-Origin')).toBe('https://wheelyweather.app');
      expect(fetchForecast).toHaveBeenCalledWith(weatherEnv, 35.78, -78.64);
      expect(await response.json()).toEqual({ forecast, alerts, aqi: 37 });
    });

    it('caches a bundle at the edge, after responding', async () => {
      const { entries } = stubEdgeCache();
      vi.spyOn(weatherkit, 'fetchWeatherKitForecast').mockResolvedValue({
        forecast,
        alerts,
      } as never);
      stubAqi({ current: { us_aqi: 37 } });
      const waitUntil = vi.fn();
      const request = new Request(
        'https://wheelyweather.app/api/forecast?lat=35.7796&lon=-78.6382',
      );
      const response = await worker.fetch(request, weatherEnv, { waitUntil });
      expect(response.headers.get('Cache-Control')).toBe('no-cache');
      expect(waitUntil).toHaveBeenCalledTimes(1);
      const stored = entries.get('https://wheelyweather.app/api/forecast?lat=35.78&lon=-78.64');
      expect(stored?.headers.get('Cache-Control')).toBe('public, max-age=600');
    });

    it('caches a bundle without AQI only briefly', async () => {
      const { entries } = stubEdgeCache();
      vi.spyOn(weatherkit, 'fetchWeatherKitForecast').mockResolvedValue({
        forecast,
        alerts: [],
      } as never);
      stubAqi({}, false);
      const request = new Request('https://wheelyweather.app/api/forecast?lat=35.78&lon=-78.64');
      const response = await worker.fetch(request, weatherEnv);
      expect(response.status).toBe(200);
      expect(response.headers.get('Cache-Control')).toBe('no-cache');
      expect(await response.json()).toEqual({ forecast, alerts: [], aqi: null });
      const stored = entries.get('https://wheelyweather.app/api/forecast?lat=35.78&lon=-78.64');
      expect(stored?.headers.get('Cache-Control')).toBe('public, max-age=60');
    });

    // Cloudflare raises a short max-age to the zone's Browser Cache TTL (4 h by
    // default) on cache hits; the Worker must set the browser header itself.
    it('serves edge hits with the browser cache header, not the stored one', async () => {
      const { cache } = stubEdgeCache();
      const hit = new Response(JSON.stringify({ forecast, alerts: [], aqi: 37 }), {
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=14400' },
      });
      cache.match.mockResolvedValueOnce(hit);
      const fetchForecast = vi.spyOn(weatherkit, 'fetchWeatherKitForecast');
      const request = new Request('https://wheelyweather.app/api/forecast?lat=35.78&lon=-78.64');
      const response = await worker.fetch(request, weatherEnv);
      expect(response.headers.get('Cache-Control')).toBe('no-cache');
      expect(await response.json()).toEqual({ forecast, alerts: [], aqi: 37 });
      expect(fetchForecast).not.toHaveBeenCalled();
    });

    it('returns 502 when WeatherKit fails', async () => {
      vi.spyOn(console, 'error').mockReturnValue();
      vi.spyOn(weatherkit, 'fetchWeatherKitForecast').mockRejectedValue(
        new Error('WeatherKit 401'),
      );
      const request = new Request('https://wheelyweather.app/api/forecast?lat=35.78&lon=-78.64');
      const response = await worker.fetch(request, weatherEnv);
      expect(response.status).toBe(502);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
    });

    it('throttles uncached forecast requests with 429 before calling WeatherKit', async () => {
      const fetchForecast = vi.spyOn(weatherkit, 'fetchWeatherKitForecast');
      const limit = vi.fn().mockResolvedValue({ success: false });
      const request = new Request('https://wheelyweather.app/api/forecast?lat=35.78&lon=-78.64', {
        headers: { 'CF-Connecting-IP': '203.0.113.10' },
      });
      const response = await worker.fetch(request, {
        ...weatherEnv,
        FORECAST_RATE_LIMITER: { limit },
      });
      expect(response.status).toBe(429);
      expect(response.headers.get('Retry-After')).toBe('60');
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      expect(limit).toHaveBeenCalledWith({ key: '203.0.113.10' });
      expect(fetchForecast).not.toHaveBeenCalled();
    });

    it('serves cached forecast hits without consuming the rate limiter', async () => {
      const { cache } = stubEdgeCache();
      cache.match.mockResolvedValueOnce(
        new Response(JSON.stringify({ forecast, alerts: [], aqi: 37 }), {
          headers: { 'Content-Type': 'application/json' },
        }),
      );
      const limit = vi.fn().mockResolvedValue({ success: false });
      const request = new Request('https://wheelyweather.app/api/forecast?lat=35.78&lon=-78.64');
      const response = await worker.fetch(request, {
        ...weatherEnv,
        FORECAST_RATE_LIMITER: { limit },
      });
      expect(response.status).toBe(200);
      expect(limit).not.toHaveBeenCalled();
    });

    it('still returns the forecast when edge cache writes fail', async () => {
      const { cache } = stubEdgeCache();
      cache.put.mockRejectedValueOnce(new Error('Cache write failed'));
      vi.spyOn(weatherkit, 'fetchWeatherKitForecast').mockResolvedValue({
        forecast,
        alerts,
      } as never);
      stubAqi({ current: { us_aqi: 37 } });
      const request = new Request('https://wheelyweather.app/api/forecast?lat=35.78&lon=-78.64');
      const response = await worker.fetch(request, weatherEnv);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ forecast, alerts, aqi: 37 });
    });
  });

  describe('other paths', () => {
    it('hands non-geocode requests to the static assets unchanged', async () => {
      const assetResponse = new Response('<!DOCTYPE html><html></html>', { status: 200 });
      const fakeAssetFetch = vi.fn().mockResolvedValue(assetResponse);

      const request = new Request('https://wheelyweather.app/api/unknown');
      const response = await worker.fetch(request, { ASSETS: { fetch: fakeAssetFetch } });
      expect(fakeAssetFetch).toHaveBeenCalledWith(request);
      expect(response).toBe(assetResponse);
    });
  });
});

describe('Nominatim shared throttle', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function objectState() {
    const values = new Map<string, number>();
    let queue: Promise<unknown> = Promise.resolve();
    return {
      storage: {
        get: <T>(key: string): Promise<T | undefined> =>
          Promise.resolve(values.get(key) as T | undefined),
        put: (key: string, value: number) => {
          values.set(key, value);
          return Promise.resolve();
        },
      },
      blockConcurrencyWhile<T>(callback: () => Promise<T>): Promise<T> {
        const result = queue.then(callback);
        queue = result.then(
          () => null,
          () => null,
        );
        return result;
      },
    };
  }

  it('shares the limit across requests and object restarts, then allows the next request', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
    const fetchMock = vi.fn(() => Promise.resolve(new Response('[]')));
    vi.stubGlobal('fetch', fetchMock);
    const state = objectState();
    const request = new Request('https://nominatim.openstreetmap.org/search?q=Boston');
    const first = new NominatimProxy(state);
    const responses = await Promise.all([first.fetch(request), first.fetch(request)]);
    expect(responses.map((response) => response.status)).toEqual([200, 429]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]).toMatchObject([
      request.url,
      {
        headers: {
          'User-Agent': 'WheelyWeather/1.0 (https://wheelyweather.app; contact@wheelyweather.app)',
        },
      },
    ]);
    const restarted = new NominatimProxy(state);
    const throttled = await restarted.fetch(request);
    expect(throttled.status).toBe(429);
    vi.setSystemTime(11_100);
    const allowed = await restarted.fetch(request);
    expect(allowed.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('never proxies arbitrary origins or paths', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const proxy = new NominatimProxy(objectState());
    for (const url of [
      'https://example.test/search',
      'https://nominatim.openstreetmap.org/details',
    ]) {
      const response = await proxy.fetch(new Request(url));
      expect(response.status).toBe(400);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

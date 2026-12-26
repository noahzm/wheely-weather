import { expect, test, type Page } from '@playwright/test';

const DURHAM = { lat: 35.99, lon: -78.78, label: 'Durham, NC' };
const DENVER = { lat: 39.74, lon: -104.99, label: 'Denver, CO' };

/** A fair forecast in UTC, starting twelve hours ago like the real one. */
function forecastBundle() {
  const day = 24 * 60 * 60 * 1000;
  const hour = 60 * 60 * 1000;
  const now = Math.floor(Date.now() / hour) * hour;
  const at = (ms: number) => new Date(ms).toISOString().slice(0, 16);
  const hours = Array.from({ length: 180 }, (_, i) => at(now + (i - 12) * hour));
  const days = Array.from({ length: 8 }, (_, i) => at(now + i * day).slice(0, 10));
  const every = (list: string[], value: number) => list.map(() => value);
  return {
    forecast: {
      utc_offset_seconds: 0,
      current: {
        time: at(now),
        temperature_2m: 68,
        apparent_temperature: 68,
        weather_code: 0,
        wind_speed_10m: 4,
        wind_gusts_10m: 6,
        dewpoint_2m: 50,
        wind_direction_10m: 90,
      },
      hourly: {
        time: hours,
        temperature_2m: every(hours, 68),
        apparent_temperature: every(hours, 68),
        precipitation_probability: every(hours, 0),
        precipitation: every(hours, 0),
        wind_speed_10m: every(hours, 4),
        wind_gusts_10m: every(hours, 6),
        wind_direction_10m: every(hours, 90),
        weather_code: every(hours, 0),
        dewpoint_2m: every(hours, 50),
        uv_index: every(hours, 1),
      },
      daily: {
        time: days,
        temperature_2m_max: every(days, 72),
        temperature_2m_min: every(days, 55),
        apparent_temperature_max: every(days, 72),
        precipitation_probability_max: every(days, 0),
        wind_speed_10m_max: every(days, 6),
        wind_gusts_10m_max: every(days, 8),
        weather_code: every(days, 0),
        uv_index_max: every(days, 1),
        sunrise: days.map((date) => `${date}T06:00`),
        sunset: days.map((date) => `${date}T20:00`),
      },
    },
    alerts: [],
    aqi: 20,
  };
}

/** Opens the app on a saved place with two pins, counting forecast downloads. */
async function openLiveApp(page: Page) {
  await page.clock.install();
  const downloads: string[] = [];
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/forecast') {
      downloads.push(url.searchParams.get('lat') ?? '');
      await route.fulfill({ json: forecastBundle() });
    } else if (url.origin === 'http://127.0.0.1:4173' && !url.pathname.startsWith('/api/')) {
      await route.continue();
    } else {
      await route.abort();
    }
  });
  await page.addInitScript(
    ({ durham, pins }) => {
      if (localStorage.getItem('ww_location') !== null) return;
      const saved = { version: 1, lat: durham.lat, lon: durham.lon, name: durham.label };
      localStorage.setItem('ww_location', JSON.stringify({ ...saved, source: 'manual' }));
      localStorage.setItem('ww_home_location', JSON.stringify({ version: 1, cleared: true }));
      localStorage.setItem('ww_pinned_locations', JSON.stringify(pins));
    },
    { durham: DURHAM, pins: [DURHAM, DENVER] },
  );
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Location: Durham/ })).toBeVisible();
  return downloads;
}

test('changing a setting re-rates the forecasts already downloaded', async ({ page }) => {
  const downloads = await openLiveApp(page);
  // The place on screen, then the other pin in the background.
  await expect.poll(() => downloads.length).toBe(2);

  await page.getByRole('tab', { name: 'Settings', exact: true }).click();
  await page.getByRole('switch', { name: 'Night riding' }).click();
  await page.getByRole('button', { name: /^Ride length: 3 hours/ }).click();
  await page.getByRole('radio', { name: '1 hour', exact: true }).click();
  // Pins wait a second before they load.
  await page.clock.runFor(1500);
  await page.getByRole('tab', { name: 'Weather', exact: true }).click();
  await expect(
    page.getByRole('button', { name: /1-hour ride\. Change ride length/ }),
  ).toBeVisible();
  expect(downloads).toHaveLength(2);
});

test('a place picked while GPS is still looking stays picked', async ({ page }) => {
  await page.addInitScript(() => {
    const position = { coords: { latitude: 47.6, longitude: -122.3, accuracy: 10 } };
    Object.defineProperty(navigator, 'permissions', {
      value: { query: () => Promise.resolve({ state: 'granted' }) },
    });
    Object.defineProperty(navigator, 'geolocation', {
      value: {
        getCurrentPosition: (onFix: (fix: unknown) => void) => {
          setTimeout(() => {
            document.documentElement.dataset.fix = 'yes';
            onFix({ ...position, timestamp: Date.now() });
          }, 1500);
        },
        watchPosition: () => 1,
        clearWatch: () => null,
      },
    });
  });
  await openLiveApp(page);
  await page.getByRole('tab', { name: /Current location/ }).click();
  await page.getByRole('tab', { name: /Denver/ }).click();
  await expect(page.locator('html')).toHaveAttribute('data-fix', 'yes');
  await page.clock.runFor(500);
  await expect(page.getByRole('heading', { name: /Location: Denver/ })).toBeVisible();
  const saved = await page.evaluate(() => localStorage.getItem('ww_location'));
  expect(JSON.parse(saved ?? '{}')).toMatchObject({ name: 'Denver, CO', source: 'manual' });
});

test('a pin removed while the forecast loads stays removed', async ({ page }) => {
  await openLiveApp(page);
  const { promise: held, resolve: release } = Promise.withResolvers<null>();
  await page.route('**/api/forecast?lat=42**', async (route) => {
    await held;
    await route.fulfill({ json: forecastBundle() });
  });
  await page.route('**/api/geocode/search?**', (route) =>
    route.fulfill({
      json: [{ lat: '42.36', lon: '-71.05', address: { city: 'Boston', state: 'Massachusetts' } }],
    }),
  );
  await page.getByRole('tab', { name: 'Search', exact: true }).click();
  const field = page.getByRole('textbox', { name: 'Search for a location' });
  await field.fill('Boston');
  await field.press('Enter');
  await page.getByRole('button', { name: 'Boston, Massachusetts', exact: true }).click();
  await page.getByRole('tab', { name: 'Search', exact: true }).click();
  const pins = () => page.getByRole('button', { name: 'Unpin location' });
  await expect(pins()).toHaveCount(2);
  await pins().first().click();
  await expect(pins()).toHaveCount(1);
  release(null);
  // The load that began with both pins has landed: Boston is now in Recent.
  await expect(
    page.getByRole('button', { name: 'Boston, Massachusetts', exact: true }),
  ).toBeVisible();
  await expect(pins()).toHaveCount(1);
});

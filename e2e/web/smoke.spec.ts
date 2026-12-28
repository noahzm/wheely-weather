import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  // Deterministic previews need no third-party services or telemetry. Blocking
  // unexpected requests keeps the tests independent of external services.
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    await (url.origin !== 'http://127.0.0.1:4173' || url.pathname.startsWith('/api/')
      ? route.abort()
      : route.continue());
  });
});

test('the production export starts and keeps the preview across tab navigation', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?mock=ride');
  await expect(page.getByRole('heading', { name: 'Hour by hour' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Location: Mock: Ride Day/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Location: Mock: Ride Day/ })).toHaveCount(0);

  await page.getByRole('tab', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('switch', { name: 'Night riding' })).toBeVisible();
  await page.getByRole('tab', { name: 'Search', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Search for a location' })).toBeVisible();
  await page.getByRole('tab', { name: 'Weather', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Location: Mock: Ride Day/ })).toBeVisible();
  expect(errors).toEqual([]);
});

test('ride settings update the forecast and persist across reloads', async ({ page }) => {
  await page.goto('/?mock=ride');
  await page.getByRole('tab', { name: 'Settings', exact: true }).click();
  const night = page.getByRole('switch', { name: 'Night riding' });
  await night.click();
  await expect(night).toBeChecked();
  await page.getByRole('radio', { name: '°C', exact: true }).click();
  await expect(page.getByRole('radio', { name: '°C', exact: true })).toBeChecked();
  await page.getByRole('button', { name: 'Ride length: 3 hours', exact: true }).click();
  await page.getByRole('radio', { name: '1 hour', exact: true }).click();
  await page.getByRole('tab', { name: 'Weather', exact: true }).click();
  await expect(
    page.getByRole('button', { name: /1-hour ride\. Change ride length/ }),
  ).toBeVisible();
  await page.getByRole('tab', { name: 'Settings', exact: true }).click();
  await expect(page).toHaveURL(/\/settings(?:[/?#]|$)/);
  await expect(night).toBeChecked();
  await page.reload();
  await expect(night).toBeChecked();
  await expect(page.getByRole('radio', { name: '°C', exact: true })).toBeChecked();
  await expect(
    page.getByRole('button', { name: 'Ride length: 1 hour', exact: true }),
  ).toBeVisible();
});

test('Search can remove a recent place and remembers the removal', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('ww_recent_locations') === null) {
      localStorage.setItem(
        'ww_recent_locations',
        JSON.stringify([
          { lat: 35.8, lon: -78.63, label: 'Raleigh, NC' },
          { lat: 36, lon: -78.9, label: 'Durham, NC' },
        ]),
      );
      localStorage.setItem(
        'ww_pinned_locations',
        JSON.stringify([{ lat: 35.99, lon: -78.78, label: 'Research Triangle Park, NC' }]),
      );
    }
  });
  await page.goto('/?mock=ride');
  await page.getByRole('tab', { name: 'Search', exact: true }).click();
  const removeRaleigh = page.getByRole('button', { name: 'Remove Raleigh, NC from Recent' });
  // A latched preview may display real history, but cannot delete it.
  await expect(page.getByRole('button', { name: 'Raleigh, NC', exact: true })).toBeVisible();
  await expect(removeRaleigh).toHaveCount(0);

  await page.goto('/location');
  await removeRaleigh.click();
  await expect(removeRaleigh).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole('button', { name: 'Remove Durham, NC from Recent' })).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Research Triangle Park, NC', exact: true }),
  ).toBeVisible();
  await expect(removeRaleigh).toHaveCount(0);
});

test('collapsed alerts and forecast details are absent from the accessibility tree', async ({
  page,
}) => {
  await page.goto('/?mock=alert');
  const alert = page.getByRole('button', { name: /^Severe Thunderstorm Warning/ });
  await expect(alert).toBeVisible();
  const instruction = 'Move to a sturdy shelter';
  await expect.poll(() => page.locator('body').ariaSnapshot()).not.toContain(instruction);
  await alert.click();
  await expect
    .poll(async () => {
      const snapshot = await page.locator('body').ariaSnapshot();
      return snapshot.split(instruction).length - 1;
    })
    .toBe(1);
  await alert.click();
  await expect.poll(() => page.locator('body').ariaSnapshot()).not.toContain(instruction);

  const today = page.getByRole('button', { name: /^Today:/ });
  const row = today.locator('..');
  const detailCount = async () => {
    const snapshot = await row.ariaSnapshot();
    return (snapshot.match(/gusts\s+28\s+mph/g) ?? []).length;
  };
  await expect.poll(detailCount).toBe(0);
  await today.click();
  await expect(today).toHaveAttribute('aria-expanded', 'true');
  await expect.poll(detailCount).toBe(1);
  await today.click();
  await expect(today).toHaveAttribute('aria-expanded', 'false');
  await expect.poll(detailCount).toBe(0);
});

test('place search requires submission and supports keyboard, button and retries', async ({
  page,
}) => {
  await page.clock.install();
  let searches = 0;
  await page.route('**/api/geocode/search?**', async (route) => {
    searches += 1;
    await route.fulfill({
      status: searches === 3 ? 429 : 200,
      contentType: 'application/json',
      body: JSON.stringify(
        searches === 3
          ? { error: 'Rate limited' }
          : [{ lat: '42.36', lon: '-71.05', address: { city: 'Boston', state: 'Massachusetts' } }],
      ),
    });
  });
  await page.goto('/?mock=ride');
  await page.getByRole('tab', { name: 'Search', exact: true }).click();
  const field = page.getByRole('textbox', { name: 'Search for a location' });
  const submit = page.getByRole('button', { name: 'Search places', exact: true });
  await expect(submit).toBeDisabled();
  await field.fill('Bo');
  await expect(submit).toBeEnabled();
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(field).toBeFocused();
  await expect(submit).toBeDisabled();
  await field.fill('Boston');
  await expect(page.getByText('Press Search to find a place.')).toBeVisible();
  // Exceed the previous 300 ms debounce to catch accidental autocomplete.
  await page.clock.runFor(500);
  expect(searches).toBe(0);
  await field.press('Enter');
  await expect(
    page.getByRole('button', { name: 'Boston, Massachusetts', exact: true }),
  ).toBeVisible();
  await expect.poll(() => searches).toBe(1);
  await field.fill('Elsewhere');
  await field.fill('Boston');
  await expect(page.getByText('Press Search to find a place.')).toBeVisible();
  await page.clock.runFor(500);
  expect(searches).toBe(1);
  await submit.click();
  await expect(
    page.getByRole('button', { name: 'Boston, Massachusetts', exact: true }),
  ).toBeVisible();
  await expect.poll(() => searches).toBe(2);
  await submit.click();
  await expect(page.getByText('Too many searches. Try again shortly.')).toBeVisible();
  await submit.click();
  await expect(
    page.getByRole('button', { name: 'Boston, Massachusetts', exact: true }),
  ).toBeVisible();
  await expect.poll(() => searches).toBe(4);
});

test('home ride length previews, cancels, and applies without leaving home', async ({ page }) => {
  await page.goto('/?mock=wait');
  const chip = page.getByRole('button', { name: /3-hour ride\. Change ride length/ });
  await chip.click();
  await expect(page.getByText(/^Today · /)).toBeVisible();
  await page.getByRole('radio', { name: '1 hour', exact: true }).click();
  await expect(page.getByRole('radio', { name: '1 hour', exact: true })).toBeChecked();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(chip).toBeVisible();
  await chip.click();
  await expect(page.getByRole('radio', { name: '3 hours', exact: true })).toBeChecked();
  await page.getByRole('radio', { name: '1 hour', exact: true }).click();
  await page.getByRole('button', { name: 'Use this ride length' }).click();
  await expect(
    page.getByRole('button', { name: /1-hour ride\. Change ride length/ }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/?\?mock=wait$/);
  await page.reload();
  await expect(
    page.getByRole('button', { name: /1-hour ride\. Change ride length/ }),
  ).toBeVisible();
});

test('hourly shortcuts return to now and the recommended ride', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-07-15T11:00:00') });
  await page.goto('/?mock=wait');
  const chart = page.getByRole('slider', { name: 'Hourly ride-condition chart' });
  const now = page.getByRole('button', { name: 'Now', exact: true });
  const best = page.getByRole('button', { name: 'Best ride', exact: true });
  await expect(best).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: 'Today’s kit' })).toBeVisible();
  await expect(chart).toHaveAttribute('aria-valuetext', /2 PM,/);
  await expect(page.getByText(/2 PM–5 PM/).first()).toBeVisible();
  const bestValue = await chart.getAttribute('aria-valuetext');
  expect(bestValue).toBeTruthy();
  await now.click();
  await expect(now).toHaveAttribute('aria-selected', 'true');
  await expect(chart).toHaveAttribute('aria-valuetext', /^Now, Bad/);
  await expect(page.getByRole('heading', { name: 'If you go at 11 AM' })).toBeVisible();
  await expect(page.getByText('Rain jacket', { exact: true })).toBeVisible();
  // The scene follows the picked hour: rain now, clear by the ride.
  await expect(page.getByTestId('verdict-scene-rain')).toHaveCount(1);
  await best.click();
  await expect(best).toHaveAttribute('aria-selected', 'true');
  await expect(chart).toHaveAttribute('aria-valuetext', bestValue ?? '');
  await expect(page.getByTestId('verdict-scene-clear')).toHaveCount(1);
  await expect(page.getByRole('heading', { name: 'Today’s kit' })).toBeVisible();
  await chart.focus();
  await chart.press('ArrowRight');
  await expect(page.getByRole('heading', { name: 'Kit for 3 PM' })).toBeVisible();
  await chart.press('ArrowLeft');
  await expect(chart).toHaveAttribute('aria-valuetext', bestValue ?? '');
  await page.goto('/?mock=rest');
  await expect(chart).toHaveAttribute('aria-valuetext', /^Now,/);
  await expect(now).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Best ride', exact: true })).toHaveCount(0);
});

test('the chart names the day once an hour runs past midnight', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-07-15T22:00:00') });
  await page.goto('/?mock=ride');
  const chart = page.getByRole('slider', { name: 'Hourly ride-condition chart' });
  await expect(chart).toHaveAttribute('aria-valuetext', /^Now,/);
  // Keys pressed before the chart centers itself on Now are lost.
  await expect.poll(() => chart.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
  await chart.focus();
  await chart.press('End');
  await expect(chart).toHaveAttribute('aria-valuetext', /^Fri 17 9 AM,/);
  await chart.press('Home');
  await expect(chart).toHaveAttribute('aria-valuetext', /^6 PM,/);
});

test('the scene turns to night for hours after dark', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-07-15T11:00:00') });
  await page.goto('/?mock=ride');
  await expect(page.getByTestId('verdict-scene-clear')).toHaveCount(1);
  const chart = page.getByRole('slider', { name: 'Hourly ride-condition chart' });
  await expect(chart).toHaveAttribute('aria-valuetext', /^Now,/);
  await expect.poll(() => chart.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
  await chart.focus();
  await chart.press('End');
  await expect(chart).toHaveAttribute('aria-valuetext', /10 PM,/);
  await expect(page.getByTestId('verdict-scene-night-partly')).toHaveCount(1);
  await expect(page.getByTestId('riso-rider').last().locator('img')).toHaveAttribute(
    'src',
    /night-partly/,
  );
});

test('an hourly refresh resets the chart, kit and weather details together', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-07-15T11:00:00') });
  await page.goto('/?mock=ride');
  const chart = page.getByRole('slider', { name: 'Hourly ride-condition chart' });
  await expect(chart).toHaveAttribute('aria-valuetext', /^Now,/);
  await expect.poll(() => chart.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
  const selectedHourX = await chart.evaluate((element) => element.clientWidth / 2 + 88);
  await chart.click({ position: { x: selectedHourX, y: 40 } });
  await expect(page.getByRole('heading', { name: 'Kit for 1 PM' })).toBeVisible();

  await page.clock.fastForward('01:00:00');
  await expect(chart).toHaveAttribute('aria-valuetext', /^Now,/);
  await expect(page.getByRole('heading', { name: 'Today’s kit' })).toBeVisible();
});

test('secondary current weather details expand accessibly and retain metric guidance', async ({
  page,
}) => {
  await page.goto('/?mock=ride');
  await expect(page.getByRole('button', { name: /^Temperature:/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Rain Chance:/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Wind:/ })).toBeVisible();
  const air = page.getByRole('button', { name: /^Air Quality:/ });
  const more = page.getByRole('button', { name: 'More weather details', exact: true });
  await expect(air).toHaveCount(0);
  // Hidden measurement clones and collapsed drawers stay inert so Tab never lands inside them.
  const collapsedFocusableCount = await page.evaluate(() => {
    const nodes = [...document.querySelectorAll('[aria-hidden="true"]')];
    return nodes.filter(
      (el) =>
        !el.hasAttribute('inert') &&
        el.querySelector('button:not([tabindex="-1"]), a:not([tabindex="-1"]), [tabindex="0"]'),
    ).length;
  });
  expect(collapsedFocusableCount).toBe(0);
  await more.click();
  await expect(
    page.getByRole('button', { name: 'Fewer weather details', exact: true }),
  ).toHaveAttribute('aria-expanded', 'true');
  await expect(air).toBeVisible();
  await air.click();
  await expect(air).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('button', { name: 'Fewer weather details', exact: true }).click();
  await expect(air).toHaveCount(0);
  await more.click();
  await expect(air).toHaveAttribute('aria-expanded', 'false');
});

test('dry heat and heavy rain keep distinct verdict landscapes', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-07-15T11:00:00') });
  await page.goto('/?mock=heat');
  await expect(page.getByRole('heading', { name: /Location: Mock: Hot Day/ })).toBeVisible();
  await expect(page.getByTestId('verdict-scene-heat')).toBeVisible();
  await expect(page.getByTestId('riso-upper-sky')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Best ride', exact: true })).toHaveCount(0);
  // The mock's long title fills a 390-point phone, where the cloud beside it
  // gives way. Leave it room.
  const height = page.viewportSize()?.height ?? 800;
  await page.setViewportSize({ width: 440, height });
  await page.goto('/?mock=rest');
  await expect(page.getByTestId('verdict-scene-rain')).toBeVisible();
  await expect(page.getByTestId('riso-upper-sky').locator('img')).toHaveAttribute(
    'src',
    /sky-rain/,
  );
});

test('the cat dresses up on a holiday, and only then', async ({ page }) => {
  const sheet = page.getByTestId('riso-rider').locator('img');
  await page.clock.install({ time: new Date('2027-01-01T11:00:00') });
  await page.goto('/?mock=heat');
  await expect(sheet).toHaveAttribute('src', /riso\/newyear\/heat/);
  await page.clock.setSystemTime(new Date('2027-01-02T11:00:00'));
  await page.goto('/?mock=heat');
  await expect(sheet).toHaveAttribute('src', /riso\/heat/);
  // A link can try the costume early.
  await page.goto('/?mock=heat&holiday=newyear');
  await expect(sheet).toHaveAttribute('src', /riso\/newyear\/heat/);
});

test('unknown routes render the custom not-found screen and recover cleanly without CSP errors', async ({
  page,
}) => {
  const cspViolations: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error' && msg.text().includes('Content Security Policy')) {
      cspViolations.push(msg.text());
    }
  });
  await page.goto('/does-not-exist');
  await expect(page.getByRole('heading', { name: 'You missed the turn' })).toBeVisible();
  await page.getByRole('button', { name: 'Back to forecast', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  expect(cspViolations).toEqual([]);
});

test('the rider pauses offscreen and responds to live reduced-motion changes', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/?mock=ride');
  const rider = page.getByTestId('riso-rider');
  // Four columns of 336px frames. Native ships a 2x version of this sheet.
  await expect(rider.locator('img')).toHaveJSProperty('naturalWidth', 1344);
  const moving = async () => {
    const start = await rider.getAttribute('style');
    await expect.poll(() => rider.getAttribute('style')).not.toBe(start);
  };
  const still = async () => {
    // Sample more than three frame intervals after the visibility change.
    await expect
      .poll(() =>
        rider.evaluate(async (element) => {
          const start = element.style.transform;
          await new Promise((resolve) => setTimeout(resolve, 420));
          return element.style.transform === start;
        }),
      )
      .toBe(true);
  };
  await moving();
  await page.evaluate(() => {
    window.scrollTo(0, document.body.scrollHeight);
  });
  await still();
  await page.evaluate(() => {
    window.scrollTo(0, 0);
  });
  await moving();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await still();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await moving();
});

test('a ninth pin is refused with a message and keeps the others', async ({ page }) => {
  // The note jumps instead of gliding, so the scrolls below can't overlap.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    const pins = Array.from({ length: 8 }, (_, i) => ({
      lat: 30 + i,
      lon: -90,
      label: `Pin ${i}`,
    }));
    localStorage.setItem('ww_pinned_locations', JSON.stringify(pins));
    localStorage.setItem(
      'ww_recent_locations',
      JSON.stringify([
        { lat: 45, lon: -90, label: 'Raleigh, NC' },
        { lat: 46, lon: -90, label: 'Durham, NC' },
        { lat: 47, lon: -90, label: 'Cary, NC' },
      ]),
    );
  });
  await page.goto('/location');
  const unpin = page.getByRole('button', { name: 'Unpin location' });
  const firstPin = page.getByRole('button', { name: 'Pin location', exact: true }).first();
  const full = page.getByText('All 8 pins are taken. Unpin a place to make room.');
  await expect(unpin).toHaveCount(8);
  // On a phone the note lands below the fold, under the floating nav bar.
  const onTop = () =>
    full.evaluate((note) => {
      const { left, top, width, height } = note.getBoundingClientRect();
      return document.elementFromPoint(left + width / 2, top + height / 2) === note;
    });
  await firstPin.click();
  await expect.poll(onTop).toBe(true);
  // Tapping again after scrolling away brings it back.
  await page.evaluate(() => {
    window.scrollTo(0, 0);
  });
  await expect.poll(onTop).toBe(false);
  await firstPin.evaluate((pin: HTMLElement) => {
    pin.click();
  });
  await expect.poll(onTop).toBe(true);
  await expect(unpin).toHaveCount(8);

  // Restoring Recent must not scroll back to a warning from the previous list.
  const search = page.getByRole('textbox', { name: 'Search for a location' });
  await search.fill('Raleigh');
  await expect(unpin).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(unpin).toHaveCount(8);
  await expect(full).toHaveCount(0);
  await expect(search).toBeInViewport({ ratio: 1 });

  await firstPin.click();
  await expect.poll(onTop).toBe(true);
  await unpin.first().click();
  await expect(full).toHaveCount(0);
  await firstPin.click();
  await expect(unpin).toHaveCount(8);
});

// Compare exports on the same machine. No timing thresholds in CI.
import { once } from 'node:events';
import { chromium } from '@playwright/test';

import { exportServer } from './serve-web-export.mjs';

const mib = (bytes) => Number((bytes / 1024 ** 2).toFixed(2));

async function sample(origin) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.route('**/*', (route) =>
      new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
    );
    // Opens on the rain falling now, with a dry best window later, independent
    // of the wall clock. Shift Date alone: page.clock also swaps in a fake
    // `performance` that drops marks.
    await page.addInitScript((start) => {
      const RealDate = Date;
      const shift = start - RealDate.now();
      globalThis.Date = class extends RealDate {
        constructor(...args) {
          super(...(args.length > 0 ? args : [RealDate.now() + shift]));
        }
        static now() {
          return RealDate.now() + shift;
        }
      };
    }, new Date('2026-07-15T11:00:00').getTime());
    await page.addInitScript(() => {
      performance.setResourceTimingBufferSize(1000);
      const watch = (selector, mark) => {
        const observer = new MutationObserver(() => {
          if (!document.querySelector(selector)) return;
          observer.disconnect();
          performance.mark(mark);
        });
        observer.observe(document, { attributes: true, childList: true, subtree: true });
      };
      watch('[role="slider"][aria-label="Hourly ride-condition chart"]', 'chart');
      globalThis.timeNextTap = () => {
        document.addEventListener(
          'pointerdown',
          () => {
            performance.mark('tap');
            watch('[data-testid="verdict-scene-rain"]', 'rain');
          },
          { once: true },
        );
      };
    });
    await page.goto(origin + '/?mock=wait');
    await page.getByTestId('verdict-scene-rain').waitFor();
    await page.getByRole('slider', { name: 'Hourly ride-condition chart' }).waitFor();
    await page.waitForLoadState('networkidle');
    const client = await page.context().newCDPSession(page);
    const heap = await client.send('Runtime.getHeapUsage');
    const initial = await page.evaluate(() => {
      const resources = [
        ...performance.getEntriesByType('navigation'),
        ...performance.getEntriesByType('resource'),
      ];
      let total = 0;
      let js = 0;
      for (const entry of resources) {
        total += entry.encodedBodySize;
        if (new URL(entry.name).pathname.endsWith('.js')) js += entry.encodedBodySize;
      }
      return { chartMs: Math.round(performance.getEntriesByName('chart')[0].startTime), total, js };
    });
    // The chart opens on the best ride but the sky on now's rain. Leaving that
    // hour and coming back brings in its clear sky, so Now has a scene to change.
    const now = page.getByRole('button', { name: 'Now', exact: true });
    await now.click();
    await page.locator('[role="slider"][aria-valuetext^="Now"]').waitFor();
    await page.getByRole('button', { name: 'Best ride', exact: true }).click();
    await page.getByTestId('verdict-scene-clear').waitFor();
    await page.evaluate(() => globalThis.timeNextTap());
    await now.click();
    await page.getByTestId('verdict-scene-rain').waitFor();
    const sceneMs = await page.evaluate(() =>
      Math.round(performance.measure('switch', 'tap', 'rain').duration),
    );
    return {
      chartMs: initial.chartMs,
      sceneMs,
      jsHeapMiB: mib(heap.usedSize),
      initialMiB: mib(initial.total),
      scriptMiB: mib(initial.js),
    };
  } finally {
    await browser.close();
  }
}

const server = exportServer().listen(0, '127.0.0.1');
try {
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const runs = [];
  for (let i = 0; i < 3; i++) runs.push(await sample(origin));
  const median = Object.fromEntries(
    Object.keys(runs[0]).map((key) => [key, runs.map((run) => run[key]).sort((a, b) => a - b)[1]]),
  );
  console.table({ ...runs, median });
} finally {
  await server[Symbol.asyncDispose]();
}

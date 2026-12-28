# Wheely Weather

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![CI Status](https://github.com/noahzm/wheely-weather/actions/workflows/ci.yml/badge.svg)](https://github.com/noahzm/wheely-weather/actions)
[![Built with Expo](https://img.shields.io/badge/Built_with-Expo-000020.svg?logo=expo&logoColor=white)](https://expo.dev/)

A cyclist-first weather app for iOS, Android, and the web. Live at [wheelyweather.app](https://wheelyweather.app).

<a href="https://apps.apple.com/app/id6788117343">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./public/app-store-badge-white.svg" />
    <img src="./public/app-store-badge-black.svg" alt="Download on the App Store" height="40" />
  </picture>
</a>

<p>
  <img src="./assets/images/readme-hero.png" alt="Three home screens: a five-star ride day, a thunderstorm with a severe weather warning, and a clear night in dark mode" width="100%" />
</p>
<p>
  <img src="./assets/images/readme-features.png" alt="Close-ups of the hourly ride ratings, what to wear on a cold day, and the week ahead with its best ride day" width="100%" />
</p>

## Features

- **Ride verdict**: a 0–5 star score and a go / maybe / skip call from temperature, wind and gusts, rain, dew point, AQI, UV, and daylight
- **Hourly and 8-day ratings**: every hour and day rated Good to Bad, with a one-line reason and the week's best ride day
- **Kit picks**: what to wear, for Casual or Roadie riders
- **Home climate**: comfort limits shift if your home runs hot, humid, or cold, more so the more often you ride outdoors
- **Locations**: search, pinned places, and a current-location mode that follows you
- **Alerts**: severe weather and air quality warnings
- **Home Screen widget** (iOS): the ride verdict and a six-hour outlook, with up to 18 hours of verdicts prepared ahead

## Tech stack

|                 | iOS              | Web                                                           | Android                     |
| --------------- | ---------------- | ------------------------------------------------------------- | --------------------------- |
| **Weather**     | Apple WeatherKit | WeatherKit via a Cloudflare Worker (Open-Meteo fallback)      | Open-Meteo                  |
| **Search**      | Apple MapKit     | Nominatim via the Worker                                      | Nominatim via the Worker    |
| **Alerts**      | WeatherKit       | WeatherKit via the Worker (National Weather Service fallback) | US National Weather Service |
| **Air quality** | Open-Meteo       | Open-Meteo                                                    | Open-Meteo                  |

Built with Expo SDK 58, Expo Router, React Native 0.88, and React 19 (React Compiler on). Hosted on Cloudflare, errors reported to Sentry.

## Getting started

Use Node 26 to match CI and EAS. iOS needs Xcode, since WeatherKit and MapKit don't run in Expo Go.

```bash
npm ci
cp .env.example .env   # optional: Sentry DSN
npm run web            # or: npm run ios / npm run android
```

## Commands

Use `npm run check:code` for a quick review and `npm run check` for the full local checks.
Both generate Expo route types once, during lint. Standalone `npm run typecheck` also
generates them.

| Command                 | What it does                                                              |
| ----------------------- | ------------------------------------------------------------------------- |
| `npm run check:code`    | Check formatting, lint, types and unit test coverage                      |
| `npm run check`         | Run check:code, build and verify web, run Doctor and verify Worker        |
| `npm run check:deploy`  | Run check:code and verify the existing web export for Cloudflare          |
| `npm test`              | Run unit tests                                                            |
| `npm run test:coverage` | Run unit tests with coverage floors                                       |
| `npm run doctor`        | Check Expo SDK dependencies and project compatibility                     |
| `npm run build:web`     | Export the web app to `dist/`                                             |
| `npm run verify:web`    | Check exported pages for missing scripts and CSP violations               |
| `npm run test:web`      | Run Chromium and mobile WebKit smoke tests against `dist/`                |
| `npm run measure:web`   | Measure startup, scene changes, JavaScript heap and downloads in Chromium |
| `npm run verify:worker` | Test the Worker runtime, SQLite object and cache with mocked APIs         |
| `npm run preflight:ios` | Check simulator, dev client, Metro, Java and Maestro readiness            |
| `npm run ios`           | Build or reinstall the iOS development client                             |
| `npm run dev:ios`       | Open the installed client and start or reuse Metro                        |
| `npm run test:ios`      | Prepare the simulator, run Maestro and clean up temporary resources       |
| `npm run ios:clean`     | Regenerate the native iOS project and run it                              |

For browser tests, install the browsers once with `npx playwright install chromium webkit`,
then run `npm run check` followed by `npm run test:web`. CI installs the browser dependencies
and runs both. The tests use mock forecasts and block external network requests.

See [CONTRIBUTING.md](./CONTRIBUTING.md) for the local iOS preflight, resource
constraints and EAS fallback.

## Project structure

```
src/
├── app/         # Screens (Expo Router)
├── components/  # UI
├── domain/      # Scoring, acclimatization, gear logic
├── hooks/       # Forecast, location, and theme state
├── services/    # Weather and geocoding, per platform
└── utils/       # Formatters and chart math
modules/         # Native iOS modules (WeatherKit, MapKit)
targets/         # iOS Home Screen widget (SwiftUI)
workers/         # Cloudflare Worker (forecast and geocoding API)
```

## Deployment

- **Web**: every push to `main` deploys to Cloudflare.
- **TestFlight** builds and updates use `eas workflow:run .eas/workflows/testflight.yml`.
- **App Store** releases use `eas workflow:run .eas/workflows/e2e-ios.yml -F production_build=true`. The workflow starts the `production` build only after the iOS flows pass.

OTA updates use a native fingerprint, including the custom modules and `targets/` widget.
Changing to this policy requires a new native build: existing App Store binaries keep
their old runtime version and will not receive updates for the fingerprint runtime.

Web and Android place search runs only after submitting Search (keyboard or button).
All Nominatim requests, including development, go through the deployed Worker;
there is no direct fallback. The `GEOCODER` SQLite Durable Object serializes cache
misses globally, spaces upstream starts by at least 1.1 seconds, and returns 429
when busy. Successful searches are edge-cached for an hour and reverse lookups
for a day. `wrangler.jsonc` creates the binding and object with its migration on
the next deployment. Keep this shared throttle when changing geocoding:
[Nominatim's policy](https://operations.osmfoundation.org/policies/nominatim/)
prohibits autocomplete and limits total app traffic to one request per second.
iOS continues to use Apple's autocomplete and reverse geocoder.

## More

[`AGENTS.md`](./AGENTS.md) (architecture and conventions) · [`CONTRIBUTING.md`](./CONTRIBUTING.md) · [`SECURITY.md`](./SECURITY.md) · [MIT License](./LICENSE)

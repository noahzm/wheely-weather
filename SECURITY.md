# Security Policy

## Reporting a vulnerability

Report security issues privately through GitHub: open the repository's **Security** tab and choose **Report a vulnerability** ([direct link](https://github.com/noahzm/wheely-weather/security/advisories/new)). Only the maintainer can see the report.

Please don't open public issues or pull requests for suspected vulnerabilities.

Include:

- A description of the issue and the affected part of the app.
- Steps to reproduce, or a proof of concept.
- The impact you expect, and any fix you'd suggest.

## Scope

In scope:

- The Wheely Weather iOS app (latest App Store release).
- The web app at [wheelyweather.app](https://wheelyweather.app).
- The Cloudflare Worker API behind the site (`/api/forecast`, `/api/geocode/*`).

Out of scope: the third-party services the app reads from (Apple WeatherKit and MapKit, Open-Meteo, Nominatim, the US National Weather Service). Report issues in those to their providers.

## Response process

1. The maintainer triages the report and confirms scope and impact.
2. A fix is prepared and validated.
3. The issue is disclosed once a fix is released.

Best-effort response targets:

- Acknowledgement within 3 business days.
- A status update within 7 business days after that.

## Supported versions

Only the latest release is supported: the current App Store release and the live site, both built from `main`.

## Dependency audit overrides and exceptions

Reviewed December 21, 2026: `npm audit` reports 0 direct or tooling advisories, and 3 moderate upstream advisories in `css-what` (via `react-native-svg` → `css-select` → `css-what@6.2.2`: [GHSA-4x64-245j-54h4](https://github.com/advisories/GHSA-4x64-245j-54h4), [GHSA-2xp8-p559-r942](https://github.com/advisories/GHSA-2xp8-p559-r942), [GHSA-9j36-46c5-8qff](https://github.com/advisories/GHSA-9j36-46c5-8qff)), where `npm audit fix --force` would incompatibly downgrade `react-native-svg` to `10.0.0`.

Build and lint tooling advisories are mitigated with targeted `overrides` in
`package.json`:

- `xcode` / `@bacons/xcode` → `uuid ^11.1.1` ([GHSA-w5hq-g745-h8pq](https://github.com/advisories/GHSA-w5hq-g745-h8pq)).
- `@bacons/xcode` → `@xmldom/xmldom ^0.8.15` (keeps its older `@expo/plist` off vulnerable `xmldom` 0.7).
- `simple-plist` → `plist ^5.2.2` ([GHSA-rwwr-mcmf-whxp](https://github.com/advisories/GHSA-rwwr-mcmf-whxp)); `simple-plist@1.3.1` still asks for `plist ^3.0.5`, which has no patched release.
- `glob@>=9.0.0 <14.0.2` → `^14.0.7` ([GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4)).
- `minimatch@>=7.0.0 <11.0.10` → `^11.0.13` ([GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249), [GHSA-3924-r96c-gp9w](https://github.com/advisories/GHSA-3924-r96c-gp9w)).

Recheck `overrides` after each Expo SDK or toolchain upgrade and remove an
override once `npm ls` shows upstream ranges no longer need it. Do not use
`npm audit fix --force`, which proposes incompatible toolchain downgrades.

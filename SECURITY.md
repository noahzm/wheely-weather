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

Reviewed December 26, 2026: `npm audit` reports 0 vulnerabilities.

Advisories in transitive packages are mitigated with targeted `overrides` in
`package.json`:

- `xcode` / `@bacons/xcode` → `uuid ^11.1.1` ([GHSA-w5hq-g745-h8pq](https://github.com/advisories/GHSA-w5hq-g745-h8pq)).
- `@bacons/xcode` → `@xmldom/xmldom ^0.8.15` (keeps its older `@expo/plist` off vulnerable `xmldom` 0.7).
- `simple-plist` → `plist ^5.2.2` ([GHSA-rwwr-mcmf-whxp](https://github.com/advisories/GHSA-rwwr-mcmf-whxp)); `simple-plist@1.3.1` still asks for `plist ^3.0.5`, which has no patched release.
- `react-native-svg` → `css-select ^7.0.0`, which brings in patched `domutils` 4.1 ([GHSA-42h4-gpjh-8xhf](https://github.com/advisories/GHSA-42h4-gpjh-8xhf), [GHSA-67qx-9g9r-35qr](https://github.com/advisories/GHSA-67qx-9g9r-35qr), [GHSA-f3vc-4w2g-4762](https://github.com/advisories/GHSA-f3vc-4w2g-4762), [GHSA-5pwf-qwq7-cwxj](https://github.com/advisories/GHSA-5pwf-qwq7-cwxj), [GHSA-qx47-vpjg-465w](https://github.com/advisories/GHSA-qx47-vpjg-465w), [GHSA-pvqx-4ghw-x6gp](https://github.com/advisories/GHSA-pvqx-4ghw-x6gp)) and `css-what` 8.1 ([GHSA-4x64-245j-54h4](https://github.com/advisories/GHSA-4x64-245j-54h4), [GHSA-2xp8-p559-r942](https://github.com/advisories/GHSA-2xp8-p559-r942), [GHSA-9j36-46c5-8qff](https://github.com/advisories/GHSA-9j36-46c5-8qff)). `react-native-svg` still asks for `css-select ^5.1.0`. Only its `react-native-svg/css` entry point uses the package, and the app doesn't import that.
- `glob@>=9.0.0 <14.0.2` → `^14.0.7` ([GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4)).
- `minimatch@>=7.0.0 <11.0.10` → `^11.0.13` ([GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249), [GHSA-3924-r96c-gp9w](https://github.com/advisories/GHSA-3924-r96c-gp9w)).

Recheck `overrides` after each Expo SDK or toolchain upgrade and remove an
override once `npm ls` shows upstream ranges no longer need it. Do not use
`npm audit fix --force`, which proposes incompatible toolchain downgrades.

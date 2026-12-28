# Contributing to Wheely Weather

Thanks for contributing.

## Platforms

iOS comes first, the web app is the fallback, and Android is kept working but largely untested. Test changes on the iOS simulator first, then on web.

## Development setup

Use Node 26 to match CI and EAS. If you use fnm, run `fnm install` and `fnm use` in the repo root to read `.nvmrc`. iOS development needs Xcode: the app uses native WeatherKit and MapKit modules, so it runs in a development build, not Expo Go.

```bash
npm ci
cp .env.example .env   # optional: Sentry DSN
npm run web            # or: npm run ios / npm run android
```

## Local iOS workflow

Use one development simulator. The default is named `Wheely Weather Verification`.
On a different Mac, boot one iOS simulator or set `IOS_SIMULATOR_UDID` to an
available device from `xcrun simctl list devices available`. The runner skips
screenshot devices by default and refuses to boot another simulator alongside
a running one. Keep machine-specific IDs out of Git.

| When                                                | Command                                  |
| --------------------------------------------------- | ---------------------------------------- |
| First setup or a native change                      | `npm run ios`                            |
| Everyday JS or TS development                       | `npm run dev:ios`                        |
| Quick local checks                                  | `npm run check:code`                     |
| Check an existing session without starting anything | `npm run preflight:ios`                  |
| All local Maestro flows                             | `npm run test:ios`                       |
| One flow                                            | `npm run test:ios -- .maestro/tabs.yaml` |

The default build uses Expo's native build cache. When the simulator is shut down,
it prepares the app before booting iOS to reduce peak memory use. Explicit device
or custom build flags pass through to Expo. Regenerate the ignored native
project with `npm run ios:clean` when plugin changes or stale CocoaPods specs
require it. After regeneration, check that `ios/.xcode.env.local` points to an
executable Node binary. A Homebrew opt path stays valid across patch upgrades.

The development and test commands use the installed client. They boot the
selected device as needed, wait for it, and reuse Metro only if its IPv4 status
endpoint on port 8081 identifies this repo. Otherwise they start Metro on a free
port 8081 or report a conflict. Avoid `--host localhost` here because the dev
client needs IPv4. Use Ctrl-C to stop a development session.

Local tests need Java 17+ and Maestro on PATH or at `~/.maestro/bin/maestro`.
The runner checks the app and Metro before starting Java. Maestro starts XCTest
before launching the dev client so driver startup does not compete with the
first bundle and scene decode. A passing preflight
doesn't guarantee Maestro's driver will start. Tests stop only the simulator
and server they started, including after a failure. For an already
installed Release simulator app, use `MAESTRO_RELEASE_BUILD=true npm run test:ios`
to skip Metro.

On an 8 GB Mac, run one heavy task at a time. Finish native builds and Maestro
before coverage, web exports or browser tests. For UI changes, check iOS first,
then run `npm run check` and `npm run test:web`. For a release, run the full
checks, Expo Doctor and iOS flows as described in [AGENTS.md](AGENTS.md).

After a simulator launch or Maestro driver timeout, stop temporary resources.
Avoid rebuilding or extending driver timeouts. If a native pass is needed, the
separate EAS workflow is `eas workflow:run .eas/workflows/e2e-ios.yml`. It
uploads the working tree and uses one monthly iOS build. Local commands never
start it. Background widget refresh needs a physical device.

## Measuring the web app

After `npm run build:web`, run `npm run measure:web` with other heavy tasks
stopped. It serves `dist/` on loopback, blocks external requests and opens three
fresh Chromium processes in sequence. It uses the same 390 × 844 viewport and
11 AM wait scenario each time. Compare the medians on the same machine.

- `chartMs` measures navigation to the hourly slider appearing in the DOM.
- `sceneMs` measures pressing Now through completion of the clear-to-rain wipe,
  including its intentional 560 ms animation.
- `jsHeapMiB` is the JavaScript heap in use at initial network idle. Native
  memory and decoded textures are outside that figure.
- `initialMiB` includes the page and resources loaded before pressing Now.
  `scriptMiB` is the JavaScript portion. The local server serves uncompressed
  bodies. Production compression and caching change real transfers.

For native measurements, use a release build on the same physical device.
Use Instruments App Launch for terminated launches, Allocations for memory
and Animation Hitches while switching between Now and Best ride. Keep first
loads and warm switches separate.

## Worker runtime verification

`npm run verify:worker` bundles the current Worker with Wrangler and tests the
actual SQLite Durable Object and edge cache in a local workerd runtime. It
checks cache reuse, a global limit shared by search and reverse requests,
`Retry-After`, reverse-coordinate rounding, and operation without WeatherKit
secrets. All upstream calls are mocked, and unexpected destinations fail. The
command needs no `dist/`, Cloudflare login or API secrets and never deploys.
Temporary bundles, storage and runtime processes are cleaned up on completion.

The script deliberately resolves Miniflare through Wrangler so its version
matches the pinned toolchain. After Wrangler updates, run it to catch runtime or
adapter changes. It runs in `npm run check` and GitHub CI; Cloudflare's deployment
gate remains `npm run check:deploy`.

## Before you open a pull request

Run everything CI runs:

```bash
npm run check   # format, lint, types, coverage, web export verification, Expo Doctor, Worker runtime
npx playwright install chromium webkit   # once, or after a Playwright update
npm run test:web   # startup, navigation, settings persistence, accessible drawers
```

- Keep changes focused.
- Follow the conventions in [`AGENTS.md`](./AGENTS.md) (theme tokens, platform-specific service rules, testing).
- Add or update tests when behavior changes.
- Write commit messages with a conventional prefix and optional scope: `feat`, `fix`, `chore`, `docs`, `deps`, `ci` (for example `fix(forecast): …`).

Pushes to `main` deploy the web app automatically.

Cloudflare runs `npm run check:deploy` against the already exported `dist/` before
deployment. Browser smoke tests run in GitHub CI, where browser dependencies are
installed; Cloudflare's build environment does not install browsers.

Native compatibility uses the `fingerprint` runtime policy. Rebuild after native
dependency, plugin, Swift module or widget changes before publishing OTA updates.

## Security

Don't report vulnerabilities in public issues. See [SECURITY.md](./SECURITY.md) for private reporting.

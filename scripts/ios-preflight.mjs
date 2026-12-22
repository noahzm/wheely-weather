// Read-only checks: never boot/rebuild an app, start Metro, or launch Maestro's driver.
import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
import { access, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const root = fileURLToPath(new URL('../', import.meta.url));
export const EAS_FALLBACK =
  'EAS fallback: eas workflow:run .eas/workflows/e2e-ios.yml (uses one iOS build from the monthly quota).';
const MAESTRO_CLI_STARTUP_MS = 30_000;

export async function runCommand(command, args, { timeout = 8000 } = {}) {
  try {
    return await exec(command, args, {
      timeout,
      maxBuffer: 2 * 1024 * 1024,
      env: { ...process.env, MAESTRO_CLI_NO_ANALYTICS: '1' },
    });
  } catch (error) {
    throw new Error(
      `${command} ${args.join(' ')} failed or exceeded ${timeout / 1000} seconds. ${error.message}`,
      { cause: error },
    );
  }
}

export async function findMaestro(env = process.env) {
  const candidates = [
    ...(env.PATH ?? '')
      .split(path.delimiter)
      .filter(Boolean)
      .map((directory) => path.join(directory, 'maestro')),
    path.join(os.homedir(), '.maestro/bin/maestro'),
  ];
  for (const candidate of candidates) {
    try {
      await access(candidate, constants.X_OK);
      return candidate;
    } catch {
      // Try the next PATH entry or the standard standalone install.
    }
  }
  throw new Error('Maestro is missing. Install its CLI and Java 17+; see CONTRIBUTING.md.');
}

export async function listSimulators(run = runCommand) {
  const { stdout } = await run('xcrun', ['simctl', 'list', 'devices', 'available', '--json']);
  return Object.entries(JSON.parse(stdout).devices)
    .filter(([runtime]) => runtime.includes('SimRuntime.iOS-'))
    .flatMap(([, devices]) => devices);
}

export function selectSimulator(devices, requestedDevice, { allowBoot = false } = {}) {
  const booted = devices.filter((device) => device.state === 'Booted');
  const named = devices.filter((device) => device.name === 'Wheely Weather Verification');
  let matches = named.length > 0 ? named : booted;
  if (requestedDevice) matches = devices.filter((device) => device.udid === requestedDevice);
  if (matches.length > 1) {
    throw new Error('Multiple simulators match. Set IOS_SIMULATOR_UDID to select one.');
  }
  const device = matches[0];
  if (!device || (!requestedDevice && /screenshots/i.test(device.name))) {
    throw new Error(
      'No matching booted iOS simulator. Boot a development device or set IOS_SIMULATOR_UDID.',
    );
  }
  if (device.state !== 'Booted') {
    if (!allowBoot)
      throw new Error(`${device.name} is shut down. Run npm run dev:ios or npm run test:ios.`);
    if (device.state !== 'Shutdown' || booted.length > 0) {
      throw new Error(
        'Wait for the simulator to settle or shut down the other device before starting another.',
      );
    }
  }
  return device;
}

export async function checkApp(run, device, app, releaseBuild) {
  const { stdout } = await run('xcrun', [
    'simctl',
    'get_app_container',
    device.udid,
    app.ios.bundleIdentifier,
    'app',
  ]);
  if (!releaseBuild) {
    const plist = await run('plutil', [
      '-convert',
      'json',
      '-o',
      '-',
      path.join(stdout.trim(), 'Info.plist'),
    ]);
    const schemes =
      JSON.parse(plist.stdout).CFBundleURLTypes?.flatMap((type) => type.CFBundleURLSchemes ?? []) ??
      [];
    if (!schemes.includes(`exp+${app.slug}`)) {
      throw new Error(
        'The installed app is not the dev client. Install it with npm run ios; JS-only changes otherwise need no rebuild.',
      );
    }
  }
}

export async function metroRunning(fetchImpl = fetch, { starting = false } = {}) {
  let response;
  let status;
  try {
    response = await fetchImpl('http://127.0.0.1:8081/status', {
      signal: AbortSignal.timeout(2500),
    });
    // Expo flushes headers before the bundler is ready to serve requests.
    status = await response.text();
  } catch (error) {
    if (starting && (error.name === 'TimeoutError' || error.name === 'AbortError')) return false;
    if (error.cause?.code === 'ECONNREFUSED') return false;
    throw new Error('Metro is unreachable at 127.0.0.1:8081. Check the server on that port.', {
      cause: error,
    });
  }
  if (!response.ok || status.trim() !== 'packager-status:running') {
    throw new Error('Metro is unreachable. Port 8081 is serving something else.');
  }
  if (response.headers.get('x-react-native-project-root') !== encodeURI(path.resolve(root))) {
    throw new Error(
      'Port 8081 is serving another or unidentified Metro project. Stop it before continuing.',
    );
  }
  return true;
}

export async function readApp() {
  return JSON.parse(await readFile(path.join(root, 'app.json'), 'utf8')).expo;
}

export async function checkIOSPrerequisites({
  platform = process.platform,
  env = process.env,
  run = runCommand,
  locateMaestro = findMaestro,
  fetchImpl = fetch,
  report = console.log,
  app,
} = {}) {
  if (platform !== 'darwin') throw new Error('Local iOS checks require macOS and Xcode.');
  const config = app ?? (await readApp());
  await run('xcode-select', ['-p']);
  report('OK: Xcode command-line tools');
  const device = selectSimulator(await listSimulators(run), env.IOS_SIMULATOR_UDID);
  report(`OK: booted simulator ${device.name} (${device.udid})`);
  const releaseBuild = env.MAESTRO_RELEASE_BUILD === 'true';
  try {
    await checkApp(run, device, config, releaseBuild);
  } catch (error) {
    const hint = releaseBuild
      ? 'Install the release simulator app.'
      : 'Use npm run ios if the dev client is missing.';
    throw new Error(`App check failed: ${error.message} ${hint}`, { cause: error });
  }
  report(`OK: installed ${releaseBuild ? 'release app' : 'development client'}`);
  if (!releaseBuild) {
    if (!(await metroRunning(fetchImpl)))
      throw new Error('Metro is unreachable. Run npm run dev:ios.');
    report('OK: Metro reachable over IPv4');
  }
  const java = await run('java', ['-version']);
  const major = Number(/version\s+"?(\d+)/.exec(`${java.stderr}\n${java.stdout}`)?.[1]);
  if (!Number.isFinite(major) || major < 17)
    throw new Error('Java 17+ is required by Maestro. Set JAVA_HOME to a supported JDK.');
  report(`OK: Java ${major}`);
  const maestro = await locateMaestro(env);
  // Even --version starts the JVM and unpacks native dependencies on first use.
  await run(maestro, ['--version'], { timeout: MAESTRO_CLI_STARTUP_MS });
  report(`OK: Maestro (${maestro})`);
  report('Preflight passed. This does not establish that Maestro’s iOS driver will start.');
  return { device, maestro };
}

export function reportPreflightFailure(error) {
  console.error(`iOS preflight: ${error.message}\n${EAS_FALLBACK}`);
  process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await checkIOSPrerequisites().catch(reportPreflightFailure);
}

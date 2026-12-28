import { spawn } from 'node:child_process';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

import {
  checkApp,
  checkIOSPrerequisites,
  listSimulators,
  metroRunning,
  readApp,
  runCommand,
  selectSimulator,
} from './ios-preflight.mjs';

const simctl = (args, timeout) => runCommand('xcrun', ['simctl', ...args], { timeout });

// npm starts a shell and a Metro grandchild. Give temporary processes their
// own group so an interrupt stops just this command's children.
function start(command, args, env = {}, interactive = false) {
  const child = spawn(command, args, {
    detached: !interactive,
    stdio: interactive ? 'inherit' : ['ignore', 'inherit', 'inherit'],
    env: { ...process.env, ...env },
  });
  const done = new Promise((resolve) => {
    child.once('error', (error) => resolve({ error }));
    child.once('exit', (code, signal) => resolve({ code, signal }));
  });
  const stop = async () => {
    if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
    try {
      process.kill(interactive ? child.pid : -child.pid, 'SIGTERM');
      if (!(await Promise.race([done, delay(3000, null, { ref: false })]))) {
        process.kill(interactive ? child.pid : -child.pid, 'SIGKILL');
      }
    } catch (error) {
      if (error.code !== 'ESRCH') throw error;
    }
  };
  return { done, stop };
}

async function waitForExit(child, signal) {
  const stop = () => void child.stop();
  signal.addEventListener('abort', stop, { once: true });
  try {
    if (signal.aborted) await child.stop();
    const result = await child.done;
    if (result.error) throw result.error;
    return result.code ?? 1;
  } finally {
    signal.removeEventListener('abort', stop);
  }
}

async function waitForMetro(child, signal) {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    signal.throwIfAborted();
    const exit = await Promise.race([child.done, delay(500, null, { signal })]);
    if (exit) throw exit.error ?? new Error('Metro exited before it was ready.');
    if (await metroRunning(fetch, { starting: true })) return;
  }
  throw new Error('Metro did not become ready on 127.0.0.1:8081 within 60 seconds.');
}

export async function launchBundle(device, launch = simctl) {
  const app = await readApp();
  // Expo reads --initialUrl at startup. This avoids the iOS scheme prompt
  // and keeps the development menu out of the forecast during tests.
  // The device state is from before this session. On a cold boot there is
  // nothing to terminate and SpringBoard can stall handling that extra request.
  await launch(
    [
      'launch',
      ...(device.state === 'Booted' ? ['--terminate-running-process'] : []),
      device.udid,
      app.ios.bundleIdentifier,
      '--initialUrl',
      'http://127.0.0.1:8081',
      '-EXDevMenuShowsAtLaunch',
      'NO',
      '-EXDevMenuIsOnboardingFinished',
      'YES',
      '-EXDevMenuShowFloatingActionButton',
      'NO',
    ],
    60_000,
  );
}

async function openDevClient(device) {
  // Xcode 27 uses DeviceHub. Older Xcode versions ship Simulator.app.
  try {
    await runCommand('open', [`devices://device/open?id=${device.udid}`]);
  } catch {
    await runCommand('open', ['-a', 'Simulator', '--args', '-CurrentDeviceUDID', device.udid]);
  }
  await launchBundle(device);
}

const operations = {
  simctl,
  metroRunning,
  start,
  waitForMetro,
  openDevClient,
  async checkClient(device) {
    try {
      await checkApp(runCommand, device, await readApp(), false);
    } catch (error) {
      throw new Error(
        `Run npm run ios to install the dev client on ${device.name}. ${error.message}`,
        { cause: error },
      );
    }
  },
  async test(device, args, signal) {
    const { maestro } = await checkIOSPrerequisites({
      env: { ...process.env, IOS_SIMULATOR_UDID: device.udid },
    });
    signal.throwIfAborted();
    const flows = args.length > 0 ? args : ['.maestro'];
    return waitForExit(
      start(maestro, ['--device', device.udid, 'test', ...flows], {
        MAESTRO_CLI_NO_ANALYTICS: '1',
      }),
      signal,
    );
  },
};

export async function runSession({ device, mode, args, release, signal }, ops = operations) {
  let bootedHere = false;
  let metro;
  try {
    signal.throwIfAborted();
    if (device.state === 'Shutdown') {
      console.log('Waiting for simulator startup…');
      bootedHere = true;
      await ops.simctl(['bootstatus', device.udid, '-b'], 90_000);
    }
    signal.throwIfAborted();
    if (!release) {
      await ops.checkClient(device);
      if (!(await ops.metroRunning())) {
        metro = ops.start(
          'npm',
          ['start', '--', '--dev-client', '--port', '8081', '--max-workers', '1'],
          mode === 'test'
            ? { CI: '1', EXPO_OFFLINE: '1', EXPO_PACKAGER_PROXY_URL: 'http://127.0.0.1:8081' }
            : {},
          mode === 'dev',
        );
        await ops.waitForMetro(metro, signal);
      }
    }
    signal.throwIfAborted();
    if (mode === 'test') {
      // Maestro launches the client after its driver is ready. Competing with
      // the first bundle and image decode can stall XCTest on low-memory Macs.
      return await ops.test(device, args, signal);
    }
    await ops.openDevClient(device);
    if (!metro) {
      // The existing Metro session now owns development. Leave the app open.
      bootedHere = false;
      return 0;
    }
    return await waitForExit(metro, signal);
  } finally {
    try {
      await metro?.stop();
    } finally {
      if (bootedHere) {
        console.log('Shutting down the temporary simulator…');
        await ops.simctl(['shutdown', device.udid], 30_000);
      }
    }
  }
}

// A device-specific Expo build boots iOS before compiling. On an 8 GB Mac
// build for the simulator first, then let Expo install that exact binary.
export async function buildClient(device, args, build) {
  const target = ['--device', device.udid, ...args];
  if (device.state === 'Booted' || args.some((arg) => arg !== '--no-bundler')) {
    return build(target);
  }
  const output = await mkdtemp(path.join(tmpdir(), 'wheely-ios-'));
  try {
    const code = await build(['--device', 'generic', '--no-bundler', '--output', output]);
    if (code !== 0) return code;
    const files = await readdir(output);
    const apps = files.filter((name) => name.endsWith('.app'));
    if (apps.length !== 1) throw new Error('Expected one simulator .app from Expo.');
    return await build([...target, '--no-install', '--binary', path.join(output, apps[0])]);
  } finally {
    await rm(output, { recursive: true, force: true });
  }
}

async function main() {
  if (process.platform !== 'darwin') throw new Error('Local iOS commands require macOS and Xcode.');
  const [mode, ...args] = process.argv.slice(2);
  if (!['build', 'dev', 'test'].includes(mode)) throw new Error('Expected build, dev or test.');
  const controller = new AbortController();
  for (const event of ['SIGINT', 'SIGTERM']) {
    process.once(event, () => controller.abort());
  }
  const { signal } = controller;
  const build = (options) => waitForExit(start('expo', ['run:ios', ...options], {}, true), signal);
  if (mode === 'build' && args.some((arg) => ['--device', '-d', '--help', '-h'].includes(arg))) {
    return build(args);
  }
  const device = selectSimulator(await listSimulators(), process.env.IOS_SIMULATOR_UDID, {
    allowBoot: true,
  });
  console.log(`Using ${device.name} (${device.state})`);
  if (mode === 'build') {
    return buildClient(device, args, build);
  }
  const release = mode === 'test' && process.env.MAESTRO_RELEASE_BUILD === 'true';
  return runSession({ device, mode, args, release, signal });
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    process.exitCode = await main();
  } catch (error) {
    console.error(`iOS: ${error.message}`);
    process.exitCode = 1;
  }
}

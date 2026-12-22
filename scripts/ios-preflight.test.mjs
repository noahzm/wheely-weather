import { describe, expect, it, vi } from 'vitest';

import { checkIOSPrerequisites, metroRunning, selectSimulator } from './ios-preflight.mjs';

const DEVICE = { udid: 'simulator-1', name: 'Test iPhone', state: 'Booted' };
const APP = { slug: 'wheely-weather', ios: { bundleIdentifier: 'app.wheelyweather' } };

function prerequisites(overrides = {}) {
  const run = vi.fn((command, args) => {
    if (command === 'java')
      return Promise.resolve({ stdout: '', stderr: 'openjdk version "21.0.1"' });
    if (command === 'plutil')
      return Promise.resolve({
        stdout: JSON.stringify({
          CFBundleURLTypes: [{ CFBundleURLSchemes: ['exp+wheely-weather'] }],
        }),
      });
    if (args.includes('devices'))
      return Promise.resolve({
        stdout: JSON.stringify({
          devices: { 'com.apple.CoreSimulator.SimRuntime.iOS-27-0': [DEVICE] },
        }),
      });
    if (args.includes('get_app_container'))
      return Promise.resolve({ stdout: '/mock/app-container\n' });
    return Promise.resolve({ stdout: '', stderr: '' });
  });
  return {
    platform: 'darwin',
    env: {},
    app: APP,
    run,
    locateMaestro: vi.fn(() => Promise.resolve('/test/maestro')),
    fetchImpl: vi.fn(() =>
      Promise.resolve(
        new Response('packager-status:running', {
          headers: { 'X-React-Native-Project-Root': encodeURI(process.cwd()) },
        }),
      ),
    ),
    report: vi.fn(),
    ...overrides,
  };
}

describe('iOS preflight', () => {
  it('checks the installed dev client and Metro without booting or launching anything', async () => {
    const options = prerequisites();
    await expect(checkIOSPrerequisites(options)).resolves.toEqual({
      device: DEVICE,
      maestro: '/test/maestro',
    });
    expect(options.run).toHaveBeenCalledWith('/test/maestro', ['--version'], { timeout: 30_000 });
    expect(options.run).toHaveBeenCalledWith('xcrun', [
      'simctl',
      'get_app_container',
      DEVICE.udid,
      APP.ios.bundleIdentifier,
      'app',
    ]);
    expect(
      options.run.mock.calls.some(
        ([, args]) => args.includes('boot') || args.includes('openurl') || args.includes('test'),
      ),
    ).toBe(false);
    expect(options.fetchImpl).toHaveBeenCalledWith(
      'http://127.0.0.1:8081/status',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it('fails immediately outside macOS', async () => {
    const options = prerequisites({ platform: 'linux' });
    await expect(checkIOSPrerequisites(options)).rejects.toThrow('require macOS');
    expect(options.run).not.toHaveBeenCalled();
  });

  it('rejects unsupported Java before starting Maestro', async () => {
    const options = prerequisites();
    const base = options.run.getMockImplementation();
    options.run.mockImplementation((command, args) =>
      command === 'java'
        ? Promise.resolve({ stdout: '', stderr: 'java version "1.8.0"' })
        : base(command, args),
    );
    await expect(checkIOSPrerequisites(options)).rejects.toThrow('Java 17+');
    expect(options.locateMaestro).not.toHaveBeenCalled();
  });

  it('reports missing Maestro', async () => {
    const options = prerequisites({
      locateMaestro: () => Promise.reject(new Error('Maestro is missing')),
    });
    await expect(checkIOSPrerequisites(options)).rejects.toThrow('Maestro is missing');
  });

  it.each([{ devices: [] }, { devices: [DEVICE, { ...DEVICE, udid: 'simulator-2' }] }])(
    'rejects ambiguous or absent booted simulators: %j',
    async ({ devices }) => {
      const options = prerequisites();
      const base = options.run.getMockImplementation();
      options.run.mockImplementation((command, args) =>
        args.includes('devices')
          ? Promise.resolve({
              stdout: JSON.stringify({
                devices: { 'com.apple.CoreSimulator.SimRuntime.iOS-27-0': devices },
              }),
            })
          : base(command, args),
      );
      await expect(checkIOSPrerequisites(options)).rejects.toThrow(
        /No matching booted|Multiple simulators/,
      );
    },
  );

  it('uses an explicitly selected booted simulator', async () => {
    const options = prerequisites({ env: { IOS_SIMULATOR_UDID: DEVICE.udid } });
    const base = options.run.getMockImplementation();
    options.run.mockImplementation((command, args) =>
      args.includes('devices')
        ? Promise.resolve({
            stdout: JSON.stringify({
              devices: {
                'com.apple.CoreSimulator.SimRuntime.iOS-27-0': [
                  DEVICE,
                  { ...DEVICE, udid: 'simulator-2' },
                ],
              },
            }),
          })
        : base(command, args),
    );
    const result = await checkIOSPrerequisites(options);
    expect(result.device).toEqual(DEVICE);
  });

  it('reports an unresponsive simulator without starting Metro or Maestro', async () => {
    const options = prerequisites();
    const base = options.run.getMockImplementation();
    options.run.mockImplementation((command, args) =>
      args.includes('get_app_container')
        ? Promise.reject(new Error('simctl exceeded 8 seconds'))
        : base(command, args),
    );
    await expect(checkIOSPrerequisites(options)).rejects.toThrow('exceeded 8 seconds');
    expect(options.fetchImpl).not.toHaveBeenCalled();
    expect(options.locateMaestro).not.toHaveBeenCalled();
  });

  it('rejects an installed production app in development mode', async () => {
    const options = prerequisites();
    const base = options.run.getMockImplementation();
    options.run.mockImplementation((command, args) =>
      command === 'plutil' ? Promise.resolve({ stdout: '{}' }) : base(command, args),
    );
    await expect(checkIOSPrerequisites(options)).rejects.toThrow('not the dev client');
    expect(options.fetchImpl).not.toHaveBeenCalled();
  });

  it('skips dev-client and Metro checks for an explicit release build', async () => {
    const options = prerequisites({ env: { MAESTRO_RELEASE_BUILD: 'true' } });
    await checkIOSPrerequisites(options);
    expect(options.fetchImpl).not.toHaveBeenCalled();
    expect(options.run.mock.calls.some(([command]) => command === 'plutil')).toBe(false);
  });
});

describe('Metro preflight', () => {
  it.each([
    () => Promise.resolve(new Response('different server')),
    () => Promise.reject(new Error('connection refused')),
  ])('explains Metro failures', async (fetchImpl) => {
    await expect(checkIOSPrerequisites(prerequisites({ fetchImpl }))).rejects.toThrow(
      'Metro is unreachable',
    );
  });
  it('retries a slow response only while starting our own Metro', async () => {
    const busy = vi.fn().mockRejectedValue(new DOMException('Not ready', 'TimeoutError'));
    await expect(metroRunning(busy, { starting: true })).resolves.toBe(false);
    await expect(metroRunning(busy)).rejects.toThrow('Metro is unreachable');
  });

  it('distinguishes an unused port from another project’s Metro', async () => {
    const refused = new Error('fetch failed', { cause: { code: 'ECONNREFUSED' } });
    await expect(metroRunning(() => Promise.reject(refused))).resolves.toBe(false);
    const other = new Response('packager-status:running', {
      headers: { 'X-React-Native-Project-Root': '/somewhere-else' },
    });
    await expect(metroRunning(() => Promise.resolve(other))).rejects.toThrow('another');
  });
});

describe('managed simulator selection', () => {
  const dedicated = { ...DEVICE, name: 'Wheely Weather Verification', state: 'Shutdown' };
  const screenshots = { ...DEVICE, name: 'iPhone (screenshots)', udid: 'photos' };
  const managed = { allowBoot: true };

  it('starts only the dedicated simulator and keeps standalone preflight read-only', () => {
    expect(selectSimulator([dedicated], undefined, managed)).toEqual(dedicated);
    expect(() => selectSimulator([dedicated])).toThrow('shut down');
    expect(() => selectSimulator([screenshots], undefined, managed)).toThrow('No matching');
    expect(() => selectSimulator([screenshots, dedicated], undefined, managed)).toThrow(
      'other device',
    );
  });

  it('supports a custom device without committing a UDID', () => {
    const custom = { ...DEVICE, udid: 'custom', state: 'Shutdown' };
    expect(selectSimulator([custom, dedicated], 'custom', managed)).toEqual(custom);
  });
});

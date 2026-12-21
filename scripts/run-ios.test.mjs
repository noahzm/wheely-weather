import { access, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { buildClient, runSession } from './run-ios.mjs';

function setup(state = 'Shutdown') {
  const controller = new AbortController();
  const session = {
    device: { udid: 'test-device', state },
    mode: 'test',
    args: ['.maestro/tabs.yaml'],
    signal: controller.signal,
  };
  const stop = vi.fn();
  const ops = {
    simctl: vi.fn(),
    metroRunning: vi.fn().mockResolvedValue(false),
    start: vi.fn().mockReturnValue({ stop, done: Promise.resolve({ code: 0 }) }),
    waitForMetro: vi.fn(),
    openDevClient: vi.fn(),
    launchBundle: vi.fn(),
    checkClient: vi.fn(),
    test: vi.fn().mockResolvedValue(0),
  };
  return { session, ops, stop, controller };
}

describe('local iOS sessions', () => {
  it('waits for boot and Metro, forwards the flow and cleans up on a failing test', async () => {
    const { session, ops, stop } = setup();
    ops.test.mockResolvedValue(1);
    await expect(runSession(session, ops)).resolves.toBe(1);
    expect(ops.simctl.mock.calls.map(([args]) => args)).toEqual([
      ['bootstatus', 'test-device', '-b'],
      ['shutdown', 'test-device'],
    ]);
    expect(ops.waitForMetro).toHaveBeenCalledBefore(ops.launchBundle);
    expect(ops.launchBundle).toHaveBeenCalledBefore(ops.test);
    expect(ops.test).toHaveBeenCalledWith(session.device, session.args, session.signal);
    expect(stop).toHaveBeenCalledOnce();
  });

  it('leaves an existing simulator and server alone', async () => {
    const { session, ops } = setup('Booted');
    ops.metroRunning.mockResolvedValue(true);
    await runSession(session, ops);
    expect(ops.start).not.toHaveBeenCalled();
    expect(ops.simctl).not.toHaveBeenCalled();
  });

  it('closes a newly booted simulator on a bootstatus timeout', async () => {
    const { session, ops } = setup();
    ops.simctl.mockRejectedValueOnce(new Error('boot timed out'));
    await expect(runSession(session, ops)).rejects.toThrow('boot timed out');
    expect(ops.simctl.mock.lastCall[0]).toEqual(['shutdown', 'test-device']);
    expect(ops.start).not.toHaveBeenCalled();
  });

  it('cleans up if Metro startup is interrupted', async () => {
    const { session, ops, stop, controller } = setup();
    ops.waitForMetro.mockImplementation(() => controller.abort());
    await expect(runSession(session, ops)).rejects.toThrow(/abort/i);
    expect(stop).toHaveBeenCalledOnce();
    expect(ops.simctl.mock.lastCall[0]).toEqual(['shutdown', 'test-device']);
    expect(ops.test).not.toHaveBeenCalled();
  });

  it('skips Metro for an installed release build', async () => {
    const { session, ops } = setup();
    await runSession({ ...session, release: true }, ops);
    expect(ops.metroRunning).not.toHaveBeenCalled();
    expect(ops.checkClient).not.toHaveBeenCalled();
    expect(ops.launchBundle).not.toHaveBeenCalled();
    expect(ops.test).toHaveBeenCalledOnce();
  });

  it('opens the dev client without starting Maestro', async () => {
    const { session, ops } = setup();
    await runSession({ ...session, mode: 'dev' }, ops);
    expect(ops.openDevClient).toHaveBeenCalledWith(session.device);
    expect(ops.test).not.toHaveBeenCalled();
  });
});

describe('iOS builds', () => {
  it('prepares the binary before booting and installs only that app', async () => {
    const { session } = setup();
    const build = vi.fn(async (args) => {
      if (args.includes('--output')) await mkdir(path.join(args.at(-1), 'test.app'));
      if (args.includes('--binary')) await access(args.at(-1));
      return 0;
    });
    await expect(buildClient(session.device, [], build)).resolves.toBe(0);
    const [prepare, install] = build.mock.calls.map(([args]) => args);
    expect(prepare.slice(0, 4)).toEqual(['--device', 'generic', '--no-bundler', '--output']);
    expect(install).toEqual([
      '--device',
      'test-device',
      '--no-install',
      '--binary',
      path.join(prepare.at(-1), 'test.app'),
    ]);
    await expect(access(prepare.at(-1))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('does not boot after a failed native build', async () => {
    const build = vi.fn().mockResolvedValue(65);
    await expect(buildClient(setup().session.device, [], build)).resolves.toBe(65);
    expect(build).toHaveBeenCalledOnce();
  });

  it('passes custom Expo flags through unchanged', async () => {
    const build = vi.fn();
    await buildClient(setup().session.device, ['--configuration', 'Release'], build);
    expect(build).toHaveBeenCalledWith(['--device', 'test-device', '--configuration', 'Release']);
  });
});

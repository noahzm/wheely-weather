import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

import { KIT_CELLS } from '../src/components/wheely/kit-icon-cells';
import { SceneColors, WheelyTheme } from '../src/constants/theme';
import { getSky } from '../src/domain/weather-codes';

vi.mock('react-native', () => ({ Platform: { select: (values) => values.default } }));
vi.mock('@/global.css', () => ({}));

const theme = readFileSync('targets/widget/WidgetTheme.swift', 'utf8');
const scene = readFileSync('targets/widget/WidgetScene.swift', 'utf8');
const privacy = readFileSync('public/privacy.html', 'utf8');

const swiftColor = (hex) => 'Color(hex: 0x' + hex.slice(1).toUpperCase() + ')';

describe.each(['light', 'dark'])('%s theme', (scheme) => {
  const palette = WheelyTheme[scheme];

  it('matches the widget palette and ride ratings', () => {
    const block = theme.split('static let ' + scheme + ' = Palette(')[1].split('\n  )')[0];
    for (const key of ['background', 'paper', 'ink', 'mutedInk', 'border', 'divider', 'shadow']) {
      expect(block).toContain(key + ': ' + swiftColor(palette[key]));
    }
    for (const [key, color] of Object.entries(palette.condition)) {
      expect(theme).toContain('static let ' + key + ' = ' + swiftColor(color.bg));
      expect(block).toContain('rideInk: ' + swiftColor(color.ink));
    }
    expect(theme).toContain('static let wait = ' + swiftColor(palette.accent));
  });

  it('matches the privacy page', () => {
    const selector = scheme === 'light' ? ':root {' : ":root[data-theme='dark'] {";
    const block = privacy.split(selector)[1].split('}')[0];
    for (const key of ['background', 'paper', 'ink', 'mutedInk', 'border', 'link']) {
      const property = key === 'mutedInk' ? 'muted-ink' : key;
      expect(block.toLowerCase()).toContain('--' + property + ': ' + palette[key].toLowerCase());
    }
  });
});

it('uses the same night skies for the widget and the app', () => {
  const colors = {
    'case .clear': SceneColors.nightSky,
    'case .partly': SceneColors.nightPartlySky,
    'case .heat': SceneColors.nightHeatSky,
    'case .storm': SceneColors.nightStormSky,
    'case .snow, .sleet': SceneColors.nightSnowSky,
    default: SceneColors.nightRainSky,
  };
  for (const [label, color] of Object.entries(colors)) {
    expect(scene).toContain(label + ': return ' + swiftColor(color));
  }
});

function expectImageset(name) {
  const dir = 'targets/widget/Assets.xcassets/' + name + '.imageset/';
  const { images } = JSON.parse(readFileSync(dir + 'Contents.json', 'utf8'));
  const files = images.filter((image) => image.filename);
  expect(files.length, name).toBeGreaterThan(0);
  for (const { filename } of files) {
    expect(statSync(dir + filename).size, name).toBeGreaterThan(0);
  }
}

it('includes every kit drawing in the widget catalog', () => {
  for (const key of Object.keys(KIT_CELLS)) expectImageset('kit-' + key);
});

it('ships both sizes and both times of day for every widget pose', () => {
  const skies = new Set(['heat']);
  for (let code = 0; code <= 99; code++) {
    const sky = getSky(code);
    if (sky) skies.add(sky);
  }
  const swiftSkies = scene.match(/enum SceneSky[^{]+\{\s*case ([^\n]+)/)[1].split(', ');
  expect(new Set(swiftSkies)).toEqual(skies);
  for (const sky of skies) {
    const rides = ['clear', 'partly', 'overcast', 'fog'].includes(sky);
    for (const pose of rides ? ['ride-', 'parked-'] : ['ride-']) {
      for (const prefix of ['', 'night-']) {
        expectImageset(prefix + pose + sky);
        expectImageset(prefix + pose + sky + '-close');
      }
    }
  }
});

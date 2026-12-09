import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import {
  extractCspScriptHashes,
  findExportProblems,
  sha256ScriptHash,
} from './verify-web-export.mjs';

const SCRIPT = '/_expo/static/js/web/entry-abc123.js';
const page = (file, body) => ({ file, html: `<html><head></head><body>${body}</body></html>` });
const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('findExportProblems', () => {
  it('accepts pages that load existing bundle scripts', () => {
    const pages = [
      page('index.html', `<div id="root"></div><script src="${SCRIPT}" defer></script>`),
    ];
    expect(findExportProblems(pages, () => true)).toEqual([]);
  });

  it('flags a page with no bundle script tags', () => {
    // The SDK 58 regression: server-rendered markup and only inline scripts.
    const pages = [
      page(
        'index.html',
        '<div id="root">Loading forecast…</div><script>globalThis.__EXPO_ROUTER_HYDRATE__=true;</script>',
      ),
    ];
    expect(findExportProblems(pages, () => true)).toEqual([
      'index.html: no bundle <script> tags (the page would never load its JS)',
    ]);
  });

  it('ignores scripts from other hosts when looking for the bundle', () => {
    const pages = [
      page(
        'index.html',
        '<script src="https://static.cloudflareinsights.com/beacon.min.js"></script>',
      ),
    ];
    expect(findExportProblems(pages, () => true)).toHaveLength(1);
  });

  it('flags a bundle script missing from the export', () => {
    const pages = [page('settings/index.html', `<script src="${SCRIPT}" defer></script>`)];
    expect(findExportProblems(pages, (src) => src !== SCRIPT)).toEqual([
      `settings/index.html: references missing ${SCRIPT}`,
    ]);
  });

  it('flags a missing local helper script such as theme-bootstrap.js', () => {
    const pages = [
      page(
        'index.html',
        `<script src="/theme-bootstrap.js"></script><script src="${SCRIPT}" defer></script>`,
      ),
    ];
    expect(findExportProblems(pages, (src) => src !== '/theme-bootstrap.js')).toEqual([
      'index.html: references missing /theme-bootstrap.js',
    ]);
  });

  it('verifies inline scripts against CSP script-src hashes', () => {
    const inline = 'globalThis.__EXPO_ROUTER_HYDRATE__=true;';
    const hash = sha256ScriptHash(inline);
    const pages = [
      page('index.html', `<script src="${SCRIPT}" defer></script><script>${inline}</script>`),
    ];
    expect(findExportProblems(pages, () => true, new Set([hash]))).toEqual([]);
    expect(findExportProblems(pages, () => true, new Set())).toEqual([
      `index.html: inline <script> hash '${hash}' is missing from CSP script-src`,
    ]);
  });

  it('matches script tags regardless of case or end-tag spacing', () => {
    const inline = 'globalThis.__EXPO_ROUTER_HYDRATE__=true;';
    const hash = sha256ScriptHash(inline);
    const pages = [
      page(
        'index.html',
        `<SCRIPT SRC="${SCRIPT}" defer></SCRIPT><Script Src="/theme-bootstrap.js"></Script><SCRIPT>${inline}</SCRIPT >`,
      ),
    ];
    expect(findExportProblems(pages, (src) => src !== '/theme-bootstrap.js', new Set())).toEqual([
      'index.html: references missing /theme-bootstrap.js',
      `index.html: inline <script> hash '${hash}' is missing from CSP script-src`,
    ]);
  });
});

describe('CSP and theme bootstrap alignment', () => {
  it('extracts script-src hashes from public/_headers', () => {
    const headers = readFileSync(path.join(rootDir, 'public/_headers'), 'utf8');
    const hashes = extractCspScriptHashes(headers);
    expect(hashes.has(sha256ScriptHash('globalThis.__EXPO_ROUTER_HYDRATE__=true;'))).toBe(true);
  });

  it('keeps public/theme-bootstrap.js background colors aligned with WheelyTheme', () => {
    const theme = readFileSync(path.join(rootDir, 'src/constants/theme.ts'), 'utf8');
    const backgrounds = [...theme.matchAll(/\bbackground:\s*'(#[\da-fA-F]{6})'/g)].map(
      (match) => match[1],
    );
    expect(backgrounds.length).toBeGreaterThanOrEqual(2);
    const [lightBg, darkBg] = backgrounds;
    const bootstrap = readFileSync(path.join(rootDir, 'public/theme-bootstrap.js'), 'utf8');
    expect(bootstrap).toContain(`'${lightBg}'`);
    expect(bootstrap).toContain(`'${darkBg}'`);
  });
});

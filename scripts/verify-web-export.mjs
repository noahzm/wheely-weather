// Smoke check for the web export: every app page in dist/ must load its JS
// bundle, reference existing local scripts, and only emit inline scripts whose
// SHA-256 hashes are allowed by public/_headers' Content-Security-Policy.
//
// Unit tests run in Node and never load the exported site, so an export whose pages
// render but never hydrate passes them. That shipped once: Expo Router 58 moved the
// bundle <script> tags into +html.tsx's useServerDocumentContext(), and the custom
// root didn't render them. Run after `npm run build:web`; wrangler.jsonc runs it
// before every Cloudflare deploy, and CI runs it after the export step.

import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BUNDLE_SCRIPT_RE = /<script\b[^>]*\bsrc="(\/_expo\/static\/js\/[^"]+\.js)"/gi;
const LOCAL_SCRIPT_RE = /<script\b[^>]*\bsrc="(\/[^"]+)"/gi;
const INLINE_SCRIPT_RE = /<script\b([^>]*)>([\s\S]*?)<\/script\b[^>]*>/gi;
const SHA256_TOKEN_RE = /'(sha256-[A-Za-z0-9+/=]+)'/g;

/** Computes the CSP `'sha256-...'` token (without quotes) for an inline script body. */
export function sha256ScriptHash(source) {
  return `sha256-${createHash('sha256').update(source).digest('base64')}`;
}

/** Extracts the `sha256-...` tokens declared in `script-src` from a `_headers` file. */
export function extractCspScriptHashes(headersText) {
  const cspLine = headersText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.startsWith('Content-Security-Policy:'));
  if (!cspLine) return new Set();
  const scriptSrc = cspLine
    .slice('Content-Security-Policy:'.length)
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith('script-src '));
  if (!scriptSrc) return new Set();
  return new Set([...scriptSrc.matchAll(SHA256_TOKEN_RE)].map((match) => match[1]));
}

function findInlineScriptProblems(file, html, allowedInlineHashes) {
  const problems = [];
  for (const [, attrs, body] of html.matchAll(INLINE_SCRIPT_RE)) {
    if (/\bsrc\s*=/i.test(attrs) || body.length === 0) continue;
    const hash = sha256ScriptHash(body);
    if (!allowedInlineHashes.has(hash)) {
      problems.push(`${file}: inline <script> hash '${hash}' is missing from CSP script-src`);
    }
  }
  return problems;
}

/**
 * Lists the problems with exported pages: a page with no bundle script, one
 * that references a missing local script, or one with an inline `<script>`
 * whose SHA-256 hash isn't allowed by the CSP.
 *
 * @param {{ file: string, html: string }[]} pages Exported app pages (dist-relative paths).
 * @param {(src: string) => boolean} scriptExists Whether a root-relative script is in the export.
 * @param {Set<string> | null} [allowedInlineHashes] CSP `script-src` SHA-256 hashes, or null to skip.
 * @returns {string[]} One message per problem; empty when the export is sound.
 */
export function findExportProblems(pages, scriptExists, allowedInlineHashes = null) {
  const problems = [];
  for (const { file, html } of pages) {
    const bundles = [...html.matchAll(BUNDLE_SCRIPT_RE)].map((match) => match[1]);
    if (bundles.length === 0) {
      problems.push(`${file}: no bundle <script> tags (the page would never load its JS)`);
      continue;
    }
    for (const [, src] of html.matchAll(LOCAL_SCRIPT_RE)) {
      if (!scriptExists(src)) problems.push(`${file}: references missing ${src}`);
    }
    if (allowedInlineHashes) {
      problems.push(...findInlineScriptProblems(file, html, allowedInlineHashes));
    }
  }
  return problems;
}

/** Every .html file under `dir`, as paths relative to it. */
function listHtmlFiles(dir, prefix = '') {
  return readdirSync(path.join(dir, prefix), { withFileTypes: true }).flatMap((entry) => {
    const relative = path.join(prefix, entry.name);
    if (entry.isDirectory()) return relative === '_expo' ? [] : listHtmlFiles(dir, relative);
    return entry.name.endsWith('.html') ? [relative] : [];
  });
}

/** Checks dist/ and returns the process exit code. */
function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const dist = path.join(root, 'dist');
  if (!existsSync(dist)) {
    console.error('verify-web-export: dist/ not found; run `npm run build:web` first.');
    return 1;
  }
  // Static pages copied verbatim from public/ (e.g. privacy.html) carry no app bundle.
  const pages = listHtmlFiles(dist)
    .filter((file) => !existsSync(path.join(root, 'public', file)))
    .map((file) => ({ file, html: readFileSync(path.join(dist, file), 'utf8') }));
  if (pages.length === 0) {
    console.error('verify-web-export: no exported pages found in dist/.');
    return 1;
  }
  const headersPath = path.join(root, 'public', '_headers');
  const allowedHashes = existsSync(headersPath)
    ? extractCspScriptHashes(readFileSync(headersPath, 'utf8'))
    : new Set();
  const problems = findExportProblems(
    pages,
    (src) => existsSync(path.join(dist, src)),
    allowedHashes,
  );
  if (problems.length > 0) {
    console.error(`verify-web-export: ${problems.length} problem(s):`);
    for (const problem of problems) console.error(`  ${problem}`);
    return 1;
  }
  console.log(`verify-web-export: ${pages.length} pages load their JS bundles and satisfy CSP.`);
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = main();

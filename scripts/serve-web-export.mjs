// A local-only static server for testing the production export, including
// extensionless Expo routes, SPA fallback, and the Content-Security-Policy from
// public/_headers. It never proxies weather or geocoding requests.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve('dist');
const mime = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
};

const csp = (() => {
  try {
    const headers = readFileSync(path.resolve('public/_headers'), 'utf8');
    const line = headers
      .split(/\r?\n/)
      .map((entry) => entry.trim())
      .find((entry) => entry.startsWith('Content-Security-Policy:'));
    return line ? line.slice('Content-Security-Policy:'.length).trim() : null;
  } catch {
    return null;
  }
})();

async function readRoute(file) {
  const filename = path.extname(file) ? file : path.join(file, 'index.html');
  try {
    return { filename, body: await readFile(filename) };
  } catch {
    // Match Cloudflare's `not_found_handling: single-page-application`:
    // unknown extensionless client routes fall back to /index.html.
    if (!path.extname(file)) {
      const fallback = path.join(root, 'index.html');
      return { filename: fallback, body: await readFile(fallback) };
    }
    throw new Error('Not found');
  }
}

async function serve(request, response) {
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const file = path.resolve(root, `.${pathname === '/' ? '/index.html' : pathname}`);
    if (path.relative(root, file).startsWith('..') || pathname.startsWith('/api/')) {
      response.writeHead(404).end();
      return;
    }
    const { filename, body } = await readRoute(file);
    const contentType = mime[path.extname(filename)] ?? 'application/octet-stream';
    const headers = {
      'Content-Type': contentType,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    };
    if (contentType === 'text/html' && csp) {
      headers['Content-Security-Policy'] = csp;
    }
    response.writeHead(200, headers);
    response.end(body);
  } catch {
    response.writeHead(404).end();
  }
}

export function exportServer() {
  return createServer((request, response) => {
    void serve(request, response);
  });
}

if (import.meta.main) {
  exportServer().listen(4173, '127.0.0.1', () => {
    console.log('Serving the web export at http://127.0.0.1:4173');
  });
}

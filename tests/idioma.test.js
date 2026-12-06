// tests/idioma.test.js
// Web en inglés: textos por idioma, rutas, fechas y redirecciones de las URL antiguas en español.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { getSiteConfig } from '../src/lib/config.js';
import { STRINGS, t, langOf, categoryPath, tagPath, authorPath, searchPath, pagePath, formatDate } from '../src/lib/i18n.js';
import { pageType } from '../src/build/templates.js';
import { writeRedirects } from '../src/build/build.js';
import { PATHS } from '../src/lib/fsutil.js';

test('los dos idiomas tienen las mismas claves de texto', () => {
  const es = Object.keys(STRINGS.es).sort();
  const en = Object.keys(STRINGS.en).sort();
  assert.deepEqual(en, es);
  for (const k of en) assert.ok(String(STRINGS.en[k]).trim(), `texto vacío en inglés: ${k}`);
});

test('la web está configurada en inglés con rutas en inglés', async () => {
  const site = await getSiteConfig();
  assert.equal(langOf(site), 'en');
  assert.equal(categoryPath(site, 'coches-electricos'), '/category/electric-cars/');
  assert.equal(tagPath(site, 'tesla'), '/tag/tesla/');
  assert.equal(authorPath(site, 'lucia-ferrer'), '/author/lucia-ferrer/');
  assert.equal(searchPath(site), '/search/');
  assert.equal(pagePath(site, 'privacy'), '/privacy/');
  assert.match(formatDate(site, '2026-12-06T10:00:00Z'), /December 6, 2026/);
  assert.equal(t({ language: 'es' }, 'search'), STRINGS.es.search);
});

test('pageType reconoce las rutas en inglés y en español', () => {
  assert.equal(pageType({ path: '/search/' }), 'search');
  assert.equal(pageType({ path: '/category/finance/' }), 'archive');
  assert.equal(pageType({ path: '/tag/tesla/' }), 'archive');
  assert.equal(pageType({ path: '/categoria/finanzas/' }), 'archive');
  assert.equal(pageType({ path: '/page/2/' }), 'home');
});

test('las redirecciones apuntan a artículos existentes y se escriben en el build', async () => {
  const site = await getSiteConfig();
  const map = JSON.parse(await fs.readFile(path.join(PATHS.root, 'config', 'redirects.json'), 'utf8'));
  const files = await fs.readdir(path.join(PATHS.root, 'content', 'posts'));
  const slugs = new Set(files.filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)));
  for (const [from, to] of Object.entries(map)) {
    if (from.startsWith('_')) continue;
    assert.match(from, /^\/[a-z0-9/-]*\/$/);
    const seg = to.replace(/^\/|\/$/g, '');
    if (!seg.includes('/') && seg && !['legal-notice', 'contact', 'editorial-policy', 'privacy', 'about', 'search'].includes(seg)) {
      assert.ok(slugs.has(seg), `la redirección ${from} apunta a un artículo que no existe: ${to}`);
    }
  }
  const dist = await fs.mkdtemp(path.join(os.tmpdir(), 'redir-'));
  try {
    const n = await writeRedirects(dist, site, [{ slug: 'tesla-hw3-chip-defect-musk' }]);
    assert.ok(n > 20);
    const html = await fs.readFile(path.join(dist, 'tesla-hw3-defecto-chip-musk', 'index.html'), 'utf8');
    assert.match(html, /http-equiv="refresh"/);
    assert.match(html, /tesla-hw3-chip-defect-musk\//);
    assert.match(html, /noindex/);
  } finally {
    await fs.rm(dist, { recursive: true, force: true });
  }
});

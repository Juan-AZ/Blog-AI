// tests/posts.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizePost, normalizeMediaPath } from '../src/lib/posts.js';
import { slugify, isValidSlug, uniqueSlug } from '../src/lib/slug.js';
import { safeJoin } from '../src/lib/fsutil.js';
import { zonedDate, toIsoWithOffset, slotToDate } from '../src/lib/time.js';

const site = {
  categories: { tecnologia: { name: 'Tecnología' } },
  authors: { redaccion: { name: 'Redacción' } },
  defaultAuthor: 'redaccion',
};

test('slugs', () => {
  assert.equal(slugify('¡Coches Eléctricos: año 2026!'), 'coches-electricos-ano-2026');
  assert.ok(isValidSlug('a-b-1'));
  assert.ok(!isValidSlug('../etc'));
  assert.equal(uniqueSlug('hola', ['hola', 'hola-2']), 'hola-3');
});

test('normalizePost valida campos y descarta desconocidos', () => {
  const p = normalizePost({ title: 'Hola mundo', body: 'x', tags: 'IA, IA, Chips', evil: 1, sources: [{ url: 'https://a.example' }] }, site);
  assert.equal(p.slug, 'hola-mundo');
  assert.deepEqual(p.tags, ['IA', 'Chips']);
  assert.equal(p.evil, undefined);
  assert.equal(p.status, 'draft');
  assert.throws(() => normalizePost({ title: '' }, site), /obligatorio/);
  assert.throws(() => normalizePost({ title: 'x', sources: [{ url: 'javascript:alert(1)' }] }, site), /http/);
  assert.throws(() => normalizePost({ title: 'x', status: 'scheduled' }, site), /programado/);
  assert.throws(() => normalizePost({ title: 'x', category: 'nope' }, site), /Categoría/);
});

test('rutas de medios y path traversal', () => {
  assert.equal(normalizeMediaPath('/media/uploads/2026/12/a.jpg'), 'uploads/2026/12/a.jpg');
  assert.throws(() => normalizeMediaPath('../../.env'));
  assert.throws(() => normalizeMediaPath('a.svg.exe'));
  assert.throws(() => safeJoin('/srv/base', '../secreto'));
  assert.equal(safeJoin('/srv/base', 'a/b.json'), '/srv/base/a/b.json');
});

test('zona horaria de Madrid con horario de verano e invierno', () => {
  assert.equal(zonedDate(2026, 12, 5, 17, 0).toISOString(), '2026-12-05T16:00:00.000Z');
  assert.equal(zonedDate(2026, 7, 5, 17, 0).toISOString(), '2026-07-05T15:00:00.000Z');
  assert.equal(toIsoWithOffset('2026-07-05T15:00:00Z'), '2026-07-05T17:00:00+02:00');
  assert.equal(slotToDate('16:45', new Date('2026-12-05T09:00:00Z')).toISOString(), '2026-12-05T15:45:00.000Z');
  assert.throws(() => slotToDate('25:00'));
});

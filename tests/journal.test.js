// tests/journal.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { journal, readJournal, normalizeEntry } from '../src/lib/journal.js';
import { topicSelectionReason, articleEntry } from '../src/pipeline/generate.js';
import { journalSection } from '../src/build/templates.js';

const NOW = new Date('2026-12-05T15:00:00Z');

test('diario: escribe por día y proceso, lee lo más reciente primero y limpia lo antiguo', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'journal-'));
  await journal('recogida', [{ type: 'tema-elegido', title: 'A', reason: 'porque sí', at: '2026-12-05T08:00:00Z' }], { now: NOW, dir });
  await journal('publicacion', { type: 'publicado', title: 'B', slug: 'b', reason: 'su hora' }, { now: NOW, dir });
  await journal('recogida', { type: 'tipo-raro', title: 'C' }, { now: NOW, dir });
  await fs.writeFile(path.join(dir, '2026-01-01-recogida.json'), '[]');
  const files = (await fs.readdir(dir)).sort();
  assert.deepEqual(files, ['2026-01-01-recogida.json', '2026-12-05-publicacion.json', '2026-12-05-recogida.json']);
  const list = await readJournal({ now: NOW, dir, prune: true });
  assert.equal(list.length, 3);
  assert.equal(list[0].title, 'B');
  assert.equal(list.find((e) => e.title === 'C').type, 'error');
  assert.ok(!(await fs.readdir(dir)).includes('2026-01-01-recogida.json'));
  // Un fallo de escritura nunca rompe la tarea.
  const blocker = path.join(dir, 'soy-un-fichero');
  await fs.writeFile(blocker, 'x');
  await journal('recogida', { type: 'publicado', title: 'x' }, { now: NOW, dir: path.join(blocker, 'sub') });
});

test('normaliza entradas: recorta textos y descarta slugs inválidos', () => {
  const e = normalizeEntry({ type: 'publicado', title: 'x'.repeat(500), slug: '../malo', details: ['a', '', 3] }, NOW);
  assert.equal(e.title.length, 200);
  assert.equal(e.slug, undefined);
  assert.deepEqual(e.details, ['a', '3']);
});

test('explica por qué se elige un tema y a qué hora sale', () => {
  const site = { timezone: 'Europe/Madrid', categories: { tecnologia: { name: 'Tecnología' } }, schedule: { publishSlots: ['16:00'] }, experimentDecisions: { categoryWeights: { tecnologia: 1.2 }, publishSlotsReason: 'Las 16:00 traen más visitas.' } };
  const topic = { title: 'Chips', category: 'tecnologia', score: 42, distinctSources: 3, items: [{ publisher: 'Xataka', publishedAt: '2026-12-05T13:00:00Z' }, { publisher: 'El País', publishedAt: '2026-12-05T12:00:00Z' }, { kind: 'youtube', feedName: 'Canal', publishedAt: '2026-12-05T10:00:00Z' }] };
  const why = topicSelectionReason(topic, { rank: 1, total: 9, site, now: NOW });
  assert.match(why.reason, /3 fuentes distintas/);
  assert.match(why.reason, /hace 2 h/);
  assert.match(why.reason, /nº 1 de 9/);
  assert.ok(why.details.some((d) => /peso ×1.2/.test(d)));
  assert.ok(why.details.some((d) => /YouTube/.test(d)));
  const entry = articleEntry({ title: 'Chips', slug: 'chips', status: 'scheduled', publishAt: '2026-12-05T15:00:00Z', titleAlt: 'Otro' }, site, why.reason);
  assert.equal(entry.type, 'articulo-nuevo');
  assert.ok(entry.details.some((d) => /16:00/.test(d)));
  assert.ok(entry.details.some((d) => /Las 16:00 traen más visitas/.test(d)));
  assert.ok(entry.details.some((d) => /A\/B/.test(d)));
});

test('el panel agrupa el diario por días y enlaza solo lo publicado', () => {
  const ctx = { site: { timezone: 'Europe/Madrid' } };
  const html = String(journalSection(ctx, [
    { at: '2026-12-05T15:00:00Z', type: 'publicado', title: 'Uno', slug: 'uno', reason: 'hora' },
    { at: '2026-12-04T09:00:00Z', type: 'tema-descartado', title: 'Dos <b>', slug: 'dos', reason: 'repetido' },
  ], new Set(['uno'])));
  assert.match(html, /Diario de decisiones/);
  assert.match(html, /href="\/uno\/"/);
  assert.doesNotMatch(html, /href="\/dos\/"/);
  assert.match(html, /Dos &lt;b&gt;/);
  assert.equal((html.match(/class="j-day"/g) || []).length, 2);
  assert.match(String(journalSection(ctx, [])), /primera entrada/);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { buildCoverSvg } from '../src/lib/cover.js';
import { MOTIFS, MOTIF_NAMES, pickMotif } from '../src/lib/cover-motifs.js';

test('pickMotif: respeta el motivo explícito válido y descarta el inválido', () => {
  assert.equal(pickMotif({ title: 'Nueva batería de sodio', motif: 'music' }), 'music');
  assert.equal(pickMotif({ title: 'Nueva batería de sodio', motif: '<script>' }), 'battery');
});

test('pickMotif: el titular manda sobre las etiquetas y la categoría es el último recurso', () => {
  assert.equal(pickMotif({ title: 'OpenAI quemará 45.000 millones', tags: ['ChatGPT'], categorySlug: 'inteligencia-artificial' }), 'money');
  assert.equal(pickMotif({ title: 'Algo sin pistas', tags: ['ChatGPT'] }), 'chat');
  assert.equal(pickMotif({ title: 'Algo sin pistas', categorySlug: 'coches-electricos' }), 'car');
  assert.equal(pickMotif({ title: 'Algo sin pistas', categorySlug: 'desconocida' }), 'brain');
});

test('todos los motivos producen un SVG válido que sharp rasteriza', async () => {
  for (const motif of MOTIF_NAMES) {
    const svg = buildCoverSvg({ title: `Prueba del motivo ${motif} con un titular de longitud media & <símbolos>`, categorySlug: 'tecnologia', categoryName: 'Tecnología', color: '#0369a1', siteName: 'Blog AI', seed: motif, motif });
    assert.ok(typeof MOTIFS[motif] === 'function');
    assert.ok(!svg.includes('NaN') && !svg.includes('undefined'), `valores inválidos en ${motif}`);
    const meta = await sharp(Buffer.from(svg)).metadata();
    assert.equal(meta.width, 1600);
    assert.equal(meta.height, 900);
  }
});

test('buildCoverSvg: escapa el titular y deriva paleta para categorías nuevas', () => {
  const svg = buildCoverSvg({ title: 'A & B <c>', categorySlug: 'nueva', categoryName: 'Nueva', color: '#ff0000', siteName: 'Blog AI', seed: 'x' });
  assert.ok(svg.includes('A &amp; B &lt;c&gt;'));
  assert.ok(!svg.includes('<c>'));
});

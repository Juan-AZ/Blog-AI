// tests/finanzas.test.js
// Sección «Finanzas e inversión»: categoría, reparto diario, portadas y aviso legal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getSiteConfig } from '../src/lib/config.js';
import { balanceByCategory } from '../src/pipeline/generate.js';
import { guessCategory, tokenize } from '../src/pipeline/topics.js';
import { pickMotif, MOTIF_NAMES } from '../src/lib/cover-motifs.js';
import { buildCoverSvg } from '../src/lib/cover.js';
import { loadSources } from '../src/pipeline/sources.js';

test('la categoría finanzas existe con aviso de no asesoramiento', async () => {
  const site = await getSiteConfig();
  const cat = site.categories.finanzas;
  assert.ok(cat, 'falta la categoría finanzas');
  assert.equal(cat.name, 'Finance and investing');
  assert.equal(cat.slug, 'finance');
  assert.match(cat.disclaimer, /not financial advice/);
});

test('hay fuentes de finanzas en sources.yaml', async () => {
  const s = await loadSources();
  const fin = s.feeds.filter((f) => (f.categories || []).includes('finanzas'));
  assert.ok(fin.length >= 4);
  assert.ok(fin.every((f) => f.url.startsWith('https://')));
});

test('las noticias de bolsa y cripto se clasifican en finanzas', () => {
  const valid = ['inteligencia-artificial', 'tecnologia', 'coches-electricos', 'finanzas'];
  assert.equal(guessCategory(tokenize('Las acciones de Nvidia suben en bolsa tras los resultados trimestrales'), [], valid), 'finanzas');
  assert.equal(guessCategory(tokenize('Bitcoin cae y arrastra a las criptomonedas'), [], valid), 'finanzas');
  assert.equal(guessCategory(tokenize('Tesla presenta su nueva batería para coches eléctricos'), [], valid), 'coches-electricos');
});

test('reparto diario: primero las secciones sin artículo hoy, luego por rondas', () => {
  const t = (category, score) => ({ category, score, title: `${category}-${score}` });
  const topics = [t('inteligencia-artificial', 90), t('inteligencia-artificial', 80), t('tecnologia', 70), t('finanzas', 40), t('coches-electricos', 30)];
  const out = balanceByCategory(topics, ['inteligencia-artificial']);
  assert.deepEqual(out.slice(0, 3).map((x) => x.category), ['tecnologia', 'finanzas', 'coches-electricos']);
  assert.equal(out.length, topics.length);
  assert.deepEqual(balanceByCategory([], []), []);
});

test('portadas de finanzas: velas para bolsa, moneda para cripto', () => {
  assert.ok(MOTIF_NAMES.includes('candles') && MOTIF_NAMES.includes('coin'));
  assert.equal(pickMotif({ title: 'Nvidia dispara sus acciones tras sus resultados', categorySlug: 'finanzas' }), 'candles');
  assert.equal(pickMotif({ title: 'El bitcoin cae por debajo de 42.000 dólares', categorySlug: 'finanzas' }), 'coin');
  assert.equal(pickMotif({ title: 'Resumen semanal', categorySlug: 'finanzas' }), 'candles');
  const svg = buildCoverSvg({ title: 'Las tecnológicas suben en bolsa', categorySlug: 'finanzas', categoryName: 'Finanzas e inversión', color: '#b45309', siteName: 'GoTrends', seed: 'x' });
  assert.ok(svg.startsWith('<svg') && !svg.includes('NaN'));
});

test('«acciones» en el sentido de medidas no se confunde con bolsa', () => {
  assert.notEqual(pickMotif({ title: 'Bruselas anuncia acciones contra las plataformas digitales', categorySlug: 'tecnologia' }), 'candles');
});

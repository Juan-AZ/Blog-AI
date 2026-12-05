// tests/dedupe.test.js
// Nunca dos artículos del mismo tema: detección de artículo existente y decisión de actualizar o saltar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findRelatedPost, tokenize, titleSimilarity } from '../src/pipeline/topics.js';
import { relatedTopicDecision, existingPostsIndex } from '../src/pipeline/generate.js';

const post = {
  slug: 'tesla-fsd-europa-diciembre-2026',
  title: 'Musk asegura que el FSD de Tesla recibirá luz verde en toda Europa este diciembre',
  status: 'published',
  publishedAt: '2026-12-05T11:00:00.000Z',
  updatedAt: '2026-12-05T11:00:00.000Z',
  sources: [{ name: 'Medio', title: 'Elon Musk pone fecha a la llegada del FSD de Tesla a toda Europa: este mismo diciembre', url: 'https://medio.example/fsd' }],
  sourceItemIds: ['a1'],
};
const other = { slug: 'tsmc-arizona', title: 'TSMC añade 100.000 millones a su complejo de Arizona', status: 'published', sources: [] };

const topicOf = (title, items) => ({ title, tokens: tokenize(title), items });

test('detecta el mismo tema por el titular de la fuente aunque el artículo esté redactado de otra forma', () => {
  const topic = topicOf('Elon Musk pone fecha al FSD de Tesla en Europa: diciembre', [{ id: 'b2', kind: 'rss', url: 'https://otro.example/fsd' }]);
  const related = findRelatedPost(topic, [other, post]);
  assert.ok(related);
  assert.equal(related.post.slug, post.slug);
  assert.equal(related.newItems.length, 1);
});

test('una URL de fuente compartida cuenta como el mismo tema', () => {
  const topic = topicOf('Titular sin palabras en común', [{ id: 'zz', kind: 'rss', url: 'https://medio.example/fsd' }]);
  const related = findRelatedPost(topic, [post]);
  assert.equal(related.post.slug, post.slug);
  assert.equal(related.newItems.length, 0);
});

test('un tema distinto no se confunde con un artículo existente', () => {
  const topic = topicOf('Nvidia presenta una nueva GPU para centros de datos', [{ id: 'c3', kind: 'rss', url: 'https://x.example/gpu' }]);
  assert.equal(findRelatedPost(topic, [post, other]), null);
});

test('los borradores y archivados no cuentan como artículo existente', () => {
  const topic = topicOf('Elon Musk pone fecha a la llegada del FSD de Tesla a toda Europa', []);
  assert.equal(findRelatedPost(topic, [{ ...post, status: 'draft' }]), null);
});

test('decisión: sin fuentes nuevas se salta', () => {
  const d = relatedTopicDecision({ post, newItems: [] }, { now: new Date('2026-12-07T08:00:00Z') });
  assert.equal(d.action, 'skip');
});

test('decisión: con fuentes nuevas y artículo de hace más de 12 h se encarga una actualización', () => {
  const d = relatedTopicDecision({ post, newItems: [{ kind: 'rss', url: 'https://n.example' }] }, { now: new Date('2026-12-06T08:00:00Z') });
  assert.equal(d.action, 'update');
});

test('decisión: no se actualiza dos veces seguidas ni en modo API', () => {
  const rel = { post, newItems: [{ kind: 'rss', url: 'https://n.example' }] };
  assert.equal(relatedTopicDecision(rel, { now: new Date('2026-12-05T15:00:00Z') }).action, 'skip');
  assert.equal(relatedTopicDecision(rel, { now: new Date('2026-12-07T08:00:00Z'), pendingUpdateSlugs: new Set([post.slug]) }).action, 'skip');
  assert.equal(relatedTopicDecision(rel, { now: new Date('2026-12-07T08:00:00Z'), mode: 'api' }).action, 'skip');
  assert.equal(relatedTopicDecision({ ...rel, newItems: [{ kind: 'google_news', url: 'https://news.google.com/x' }] }, { now: new Date('2026-12-07T08:00:00Z') }).action, 'skip');
});

test('índice de artículos existentes para el encargo: solo publicados o programados', () => {
  const idx = existingPostsIndex([post, other, { slug: 'b', title: 'Borrador', status: 'draft' }]);
  assert.deepEqual(idx.map((p) => p.slug).sort(), ['tesla-fsd-europa-diciembre-2026', 'tsmc-arizona']);
});

test('dos titulares distintos sobre la misma historia se detectan como el mismo tema', () => {
  const a = tokenize('Nuevo podcast: el vicepresidente de Google DeepMind revela el plan de la empresa');
  const b = tokenize('El vicepresidente de Google DeepMind advierte: no estamos preparados');
  assert.ok(titleSimilarity(a, b) >= 0.3);
  const c = tokenize('Musk admite un defecto en el chip HW3 de unos 4 millones de Tesla');
  const d = tokenize('Musk asegura que el FSD de Tesla recibirá luz verde en Europa');
  assert.ok(titleSimilarity(c, d) < 0.3, 'dos noticias distintas de Tesla no se confunden');
});

// tests/pipeline.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { parseFeed } from '../src/pipeline/feedparser.js';
import { parseSourcesYaml, loadSources } from '../src/pipeline/sources.js';
import { clusterTopics, isAlreadyCovered, tokenize } from '../src/pipeline/topics.js';
import { isPrivateIp } from '../src/lib/net.js';
import { validateArticle, articleSchema } from '../src/pipeline/claude.js';

const rss = await fs.readFile(new URL('./fixtures/rss.xml', import.meta.url), 'utf8');
const yt = await fs.readFile(new URL('./fixtures/youtube.xml', import.meta.url), 'utf8');

test('RSS: solo metadatos, sin content:encoded ni HTML, URLs limpias', () => {
  const items = parseFeed(rss);
  assert.equal(items.length, 1, 'el enlace javascript: se descarta');
  const [it] = items;
  assert.equal(it.title, 'OpenAI presenta un nuevo modelo de razonamiento & agentes');
  assert.equal(it.url, 'https://medio.example/openai-modelo');
  assert.ok(!it.summary.includes('<'));
  assert.ok(!JSON.stringify(it).includes('TEXTO COMPLETO'));
});

test('YouTube Atom: id de vídeo y descripción', () => {
  const [it] = parseFeed(yt);
  assert.equal(it.videoId, 'abc123');
  assert.equal(it.url, 'https://www.youtube.com/watch?v=abc123');
  assert.equal(it.summary, 'Análisis del nuevo modelo.');
});

test('XML inválido lanza error claro', () => {
  assert.throws(() => parseFeed('<html></html>'), /no reconocido/);
});

test('sources.yaml del repositorio es válido', async () => {
  const s = await loadSources();
  assert.ok(s.feeds.length > 10);
  assert.ok(s.feeds.some((f) => f.kind === 'youtube' && f.url.includes('UCl5-lvQyfILb-l2abPk4Ntg')));
  assert.ok(s.feeds.every((f) => f.url.startsWith('https://')));
});

test('sources.yaml rechaza ids duplicados y http', () => {
  assert.throws(() => parseSourcesYaml('rss:\n  - {id: a, url: "https://x.example"}\n  - {id: a, url: "https://y.example"}'), /duplicado/);
  assert.throws(() => parseSourcesYaml('rss:\n  - {id: a, url: "http://x.example"}'), /https/);
});

test('agrupación de temas: dos fuentes sobre lo mismo forman un tema elegible', () => {
  const base = { kind: 'rss', priority: 1, categories: ['inteligencia-artificial'], publishedAt: new Date().toISOString() };
  const items = [
    { ...base, id: '1', feedId: 'a', title: 'OpenAI presenta GPT-6 con razonamiento avanzado' },
    { ...base, id: '2', feedId: 'b', title: 'GPT-6: OpenAI presenta su modelo con razonamiento avanzado' },
    { ...base, id: '3', feedId: 'c', title: 'Tesla rebaja el precio del Model Y en España', categories: ['coches-electricos'] },
  ];
  const topics = clusterTopics(items, { minSources: 2, validCategories: ['inteligencia-artificial', 'tecnologia', 'coches-electricos'] });
  const top = topics[0];
  assert.equal(top.items.length, 2);
  assert.equal(top.eligible, true);
  assert.equal(top.category, 'inteligencia-artificial');
  const tesla = topics.find((t) => t.title.includes('Tesla'));
  assert.equal(tesla.eligible, false);
  assert.equal(tesla.category, 'coches-electricos');
  assert.ok(isAlreadyCovered(top, ['OpenAI presenta GPT-6, su modelo de razonamiento avanzado']));
  assert.deepEqual(tokenize('El coche eléctrico'), ['coche', 'electrico']);
});

test('anti-SSRF: detecta IPs privadas', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.1.1', '172.20.0.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:10.0.0.1', '::ffff:7f00:1', '::ffff:a9fe:a9fe', '64:ff9b::a9fe:a9fe', '2002:7f00:1::1']) assert.ok(isPrivateIp(ip), ip);
  for (const ip of ['8.8.8.8', '1.1.1.1', '2606:4700::1111']) assert.ok(!isPrivateIp(ip), ip);
});

test('validación de artículos generados', () => {
  const ok = { title: 't', excerpt: 'e', seo_title: 's', seo_description: 'd', category: 'tecnologia', tags: [], body_markdown: 'palabra '.repeat(300) };
  assert.ok(validateArticle(ok, ['tecnologia']));
  assert.throws(() => validateArticle({ ...ok, category: 'otra' }, ['tecnologia']), /categoría/);
  assert.throws(() => validateArticle({ ...ok, body_markdown: 'corto' }, ['tecnologia']), /corto/);
  const schema = articleSchema(['tecnologia']);
  assert.equal(schema.additionalProperties, false);
  assert.deepEqual(schema.properties.category.enum, ['tecnologia']);
});

test('safeFetchText bloquea destinos privados antes de conectar', async () => {
  const { safeFetchText } = await import('../src/lib/net.js');
  await assert.rejects(() => safeFetchText('http://127.0.0.1:1/feed'), /no permitido/);
  await assert.rejects(() => safeFetchText('http://[::ffff:7f00:1]:1/feed'), /no permitido/);
  await assert.rejects(() => safeFetchText('http://localhost:1/feed'), /no permitido/);
  await assert.rejects(() => safeFetchText('file:///etc/passwd'), /Protocolo/);
});

test('modo barato: Haiku sin fallback; Opus/Sonnet con fallback', async () => {
  const { fallbackParams } = await import('../src/pipeline/claude.js');
  assert.deepEqual(fallbackParams('claude-haiku-5-5'), {});
  assert.equal(fallbackParams('claude-opus-5-5').fallbacks, 'default');
  assert.equal(fallbackParams('claude-sonnet-5-5').fallbacks, 'default');
});

test('configuración por defecto de coste mínimo', async () => {
  const { getSiteConfig } = await import('../src/lib/config.js');
  const site = await getSiteConfig({ reload: true });
  if (!process.env.CLAUDE_MODEL) assert.equal(site.generation.model, 'claude-haiku-5-5');
  assert.equal(site.generation.webResearch, false);
  assert.equal(site.video.enabled, false);
  assert.ok(site.schedule.maxArticlesPerDay <= 3);
  const { generateVideoScript } = await import('../src/video/script.js');
  await assert.rejects(() => generateVideoScript({}), /desactivados/);
});

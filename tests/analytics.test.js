// tests/analytics.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { classifyRef, parseEvents, buildReport, decideExperiments, networkId } from '../src/analytics/report.js';
import { sanitizeDecisions, analyticsSettings } from '../src/analytics/state.js';
import { socialPostsOf, collectSocialMetrics } from '../src/analytics/social-metrics.js';
import { createClient, hourIso } from '../src/analytics/goatcounter.js';
import { applyExperimentDecisions } from '../src/lib/config.js';
import { applyCategoryWeights } from '../src/pipeline/generate.js';
import { cardTitle, pageType, utmUrl } from '../src/build/templates.js';
import { buildCsp } from '../src/build/feeds.js';

const NOW = new Date('2026-12-20T09:00:00Z');
const site = {
  timezone: 'Europe/Madrid',
  categories: { 'inteligencia-artificial': { name: 'IA' }, tecnologia: { name: 'Tecnología' }, 'coches-electricos': { name: 'Coches' } },
  schedule: { publishSlots: ['16:00', '17:00', '18:00'] },
  experiments: {
    enabled: true,
    minViews: 100,
    publishHours: { enabled: true, candidates: ['10:00', '16:00', '18:00', '20:00'], slots: 3, minSamples: 3 },
    headlines: { enabled: true, minClicks: 20, maxDays: 21 },
    categoryWeights: { enabled: true, min: 0.8, max: 1.3 },
  },
};

function post(slug, { hourUtc = 15, day = '2026-12-10', category = 'tecnologia', titleAlt = '' } = {}) {
  return { slug, title: `Título ${slug}`, titleAlt, status: 'published', category, body: 'palabra '.repeat(800), publishedAt: `${day}T${String(hourUtc).padStart(2, '0')}:00:00.000Z`, social: {} };
}

test('clasifica el origen de las visitas por red, buscador y directo', () => {
  assert.equal(classifyRef('t.co').id, 'x');
  assert.equal(classifyRef('x').id, 'x');
  assert.equal(classifyRef('l.facebook.com').id, 'facebook');
  assert.equal(classifyRef('www.google.com').id, 'search');
  assert.equal(classifyRef('news.google.com').id, 'news');
  assert.equal(classifyRef('chatgpt.com').id, 'ai');
  assert.equal(classifyRef('ghost.media').id, 'web');
  assert.equal(classifyRef('').id, 'direct');
  assert.equal(networkId('twitter'), 'x');
});

test('interpreta los eventos del script de medición', () => {
  const ev = parseEvents([
    { path: 'lectura/mi-post/s75/t120', count: 3 },
    { path: 'lectura/mi-post/s25/t15', count: 1 },
    { path: 'compartir/whatsapp/mi-post', count: 2 },
    { path: 'red/x/mi-post/social-', count: 5 },
    { path: 'titular/mi-post/b', count: 4 },
    { path: 'buscar/tesla', count: 2 },
    { path: '404/vieja/ruta/', count: 1 },
    { path: 'vitales/lcp-good/cls-good/inp-na', count: 2 },
  ]);
  assert.equal(ev.reading['mi-post'].total, 4);
  assert.equal(ev.shares.whatsapp.bySlug['mi-post'], 2);
  assert.equal(ev.landings.x.total, 5);
  assert.deepEqual(ev.headlines['mi-post'], { a: 0, b: 4 });
  assert.equal(ev.search.tesla, 2);
  assert.equal(ev.notFound['/vieja/ruta/'], 1);
  assert.equal(ev.vitals.lcp.good, 2);
  assert.equal(ev.vitals.inp.good, undefined);
});

function rawFor(posts) {
  const pages = posts.map((p, i) => ({
    pathId: i + 1,
    path: `/${p.slug}/`,
    title: p.title,
    count: 100 + i * 10,
    daily: { [p.publishedAt.slice(0, 10)]: 30 + i * 10, '2026-12-19': 5 },
    hourly: new Array(24).fill(1),
  }));
  return {
    days: 30,
    pages,
    events: [
      { path: 'lectura/a1/s100/t300', count: 8 },
      { path: 'lectura/a1/s25/t15', count: 2 },
      { path: 'titular/a1/a', count: 5 },
      { path: 'titular/a1/b', count: 25 },
      { path: 'buscar/una-sola-vez', count: 1 },
    ],
    refsByPath: { '/a1/': [{ name: 't.co', count: 40 }, { name: 'www.google.com', count: 10 }] },
    toprefs: [{ name: 't.co', count: 60 }, { name: 'www.google.com', count: 20 }],
    campaigns: [], browsers: [{ name: 'Chrome', count: 50 }], systems: [], sizes: [{ name: 'Phones', count: 30 }], locations: [{ name: 'España', count: 70 }], languages: [],
  };
}

test('el informe agrega visitas, origen, lectura y oculta búsquedas sueltas', () => {
  const posts = [post('a1', { titleAlt: 'Otro titular' }), post('a2'), post('a3', { category: 'inteligencia-artificial' })];
  const r = buildReport(rawFor(posts), posts, site, { now: NOW });
  assert.equal(r.articles.length, 3);
  const a1 = r.articles.find((a) => a.slug === 'a1');
  assert.equal(a1.deepRate, 80);
  assert.equal(a1.topSource, 'X (Twitter)');
  assert.equal(a1.firstTwoDays, 30);
  assert.ok(r.channels.find((c) => c.id === 'x').views === 60);
  assert.ok(r.channels.some((c) => c.id === 'direct'));
  assert.equal(r.search.length, 0, 'una búsqueda hecha una sola vez no se publica');
  assert.equal(r.tech.devices[0].name, 'Móvil');
  assert.equal(r.networks[0].id, 'x');
});

test('sin medición configurada el informe lo dice y no inventa cifras', () => {
  const r = buildReport(null, [post('a1')], site, { now: NOW, configured: false });
  assert.equal(r.totals, undefined);
  assert.match(r.notes[0], /GoatCounter/);
});

test('experimentos: con datos elige las mejores horas y deja una para explorar', () => {
  // 3 artículos a las 10:00 Madrid (09 UTC) con muchas visitas, 3 a las 18:00 con pocas, 3 a las 16:00 con medias.
  const posts = [];
  const raw = { days: 30, pages: [], events: [{ path: 'titular/p0/a', count: 2 }, { path: 'titular/p0/b', count: 28 }], refsByPath: {}, toprefs: [] };
  const plan = [[9, 300], [9, 280], [9, 320], [17, 20], [17, 30], [17, 25], [15, 100], [15, 90], [15, 110]];
  plan.forEach(([hourUtc, views], i) => {
    const p = post(`p${i}`, { hourUtc, day: `2026-12-${String(5 + i).padStart(2, '0')}`, titleAlt: i === 0 ? 'Alternativo' : '' });
    posts.push(p);
    raw.pages.push({ pathId: i, path: `/${p.slug}/`, title: p.title, count: views, daily: { [p.publishedAt.slice(0, 10)]: views }, hourly: [] });
  });
  const report = buildReport(raw, posts, site, { now: NOW });
  const d = decideExperiments(report, sanitizeDecisions({}), site, { now: NOW, posts });
  assert.deepEqual(d.publishSlots.slice().sort(), ['10:00', '16:00', '20:00']);
  assert.match(d.publishSlotsReason, /10:00/);
  assert.equal(d.headlines.p0.status, 'decided');
  assert.equal(d.headlines.p0.winner, 'b');
  assert.ok(d.history.length >= 1);
  assert.ok(d.writerTips.length >= 1);
});

test('experimentos: con pocas visitas no explota, solo explora', () => {
  const posts = [post('a1')];
  const raw = { days: 30, pages: [{ pathId: 1, path: '/a1/', count: 3, daily: { '2026-12-10': 3 }, hourly: [] }], events: [], refsByPath: {}, toprefs: [] };
  const report = buildReport(raw, posts, site, { now: NOW });
  const d = decideExperiments(report, sanitizeDecisions({ publishSlots: ['16:00', '18:00', '20:00'] }), site, { now: NOW, posts });
  assert.equal(d.publishSlots.length, 3);
  assert.ok(d.publishSlots.includes('16:00') && d.publishSlots.includes('18:00'));
  assert.ok(Object.values(d.categoryWeights).every((w) => w === 1));
});

test('las decisiones solo aplican horas de la lista de candidatas', () => {
  const s = { ...site, schedule: { publishSlots: ['16:00'] } };
  applyExperimentDecisions(s, sanitizeDecisions({ publishSlots: ['03:00', '20:00'] }));
  assert.deepEqual(s.schedule.publishSlots, ['20:00']);
  const s2 = { ...site, schedule: { publishSlots: ['16:00'] } };
  applyExperimentDecisions(s2, sanitizeDecisions({ publishSlots: ['99:99'] }));
  assert.deepEqual(s2.schedule.publishSlots, ['16:00']);
});

test('peso de categorías: reordena los temas sin pasar de los límites', () => {
  const topics = [{ category: 'tecnologia', score: 10 }, { category: 'coches-electricos', score: 9 }];
  applyCategoryWeights(topics, { 'coches-electricos': 1.3, tecnologia: 0.8 });
  assert.equal(topics[0].category, 'coches-electricos');
  applyCategoryWeights(topics, { tecnologia: 99 });
  assert.ok(topics.find((t) => t.category === 'tecnologia').score <= 10 - 6 + 15 + 0.01);
});

test('titulares: prueba A/B abierta, decidida o desactivada', () => {
  const p = { slug: 's', title: 'Original', titleAlt: 'Alternativo' };
  const base = { analytics: { endpoint: 'https://x.goatcounter.com/count' }, experiments: { headlinesEnabled: true, headlines: {} } };
  assert.deepEqual(cardTitle(base, p), { text: 'Original', alt: 'Alternativo' });
  assert.deepEqual(cardTitle({ ...base, experiments: { headlines: { s: { status: 'decided', winner: 'b' } } } }, p), { text: 'Alternativo', alt: '' });
  assert.deepEqual(cardTitle({ ...base, analytics: {} }, p), { text: 'Original', alt: '' });
  assert.deepEqual(cardTitle(base, { slug: 's', title: 'Solo' }), { text: 'Solo', alt: '' });
});

test('tipo de página, UTM y CSP de la medición', () => {
  assert.equal(pageType({ path: '/x/', article: {} }), 'article');
  assert.equal(pageType({ path: '/' }), 'home');
  assert.equal(pageType({ path: '/panel/' }), 'panel');
  assert.equal(pageType({ path: '/categoria/tecnologia/' }), 'archive');
  assert.equal(utmUrl('https://a.es/p/', { source: 'x', medium: 'social', campaign: 'p' }), 'https://a.es/p/?utm_source=x&utm_medium=social&utm_campaign=p');
  assert.equal(utmUrl('no es url', { source: 'x' }), 'no es url');
  const csp = buildCsp('sha256-abc', { analyticsOrigin: 'https://gotrends.goatcounter.com' });
  assert.match(csp, /connect-src 'self' https:\/\/gotrends\.goatcounter\.com/);
  assert.doesNotMatch(buildCsp('sha256-abc', { analyticsOrigin: 'https://evil.com' }), /evil/);
  assert.equal(analyticsSettings({ analytics: { goatcounter: { code: '' } } }).enabled, false);
  assert.equal(analyticsSettings({ analytics: { goatcounter: { code: 'gotrends' } } }).endpoint, 'https://gotrends.goatcounter.com/count');
  assert.equal(analyticsSettings({ analytics: { goatcounter: { code: 'mal/código' } } }).enabled, false);
});

test('cliente de GoatCounter: autenticación, paginación y parámetros', async () => {
  const calls = [];
  const fetchJson = async (url, opts) => {
    calls.push({ url, auth: opts.headers.Authorization });
    if (url.includes('/stats/hits?')) return calls.length === 1 ? { hits: [{ path_id: 1, path: '/a/', count: 2, stats: [] }], more: true } : { hits: [{ path_id: 2, path: 'lectura/a/s0/t15', event: true, count: 1, stats: [] }], more: false };
    return { stats: [] };
  };
  const client = createClient({ apiBase: 'https://gotrends.goatcounter.com/api/v0', token: 'tok', fetchJson });
  const hits = await client.hits({ start: hourIso(NOW), end: hourIso(NOW) });
  assert.equal(hits.length, 2);
  assert.equal(calls[0].auth, 'Bearer tok');
  assert.match(calls[1].url, /exclude_paths=1/);
  assert.throws(() => createClient({ apiBase: 'https://evil.com/api/v0', token: 't' }));
  assert.equal(hourIso(new Date('2026-12-20T09:41:12Z')), '2026-12-20T09:00:00Z');
});

test('métricas de redes: solo publicaciones propias y recientes; Bluesky sin credenciales', async () => {
  const posts = [
    { ...post('a1', { day: '2026-12-15' }), social: { bluesky: { status: 'done', id: 'at://did:plc:x/app.bsky.feed.post/1', url: 'u' }, twitter: { status: 'error' } } },
    { ...post('viejo', { day: '2026-10-01' }), social: { bluesky: { status: 'done', id: 'at://did:plc:x/app.bsky.feed.post/2' } } },
  ];
  assert.equal(socialPostsOf(posts, NOW).length, 1);
  const fetchJson = async () => ({ posts: [{ uri: 'at://did:plc:x/app.bsky.feed.post/1', likeCount: 4, repostCount: 1, quoteCount: 1, replyCount: 2 }] });
  const m = await collectSocialMetrics(posts, { now: NOW, fetchJson });
  assert.deepEqual(m[0], { slug: 'a1', network: 'bluesky', url: 'u', likes: 4, reposts: 2, replies: 2, impressions: null });
  const failing = await collectSocialMetrics(posts, { now: NOW, fetchJson: async () => { throw new Error('caída'); } });
  assert.deepEqual(failing, []);
});

test('el script de medición no usa cookies ni APIs peligrosas', () => {
  const js = readFileSync(new URL('../src/build/assets/gt.js', import.meta.url), 'utf8');
  assert.doesNotMatch(js, /document\.cookie|innerHTML|eval\(/);
  assert.match(js, /goatcounter\\\.com\\\/count/);
});

import { buildGa4, last24Hours } from '../src/analytics/report.js';
import { cookieBanner } from '../src/build/templates.js';

test('métricas estilo GA4: usuarios, sesiones, interacción, embudo y fuente/medio', () => {
  const raw = {
    events: [
      { path: 'sesion/nuevo/x/social/articulo-a1', count: 6, daily: { '2026-12-19': 6 } },
      { path: 'sesion/recurrente/direct/none/home', count: 4, daily: { '2026-12-19': 4 } },
      { path: 'sesion-activa/x/social', count: 3 },
      { path: 'sesion-activa/direct/none', count: 4 },
      { path: 'sesion-paso/2', count: 5 },
      { path: 'sesion-paso/3', count: 2 },
      { path: 'usuario-dia/nuevo', count: 6, daily: { '2026-12-19': 6 } },
      { path: 'usuario-dia/recurrente', count: 3, daily: { '2026-12-19': 3 } },
      { path: 'usuario-mes/nuevo', count: 6, daily: { '2026-12-10': 6 } },
      { path: 'usuario-mes/recurrente', count: 2, daily: { '2026-11-28': 1, '2026-12-01': 1 } },
      { path: 'consentimiento/acepta', count: 7 },
      { path: 'consentimiento/rechaza', count: 3 },
    ],
  };
  const ev = parseEvents([{ path: 'lectura/a1/s100/t120', count: 2 }, { path: 'compartir/x/a1', count: 1 }]);
  const g = buildGa4(raw, { today: '2026-12-20', days: 30, ev });
  assert.equal(g.sessions, 10);
  assert.equal(g.engagementRate, 70);
  assert.equal(g.newSessionsPct, 60);
  assert.equal(g.monthUsers, 7);
  assert.equal(g.monthNew, 6);
  assert.equal(g.pagesPerSession, 1.7);
  assert.equal(g.avgEngagementSeconds, 80);
  assert.equal(g.consent.acceptRate, 70);
  assert.deepEqual(g.funnel.map((f) => f.count), [10, 7, 2, 5, 1]);
  assert.equal(g.sourceMedium[0].key, 'x / social');
  assert.equal(g.sourceMedium[0].engagementRate, 50);
  assert.equal(g.landingPages[0].page, 'articulo-a1');
  assert.equal(g.daily.find((d) => d.day === '2026-12-19').users, 9);
  assert.equal(buildGa4({ events: [] }, { today: '2026-12-20' }).hasData, false);
});

test('últimas 24 horas en hora de Madrid, cruzando la medianoche', () => {
  const pages = [{ hourlyByDay: { '2026-12-19': Array.from({ length: 24 }, (_, i) => i), '2026-12-20': Array.from({ length: 24 }, () => 100) } }];
  const h = last24Hours(pages, new Date('2026-12-20T01:30:00Z'), 'Europe/Madrid'); // 02:30 en Madrid
  assert.equal(h.length, 24);
  assert.deepEqual(h[h.length - 1], { day: '2026-12-20', hour: 2, views: 100 });
  assert.deepEqual(h[0], { day: '2026-12-19', hour: 3, views: 3 });
});

test('aviso de cookies: rechazar y aceptar con el mismo peso y estadísticas desmarcadas', () => {
  const b = String(cookieBanner());
  assert.match(b, /data-consent="reject"/);
  assert.match(b, /data-consent="accept"/);
  assert.equal((b.match(/class="cookie-btn" data-consent="(reject|accept|settings)"/g) || []).length, 3);
  assert.doesNotMatch(b, /id="cookie-stats" checked/);
  assert.match(b, /hidden/);
});

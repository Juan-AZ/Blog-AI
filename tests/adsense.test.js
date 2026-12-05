// tests/adsense.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adsSettings, adsTxt, hasOwnDomain, applyAdsBlocks, adsenseReadiness } from '../src/lib/monetization.js';
import { buildCsp, buildHeadersFile } from '../src/build/feeds.js';
import { insertAfterParagraph, adSlot, adsOn } from '../src/build/templates.js';
import { authorRef, organizationLd } from '../src/build/seo.js';

const baseSite = {
  url: 'https://juan-az.github.io/Blog-AI',
  authors: { redaccion: { name: 'Redacción GoTrends', type: 'organization' }, ana: { name: 'Ana', type: 'person' } },
  defaultAuthor: 'redaccion',
  contactEmail: 'hola@example.com',
  schedule: { maxArticlesPerDay: 3 },
  generation: { minWords: 450 },
};

test('adsSettings: sin cliente válido no hay anuncios ni verificación', () => {
  assert.deepEqual([adsSettings({}).verify, adsSettings({}).active], [false, false]);
  const bad = adsSettings({ ads: { enabled: true, client: 'pub-123' } });
  assert.equal(bad.active, false);
  assert.equal(bad.client, '');
});

test('adsSettings: fase de verificación y fase activa', () => {
  const verify = adsSettings({ ads: { enabled: false, client: 'ca-pub-1234567890123456', slots: { inArticle: '1234567890', home: 'x"><script>' } } });
  assert.equal(verify.verify, true);
  assert.equal(verify.active, false);
  assert.equal(verify.pubId, 'pub-1234567890123456');
  assert.deepEqual(verify.slots, { inArticle: '1234567890' });
  assert.equal(adsSettings({ ads: { enabled: true, client: 'ca-pub-1234567890123456' } }).active, true);
});

test('ads.txt con el identificador de Google', () => {
  assert.equal(adsTxt(adsSettings({ ads: { client: 'ca-pub-1234567890123456' } })), 'google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0\n');
  assert.equal(adsTxt(adsSettings({})), '');
});

test('hasOwnDomain distingue github.io de un dominio propio', () => {
  assert.equal(hasOwnDomain('https://juan-az.github.io/Blog-AI'), false);
  assert.equal(hasOwnDomain('https://gotrends.es'), true);
  assert.equal(hasOwnDomain('https://gotrends.es/blog'), false);
  assert.equal(hasOwnDomain('no es url'), false);
});

test('applyAdsBlocks muestra solo el bloque que corresponde', () => {
  const md = 'A <!--sin-anuncios-->sin<!--/sin-anuncios--><!--si-anuncios-->con<!--/si-anuncios--> B';
  assert.equal(applyAdsBlocks(md, false), 'A sin B');
  assert.equal(applyAdsBlocks(md, true), 'A con B');
  assert.equal(applyAdsBlocks(undefined, true), '');
});

test('CSP: estricta sin anuncios y compatible con AdSense con anuncios', () => {
  const strict = buildCsp('sha256-abc');
  assert.match(strict, /script-src 'self';/);
  const ads = buildCsp('sha256-abc', { ads: true, forMeta: true });
  assert.match(ads, /script-src 'self' 'unsafe-inline' 'unsafe-eval' https:/);
  assert.match(ads, /frame-src https:/);
  assert.match(ads, /object-src 'none'/);
  assert.doesNotMatch(ads, /upgrade-insecure-requests/);
  assert.match(buildHeadersFile(strict), /browsing-topics=\(\)/);
  assert.doesNotMatch(buildHeadersFile(ads, { ads: true }), /browsing-topics/);
});

test('insertAfterParagraph: tras el tercer párrafo y nunca dentro de una lista o cita', () => {
  const p = (n) => `<p>p${n}</p>`;
  const body = [p(1), p(2), p(3), p(4), p(5), p(6)].join('');
  assert.equal(insertAfterParagraph(body, '<AD>'), `${p(1)}${p(2)}${p(3)}<AD>${p(4)}${p(5)}${p(6)}`);
  assert.equal(insertAfterParagraph(body, ''), body);
  assert.equal(insertAfterParagraph([p(1), p(2)].join(''), '<AD>'), [p(1), p(2)].join(''), 'artículos cortos sin hueco');
  const quoted = `${p(1)}${p(2)}<blockquote>${p(3)}${p(4)}</blockquote>${p(5)}${p(6)}${p(7)}`;
  const out = insertAfterParagraph(quoted, '<AD>');
  assert.ok(out.indexOf('<AD>') > out.indexOf('</blockquote>'));
});

test('adSlot y adsOn respetan la configuración', () => {
  const ctxOff = { ads: adsSettings({ ads: { client: 'ca-pub-1234567890123456', slots: { inArticle: '1234567890' } } }) };
  assert.equal(adSlot(ctxOff, 'inArticle'), '');
  const ctxOn = { ads: adsSettings({ ads: { enabled: true, client: 'ca-pub-1234567890123456', slots: { inArticle: '1234567890' } } }) };
  const slot = String(adSlot(ctxOn, 'inArticle'));
  assert.match(slot, /Publicidad/);
  assert.match(slot, /data-ad-slot="1234567890"/);
  assert.equal(adSlot(ctxOn, 'home'), '');
  assert.equal(adsOn(ctxOn, { noindex: true }), false);
  assert.equal(adsOn(ctxOn, {}), true);
});

test('schema.org: la redacción es una Organization y hay principios editoriales', () => {
  assert.equal(authorRef(baseSite, 'redaccion')['@type'], 'Organization');
  assert.equal(authorRef(baseSite, 'ana')['@type'], 'Person');
  assert.equal(authorRef(baseSite, 'nadie').name, 'Redacción GoTrends');
  const org = organizationLd({ ...baseSite, name: 'GoTrends' });
  assert.match(org.publishingPrinciples, /\/politica-editorial\/$/);
  assert.equal(org.email, 'hola@example.com');
});

test('adsenseReadiness detecta lo que falta', () => {
  const now = new Date('2026-12-05T20:00:00Z');
  const longBody = 'palabra '.repeat(500);
  const posts = Array.from({ length: 31 }, (_, i) => ({
    slug: `p${i}`,
    status: 'published',
    origin: 'auto',
    body: longBody,
    publishedAt: new Date(now.getTime() - (i + 1) * 86400_000 * 0.6).toISOString(),
    sources: [{ url: 'https://medio.example/a' }],
  }));
  const pages = ['sobre-nosotros', 'politica-editorial', 'contacto', 'aviso-legal', 'privacidad', 'cookies'].map((slug) => ({ slug, status: 'published', body: 'Titular: Ana, NIF 1' }));
  const ok = adsenseReadiness({ ...baseSite, url: 'https://gotrends.es', ads: { enabled: false, client: 'ca-pub-1234567890123456', consentMessageReady: true } }, posts, pages, now);
  assert.equal(ok.ready, true, JSON.stringify(ok.items.filter((i) => !i.ok)));

  const legalPending = pages.map((p) => (p.slug === 'aviso-legal' ? { ...p, body: '- **NIF/CIF**: [NIF]' } : p));
  const r = adsenseReadiness(baseSite, posts.slice(0, 5).concat([{ slug: 'corto', status: 'published', origin: 'auto', body: 'poco', publishedAt: now.toISOString(), sources: [] }]), legalPending.filter((p) => p.slug !== 'politica-editorial'), now);
  const byId = Object.fromEntries(r.items.map((i) => [i.id, i.ok]));
  assert.equal(r.ready, false);
  assert.equal(byId.domain, false);
  assert.equal(byId.legal, false);
  assert.equal(byId.pages, false);
  assert.equal(byId.volume, false);
  assert.equal(byId.thin, false);
  assert.equal(byId.sources, false);
});

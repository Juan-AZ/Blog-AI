// tests/seo.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreArticle, withRelatedLinks, scoreGrade, focusKeywordOf } from '../src/lib/seo-score.js';

const paragraph = 'Tesla presenta una batería nueva con más autonomía. Es una frase corta y clara. ';
const good = {
  slug: 'tesla-bateria-nueva',
  title: 'Tesla presenta una batería nueva',
  excerpt: 'Tesla anuncia una batería con más autonomía y carga más rápida para sus coches eléctricos.',
  body: `${paragraph.repeat(3)} [fuente](https://medio.example/a)\n\n## Qué cambia con Tesla\n\n${paragraph.repeat(8)}\n\n${paragraph.repeat(8)}\n\n## Cifras\n\n${paragraph.repeat(8)}\n\n${paragraph.repeat(8)}\n\n## Contexto\n\n${paragraph.repeat(8)}\n\n${paragraph.repeat(8)}\n\nVer [uno](/otro/) y [dos](/mas/).`,
  tags: ['Tesla'],
  seo: { title: 'Tesla presenta una batería nueva con más autonomía', description: 'x'.repeat(140) },
  cover: { alt: 'Batería de coche eléctrico' },
  faq: [{ q: 'a', a: 'b' }, { q: 'c', a: 'd' }],
  sources: [{ url: 'https://medio.example/a', name: 'Medio' }],
};

test('nota SEO: un artículo completo saca 100', () => {
  const { score, checks } = scoreArticle(good);
  assert.equal(score, 100, JSON.stringify(checks.filter((c) => !c.ok)));
});

test('nota SEO: detecta fallos y da consejos', () => {
  const bad = { ...good, seo: { title: 'Corto', description: 'corta' }, faq: [], body: 'Texto breve sin estructura.', tags: [] };
  const { score, checks } = scoreArticle(bad);
  assert.ok(score < 40, `nota ${score}`);
  const tips = checks.filter((c) => !c.ok);
  assert.ok(tips.every((c) => c.tip.length > 0));
  assert.ok(tips.some((c) => c.id === 'meta-description'));
});

test('nota SEO: palabra clave con guion y por defecto la primera etiqueta', () => {
  assert.equal(focusKeywordOf({ tags: ['litio-azufre'] }), 'litio-azufre');
  assert.equal(focusKeywordOf({ tags: ['a'], seo: { focusKeyword: 'b' } }), 'b');
  const r = scoreArticle({ ...good, tags: ['litio-azufre'], body: `Baterías de **litio-azufre** hoy.\n\n${good.body}` });
  assert.ok(r.checks.find((c) => c.id === 'keyword-intro').ok);
  assert.equal(scoreGrade(90), 'good');
  assert.equal(scoreGrade(70), 'ok');
  assert.equal(scoreGrade(40), 'bad');
});

test('enlaces relacionados: idempotente y sin enlazarse a sí mismo', () => {
  const all = [
    { slug: 'a', title: 'A', status: 'published', tags: ['Tesla'], category: 'x', publishedAt: '2026-01-01' },
    { slug: 'b', title: 'B', status: 'published', tags: ['BYD'], category: 'x', publishedAt: '2026-01-02' },
    { slug: 'c', title: 'C', status: 'draft', tags: ['Tesla'], category: 'x' },
  ];
  const post = { slug: 'a', body: 'Texto.', tags: ['Tesla'], category: 'x' };
  const once = withRelatedLinks(post, [...all, { ...post, slug: 'd', title: 'D', status: 'published', publishedAt: '2026-01-03' }]);
  const twice = withRelatedLinks({ ...post, body: once }, [...all, { ...post, slug: 'd', title: 'D', status: 'published', publishedAt: '2026-01-03' }]);
  assert.equal(once, twice);
  assert.ok(once.includes('(/d/)'));
  assert.ok(!once.includes('(/a/)'));
  assert.ok(!once.includes('(/c/)'));
});

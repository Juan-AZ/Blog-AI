// tests/authors.test.js
// Firmas editoriales por sección: asignación automática, reparto y schema.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickAuthor, authorsForCategory, planAuthorAssignments, authorSections } from '../src/lib/authors.js';
import { authorRef, authorLd } from '../src/build/seo.js';
import { authorInitials } from '../src/build/templates.js';

const site = {
  name: 'GoTrends',
  url: 'https://example.com',
  defaultAuthor: 'redaccion',
  categories: { ia: { name: 'IA' }, tec: { name: 'Tecnología' }, coches: { name: 'Coches' }, otra: { name: 'Otra' } },
  authors: {
    redaccion: { name: 'Redacción GoTrends', type: 'organization' },
    lucia: { name: 'Lucía Ferrer', type: 'pen-name', categories: ['ia'], bio: 'Firma de IA.' },
    pablo: { name: 'Pablo Ibarra', type: 'pen-name', categories: ['tec', 'ia'] },
    marta: { name: 'Marta Llorente', type: 'pen-name', categories: ['coches'] },
  },
};

test('autores por categoría en el orden de la configuración', () => {
  assert.deepEqual(authorsForCategory(site, 'ia'), ['lucia', 'pablo']);
  assert.deepEqual(authorsForCategory(site, 'otra'), []);
  assert.deepEqual(authorsForCategory(site, undefined), []);
});

test('pickAuthor: firma única, sin firma y reparto por carga', () => {
  assert.equal(pickAuthor(site, 'coches', []), 'marta');
  assert.equal(pickAuthor(site, 'otra', []), 'redaccion');
  assert.equal(pickAuthor(site, 'ia', []), 'lucia');
  assert.equal(pickAuthor(site, 'ia', [{ slug: 'a', author: 'lucia', category: 'ia' }]), 'pablo');
  // Pablo firma mucha tecnología: la IA va a Lucía aunque ya lleve una.
  const posts = [
    { slug: 'a', author: 'lucia', category: 'ia' },
    { slug: 'b', author: 'pablo', category: 'tec' },
    { slug: 'c', author: 'pablo', category: 'tec' },
  ];
  assert.equal(pickAuthor(site, 'ia', posts), 'lucia');
  assert.equal(pickAuthor(site, 'ia', posts, { exclude: 'a' }), 'lucia');
  assert.equal(pickAuthor({ ...site, authors: { solo: { name: 'Solo' } }, defaultAuthor: 'x' }, 'ia', []), 'solo');
});

test('planAuthorAssignments respeta los manuales y las firmas ya correctas', () => {
  const posts = [
    { slug: 'm', origin: 'manual', author: 'redaccion', category: 'ia', publishedAt: '2026-01-01' },
    { slug: 'x', origin: 'auto', author: 'redaccion', category: 'ia', publishedAt: '2026-01-02' },
    { slug: 'y', origin: 'auto', author: 'redaccion', category: 'ia', publishedAt: '2026-01-03' },
    { slug: 'z', origin: 'auto', author: 'marta', category: 'coches', publishedAt: '2026-01-04' },
  ];
  assert.deepEqual(planAuthorAssignments(site, posts), [
    { slug: 'x', from: 'redaccion', to: 'lucia' },
    { slug: 'y', from: 'redaccion', to: 'pablo' },
  ]);
  assert.deepEqual(planAuthorAssignments(site, []), []);
  assert.deepEqual(planAuthorAssignments(site, null), []);
});

test('schema: el seudónimo es Person y declara que es un seudónimo', () => {
  assert.equal(authorRef(site, 'lucia')['@type'], 'Person');
  assert.equal(authorRef(site, 'redaccion')['@type'], 'Organization');
  const ld = authorLd(site, 'lucia');
  assert.match(ld.description, /Seudónimo editorial/);
  assert.deepEqual(ld.knowsAbout, ['IA']);
  assert.ok(ld.worksFor);
});

test('iniciales y secciones de la ficha', () => {
  assert.equal(authorInitials('Lucía Ferrer'), 'LF');
  assert.equal(authorInitials('Redacción GoTrends'), 'GO');
  assert.equal(authorInitials(''), '?');
  assert.deepEqual(authorSections(site, site.authors.pablo), ['Tecnología', 'IA']);
  assert.deepEqual(authorSections(site, null), []);
});

// src/lib/config.js
// Carga y valida la configuración del sitio (config/site.json) y de fuentes (config/sources.json).
// Las variables de entorno tienen prioridad para valores que cambian entre entornos.

import path from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { PATHS, readJson } from './fsutil.js';
import { readDecisionsSync } from '../analytics/state.js';

let cachedSite = null;

/** Carga .env (formato CLAVE=valor) si existe, sin sobrescribir variables ya definidas. */
export function loadDotEnv(file = path.join(PATHS.root, '.env')) {
  if (!existsSync(file)) return;
  const text = readFileSync(file, 'utf8');
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!/^[A-Z0-9_]+$/.test(key)) continue;
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(`Configuración inválida: ${message}`);
}

export function validateSiteConfig(site) {
  assert(site && typeof site === 'object', 'site.json debe ser un objeto');
  assert(typeof site.name === 'string' && site.name.trim(), 'falta "name"');
  assert(typeof site.url === 'string', 'falta "url"');
  let parsed;
  try {
    parsed = new URL(site.url);
  } catch {
    throw new Error(`Configuración inválida: "url" no es una URL válida (${site.url})`);
  }
  assert(['https:', 'http:'].includes(parsed.protocol), '"url" debe ser http(s)');
  assert(site.categories && Object.keys(site.categories).length > 0, 'define al menos una categoría');
  for (const [slug, cat] of Object.entries(site.categories)) {
    assert(/^[a-z0-9-]+$/.test(slug), `slug de categoría inválido: ${slug}`);
    assert(cat && typeof cat.name === 'string', `la categoría ${slug} necesita "name"`);
  }
  assert(site.authors && site.authors[site.defaultAuthor], 'defaultAuthor debe existir en "authors"');
  for (const [slug, a] of Object.entries(site.authors)) {
    assert(/^[a-z0-9-]+$/.test(slug), `slug de autor inválido: ${slug}`);
    assert(a && typeof a.name === 'string' && a.name.trim(), `el autor ${slug} necesita "name"`);
    assert(!a.type || ['organization', 'person', 'pen-name'].includes(a.type), `tipo de autor inválido en ${slug}: ${a.type}`);
    if (a.categories !== undefined) {
      assert(Array.isArray(a.categories), `"categories" del autor ${slug} debe ser una lista`);
      for (const c of a.categories) assert(site.categories[c], `el autor ${slug} cubre una categoría que no existe: ${c}`);
    }
  }
  assert(Number.isInteger(site.postsPerPage) && site.postsPerPage > 0 && site.postsPerPage <= 100, 'postsPerPage entre 1 y 100');
  const slots = site.schedule?.publishSlots ?? [];
  assert(Array.isArray(slots) && slots.every((s) => /^\d{1,2}:\d{2}$/.test(s)), 'schedule.publishSlots debe ser una lista de "HH:MM"');
  return site;
}

/** Devuelve la configuración del sitio con overrides de entorno aplicados. */
export async function getSiteConfig({ reload = false } = {}) {
  if (cachedSite && !reload) return cachedSite;
  loadDotEnv();
  const site = await readJson(path.join(PATHS.config, 'site.json'));
  if (process.env.SITE_URL) site.url = process.env.SITE_URL;
  site.url = String(site.url).replace(/\/+$/, '');
  site.timezone = site.timezone || 'Europe/Madrid';
  site.schedule = { collectHours: [8, 12], publishSlots: ['17:00'], maxArticlesPerRun: 2, maxArticlesPerDay: 3, ...(site.schedule || {}) };
  site.generation = { model: 'claude-haiku-5-5', effort: 'medium', minWords: 450, maxWords: 900, autoPublish: true, webResearch: false, minSeoScore: 85, ...(site.generation || {}) };
  site.video = { enabled: false, ...(site.video || {}) };
  if (process.env.CLAUDE_MODEL) site.generation.model = process.env.CLAUDE_MODEL;
  site.cover = { provider: 'template', ...(site.cover || {}) };
  if (process.env.COVER_PROVIDER) site.cover.provider = process.env.COVER_PROVIDER;
  applyExperimentDecisions(site);
  validateSiteConfig(site);
  cachedSite = site;
  return site;
}

/**
 * Aplica las decisiones automáticas de los experimentos (data/analytics/decisions.json):
 * horas de publicación elegidas por resultados. Solo se aceptan franjas de la lista de candidatas
 * de site.experiments.publishHours, así que un fichero manipulado no puede programar horas raras.
 */
export function applyExperimentDecisions(site, decisions = readDecisionsSync()) {
  try {
    const exp = site.experiments && typeof site.experiments === 'object' ? site.experiments : {};
    site.experimentDecisions = decisions;
    if (exp.enabled === false || exp.publishHours?.enabled === false) return site;
    const candidates = Array.isArray(exp.publishHours?.candidates) ? exp.publishHours.candidates : [];
    const slots = (decisions.publishSlots || []).filter((s) => candidates.includes(s));
    if (slots.length) site.schedule.publishSlots = slots;
  } catch {
    // Sin decisiones válidas se usan las horas de site.json.
  }
  return site;
}

export async function getSourcesConfig() {
  const cfg = await readJson(path.join(PATHS.config, 'sources.json'));
  assert(Array.isArray(cfg.sources), 'sources.json necesita una lista "sources"');
  const ids = new Set();
  for (const s of cfg.sources) {
    assert(typeof s.id === 'string' && /^[a-z0-9-]+$/.test(s.id), `id de fuente inválido: ${s.id}`);
    assert(!ids.has(s.id), `id de fuente duplicado: ${s.id}`);
    ids.add(s.id);
    assert(['rss', 'atom', 'youtube'].includes(s.type), `tipo de fuente no soportado en ${s.id}: ${s.type}`);
  }
  cfg.keywords = cfg.keywords || {};
  return cfg;
}

/** Lee una variable de entorno obligatoria con un mensaje claro si falta. */
export function requireEnv(name) {
  const value = process.env[name];
  if (!value || !value.trim()) {
    throw new Error(`Falta la variable de entorno ${name}. Revísala en .env o en los secretos de GitHub Actions.`);
  }
  return value.trim();
}

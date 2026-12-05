// src/lib/posts.js
// Repositorio de artículos y páginas. Cada artículo es un JSON en content/posts/<slug>.json.
// Estructura inspirada en WordPress: título, extracto, cuerpo, portada, categoría, etiquetas, estado.

import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { PATHS, readJson, writeJson, listFiles, safeJoin } from './fsutil.js';
import { isValidSlug, slugify, uniqueSlug } from './slug.js';

export const STATUSES = ['draft', 'scheduled', 'published', 'archived'];

const LIMITS = {
  title: 160,
  excerpt: 400,
  body: 200_000,
  seoTitle: 70,
  seoDescription: 170,
  tag: 40,
  tags: 12,
  sources: 15,
  faq: 10,
  altText: 200,
  caption: 300,
  socialText: 2200,
};

function str(value, max, field) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw new Error(`El campo "${field}" debe ser texto`);
  const clean = value.replace(/\r\n/g, '\n').trim();
  if (clean.length > max) throw new Error(`El campo "${field}" supera ${max} caracteres`);
  return clean;
}

function isoOrNull(value, field) {
  if (value === undefined || value === null || value === '') return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw new Error(`Fecha inválida en "${field}"`);
  return d.toISOString();
}

function safeHttpUrl(value, field) {
  if (!value) return '';
  let u;
  try {
    u = new URL(String(value));
  } catch {
    throw new Error(`URL inválida en "${field}"`);
  }
  if (!['http:', 'https:'].includes(u.protocol)) throw new Error(`Solo se permiten URLs http(s) en "${field}"`);
  return u.toString();
}

/** Ruta relativa de un medio dentro de content/media (sin "..", sin barras iniciales). */
export function normalizeMediaPath(value) {
  if (!value) return '';
  const clean = String(value).replace(/^\/?media\//, '').replace(/^\/+/, '');
  if (!/^[a-z0-9][a-z0-9/_.-]*\.(jpe?g|png|webp|avif|gif|svg)$/i.test(clean) || clean.includes('..')) {
    throw new Error(`Ruta de imagen inválida: ${value}`);
  }
  return clean;
}

function normalizeInfographic(data) {
  if (!data || typeof data !== 'object') return null;
  const items = Array.isArray(data.items) ? data.items.slice(0, 12) : [];
  const clean = items
    .map((it) => ({
      label: str(it?.label ?? '', 60, 'infografía.label'),
      value: Number(it?.value),
    }))
    .filter((it) => it.label && Number.isFinite(it.value));
  if (clean.length < 2) return null;
  return {
    title: str(data.title ?? '', 120, 'infografía.title'),
    unit: str(data.unit ?? '', 20, 'infografía.unit'),
    source: str(data.source ?? '', 160, 'infografía.source'),
    items: clean,
  };
}

/**
 * Valida y normaliza un artículo. Lanza Error con un mensaje legible si algo no es válido.
 * Devuelve un objeto nuevo sin campos desconocidos.
 */
export function normalizePost(input, site) {
  if (!input || typeof input !== 'object') throw new Error('Artículo vacío');
  const now = new Date().toISOString();
  const title = str(input.title, LIMITS.title, 'title');
  if (!title) throw new Error('El título es obligatorio');
  const slug = input.slug ? String(input.slug).trim() : slugify(title);
  if (!isValidSlug(slug)) throw new Error('Slug inválido: solo minúsculas, números y guiones');
  const status = input.status || 'draft';
  if (!STATUSES.includes(status)) throw new Error(`Estado inválido: ${status}`);
  const category = input.category || Object.keys(site.categories)[0];
  if (!site.categories[category]) throw new Error(`Categoría desconocida: ${category}`);
  const author = input.author || site.defaultAuthor;
  if (!site.authors[author]) throw new Error(`Autor desconocido: ${author}`);

  const rawTags = Array.isArray(input.tags)
    ? input.tags
    : String(input.tags ?? '')
        .split(',')
        .map((t) => t.trim());
  const tags = [...new Set(rawTags.map((t) => str(String(t), LIMITS.tag, 'tag')).filter(Boolean))].slice(0, LIMITS.tags);
  for (const t of tags) {
    if (!slugify(t)) throw new Error(`Etiqueta inválida: ${t}`);
  }

  const cover = input.cover && (input.cover.src || input.cover.alt)
    ? {
        src: normalizeMediaPath(input.cover.src),
        alt: str(input.cover.alt, LIMITS.altText, 'cover.alt'),
        caption: str(input.cover.caption, LIMITS.caption, 'cover.caption'),
        credit: str(input.cover.credit, 120, 'cover.credit'),
      }
    : null;
  // Motivo de la ilustración automática (opcional): se guarda para poder regenerar la portada igual.
  if (cover && typeof input.cover.motif === 'string' && /^[a-z]{2,20}$/.test(input.cover.motif)) cover.motif = input.cover.motif;
  if (cover && !cover.src) throw new Error('La portada necesita una imagen');
  if (cover && !cover.alt) cover.alt = title;

  const sources = (Array.isArray(input.sources) ? input.sources : []).slice(0, LIMITS.sources).map((s, i) => ({
    name: str(s?.name ?? '', 120, `sources[${i}].name`),
    title: str(s?.title ?? '', 300, `sources[${i}].title`),
    url: safeHttpUrl(s?.url, `sources[${i}].url`),
  })).filter((s) => s.url);

  const faq = (Array.isArray(input.faq) ? input.faq : []).slice(0, LIMITS.faq).map((f, i) => ({
    q: str(f?.q ?? '', 300, `faq[${i}].q`),
    a: str(f?.a ?? '', 1500, `faq[${i}].a`),
  })).filter((f) => f.q && f.a);

  const social = input.social && typeof input.social === 'object' ? input.social : {};
  const socialText = {};
  if (input.socialText && typeof input.socialText === 'object') {
    for (const [network, text] of Object.entries(input.socialText)) {
      if (/^[a-z]+$/.test(network) && typeof text === 'string') socialText[network] = str(text, LIMITS.socialText, `socialText.${network}`);
    }
  }

  const publishAt = isoOrNull(input.publishAt, 'publishAt');
  if (status === 'scheduled' && !publishAt) throw new Error('Un artículo programado necesita fecha de publicación');

  return {
    id: typeof input.id === 'string' && /^[a-f0-9-]{36}$/.test(input.id) ? input.id : crypto.randomUUID(),
    slug,
    title,
    excerpt: str(input.excerpt, LIMITS.excerpt, 'excerpt'),
    // Titular alternativo para la prueba A/B de las tarjetas (opcional).
    titleAlt: str(input.titleAlt, LIMITS.title, 'titleAlt'),
    body: str(input.body, LIMITS.body, 'body'),
    status,
    category,
    tags,
    author,
    cover,
    seo: {
      title: str(input.seo?.title, LIMITS.seoTitle, 'seo.title'),
      description: str(input.seo?.description, LIMITS.seoDescription, 'seo.description'),
      noindex: Boolean(input.seo?.noindex),
      focusKeyword: str(input.seo?.focusKeyword, 60, 'seo.focusKeyword'),
    },
    sources,
    faq,
    infographic: normalizeInfographic(input.infographic),
    origin: input.origin === 'auto' ? 'auto' : 'manual',
    sourceItemIds: Array.isArray(input.sourceItemIds) ? input.sourceItemIds.filter((x) => typeof x === 'string').slice(0, 20) : [],
    socialText,
    social,
    createdAt: isoOrNull(input.createdAt, 'createdAt') || now,
    updatedAt: now,
    publishAt,
    publishedAt: isoOrNull(input.publishedAt, 'publishedAt'),
  };
}

export function postFile(slug) {
  if (!isValidSlug(slug)) throw new Error(`Slug inválido: ${slug}`);
  return safeJoin(PATHS.posts, `${slug}.json`);
}

export async function listPosts() {
  const files = await listFiles(PATHS.posts, '.json');
  const posts = [];
  for (const file of files) {
    try {
      const post = await readJson(file);
      if (post && post.slug === path.basename(file, '.json')) posts.push(post);
      else console.warn(`[posts] Ignorado ${path.basename(file)}: el slug no coincide con el nombre del fichero`);
    } catch (err) {
      console.warn(`[posts] Ignorado ${path.basename(file)}: ${err.message}`);
    }
  }
  return posts;
}

export async function getPost(slug) {
  try {
    return await readJson(postFile(slug));
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

/**
 * Guarda un artículo validado. Si cambia el slug, renombra el fichero (y evita colisiones).
 * `previousSlug` es el slug con el que se cargó para editar (o null si es nuevo).
 * `keepUpdatedAt` conserva la fecha de modificación (cambios internos como el estado en redes).
 * `updatedAt` fuerza una fecha de modificación concreta.
 */
export async function savePost(input, site, { previousSlug = null, updatedAt = null, keepUpdatedAt = false } = {}) {
  const post = normalizePost(input, site);
  const all = await listPosts();
  const others = new Set(all.filter((p) => p.slug !== previousSlug).map((p) => p.slug));
  if (others.has(post.slug)) {
    if (previousSlug) throw new Error(`Ya existe otro artículo con el slug "${post.slug}"`);
    post.slug = uniqueSlug(post.slug, others);
  }
  const existing = previousSlug ? all.find((p) => p.slug === previousSlug) : null;
  if (existing) {
    post.id = existing.id;
    post.createdAt = existing.createdAt;
    if (!input.social) post.social = existing.social || {};
    if (keepUpdatedAt && existing.updatedAt) post.updatedAt = existing.updatedAt;
  }
  if (updatedAt) post.updatedAt = new Date(updatedAt).toISOString();
  if (post.status === 'published' && !post.publishedAt) post.publishedAt = new Date().toISOString();
  await writeJson(postFile(post.slug), post);
  if (previousSlug && previousSlug !== post.slug) {
    await fs.rm(postFile(previousSlug), { force: true });
  }
  return post;
}

export async function deletePost(slug) {
  await fs.rm(postFile(slug), { force: true });
}

/** Artículos visibles públicamente (publicados y con fecha no futura), del más reciente al más antiguo. */
export function publishedPosts(posts, now = new Date()) {
  return posts
    .filter((p) => p.status === 'published' && p.publishedAt && new Date(p.publishedAt) <= now)
    .sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt));
}

export async function listPages() {
  const files = await listFiles(PATHS.pages, '.json');
  const pages = [];
  for (const file of files) {
    const page = await readJson(file);
    if (!isValidSlug(page.slug)) throw new Error(`Página con slug inválido: ${file}`);
    pages.push(page);
  }
  return pages;
}

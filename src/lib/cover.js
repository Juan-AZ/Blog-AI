// src/lib/cover.js
// Generación automática de portadas.
//  - "template" (por defecto, sin coste ni claves): "ilustración temática" vectorial. Titular a la
//    izquierda y un dibujo propio elegido según el tema (batería, chip, coche, balanza…; ver
//    cover-motifs.js), con la paleta de la categoría. Se rasteriza a JPEG con sharp.
//  - "openai": imagen ilustrativa generada por IA (requiere OPENAI_API_KEY). Si falla, usa "template".

import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { PATHS, ensureDir, safeJoin } from './fsutil.js';
import { escapeXml } from './html.js';
import { createLogger } from './log.js';
import { MOTIFS, pickMotif } from './cover-motifs.js';

const log = createLogger('cover');
export const COVER_WIDTH = 1600;
export const COVER_HEIGHT = 900;
const FONT_STACK = "Inter, 'DejaVu Sans', 'Liberation Sans', Arial, Helvetica, sans-serif";

/** Generador pseudoaleatorio determinista a partir de una semilla (misma portada para el mismo slug). */
function seededRandom(seed) {
  let state = crypto.createHash('sha256').update(String(seed)).digest().readUInt32LE(0) || 1;
  return () => {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 0xffffffff;
  };
}

/** Divide el título en líneas de ancho aproximado. */
export function wrapTitle(title, maxChars, maxLines) {
  const words = String(title).split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length > maxChars && current) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = `${kept[maxLines - 1].replace(/[\s,.;:]+$/, '')}…`;
    return kept;
  }
  return lines;
}

function parseHex(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  const n = m ? parseInt(m[1], 16) : 0x4338ca;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const toHex = (rgb) => `#${rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;
/** Mezcla un color con otro (t entre 0 y 1). */
function mix(hex, withHex, t) {
  const a = parseHex(hex);
  const b = parseHex(withHex);
  return toHex(a.map((v, i) => v + (b[i] - v) * t));
}

// Paletas afinadas a mano para las categorías actuales; cualquier otra se deriva de su color.
const PALETTES = {
  'coches-electricos': { a: '#10b981', b: '#22d3ee', bg1: '#031a17', bg2: '#06302a' },
  'inteligencia-artificial': { a: '#a78bfa', b: '#f472b6', bg1: '#0d0720', bg2: '#22104a' },
  tecnologia: { a: '#38bdf8', b: '#818cf8', bg1: '#04111f', bg2: '#0a2540' },
  finanzas: { a: '#fbbf24', b: '#34d399', bg1: '#1a1004', bg2: '#33200a' },
};
export function coverPalette(categorySlug, color) {
  if (PALETTES[categorySlug]) return PALETTES[categorySlug];
  const base = /^#[0-9a-f]{6}$/i.test(color || '') ? color : '#4338ca';
  return { a: mix(base, '#ffffff', 0.4), b: '#22d3ee', bg1: mix(base, '#000000', 0.88), bg2: mix(base, '#000000', 0.7) };
}

/**
 * Devuelve el SVG de la portada como texto (estilo "ilustración temática"):
 * titular a la izquierda y, a la derecha, un dibujo elegido según el tema de la noticia.
 */
export function buildCoverSvg({ title, categorySlug, categoryName, color, siteName, seed, tags = [], motif = '' }) {
  const rand = seededRandom(seed || title);
  const p = coverPalette(categorySlug, color);
  const motifName = pickMotif({ title, tags, categorySlug, motif });
  const drawMotif = MOTIFS[motifName];
  const cleanTitle = String(title || '').trim() || 'Blog AI';
  const fontSize = cleanTitle.length > 100 ? 54 : cleanTitle.length > 80 ? 60 : cleanTitle.length > 60 ? 66 : 72;
  const lines = wrapTitle(cleanTitle, Math.floor(700 / (fontSize * 0.55)), 6);
  const lineHeight = Math.round(fontSize * 1.14);
  const startY = Math.round(COVER_HEIGHT / 2 - (lines.length * lineHeight) / 2 + fontSize * 0.8) + 30;

  const grid = [];
  for (let x = 640; x <= COVER_WIDTH; x += 60) grid.push(`<line x1="${x}" y1="0" x2="${x}" y2="${COVER_HEIGHT}"/>`);
  for (let y = 0; y <= COVER_HEIGHT; y += 60) grid.push(`<line x1="640" y1="${y}" x2="${COVER_WIDTH}" y2="${y}"/>`);
  const sparks = [];
  for (let i = 0; i < 40; i += 1) {
    sparks.push(`<circle cx="${Math.round(700 + rand() * 900)}" cy="${Math.round(rand() * COVER_HEIGHT)}" r="${(1 + rand() * 2.5).toFixed(1)}" fill="${rand() > 0.5 ? p.a : '#ffffff'}" fill-opacity="${(0.3 + rand() * 0.6).toFixed(2)}"/>`);
  }
  // Pequeña variación por artículo para que dos portadas con el mismo motivo no sean idénticas.
  const mx = Math.round(1200 + (rand() - 0.5) * 30);
  const my = Math.round(470 + (rand() - 0.5) * 30);
  const rot = ((rand() - 0.5) * 6).toFixed(1);
  const scale = (0.95 + rand() * 0.08).toFixed(3);

  const textLines = lines
    .map((line, i) => `<text x="90" y="${startY + i * lineHeight}" font-size="${fontSize}" font-weight="800" fill="#ffffff" letter-spacing="-1">${escapeXml(line)}</text>`)
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${COVER_WIDTH}" height="${COVER_HEIGHT}" viewBox="0 0 ${COVER_WIDTH} ${COVER_HEIGHT}">
<defs>
<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${p.bg2}"/><stop offset="1" stop-color="${p.bg1}"/></linearGradient>
<linearGradient id="duo" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${p.a}"/><stop offset="1" stop-color="${p.b}"/></linearGradient>
<radialGradient id="sun"><stop offset="0" stop-color="${p.a}" stop-opacity="0.5"/><stop offset="0.55" stop-color="${p.b}" stop-opacity="0.12"/><stop offset="1" stop-color="${p.b}" stop-opacity="0"/></radialGradient>
<radialGradient id="gridfade" cx="0.72" cy="0.5" r="0.5"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#000000"/></radialGradient>
<mask id="gm"><rect width="100%" height="100%" fill="url(#gridfade)"/></mask>
<linearGradient id="left" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${p.bg1}" stop-opacity="0.95"/><stop offset="0.42" stop-color="${p.bg1}" stop-opacity="0.75"/><stop offset="0.58" stop-color="${p.bg1}" stop-opacity="0"/></linearGradient>
<filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="7" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
</defs>
<rect width="100%" height="100%" fill="url(#bg)"/>
<g stroke="${p.a}" stroke-opacity="0.22" stroke-width="1.5" mask="url(#gm)">${grid.join('')}</g>
<circle cx="1200" cy="450" r="440" fill="url(#sun)"/>${sparks.join('')}
<g transform="translate(${mx} ${my}) rotate(${rot}) scale(${scale})">${drawMotif(p, rand)}</g>
<rect width="100%" height="100%" fill="url(#left)"/>
<g font-family="${FONT_STACK}">
<rect x="90" y="${startY - fontSize - 70}" width="6" height="34" fill="${p.a}"/>
<text x="112" y="${startY - fontSize - 42}" font-size="26" font-weight="700" fill="${p.a}" letter-spacing="3">${escapeXml(String(categoryName || '').toUpperCase())}</text>
${textLines}
<text x="90" y="${COVER_HEIGHT - 60}" font-size="28" font-weight="700" fill="#ffffff">${escapeXml(siteName || '')}<tspan fill="${p.a}">.</tspan></text>
</g>
</svg>`;
}

async function generateTemplateCover(opts, outAbs) {
  const svg = buildCoverSvg(opts);
  await sharp(Buffer.from(svg)).jpeg({ quality: 90, mozjpeg: true }).toFile(outAbs);
}

/**
 * Genera la imagen con la API de imágenes de OpenAI (opcional). Devuelve true si tuvo éxito.
 * El prompt nunca pide texto en la imagen (los generadores lo renderizan mal).
 */
async function generateOpenAiCover(prompt, outAbs) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error('OPENAI_API_KEY no definida');
  const model = process.env.OPENAI_IMAGE_MODEL || 'gpt-image-1';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 180_000);
  try {
    const res = await fetch('https://api.openai.com/v1/images/generations', {
      method: 'POST',
      signal: controller.signal,
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        prompt: `${prompt}\n\nEditorial illustration for a technology news site. No text, no letters, no logos, no watermarks. Wide 16:9 composition.`,
        size: '1536x1024',
        n: 1,
      }),
    });
    if (!res.ok) {
      const detail = (await res.text()).slice(0, 300);
      throw new Error(`OpenAI respondió ${res.status}: ${detail}`);
    }
    const data = await res.json();
    const b64 = data?.data?.[0]?.b64_json;
    if (!b64) throw new Error('Respuesta de OpenAI sin imagen');
    await sharp(Buffer.from(b64, 'base64'))
      .resize(COVER_WIDTH, COVER_HEIGHT, { fit: 'cover', position: 'attention' })
      .jpeg({ quality: 88, mozjpeg: true })
      .toFile(outAbs);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Crea la portada de un artículo y devuelve el objeto `cover` listo para guardar en el post.
 * @param {object} params {slug, title, categorySlug, imagePrompt, alt, tags, motif}
 * @param {object} site configuración del sitio
 */
export async function createCover({ slug, title, categorySlug, imagePrompt, alt, tags = [], motif = '' }, site) {
  const now = new Date();
  const folder = `covers/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const fileName = `${slug}.jpg`;
  const outAbs = safeJoin(PATHS.media, folder, fileName);
  await ensureDir(path.dirname(outAbs));
  const category = site.categories[categorySlug] || {};
  const provider = site.cover?.provider || 'template';
  let credit = '';

  if (provider === 'openai' && imagePrompt) {
    try {
      await generateOpenAiCover(imagePrompt, outAbs);
      credit = 'Imagen generada con IA';
      return { src: `${folder}/${fileName}`, alt: alt || title, caption: '', credit };
    } catch (err) {
      log.warn(`Fallo al generar portada con IA (${err.message}); se usa la plantilla.`);
    }
  }
  const chosen = pickMotif({ title, tags, categorySlug, motif });
  await generateTemplateCover({ title, categorySlug, categoryName: category.name, color: category.color, siteName: site.name, seed: slug, tags, motif: chosen }, outAbs);
  return { src: `${folder}/${fileName}`, alt: alt || title, caption: '', credit, motif: chosen };
}

/**
 * Vuelve a dibujar las portadas automáticas de los posts (las de content/media/covers/),
 * en la misma ruta, con el estilo actual. Las portadas subidas a mano no se tocan.
 * Devuelve la lista de posts actualizados (con cover.motif rellenado).
 */
export async function regenerateCovers(posts, site, { onlySlug } = {}) {
  const updated = [];
  for (const post of posts) {
    if (onlySlug && post.slug !== onlySlug) continue;
    const src = post.cover?.src || '';
    if (!src.startsWith('covers/')) continue;
    try {
      const outAbs = safeJoin(PATHS.media, src);
      await ensureDir(path.dirname(outAbs));
      const category = site.categories[post.category] || {};
      const motif = pickMotif({ title: post.title, tags: post.tags, categorySlug: post.category, motif: post.cover.motif });
      await generateTemplateCover({ title: post.title, categorySlug: post.category, categoryName: category.name, color: category.color, siteName: site.name, seed: post.slug, tags: post.tags, motif }, outAbs);
      updated.push({ ...post, cover: { ...post.cover, motif } });
      log.info(`Portada regenerada: ${post.slug} (${motif})`);
    } catch (err) {
      log.warn(`No se pudo regenerar la portada de ${post.slug}: ${err.message}`);
    }
  }
  return updated;
}

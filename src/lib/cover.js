// src/lib/cover.js
// Generación automática de portadas.
//  - "template" (por defecto, sin coste ni claves): portada vectorial con degradado, motivo
//    geométrico único por artículo, categoría y titular; se rasteriza a JPEG con sharp.
//  - "openai": imagen ilustrativa generada por IA (requiere OPENAI_API_KEY). Si falla, usa "template".

import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { PATHS, ensureDir, safeJoin } from './fsutil.js';
import { escapeXml } from './html.js';
import { createLogger } from './log.js';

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

function shade(hex, amount) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  const n = m ? parseInt(m[1], 16) : 0x4338ca;
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  const r = clamp(((n >> 16) & 255) * (1 + amount));
  const g = clamp(((n >> 8) & 255) * (1 + amount));
  const b = clamp((n & 255) * (1 + amount));
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

/** Devuelve el SVG de la portada como texto. */
export function buildCoverSvg({ title, categoryName, color, siteName, seed }) {
  const rand = seededRandom(seed || title);
  const base = /^#[0-9a-f]{6}$/i.test(color || '') ? color : '#4338ca';
  const dark = shade(base, -0.55);
  const light = shade(base, 0.35);
  const fontSize = title.length > 90 ? 64 : title.length > 60 ? 76 : 88;
  const maxChars = Math.floor(1350 / (fontSize * 0.55));
  const lines = wrapTitle(title, maxChars, 4);
  const lineHeight = Math.round(fontSize * 1.15);
  const textBlockHeight = lines.length * lineHeight;
  const startY = Math.round(COVER_HEIGHT - 120 - textBlockHeight + fontSize);

  const shapes = [];
  for (let i = 0; i < 7; i += 1) {
    const cx = Math.round(rand() * COVER_WIDTH);
    const cy = Math.round(rand() * COVER_HEIGHT * 0.7);
    const r = Math.round(80 + rand() * 320);
    const opacity = (0.06 + rand() * 0.14).toFixed(2);
    shapes.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${light}" fill-opacity="${opacity}"/>`);
  }
  const gridLines = [];
  for (let x = 0; x <= COVER_WIDTH; x += 80) gridLines.push(`<line x1="${x}" y1="0" x2="${x}" y2="${COVER_HEIGHT}"/>`);
  for (let y = 0; y <= COVER_HEIGHT; y += 80) gridLines.push(`<line x1="0" y1="${y}" x2="${COVER_WIDTH}" y2="${y}"/>`);
  const nodes = [];
  let px = Math.round(rand() * 400 + 900);
  let py = Math.round(rand() * 200 + 80);
  for (let i = 0; i < 9; i += 1) {
    const nx = Math.round(Math.min(COVER_WIDTH - 40, Math.max(700, px + (rand() - 0.4) * 260)));
    const ny = Math.round(Math.min(COVER_HEIGHT * 0.55, Math.max(40, py + (rand() - 0.5) * 200)));
    nodes.push(`<line x1="${px}" y1="${py}" x2="${nx}" y2="${ny}" stroke="#ffffff" stroke-opacity="0.35" stroke-width="3"/>`);
    nodes.push(`<circle cx="${nx}" cy="${ny}" r="${Math.round(6 + rand() * 10)}" fill="#ffffff" fill-opacity="0.8"/>`);
    px = nx;
    py = ny;
  }

  const textLines = lines
    .map((line, i) => `<text x="100" y="${startY + i * lineHeight}" font-size="${fontSize}" font-weight="800" fill="#ffffff">${escapeXml(line)}</text>`)
    .join('');
  const pillText = escapeXml(String(categoryName || '').toUpperCase());
  const pillWidth = Math.round(pillText.length * 17 + 56);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${COVER_WIDTH}" height="${COVER_HEIGHT}" viewBox="0 0 ${COVER_WIDTH} ${COVER_HEIGHT}">
<defs>
<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${base}"/><stop offset="1" stop-color="${dark}"/></linearGradient>
<linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0.35" stop-color="#000000" stop-opacity="0"/><stop offset="1" stop-color="#000000" stop-opacity="0.55"/></linearGradient>
</defs>
<rect width="100%" height="100%" fill="url(#bg)"/>
<g stroke="#ffffff" stroke-opacity="0.06" stroke-width="1">${gridLines.join('')}</g>
${shapes.join('')}
${nodes.join('')}
<rect width="100%" height="100%" fill="url(#fade)"/>
<g font-family="${FONT_STACK}">
<rect x="100" y="${startY - fontSize - 84}" width="${pillWidth}" height="52" rx="26" fill="#ffffff" fill-opacity="0.18"/>
<text x="128" y="${startY - fontSize - 49}" font-size="26" font-weight="700" fill="#ffffff" letter-spacing="2">${pillText}</text>
${textLines}
<text x="100" y="${COVER_HEIGHT - 50}" font-size="30" font-weight="600" fill="#ffffff" fill-opacity="0.85">${escapeXml(siteName || '')}</text>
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
 * @param {object} params {slug, title, categorySlug, imagePrompt, alt}
 * @param {object} site configuración del sitio
 */
export async function createCover({ slug, title, categorySlug, imagePrompt, alt }, site) {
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
  await generateTemplateCover({ title, categoryName: category.name, color: category.color, siteName: site.name, seed: slug }, outAbs);
  return { src: `${folder}/${fileName}`, alt: alt || title, caption: '', credit };
}

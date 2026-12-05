// src/lib/seo-score.js
// Nota SEO de 0 a 100 para cada artículo, basada en las recomendaciones actuales de Google
// (contenido útil y bien estructurado, títulos y descripciones claros, enlaces, imágenes
// accesibles, datos estructurados) y en las comprobaciones habituales de on-page SEO.
// Es una guía editorial: no hay una nota oficial de Google, pero cada punto corresponde a una
// buena práctica documentada.

import { slugify } from './slug.js';

/** Quita tildes y pasa a minúsculas para comparar textos. */
function norm(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/** Texto plano aproximado de un Markdown (sin enlaces, marcas ni código). */
function plainText(md) {
  return String(md || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[\[infografia\]\]/g, ' ')
    .replace(/^\s*[-+]\s+/gm, ' ')
    .replace(/[#>*_`|]+/g, ' ');
}

function words(text) {
  return String(text || '').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
}

/** Palabra clave principal: la indicada en seo.focusKeyword o, si no hay, la primera etiqueta. */
export function focusKeywordOf(post) {
  return String(post?.seo?.focusKeyword || (post?.tags || [])[0] || '').trim();
}

function containsKeyword(text, keyword) {
  const k = norm(keyword).trim();
  if (!k) return false;
  return norm(text).includes(k);
}

/**
 * Calcula la nota SEO de un artículo.
 * @param {object} post artículo (campos de content/posts/*.json)
 * @param {{siteUrl?: string}} [options]
 * @returns {{score: number, checks: Array<{id: string, label: string, points: number, max: number, ok: boolean, tip: string}>}}
 */
export function scoreArticle(post, options = {}) {
  const checks = [];
  const add = (id, label, max, points, tip) => {
    const p = Math.max(0, Math.min(max, Math.round(points)));
    checks.push({ id, label, max, points: p, ok: p === max, tip: p === max ? '' : tip });
  };
  if (!post || typeof post !== 'object') return { score: 0, checks };

  const body = String(post.body || '');
  const seoTitle = String(post.seo?.title || post.title || '');
  const seoDesc = String(post.seo?.description || post.excerpt || '');
  const keyword = focusKeywordOf(post);
  const text = plainText(body);
  const wordList = words(text);
  const wordCount = wordList.length;

  // 1. Título SEO (Google muestra unos 50-60 caracteres).
  const tl = seoTitle.length;
  add('seo-title', 'Título SEO de 30 a 60 caracteres', 8, tl >= 30 && tl <= 60 ? 8 : tl >= 20 && tl <= 70 ? 4 : 0, `Ajusta el título SEO a 30-60 caracteres (ahora tiene ${tl}).`);

  // 2. Meta descripción (se recorta en torno a 155-160 caracteres).
  const dl = seoDesc.length;
  add('meta-description', 'Meta descripción de 120 a 160 caracteres', 8, dl >= 120 && dl <= 160 ? 8 : dl >= 70 && dl <= 170 ? 4 : 0, `Ajusta la meta descripción a 120-160 caracteres (ahora tiene ${dl}).`);

  // 3. Palabra clave principal en los lugares clave.
  const firstParagraph = body.split(/\n\s*\n/).map((p) => p.trim()).find((p) => p && !p.startsWith('#')) || '';
  const headings = body.split('\n').filter((l) => /^#{2,3}\s/.test(l)).join(' ');
  const kwSlug = slugify(keyword);
  if (!keyword) {
    add('keyword', 'Palabra clave principal definida', 18, 0, 'Añade al menos una etiqueta: la primera se usa como palabra clave principal.');
  } else {
    add('keyword-title', `Palabra clave «${keyword}» en el título SEO`, 6, containsKeyword(seoTitle, keyword) ? 6 : 0, `Incluye «${keyword}» en el título SEO, mejor al principio.`);
    add('keyword-intro', `Palabra clave «${keyword}» en el primer párrafo`, 5, containsKeyword(plainText(firstParagraph), keyword) ? 5 : 0, `Menciona «${keyword}» en el primer párrafo.`);
    add('keyword-heading', `Palabra clave «${keyword}» en algún subtítulo`, 4, containsKeyword(headings, keyword) ? 4 : 0, `Usa «${keyword}» en al menos un subtítulo (##).`);
    add('keyword-slug', `Palabra clave «${keyword}» en la URL`, 3, kwSlug && String(post.slug || '').includes(kwSlug) ? 3 : 0, `Incluye «${kwSlug}» en el slug.`);
  }

  // 4. Extensión: Google no fija un mínimo, pero el contenido completo responde mejor a la búsqueda.
  add('length', 'Contenido completo (600 palabras o más)', 10, wordCount >= 600 ? 10 : wordCount >= 300 ? 6 : wordCount >= 150 ? 2 : 0, `Amplía el artículo con información útil y verificada (ahora tiene ${wordCount} palabras).`);

  // 5. Estructura con subtítulos.
  const h2 = (body.match(/^##\s/gm) || []).length;
  add('headings', 'Estructura con 3 o más subtítulos (##)', 8, h2 >= 3 ? 8 : h2 === 2 ? 5 : h2 === 1 ? 2 : 0, `Divide el texto en al menos 3 secciones con ## (ahora hay ${h2}).`);

  // 6. Legibilidad: frases y párrafos cortos.
  const sentences = text.split(/[.!?¿¡]+\s/).map((s) => words(s).length).filter((n) => n > 0);
  const avgSentence = sentences.length ? wordCount / sentences.length : 0;
  add('sentences', 'Frases cortas (media de 25 palabras o menos)', 8, avgSentence > 0 && avgSentence <= 20 ? 8 : avgSentence <= 25 ? 6 : avgSentence <= 30 ? 3 : 0, `Acorta las frases: la media es de ${avgSentence.toFixed(0)} palabras.`);
  const longParagraphs = body.split(/\n\s*\n/).filter((p) => words(plainText(p)).length > 150).length;
  add('paragraphs', 'Párrafos de 150 palabras o menos', 4, longParagraphs === 0 ? 4 : longParagraphs === 1 ? 2 : 0, `Divide los párrafos largos (${longParagraphs} superan las 150 palabras).`);

  // 7. Fuentes: enlaces externos en el texto y lista de fuentes (fiabilidad, E-E-A-T).
  const links = [...body.matchAll(/\]\(([^)\s]+)/g)].map((m) => m[1]);
  const siteUrl = String(options.siteUrl || '');
  const isInternal = (u) => u.startsWith('/') || (siteUrl && u.startsWith(siteUrl));
  const external = links.filter((u) => /^https?:\/\//.test(u) && !isInternal(u));
  add('external-links', 'Enlaces a las fuentes dentro del texto', 6, external.length >= 1 ? 6 : 0, 'Enlaza en el texto al menos una fuente primaria.');
  add('sources', 'Lista de fuentes citadas', 4, (post.sources || []).length >= 1 ? 4 : 0, 'Añade las fuentes consultadas.');

  // 8. Enlaces internos a otros artículos.
  const internal = links.filter((u) => isInternal(u) && !u.startsWith('/media/'));
  add('internal-links', 'Enlaces a otros artículos del blog', 8, internal.length >= 2 ? 8 : internal.length === 1 ? 5 : 0, 'Enlaza al menos dos artículos relacionados del blog.');

  // 9. Imagen de portada accesible.
  add('cover-alt', 'Portada con texto alternativo', 6, post.cover?.alt && String(post.cover.alt).trim().length >= 5 ? 6 : 0, 'Añade un texto alternativo descriptivo a la portada.');

  // 10. Preguntas frecuentes (resuelven dudas y aportan datos estructurados).
  const faqCount = (post.faq || []).length;
  add('faq', 'Preguntas frecuentes (2 o más)', 4, faqCount >= 2 ? 4 : faqCount === 1 ? 2 : 0, 'Añade al menos dos preguntas frecuentes.');

  // 11. URL corta y descriptiva.
  const slug = String(post.slug || '');
  const slugWords = slug.split('-').filter(Boolean).length;
  add('slug', 'URL corta (7 palabras o menos)', 4, slug && slug.length <= 60 && slugWords <= 7 ? 4 : slug.length <= 80 ? 2 : 0, 'Acorta el slug a 7 palabras como máximo.');

  // 12. Entradilla que resume la noticia.
  const el = String(post.excerpt || '').length;
  add('excerpt', 'Entradilla de 80 a 300 caracteres', 4, el >= 80 && el <= 300 ? 4 : el >= 40 ? 2 : 0, `Ajusta la entradilla a 80-300 caracteres (ahora tiene ${el}).`);

  const score = checks.reduce((acc, c) => acc + c.points, 0);
  return { score: Math.max(0, Math.min(100, score)), checks };
}

/** Etiqueta de color para una nota. */
export function scoreGrade(score) {
  if (score >= 85) return 'good';
  if (score >= 65) return 'ok';
  return 'bad';
}

const RELATED_MARK = '**Te puede interesar:**';

/**
 * Añade (o actualiza) al final del cuerpo una línea de enlaces internos a artículos relacionados.
 * Elige por etiquetas compartidas y categoría. Es idempotente.
 */
export function withRelatedLinks(post, allPosts, max = 3) {
  const body = String(post.body || '');
  const base = body.split('\n').filter((l) => !l.startsWith(RELATED_MARK)).join('\n').replace(/\s+$/, '');
  const tags = new Set((post.tags || []).map(norm));
  const candidates = (allPosts || [])
    .filter((p) => p && p.slug && p.slug !== post.slug && p.status === 'published')
    .map((p) => {
      const shared = (p.tags || []).filter((t) => tags.has(norm(t))).length;
      const sameCat = p.category === post.category ? 1 : 0;
      return { p, rank: shared * 3 + sameCat, date: new Date(p.publishedAt || p.createdAt || 0).getTime() };
    })
    .sort((a, b) => b.rank - a.rank || b.date - a.date)
    .slice(0, max);
  if (!candidates.length) return base;
  const links = candidates.map(({ p }) => `[${p.title.replace(/[[\]]/g, '')}](/${p.slug}/)`).join(' · ');
  return `${base}\n\n${RELATED_MARK} ${links}\n`;
}

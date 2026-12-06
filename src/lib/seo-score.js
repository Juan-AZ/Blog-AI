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

/**
 * Muletillas y fórmulas típicas de textos generados de forma automática o con relleno.
 * Google premia el contenido útil escrito para personas («people-first»), no el relleno:
 * estas expresiones no aportan información y hacen que el texto suene impersonal.
 */
export const FILLER_PHRASES = [
  'en el mundo actual', 'en la era digital', 'en la actualidad,', 'hoy en dia,', 'cabe destacar', 'cabe senalar', 'cabe mencionar',
  'es importante destacar', 'es importante senalar', 'es importante mencionar', 'es importante tener en cuenta', 'es fundamental',
  'es crucial', 'juega un papel', 'desempena un papel', 'papel fundamental', 'papel crucial', 'en conclusion', 'en resumen,',
  'en definitiva', 'sin lugar a dudas', 'sin duda alguna', 'sin precedentes', 'punto de inflexion', 'un antes y un despues',
  'revolucionar', 'revolucionario', 'revolucionaria', 'transformador', 'fascinante', 'apasionante', 'emocionante',
  'en este sentido', 'dicho esto', 'vale la pena mencionar', 'vale la pena destacar', 'a medida que avanzamos',
  'un mundo cada vez mas', 'el futuro es prometedor', 'el futuro parece', 'solo el tiempo dira', 'queda por ver',
  'adentrarnos', 'sumergete', 'descubre como', 'desbloquear', 'abre la puerta a', 'abre un abanico', 'un sinfin de',
  'en un giro', 'navegar por', 'panorama actual', 'en el panorama', 'no es solo', 'mas que nunca', 'de vital importancia',
  // Inglés (la web se publica en inglés desde 2026-12-06): las muletillas típicas del texto automático.
  "in today's world", 'in the digital age', "in today's fast-paced", 'it is important to note', "it's important to note", 'it is worth noting',
  "it's worth noting", 'it is crucial', 'plays a crucial role', 'plays a pivotal role', 'plays a vital role', 'in conclusion',
  'in summary,', 'ultimately,', 'without a doubt', 'game-changer', 'game changer', 'groundbreaking',
  'revolutionize', 'revolutionise', 'revolutionary', 'transformative', 'delve into', 'delves into', 'dive into', 'deep dive',
  'unlock the', 'unleash', 'paves the way', 'pave the way', 'a testament to', 'ever-evolving', 'ever-changing', 'landscape of',
  'the landscape', 'navigate the', 'navigating the', 'in the realm of', 'only time will tell', 'remains to be seen', 'tapestry',
  'moreover,', 'furthermore,', 'that being said', 'needless to say', 'more than ever', 'seamless', 'seamlessly',
];

/** Muletillas encontradas en un texto (sin tildes, en minúsculas). */
export function fillerPhrasesIn(text) {
  const t = norm(text);
  const found = [];
  for (const phrase of FILLER_PHRASES) {
    let from = 0;
    for (;;) {
      const i = t.indexOf(phrase, from);
      if (i === -1) break;
      found.push(phrase);
      from = i + phrase.length;
    }
  }
  return found;
}

function countOccurrences(text, needle) {
  const t = norm(text);
  const k = norm(needle).trim();
  if (!k) return 0;
  let n = 0;
  for (let i = t.indexOf(k); i !== -1; i = t.indexOf(k, i + k.length)) n += 1;
  return n;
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
  // Google no fija un mínimo de palabras. Una noticia completa suele rondar 450-900; a partir de ahí no suma
  // más (alargar por alargar es relleno) y se penaliza pasadas las 1.500.
  add(
    'length',
    'Contenido completo sin relleno (450 a 1.500 palabras)',
    8,
    wordCount >= 450 && wordCount <= 1500 ? 8 : wordCount > 1500 && wordCount <= 2000 ? 5 : wordCount > 2000 ? 2 : wordCount >= 300 ? 5 : wordCount >= 150 ? 2 : 0,
    wordCount > 1500 ? `Recorta: ${wordCount} palabras es demasiado para una noticia; quita lo que no aporte.` : `Amplía el artículo con información útil y verificada (ahora tiene ${wordCount} palabras).`,
  );

  // 5. Estructura con subtítulos.
  const h2 = (body.match(/^##\s/gm) || []).length;
  add('headings', 'Estructura con 3 o más subtítulos (##)', 6, h2 >= 3 ? 6 : h2 === 2 ? 4 : h2 === 1 ? 2 : 0, `Divide el texto en al menos 3 secciones con ## (ahora hay ${h2}).`);

  // 6. Legibilidad: frases y párrafos cortos.
  const sentences = text.split(/[.!?¿¡]+\s/).map((s) => words(s).length).filter((n) => n > 0);
  const avgSentence = sentences.length ? wordCount / sentences.length : 0;
  add('sentences', 'Frases claras (media de 25 palabras o menos)', 6, avgSentence > 0 && avgSentence <= 25 ? 6 : avgSentence <= 30 ? 3 : 0, `Acorta las frases: la media es de ${avgSentence.toFixed(0)} palabras.`);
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
  add('internal-links', 'Enlaces a otros artículos del blog', 6, internal.length >= 2 ? 6 : internal.length === 1 ? 4 : 0, 'Enlaza al menos dos artículos relacionados del blog.');

  // 9. Imagen de portada accesible.
  add('cover-alt', 'Portada con texto alternativo', 6, post.cover?.alt && String(post.cover.alt).trim().length >= 5 ? 6 : 0, 'Añade un texto alternativo descriptivo a la portada.');

  // 10. Preguntas frecuentes (resuelven dudas y aportan datos estructurados).
  const faqCount = (post.faq || []).length;
  add('faq', 'Preguntas frecuentes (2 o más)', 4, faqCount >= 2 ? 4 : faqCount === 1 ? 2 : 0, 'Añade al menos dos preguntas frecuentes.');

  // 11. URL corta y descriptiva.
  const slug = String(post.slug || '');
  const slugWords = slug.split('-').filter(Boolean).length;
  add('slug', 'URL corta (7 palabras o menos)', 3, slug && slug.length <= 60 && slugWords <= 7 ? 3 : slug.length <= 80 ? 1 : 0, 'Acorta el slug a 7 palabras como máximo.');

  // 12. Entradilla que resume la noticia.
  const el = String(post.excerpt || '').length;
  add('excerpt', 'Entradilla de 80 a 300 caracteres', 3, el >= 80 && el <= 300 ? 3 : el >= 40 ? 1 : 0, `Ajusta la entradilla a 80-300 caracteres (ahora tiene ${el}).`);

  // 13. Estilo natural, escrito por y para personas (contenido «people-first» y E-E-A-T de Google).
  const bodyNoRelated = body.split('\n').filter((l) => !isRelatedLine(l)).join('\n');
  const fillers = fillerPhrasesIn(plainText(bodyNoRelated));
  const emDashes = (bodyNoRelated.match(/—/g) || []).length;
  // Negrita a cada línea es otro rasgo de texto de plantilla: en prensa se reserva para lo esencial.
  const bolds = (bodyNoRelated.match(/\*\*[^*\n]+\*\*/g) || []).length;
  const styleFaults = fillers.length + Math.max(0, emDashes - 2) + (bolds > 12 ? 2 : bolds > 8 ? 1 : 0);
  add(
    'natural-style',
    'Estilo natural, sin muletillas ni frases de relleno',
    6,
    6 - styleFaults * 2,
    `Reescribe con voz propia y concreta: sobran ${fillers.length ? `«${[...new Set(fillers)].slice(0, 4).join('», «')}»` : 'expresiones de relleno'}${emDashes > 2 ? ` y ${emDashes} rayas (—)` : ''}${bolds > 8 ? ` y hay ${bolds} negritas (deja solo lo esencial)` : ''}.`,
  );
  // Ritmo: un texto humano mezcla frases cortas y largas; todas iguales suena a plantilla.
  const mean = sentences.length ? sentences.reduce((a, b) => a + b, 0) / sentences.length : 0;
  const sd = sentences.length > 3 ? Math.sqrt(sentences.reduce((a, n) => a + (n - mean) ** 2, 0) / sentences.length) : 0;
  add('sentence-variety', 'Ritmo variado (frases cortas y largas)', 2, sd >= 5 ? 2 : sd >= 3.5 ? 1 : 0, 'Varía la longitud de las frases: alterna frases breves con otras más desarrolladas.');
  // Sin repetir la palabra clave a la fuerza (keyword stuffing).
  if (keyword) {
    const kwCount = countOccurrences(text, keyword);
    const density = wordCount ? (kwCount * words(keyword).length * 100) / wordCount : 0;
    const kwHeadings = body.split('\n').filter((l) => /^#{2,3}\s/.test(l) && containsKeyword(l, keyword)).length;
    add('keyword-natural', `Palabra clave «${keyword}» sin forzar`, 2, density <= 2.5 && kwHeadings <= 2 ? 2 : 0, `Usa «${keyword}» con naturalidad: aparece ${kwCount} veces${kwHeadings > 2 ? ` y en ${kwHeadings} subtítulos` : ''}. Emplea sinónimos.`);
  } else {
    add('keyword-natural', 'Palabra clave sin forzar', 2, 0, 'Define una palabra clave principal.');
  }

  const score = checks.reduce((acc, c) => acc + c.points, 0);
  return { score: Math.max(0, Math.min(100, score)), checks };
}

/** Etiqueta de color para una nota. */
export function scoreGrade(score) {
  if (score >= 85) return 'good';
  if (score >= 65) return 'ok';
  return 'bad';
}

const RELATED_MARK = '**You may also like:**';
// Marca de la etapa en español: se reconoce para poder sustituirla.
const OLD_RELATED_MARKS = ['**Te puede interesar:**'];
const isRelatedLine = (l) => l.startsWith(RELATED_MARK) || OLD_RELATED_MARKS.some((m) => l.startsWith(m));

/**
 * Añade (o actualiza) al final del cuerpo una línea de enlaces internos a artículos relacionados.
 * Elige por etiquetas compartidas y categoría. Es idempotente.
 */
export function withRelatedLinks(post, allPosts, max = 3) {
  const body = String(post.body || '');
  const base = body.split('\n').filter((l) => !isRelatedLine(l)).join('\n').replace(/\s+$/, '');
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

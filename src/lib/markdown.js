// src/lib/markdown.js
// Markdown -> HTML seguro. Todo el HTML resultante pasa por sanitize-html con una lista blanca
// estricta, así que ni el contenido generado por IA ni el escrito a mano puede inyectar scripts.

import { Marked } from 'marked';
import sanitizeHtml from 'sanitize-html';
import { slugify } from './slug.js';
import { escapeHtml, stripTags } from './html.js';

const ALLOWED_TAGS = [
  'h2', 'h3', 'h4', 'p', 'br', 'hr', 'strong', 'em', 'b', 'i', 'u', 's', 'del', 'mark', 'sub', 'sup', 'small',
  'blockquote', 'q', 'cite', 'code', 'pre', 'kbd',
  'ul', 'ol', 'li', 'dl', 'dt', 'dd',
  'a', 'img', 'figure', 'figcaption', 'picture', 'source',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption',
  'abbr', 'time', 'span', 'div', 'aside', 'details', 'summary',
];

/** Normaliza encabezados: el H1 es el título del artículo, así que # pasa a h2. */
function headingLevel(depth) {
  return Math.min(Math.max(depth, 2), 4);
}

/**
 * Convierte Markdown en HTML saneado.
 * @param {string} markdown
 * @param {object} [options]
 * @param {(src: string) => ({src: string, srcset?: string, sizes?: string, width?: number, height?: number}|null)} [options.resolveImage]
 * @param {string} [options.siteHost] host propio, para distinguir enlaces externos
 * @returns {{html: string, toc: Array<{id: string, text: string, level: number}>, text: string}}
 */
export function renderMarkdown(markdown, options = {}) {
  const toc = [];
  const usedIds = new Set();
  const marked = new Marked({ gfm: true, breaks: false, async: false });

  marked.use({
    renderer: {
      heading({ tokens, depth }) {
        const inner = this.parser.parseInline(tokens);
        const text = stripTags(inner);
        const level = headingLevel(depth);
        let id = slugify(text, 60) || 'seccion';
        let n = 2;
        while (usedIds.has(id)) {
          id = `${slugify(text, 55) || 'seccion'}-${n}`;
          n += 1;
        }
        usedIds.add(id);
        if (level <= 3) toc.push({ id, text, level });
        return `<h${level} id="${escapeHtml(id)}">${inner}</h${level}>\n`;
      },
    },
  });

  let rendered;
  try {
    rendered = marked.parse(String(markdown ?? ''));
  } catch (err) {
    throw new Error(`No se pudo procesar el Markdown: ${err.message}`);
  }

  const siteHost = options.siteHost || '';
  const resolveImage = typeof options.resolveImage === 'function' ? options.resolveImage : () => null;

  const clean = sanitizeHtml(rendered, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: {
      a: ['href', 'title', 'rel', 'target'],
      img: ['src', 'alt', 'title', 'width', 'height', 'srcset', 'sizes', 'loading', 'decoding'],
      source: ['srcset', 'type', 'sizes'],
      h2: ['id'], h3: ['id'], h4: ['id'],
      th: ['scope', 'colspan', 'rowspan', 'align'],
      td: ['colspan', 'rowspan', 'align'],
      time: ['datetime'],
      abbr: ['title'],
      ol: ['start', 'reversed'],
      code: ['class'],
      span: ['class'],
      div: ['class'],
      aside: ['class'],
      figure: ['class'],
    },
    allowedClasses: {
      code: [/^language-[a-z0-9+-]+$/],
      span: ['nota', 'destacado'],
      div: ['nota', 'destacado', 'tabla'],
      aside: ['nota', 'destacado'],
      figure: ['infografia', 'imagen'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowedSchemesByTag: { img: ['http', 'https'] },
    allowProtocolRelative: false,
    disallowedTagsMode: 'discard',
    enforceHtmlBoundary: false,
    transformTags: {
      a(tagName, attribs) {
        const href = attribs.href || '';
        let external = false;
        try {
          const u = new URL(href, `https://${siteHost || 'local.invalid'}`);
          external = /^https?:$/.test(u.protocol) && siteHost && u.host !== siteHost;
          if (!siteHost && /^https?:\/\//i.test(href)) external = true;
        } catch {
          external = false;
        }
        const out = { href, ...(attribs.title ? { title: attribs.title } : {}) };
        if (external) out.rel = 'noopener noreferrer';
        return { tagName: 'a', attribs: out };
      },
      img(tagName, attribs) {
        const src = attribs.src || '';
        const info = resolveImage(src);
        const out = {
          src: info?.src || src,
          alt: attribs.alt || '',
          loading: 'lazy',
          decoding: 'async',
        };
        if (attribs.title) out.title = attribs.title;
        if (info?.srcset) out.srcset = info.srcset;
        if (info?.sizes) out.sizes = info.sizes;
        if (info?.width) out.width = String(info.width);
        if (info?.height) out.height = String(info.height);
        return { tagName: 'img', attribs: out };
      },
    },
  });

  return { html: clean, toc, text: stripTags(clean) };
}

/** Extrae las URLs de imágenes referenciadas en el Markdown (sintaxis ![](...) e <img src>). */
export function extractImageSources(markdown) {
  const out = new Set();
  const md = String(markdown ?? '');
  for (const m of md.matchAll(/!\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)) out.add(m[1]);
  for (const m of md.matchAll(/<img[^>]+src=["']([^"']+)["']/gi)) out.add(m[1]);
  return [...out];
}

/** Recuento de palabras y minutos de lectura (200 ppm). */
export function readingStats(text) {
  const words = String(text ?? '').split(/\s+/).filter(Boolean).length;
  return { words, minutes: Math.max(1, Math.round(words / 200)) };
}

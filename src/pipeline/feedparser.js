// src/pipeline/feedparser.js
// Parser de RSS 2.0, Atom y feeds de YouTube. Por respeto a la propiedad intelectual
// (ver docs/investigacion-fuentes-y-youtube.md) SOLO se extraen título, extracto, fecha,
// enlace y autor. El campo content:encoded (artículo completo) se ignora a propósito.

import { XMLParser } from 'fast-xml-parser';
import { stripTags, truncate } from '../lib/html.js';

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  processEntities: true,
  htmlEntities: true,
  trimValues: true,
  parseTagValue: false,
  isArray: (name) => ['item', 'entry', 'link', 'category'].includes(name),
});

const MAX_SUMMARY = 600;

function textOf(node) {
  if (node === undefined || node === null) return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return textOf(node[0]);
  if (typeof node === 'object') return String(node['#text'] ?? node.__cdata ?? '');
  return '';
}

function cleanText(value, max) {
  return truncate(stripTags(textOf(value)), max);
}

function parseDate(value) {
  const d = new Date(textOf(value));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function safeUrl(value) {
  try {
    const u = new URL(String(value || '').trim());
    if (!['http:', 'https:'].includes(u.protocol)) return '';
    // Elimina parámetros de seguimiento habituales.
    for (const key of [...u.searchParams.keys()]) {
      if (/^(utm_|fbclid$|gclid$|mc_|ref$|ncid$)/i.test(key)) u.searchParams.delete(key);
    }
    u.hash = '';
    return u.toString();
  } catch {
    return '';
  }
}

function atomLink(links) {
  const list = Array.isArray(links) ? links : links ? [links] : [];
  const alt = list.find((l) => !l['@_rel'] || l['@_rel'] === 'alternate') || list[0];
  return alt ? alt['@_href'] || textOf(alt) : '';
}

/**
 * Convierte el XML de un feed en una lista de entradas normalizadas.
 * @returns {Array<{title: string, url: string, summary: string, publishedAt: string|null, author: string, guid: string, publisher: string, publisherUrl: string, videoId: string}>}
 */
export function parseFeed(xml) {
  let doc;
  try {
    doc = parser.parse(String(xml || ''));
  } catch (err) {
    throw new Error(`XML no válido: ${err.message}`);
  }
  const items = [];

  if (doc?.rss?.channel || doc?.['rdf:RDF']) {
    const channel = doc.rss?.channel || doc['rdf:RDF'];
    const list = channel.item || doc['rdf:RDF']?.item || [];
    for (const it of list) {
      const source = it.source;
      items.push({
        title: cleanText(it.title, 300),
        url: safeUrl(textOf(it.link) || (it.guid && it.guid['@_isPermaLink'] !== 'false' ? textOf(it.guid) : '')),
        // Nunca se usa content:encoded.
        summary: cleanText(it.description, MAX_SUMMARY),
        publishedAt: parseDate(it.pubDate || it['dc:date']),
        author: cleanText(it['dc:creator'] || it.author, 120),
        guid: textOf(it.guid) || textOf(it.link),
        publisher: source ? cleanText(source, 120) : '',
        publisherUrl: source && typeof source === 'object' ? safeUrl(source['@_url']) : '',
        videoId: '',
      });
    }
  } else if (doc?.feed) {
    for (const entry of doc.feed.entry || []) {
      const media = entry['media:group'] || {};
      items.push({
        title: cleanText(entry.title, 300),
        url: safeUrl(atomLink(entry.link)),
        summary: cleanText(media['media:description'] || entry.summary || '', MAX_SUMMARY),
        publishedAt: parseDate(entry.published || entry.updated),
        author: cleanText(entry.author?.name || '', 120),
        guid: textOf(entry.id) || atomLink(entry.link),
        publisher: '',
        publisherUrl: '',
        videoId: textOf(entry['yt:videoId']),
      });
    }
  } else {
    throw new Error('Formato de feed no reconocido (ni RSS ni Atom)');
  }

  return items.filter((i) => i.title && i.url);
}

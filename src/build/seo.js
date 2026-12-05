// src/build/seo.js
// Datos estructurados (schema.org JSON-LD) y utilidades SEO.

import { toIsoWithOffset } from '../lib/time.js';
import { truncate } from '../lib/html.js';

export function absoluteUrl(site, pathname) {
  if (/^https?:\/\//i.test(pathname)) return pathname;
  return `${site.url}${pathname.startsWith('/') ? '' : '/'}${pathname}`;
}

export function organizationLd(site) {
  const sameAs = Object.values(site.social || {}).filter((v) => typeof v === 'string' && /^https:\/\//.test(v));
  return {
    '@type': 'NewsMediaOrganization',
    '@id': `${site.url}/#organization`,
    name: site.publisher?.name || site.name,
    url: `${site.url}/`,
    logo: {
      '@type': 'ImageObject',
      url: absoluteUrl(site, site.publisher?.logo || '/assets/logo.png'),
      width: site.publisher?.logoWidth || 512,
      height: site.publisher?.logoHeight || 512,
    },
    ...(sameAs.length ? { sameAs } : {}),
  };
}

export function websiteLd(site) {
  return {
    '@type': 'WebSite',
    '@id': `${site.url}/#website`,
    url: `${site.url}/`,
    name: site.name,
    description: site.description,
    inLanguage: site.language || 'es',
    publisher: { '@id': `${site.url}/#organization` },
    potentialAction: {
      '@type': 'SearchAction',
      target: { '@type': 'EntryPoint', urlTemplate: `${site.url}/buscar/?q={search_term_string}` },
      'query-input': 'required name=search_term_string',
    },
  };
}

export function breadcrumbLd(site, items) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.name,
      item: absoluteUrl(site, item.url),
    })),
  };
}

/**
 * NewsArticle completo según las directrices de Google (headline <= 110, imágenes en varios ratios).
 */
export function newsArticleLd(site, post, { url, images, wordCount }) {
  const author = site.authors[post.author] || site.authors[site.defaultAuthor];
  const category = site.categories[post.category];
  return {
    '@type': 'NewsArticle',
    '@id': `${url}#article`,
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    headline: truncate(post.title, 110),
    description: post.seo?.description || post.excerpt,
    image: images,
    datePublished: toIsoWithOffset(post.publishedAt, site.timezone),
    dateModified: toIsoWithOffset(post.updatedAt && new Date(post.updatedAt) > new Date(post.publishedAt) ? post.updatedAt : post.publishedAt, site.timezone),
    author: [{ '@type': 'Person', name: author.name, url: absoluteUrl(site, `/autor/${post.author}/`) }],
    publisher: { '@id': `${site.url}/#organization` },
    articleSection: category?.name,
    keywords: post.tags.join(', '),
    inLanguage: site.language || 'es',
    isAccessibleForFree: true,
    ...(wordCount ? { wordCount } : {}),
    ...(post.sources?.length ? { citation: post.sources.map((s) => ({ '@type': 'CreativeWork', name: s.title || s.name, url: s.url })) } : {}),
  };
}

export function faqLd(faq) {
  if (!faq?.length) return null;
  return {
    '@type': 'FAQPage',
    mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
  };
}

export function collectionLd(site, { url, name, description }) {
  return { '@type': 'CollectionPage', '@id': url, url, name, description, inLanguage: site.language || 'es', isPartOf: { '@id': `${site.url}/#website` } };
}

/** Envuelve varios nodos en un único @graph. */
export function graph(...nodes) {
  return { '@context': 'https://schema.org', '@graph': nodes.filter(Boolean) };
}

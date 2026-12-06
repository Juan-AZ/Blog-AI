// src/build/seo.js
// Datos estructurados (schema.org JSON-LD) y utilidades SEO.

import { toIsoWithOffset } from '../lib/time.js';
import { truncate } from '../lib/html.js';
import { t, langOf, authorPath, searchPath, pagePath } from '../lib/i18n.js';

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
    ...(site.contactEmail ? { email: site.contactEmail, contactPoint: { '@type': 'ContactPoint', contactType: 'editorial', email: site.contactEmail, availableLanguage: [langOf(site)] } } : {}),
    // Principios editoriales (E-E-A-T): Google y los lectores pueden ver cómo trabajamos y cómo corregimos.
    publishingPrinciples: absoluteUrl(site, pagePath(site, 'editorial')),
    correctionsPolicy: absoluteUrl(site, `${pagePath(site, 'editorial')}#${langOf(site) === 'en' ? 'corrections' : 'correcciones'}`),
    ethicsPolicy: absoluteUrl(site, pagePath(site, 'editorial')),
    actionableFeedbackPolicy: absoluteUrl(site, pagePath(site, 'contact')),
  };
}

/**
 * Autor de un artículo para schema.org. Un equipo de redacción es una Organization. Una firma
 * editorial (seudónimo, type "pen-name") es una Person con su nombre de firma, y su ficha completa
 * (authorLd) dice que es un seudónimo de la redacción: el lector y Google saben quién escribe.
 */
export function isPersonAuthor(a) {
  return a?.type === 'person' || a?.type === 'pen-name';
}

export function authorRef(site, slug) {
  const a = site.authors[slug] || site.authors[site.defaultAuthor];
  const realSlug = site.authors[slug] ? slug : site.defaultAuthor;
  return {
    '@type': isPersonAuthor(a) ? 'Person' : 'Organization',
    name: a?.name || site.name,
    url: absoluteUrl(site, authorPath(site, realSlug)),
  };
}

/** Nodo completo del autor para su página de archivo. */
export function authorLd(site, slug) {
  const a = site.authors[slug];
  if (!a) return null;
  const sameAs = (a.sameAs || []).filter((v) => typeof v === 'string' && /^https:\/\//.test(v));
  return {
    ...authorRef(site, slug),
    '@id': `${absoluteUrl(site, authorPath(site, slug))}#author`,
    description: a.type === 'pen-name' ? [a.bio, t(site, 'penNameLd', { site: site.name })].filter(Boolean).join(' ') : a.bio || '',
    ...(isPersonAuthor(a) ? { worksFor: { '@id': `${site.url}/#organization` } } : { parentOrganization: { '@id': `${site.url}/#organization` } }),
    ...(isPersonAuthor(a) && a.categories?.length ? { knowsAbout: a.categories.map((c) => site.categories?.[c]?.name).filter(Boolean) } : {}),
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
    inLanguage: langOf(site),
    publisher: { '@id': `${site.url}/#organization` },
    potentialAction: {
      '@type': 'SearchAction',
      target: { '@type': 'EntryPoint', urlTemplate: `${site.url}${searchPath(site)}?q={search_term_string}` },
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
    author: [authorRef(site, post.author)],
    publisher: { '@id': `${site.url}/#organization` },
    articleSection: category?.name,
    keywords: post.tags.join(', '),
    inLanguage: langOf(site),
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
  return { '@type': 'CollectionPage', '@id': url, url, name, description, inLanguage: langOf(site), isPartOf: { '@id': `${site.url}/#website` } };
}

/** Envuelve varios nodos en un único @graph. */
export function graph(...nodes) {
  return { '@context': 'https://schema.org', '@graph': nodes.filter(Boolean) };
}

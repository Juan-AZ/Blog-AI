// src/build/feeds.js
// RSS 2.0, sitemaps (índice, artículos, taxonomías, páginas), Google News sitemap, robots.txt
// y cabeceras de seguridad (_headers para Cloudflare Pages / Netlify).

import { escapeXml, truncate } from '../lib/html.js';
import { toIsoWithOffset } from '../lib/time.js';
import { slugify } from '../lib/slug.js';
import { absoluteUrl } from './seo.js';
import { langOf, categoryPath, tagPath, authorPath, searchPath } from '../lib/i18n.js';

function rfc822(date) {
  return new Date(date).toUTCString();
}

export function buildRss(site, posts, { title, description, selfPath, linkPath = '/' }, contentById = new Map(), coverUrl = () => '') {
  const items = posts.slice(0, 30).map((p) => {
    const url = absoluteUrl(site, `/${p.slug}/`);
    const image = coverUrl(p);
    const content = contentById.get(p.id);
    return `<item>
<title>${escapeXml(p.title)}</title>
<link>${escapeXml(url)}</link>
<guid isPermaLink="false">${escapeXml(p.id)}</guid>
<pubDate>${rfc822(p.publishedAt)}</pubDate>
<dc:creator>${escapeXml(site.authors[p.author]?.name || site.name)}</dc:creator>
<category>${escapeXml(site.categories[p.category]?.name || p.category)}</category>
${p.tags.map((t) => `<category>${escapeXml(t)}</category>`).join('')}
<description>${escapeXml(p.excerpt)}</description>
${content ? `<content:encoded><![CDATA[${content.replace(/\]\]>/g, ']]]]><![CDATA[>')}]]></content:encoded>` : ''}
${image ? `<media:content url="${escapeXml(image)}" medium="image" width="1200" height="630"/>` : ''}
</item>`;
  });
  const lastBuild = posts[0]?.publishedAt ? rfc822(posts[0].publishedAt) : new Date().toUTCString();
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:media="http://search.yahoo.com/mrss/">
<channel>
<title>${escapeXml(title)}</title>
<link>${escapeXml(absoluteUrl(site, linkPath))}</link>
<description>${escapeXml(description)}</description>
<language>${escapeXml(langOf(site))}</language>
<lastBuildDate>${lastBuild}</lastBuildDate>
<atom:link href="${escapeXml(absoluteUrl(site, selfPath))}" rel="self" type="application/rss+xml"/>
${items.join('\n')}
</channel>
</rss>
`;
}

function urlset(entries) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${entries
  .map(
    (e) => `<url><loc>${escapeXml(e.loc)}</loc>${e.lastmod ? `<lastmod>${escapeXml(e.lastmod)}</lastmod>` : ''}${
      e.image ? `<image:image><image:loc>${escapeXml(e.image)}</image:loc></image:image>` : ''
    }</url>`,
  )
  .join('\n')}
</urlset>
`;
}

export function buildSitemaps(site, { posts, pages, tags, coverUrl }) {
  const now = toIsoWithOffset(new Date(), site.timezone);
  const postEntries = posts
    .filter((p) => !p.seo?.noindex)
    .map((p) => ({
      loc: absoluteUrl(site, `/${p.slug}/`),
      lastmod: toIsoWithOffset(p.updatedAt && new Date(p.updatedAt) > new Date(p.publishedAt) ? p.updatedAt : p.publishedAt, site.timezone),
      image: coverUrl(p),
    }));
  const latestBy = (filterFn) => {
    const match = posts.find(filterFn);
    return match ? toIsoWithOffset(match.publishedAt, site.timezone) : now;
  };
  const taxonomyEntries = [
    { loc: absoluteUrl(site, '/'), lastmod: posts[0] ? toIsoWithOffset(posts[0].publishedAt, site.timezone) : now },
    ...Object.keys(site.categories).map((slug) => ({ loc: absoluteUrl(site, categoryPath(site, slug)), lastmod: latestBy((p) => p.category === slug) })),
    ...[...tags.keys()].map((tagSlug) => ({ loc: absoluteUrl(site, tagPath(site, tagSlug)), lastmod: latestBy((p) => p.tags.some((t) => slugify(t) === tagSlug)) })),
    ...Object.keys(site.authors).map((slug) => ({ loc: absoluteUrl(site, authorPath(site, slug)), lastmod: latestBy((p) => p.author === slug) })),
  ];
  const pageEntries = pages.map((pg) => ({ loc: absoluteUrl(site, `/${pg.slug}/`), lastmod: pg.updatedAt ? toIsoWithOffset(pg.updatedAt, site.timezone) : undefined }));

  const files = {
    'sitemap-posts.xml': urlset(postEntries),
    'sitemap-taxonomies.xml': urlset(taxonomyEntries),
    'sitemap-pages.xml': urlset(pageEntries),
  };
  const index = `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${Object.keys(files)
  .map((name) => `<sitemap><loc>${escapeXml(absoluteUrl(site, `/${name}`))}</loc><lastmod>${escapeXml(now)}</lastmod></sitemap>`)
  .join('\n')}
</sitemapindex>
`;
  files['sitemap.xml'] = index;
  return files;
}

/** Sitemap de Google News: solo artículos de las últimas 48 horas (máx. 1000). */
export function buildNewsSitemap(site, posts, now = new Date()) {
  const cutoff = now.getTime() - 48 * 3600 * 1000;
  const recent = posts.filter((p) => new Date(p.publishedAt).getTime() >= cutoff && !p.seo?.noindex).slice(0, 1000);
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
${recent
  .map(
    (p) => `<url><loc>${escapeXml(absoluteUrl(site, `/${p.slug}/`))}</loc><news:news><news:publication><news:name>${escapeXml(site.name)}</news:name><news:language>${escapeXml(langOf(site))}</news:language></news:publication><news:publication_date>${escapeXml(
      toIsoWithOffset(p.publishedAt, site.timezone),
    )}</news:publication_date><news:title>${escapeXml(truncate(p.title, 110))}</news:title></news:news></url>`,
  )
  .join('\n')}
</urlset>
`;
}

export function buildRobots(site) {
  return `# robots.txt de ${site.name}
User-agent: *
Allow: /
Disallow: ${searchPath(site)}?
Disallow: /panel/

Sitemap: ${absoluteUrl(site, '/sitemap.xml')}
Sitemap: ${absoluteUrl(site, '/news-sitemap.xml')}
`;
}

/**
 * Política CSP del sitio público (sin JS inline, sin terceros).
 * Con anuncios activos (ads=true) se usa la política permisiva que Google admite para AdSense: el código
 * de anuncios y el mensaje de consentimiento cargan scripts, marcos e imágenes de dominios que cambian,
 * y una lista cerrada los rompería sin avisar. Se mantienen object-src, base-uri y form-action.
 */
export function buildCsp(styleHash, { forMeta = false, analyticsOrigin = '', ads = false } = {}) {
  if (ads) {
    const directives = [
      "default-src 'self' https:",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https:",
      "style-src 'self' 'unsafe-inline' https:",
      "img-src 'self' data: https:",
      "font-src 'self' https: data:",
      "connect-src 'self' https:",
      'frame-src https:',
      "manifest-src 'self'",
      "base-uri 'none'",
      "form-action 'self'",
      "object-src 'none'",
    ];
    if (!forMeta) directives.push('upgrade-insecure-requests');
    return directives.join('; ');
  }
  // La medición (GoatCounter) solo necesita poder enviar a su dominio: el script es propio (/assets/gt.js).
  const extra = /^https:\/\/[a-z0-9-]+\.goatcounter\.com$/.test(analyticsOrigin) ? ` ${analyticsOrigin}` : '';
  const directives = [
    "default-src 'none'",
    "script-src 'self'",
    `style-src 'self' '${styleHash}'`,
    `img-src 'self' data:${extra}`,
    "font-src 'self'",
    `connect-src 'self'${extra}`,
    "manifest-src 'self'",
    "base-uri 'none'",
    "form-action 'self'",
    "object-src 'none'",
  ];
  // frame-ancestors y upgrade-insecure-requests no son válidos en <meta>; solo en cabecera.
  if (!forMeta) directives.push("frame-ancestors 'none'", 'upgrade-insecure-requests');
  return directives.join('; ');
}

/** Fichero _headers (Cloudflare Pages y Netlify lo entienden igual). */
export function buildHeadersFile(csp, { ads = false } = {}) {
  // Con anuncios no se bloquea la API Topics (la usa Google para anuncios no basados en cookies).
  const privacyApis = ads ? '' : ', interest-cohort=(), browsing-topics=()';
  return `/*
  Content-Security-Policy: ${csp}
  Strict-Transport-Security: max-age=63072000; includeSubDomains; preload
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()${privacyApis}
  Cross-Origin-Opener-Policy: ${ads ? 'same-origin-allow-popups' : 'same-origin'}
  Cross-Origin-Resource-Policy: same-site
  X-Permitted-Cross-Domain-Policies: none

/media/*
  Cache-Control: public, max-age=31536000, immutable

/assets/*
  Cache-Control: public, max-age=604800, stale-while-revalidate=86400

/*.html
  Cache-Control: public, max-age=0, must-revalidate

/feed.xml
  Cache-Control: public, max-age=600

/sitemap*.xml
  Cache-Control: public, max-age=600

/news-sitemap.xml
  Cache-Control: public, max-age=300

/search-index.json
  Cache-Control: public, max-age=600
`;
}

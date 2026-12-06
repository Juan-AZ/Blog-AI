// src/build/templates.js
// Plantillas HTML del sitio público. Todas usan html`` (escape automático).

import { html, raw, jsonForScript, truncate, escapeHtml } from '../lib/html.js';
import { formatDateEs, toIsoWithOffset } from '../lib/time.js';
import { srcsetOf } from '../lib/images.js';
import { slugify } from '../lib/slug.js';
import { authorSections } from '../lib/authors.js';
import { absoluteUrl } from './seo.js';
import { utmUrl } from '../lib/utm.js';
import { ENTRY_TYPES } from '../lib/journal.js';
import { zonedParts } from '../lib/time.js';
import { t, langOf, categoryPath, tagPath, authorPath, searchPath, pagePath, formatDate } from '../lib/i18n.js';

/** Fecha larga en el idioma del sitio. */
function fdate(site, input) {
  return formatDate(site, input, zonedParts);
}

export { utmUrl };

/** <picture> con AVIF + WebP + JPEG. `info` viene de processResponsive. */
export function picture(info, alt, { sizes = '100vw', eager = false, className = '' } = {}) {
  if (!info) return '';
  return html`<picture${className ? raw(` class="${className}"`) : ''}>
<source type="image/avif" srcset="${srcsetOf(info.avif)}" sizes="${sizes}">
<source type="image/webp" srcset="${srcsetOf(info.webp)}" sizes="${sizes}">
<img src="${info.fallback}" alt="${alt}" width="${info.width}" height="${info.height}" ${raw(eager ? 'fetchpriority="high" decoding="async"' : 'loading="lazy" decoding="async"')}>
</picture>`;
}

const ICONS = {
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  'inteligencia-artificial': '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
  tecnologia: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  'coches-electricos': '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  finanzas: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  dot: '<circle cx="12" cy="12" r="6"/>',
};
const SHORT_NAMES = { 'inteligencia-artificial': 'AI', tecnologia: 'Tech', 'coches-electricos': 'EVs', finanzas: 'Finance' };

function icon(name) {
  return raw(`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS[name] || ICONS.dot}</svg>`);
}

/** La sección activa: la propia página o la categoría del artículo que se está leyendo. */
function isCurrent(site, url, currentPath, section) {
  if (url === '/') return currentPath === '/' || /^\/page\/\d+\/$/.test(currentPath || '');
  return currentPath === url || (section && url === categoryPath(site, section)) || (url !== searchPath(site) && currentPath?.startsWith(url));
}

function navItems(ctx) {
  const cats = ctx.site && ctx.site.categories && typeof ctx.site.categories === 'object' ? ctx.site.categories : {};
  const forYou = t(ctx.site, 'forYou');
  return [{ url: '/', name: forYou, label: forYou, short: forYou, icon: 'home' }, ...Object.entries(cats).filter(([, c]) => c && typeof c === 'object' && c.name).map(([slug, c]) => ({ url: categoryPath(ctx.site, slug), name: c.name, label: c.nav || c.name, short: c.short || SHORT_NAMES[slug] || c.name, icon: slug }))];
}

/**
 * Menú de escritorio. Cada enlace lleva dos etiquetas: la de menú (`nav` en site.json o el nombre)
 * y la corta (la de las pestañas de móvil). El CSS enseña la corta en anchos intermedios para que
 * la cabecera quepa siempre en una sola línea; la oculta con display:none, así que los lectores de
 * pantalla solo leen una. `title` conserva el nombre completo de la sección.
 */
function navLinks(ctx, currentPath, section) {
  return html`<ul>${navItems(ctx).map((i) => html`<li><a href="${i.url}" title="${i.name}"${raw(isCurrent(ctx.site, i.url, currentPath, section) ? ' aria-current="page"' : '')}><span class="nl">${i.label}</span><span class="ns">${i.short}</span></a></li>`)}</ul>`;
}

function tabBar(ctx, currentPath, section) {
  const items = [...navItems(ctx), { url: searchPath(ctx.site), name: t(ctx.site, 'search'), short: t(ctx.site, 'search'), icon: 'search' }];
  return html`<nav class="tabs" aria-label="${t(ctx.site, 'sections')}">${items.map((i) => html`<a href="${i.url}"${raw(isCurrent(ctx.site, i.url, currentPath, section) ? ' aria-current="page"' : '')}>${icon(i.icon)}${i.short}</a>`)}</nav>`;
}

function modeSwitch(site) {
  return html`<div class="mode" role="group" aria-label="${t(site, 'colorTheme')}">
<button type="button" data-set-mode="light" aria-pressed="false" aria-label="${t(site, 'themeLight')}" title="${t(site, 'light')}">${icon('sun')}</button>
<button type="button" data-set-mode="dark" aria-pressed="false" aria-label="${t(site, 'themeDark')}" title="${t(site, 'dark')}">${icon('moon')}</button>
<button type="button" data-set-mode="system" aria-pressed="true" aria-label="${t(site, 'themeSystem')}" title="${t(site, 'system')}">${icon('tecnologia')}</button>
</div>`;
}

/** Idiomas configurados en site.languages (sin claves internas como _comment). */
export function siteLanguages(site) {
  const langs = site && site.languages && typeof site.languages === 'object' ? site.languages : {};
  const codes = Object.keys(langs).filter((k) => /^[a-z]{2}(-[A-Z]{2})?$/.test(k));
  return codes.length ? codes : [site?.language || 'es'];
}

/**
 * Enlaces hreflang. Cada página indica sus versiones en otros idiomas con p.alternates
 * ({ en: '/en/ruta/' }); sin traducciones, se declara solo su propio idioma y x-default.
 */
export function hreflangLinks(site, p, canonical) {
  try {
    const own = p.lang || site.language || 'es';
    const known = new Set(siteLanguages(site));
    const links = [html`<link rel="alternate" hreflang="${own}" href="${canonical}">`];
    const alternates = p.alternates && typeof p.alternates === 'object' ? p.alternates : {};
    for (const [code, altPath] of Object.entries(alternates)) {
      if (code === own || !known.has(code) || typeof altPath !== 'string') continue;
      links.push(html`<link rel="alternate" hreflang="${code}" href="${absoluteUrl(site, altPath)}">`);
    }
    const defaultLang = site.language || 'es';
    const defaultHref = own === defaultLang ? canonical : typeof alternates[defaultLang] === 'string' ? absoluteUrl(site, alternates[defaultLang]) : canonical;
    links.push(html`<link rel="alternate" hreflang="x-default" href="${defaultHref}">`);
    return links.map((l, i) => (i ? [raw('\n'), l] : l));
  } catch {
    return [];
  }
}

/** Tipo de página para la medición (artículo, portada, archivo, buscador, 404, panel u otra). */
export function pageType(p) {
  const pth = String(p?.path || '');
  if (p?.article) return 'article';
  if (pth === '/panel/') return 'panel';
  if (pth === '/404.html') return '404';
  if (pth === '/buscar/' || pth === '/search/') return 'search';
  if (pth === '/' || /^\/(pagina|page)\/\d+\/$/.test(pth)) return 'home';
  if (/^\/(categoria|etiqueta|autor|category|tag|author)\//.test(pth)) return 'archive';
  return 'page';
}

/**
 * Titular que se muestra en tarjetas y portada. Si el artículo tiene titular alternativo (titleAlt) y su
 * prueba A/B sigue abierta, devuelve los dos para que el navegador muestre uno al azar; si la prueba ya
 * tiene ganador, devuelve solo el ganador.
 * @returns {{text: string, alt: string}}
 */
export function cardTitle(ctx, post) {
  try {
    const decision = ctx.experiments?.headlines?.[post.slug];
    const alt = typeof post.titleAlt === 'string' ? post.titleAlt.trim() : '';
    if (!alt || alt === post.title) return { text: post.title, alt: '' };
    if (decision?.status === 'decided') return { text: decision.winner === 'b' ? alt : post.title, alt: '' };
    if (ctx.experiments?.headlinesEnabled === false || !ctx.analytics?.endpoint) return { text: post.title, alt: '' };
    return { text: post.title, alt };
  } catch {
    return { text: post?.title || '', alt: '' };
  }
}

function titleLink(ctx, post) {
  const t = cardTitle(ctx, post);
  return t.alt
    ? html`<a href="/${post.slug}/" data-ab="${post.slug}" data-alt="${t.alt}">${t.text}</a>`
    : html`<a href="/${post.slug}/">${t.text}</a>`;
}

/**
 * Página completa.
 * @param {object} ctx contexto de build (site, css, csp...)
 * @param {object} p propiedades de la página
 */
export function layout(ctx, p) {
  const { site } = ctx;
  const fullTitle = p.title === site.name ? `${site.name} · ${site.tagline}` : `${p.title} | ${site.name}`;
  const canonical = absoluteUrl(site, p.path);
  const ogImage = p.image ? absoluteUrl(site, p.image.src) : absoluteUrl(site, '/assets/og-default.jpg');
  const robots = p.noindex ? 'noindex, follow' : 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';
  const twitterHandle = site.social?.twitter ? String(site.social.twitter).replace(/^https?:\/\/(x|twitter)\.com\//, '@').replace(/^([^@])/, '@$1') : '';

  return `<!doctype html>
${html`<html lang="${p.lang || langOf(site)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${truncate(fullTitle, 90)}</title>
<meta name="description" content="${truncate(p.description || site.description, 165)}">
<meta name="robots" content="${robots}">
${site.googleSiteVerification ? html`<meta name="google-site-verification" content="${site.googleSiteVerification}">` : ''}
<link rel="canonical" href="${canonical}">
${hreflangLinks(site, p, canonical)}
${p.prev ? html`<link rel="prev" href="${absoluteUrl(site, p.prev)}">` : ''}
${p.next ? html`<link rel="next" href="${absoluteUrl(site, p.next)}">` : ''}
<meta http-equiv="Content-Security-Policy" content="${ctx.cspMeta}">
<meta name="referrer" content="strict-origin-when-cross-origin">
<meta name="theme-color" content="#f1f8f4" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0c1511" media="(prefers-color-scheme: dark)">
<link rel="preload" href="/assets/fonts/plus-jakarta-sans.woff2" as="font" type="font/woff2" crossorigin>
<script src="/assets/theme.js"></script>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/assets/favicon-32.png" type="image/png" sizes="32x32">
<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<link rel="alternate" type="application/rss+xml" title="${site.name}" href="${absoluteUrl(site, '/feed.xml')}">
${p.preloadImage ? html`<link rel="preload" as="image" type="image/avif" imagesrcset="${srcsetOf(p.preloadImage.avif)}" imagesizes="(max-width: 780px) 100vw, 740px" fetchpriority="high">` : ''}
<meta property="og:site_name" content="${site.name}">
<meta property="og:locale" content="${site.locale || 'es_ES'}">
<meta property="og:type" content="${p.ogType || 'website'}">
<meta property="og:title" content="${p.title}">
<meta property="og:description" content="${truncate(p.description || site.description, 200)}">
<meta property="og:url" content="${canonical}">
<meta property="og:image" content="${ogImage}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${p.image?.alt || site.name}">
${p.article ? html`<meta property="article:published_time" content="${p.article.published}">
<meta property="article:modified_time" content="${p.article.modified}">
<meta property="article:section" content="${p.article.section}">
${p.article.tags.map((t) => html`<meta property="article:tag" content="${t}">`)}` : ''}
<meta name="twitter:card" content="summary_large_image">
${twitterHandle ? html`<meta name="twitter:site" content="${twitterHandle}">` : ''}
<meta name="twitter:title" content="${p.title}">
<meta name="twitter:description" content="${truncate(p.description || site.description, 200)}">
<meta name="twitter:image" content="${ogImage}">
<style>${raw(ctx.css)}</style>
${ctx.ads?.verify ? html`<meta name="google-adsense-account" content="${ctx.ads.client}">` : ''}
${adsOn(ctx, p) ? html`<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ctx.ads.client}" crossorigin="anonymous"></script>` : ''}
${p.jsonLd ? raw(`<script type="application/ld+json">${jsonForScript(p.jsonLd)}</script>`) : ''}
</head>
<body data-gt="${pageType(p)}"${ctx.ads?.active ? raw(' data-cmp="google"') : ''}${p.article ? raw(` data-slug="${String(p.path).replace(/[^a-z0-9-]/g, '')}"`) : ''}>
<a class="skip" href="#contenido">${t(site, 'skip')}</a>
<header class="site-header"><div class="wrap topbar">
<a class="brand" href="/" aria-label="${t(site, 'goHome', { site: site.name })}"><span class="ic" aria-hidden="true">${site.name.slice(0, 2).toUpperCase()}</span><span>${site.name}</span></a>
<nav class="nav" aria-label="${t(site, 'mainNav')}">${navLinks(ctx, p.path, p.section)}</nav>
<a class="icon-btn" href="${searchPath(site)}" aria-label="${t(site, 'search')}">${icon('search')}</a>
${modeSwitch(site)}
</div></header>
<main id="contenido">
${raw(p.body)}
</main>
<footer class="site-footer"><div class="wrap">
<div class="cols">
<div><h2>${site.name}</h2><p>${site.tagline}</p></div>
<div><h2>${t(site, 'sections')}</h2><ul>${Object.entries(site.categories).map(([slug, c]) => html`<li><a href="${categoryPath(site, slug)}">${c.name}</a></li>`)}</ul></div>
<div><h2>${t(site, 'info')}</h2><ul>${ctx.pages.map((pg) => html`<li><a href="/${pg.slug}/">${pg.title}</a></li>`)}<li><a href="/feed.xml">RSS</a></li>${ctx.analytics?.endpoint || ctx.ads?.active ? html`<li><a href="${pagePath(site, 'cookies')}" data-cookie-settings>${t(site, 'cookieSettings')}</a></li>` : ''}</ul></div>
${ctx.socialLinks.length ? html`<div><h2>${t(site, 'followUs')}</h2><ul>${ctx.socialLinks.map((s) => html`<li><a href="${s.url}" rel="me noopener">${s.name}</a></li>`)}</ul></div>` : ''}
</div>
<p class="copy-line">© ${new Date().getFullYear()} ${site.name}. ${t(site, 'rights')}</p>
</div></footer>
${tabBar(ctx, p.path, p.section)}
<div class="toast" id="toast" role="status" aria-live="polite"></div>
${(p.scripts || []).map((s) => html`<script src="${s}" defer></script>`)}
${ctx.ads?.active ? html`<script src="/assets/ads.js" defer></script>` : ''}
${ctx.analytics?.endpoint ? html`${cookieBanner(ctx)}
<script src="/assets/consent.js" defer></script>
<script src="/assets/gt.js" data-gc="${ctx.analytics.endpoint}" data-vitals="${String(ctx.analytics.vitalsSample)}" data-basic="${ctx.analytics.basicWithoutConsent === false ? '0' : '1'}" defer></script>` : ''}
</body>
</html>`}`;
}

/** ¿Se cargan anuncios en esta página? Nunca en páginas sin contenido propio (panel, 404, buscador, noindex). */
export function adsOn(ctx, p) {
  return Boolean(ctx.ads?.active) && !p.noindex;
}

/**
 * Hueco de anuncio con la etiqueta «Publicidad» (separa con claridad anuncio y contenido, como pide Google).
 * Sin código de bloque configurado no pinta nada: los anuncios automáticos de AdSense deciden solos.
 * La altura mínima reservada evita saltos de diseño (CLS).
 */
export function adSlot(ctx, name) {
  const id = ctx.ads?.active ? ctx.ads.slots?.[name] : '';
  if (!id) return '';
  return html`<aside class="ad-slot" aria-label="${t(ctx.site, 'ad')}"><span class="ad-label">${t(ctx.site, 'ad')}</span><ins class="adsbygoogle ad-ins" data-ad-client="${ctx.ads.client}" data-ad-slot="${id}" data-ad-format="auto" data-full-width-responsive="true"></ins></aside>`;
}

/**
 * Inserta un hueco de anuncio tras el párrafo n del cuerpo (solo si el artículo es largo), nunca dentro
 * de una cita, lista, tabla o figura: busca el primer cierre de párrafo de nivel superior a partir del n.
 */
export function insertAfterParagraph(bodyHtml, slotHtml, n = 3, minParagraphs = 6) {
  const body = String(bodyHtml ?? '');
  const slot = String(slotHtml || '');
  if (!slot) return body;
  const count = (str, re) => (str.match(re) || []).length;
  const ends = [];
  const re = /<\/p>/g;
  let m;
  while ((m = re.exec(body))) ends.push(m.index + 4);
  if (ends.length < minParagraphs) return body;
  for (let i = n - 1; i < ends.length - 1; i += 1) {
    const before = body.slice(0, ends[i]);
    const balanced = ['blockquote', 'ul', 'ol', 'table', 'figure', 'details', 'aside'].every(
      (tag) => count(before, new RegExp(`<${tag}[\\s>]`, 'g')) === count(before, new RegExp(`</${tag}>`, 'g')),
    );
    if (balanced) return body.slice(0, ends[i]) + slot + body.slice(ends[i]);
  }
  return body;
}

/**
 * Aviso de cookies (oculto hasta que consent.js comprueba si ya hay elección). «Rechazar» y «Aceptar»
 * tienen el mismo aspecto y la misma posición de peso, como pide la AEPD. Sin JavaScript no se guarda
 * nada en el navegador, así que no hace falta mostrarlo.
 */
export function cookieBanner(ctx = {}) {
  const site = ctx.site || {};
  const adsNote = ctx.ads?.active ? t(site, 'cookieAdsGoogle') : t(site, 'cookieNoAds');
  return html`<div id="cookie-banner" class="cookie-banner" role="dialog" aria-live="polite" aria-labelledby="cookie-title" hidden>
<p id="cookie-title" class="cookie-title">${t(site, 'cookieTitle')}</p>
<p>${t(site, 'cookieText', { site: site.name || 'GoTrends', ads: adsNote })} <a href="${pagePath(site, 'cookies')}">${t(site, 'moreInfo')}</a></p>
<div id="cookie-prefs" class="cookie-prefs" hidden>
<label class="cookie-opt"><input type="checkbox" checked disabled> <span><strong>${t(site, 'cookieNecessary')}</strong> ${t(site, 'cookieNecessaryText')}</span></label>
<label class="cookie-opt"><input type="checkbox" id="cookie-stats"> <span><strong>${t(site, 'cookieStats')}</strong>${t(site, 'cookieStatsText')}</span></label>
<button type="button" class="cookie-btn" data-consent="save">${t(site, 'cookieSave')}</button>
</div>
<div class="cookie-actions">
<button type="button" class="cookie-btn" data-consent="reject">${t(site, 'reject')}</button>
<button type="button" class="cookie-btn" data-consent="settings">${t(site, 'configure')}</button>
<button type="button" class="cookie-btn" data-consent="accept">${t(site, 'accept')}</button>
</div>
</div>`;
}

export function categoryPill(site, slug) {
  const c = site.categories[slug];
  if (!c) return '';
  return html`<a class="pill" href="${categoryPath(site, slug)}">${c.name}</a>`;
}

export function postCard(ctx, post, { heading = 'h2' } = {}) {
  const info = ctx.coverInfo.get(post.slug);
  const date = html`<time datetime="${toIsoWithOffset(post.publishedAt, ctx.site.timezone)}">${fdate(ctx.site, post.publishedAt)}</time>`;
  const title = titleLink(ctx, post);
  return html`<article class="card">
${info ? html`<div class="thumb">${picture(info, '', { sizes: '128px' })}</div>` : ''}
<div class="body">
<div>${categoryPill(ctx.site, post.category)}</div>
${heading === 'h3' ? html`<h3>${title}</h3>` : html`<h2>${title}</h2>`}
<div class="meta">${date}${post._minutes ? html`<span>· ${t(ctx.site, 'min', { n: post._minutes })}</span>` : ''}</div>
</div>
</article>`;
}

export function pager(prev, next, site = {}) {
  if (!prev && !next) return '';
  return html`<nav class="pager wrap" aria-label="${t(site, 'pagination')}">
${prev ? html`<a href="${prev}" rel="prev">${t(site, 'newer')}</a>` : raw('<span></span>')}
${next ? html`<a href="${next}" rel="next">${t(site, 'older')}</a>` : raw('<span></span>')}
</nav>`;
}

/** Temas que más se repiten (etiquetas con al menos dos noticias, que tienen página indexable). */
function topTags(posts, limit) {
  const map = new Map();
  for (const p of posts) {
    for (const t of p.tags || []) {
      const slug = slugify(t);
      if (!slug) continue;
      const cur = map.get(slug) || { slug, name: t, count: 0, post: p };
      cur.count += 1;
      map.set(slug, cur);
    }
  }
  return [...map.values()].filter((t) => t.count >= 2).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, limit);
}

function storyBubble(ctx, url, label, post) {
  const info = post ? ctx.coverInfo.get(post.slug) : null;
  return html`<a class="st" href="${url}"><span class="r">${info ? picture(info, '', { sizes: '80px' }) : ''}</span>${label}</a>`;
}

export function homeBody(ctx, posts, { page, prev, next }) {
  const all = ctx.allPosts || posts;
  const [first, ...rest] = posts;
  const stories = page === 1
    ? [
        ...Object.entries(ctx.site.categories).map(([slug, c]) => {
          const latest = all.find((p) => p.category === slug);
          return latest ? storyBubble(ctx, categoryPath(ctx.site, slug), c.name, latest) : '';
        }),
        ...topTags(all, 12).filter((tg) => !ctx.site.categories[tg.slug]).slice(0, 8).map((tg) => storyBubble(ctx, tagPath(ctx.site, tg.slug), tg.name, tg.post)),
      ]
    : [];
  const featured = page === 1 && first
    ? html`<section class="feat" aria-label="${t(ctx.site, 'featured')}">
<a class="thumb" href="/${first.slug}/" tabindex="-1" aria-hidden="true">${picture(ctx.coverInfo.get(first.slug), '', { sizes: '(max-width: 820px) 100vw, 610px', eager: true })}</a>
<div class="in">
<div>${categoryPill(ctx.site, first.category)}</div>
<h2>${titleLink(ctx, first)}</h2>
${first.excerpt ? html`<p class="quick"><b>${t(ctx.site, 'in30s')}</b>${first.excerpt}</p>` : ''}
<div class="meta"><time datetime="${toIsoWithOffset(first.publishedAt, ctx.site.timezone)}">${fdate(ctx.site, first.publishedAt)}</time>${first._minutes ? html`<span>· ${t(ctx.site, 'minRead', { n: first._minutes })}</span>` : ''}</div>
</div>
</section>`
    : '';
  const list = page === 1 ? rest : posts;
  return html`<div class="wrap">
<section class="hi"><h1>${page === 1 ? ctx.site.tagline : t(ctx.site, 'latestPage', { n: page })}</h1>${page === 1 ? html`<p>${ctx.site.homeIntro || t(ctx.site, 'homeIntro')}</p>` : ''}</section>
${stories.length ? html`<nav class="stories" aria-label="${t(ctx.site, 'sectionsAndTopics')}">${stories}</nav>` : ''}
${featured}
${posts.length === 0 ? html`<p>${t(ctx.site, 'noPosts')}</p>` : ''}
${list.length ? html`<div class="sec-h"><h2>${page === 1 ? t(ctx.site, 'forYou') : t(ctx.site, 'moreNews')}</h2></div><section class="feed" aria-label="${t(ctx.site, 'latestArticles')}">${list.map((p) => postCard(ctx, p))}</section>` : ''}
${posts.length >= 6 ? adSlot(ctx, 'home') : ''}
</div>
${pager(prev, next, ctx.site)}`;
}

export function archiveBody(ctx, { title, description, posts, prev, next, crumbs, total, chipsFrom, path: current, author = null }) {
  const chips = chipsFrom ? topTags(chipsFrom, 12) : [];
  return html`<div class="wrap">
${crumbs ? breadcrumbs(crumbs, ctx.site) : ''}
<section class="chead">${typeof total === 'number' ? html`<span class="pill">${String(total)} ${total === 1 ? t(ctx.site, 'story') : t(ctx.site, 'stories')}</span>` : ''}<h1 class="page-title">${title}</h1>${description ? html`<p>${description}</p>` : ''}</section>
${author ? authorIntro(ctx, author) : ''}
${chips.length ? html`<nav class="chips" aria-label="${t(ctx.site, 'sectionTopics')}">${chips.map((tg) => html`<a href="${tagPath(ctx.site, tg.slug)}"${raw(current === tagPath(ctx.site, tg.slug) ? ' aria-current="page"' : '')}>${tg.name}</a>`)}</nav>` : ''}
${posts.length === 0 ? html`<p>${t(ctx.site, 'noPostsYet')}</p>` : ''}
<section class="feed">${posts.map((p) => postCard(ctx, p))}</section>
</div>
${pager(prev, next, ctx.site)}`;
}

/** Iniciales para el avatar: «Lucía Ferrer» → LF; «Redacción GoTrends» → GO. */
export function authorInitials(name) {
  const words = String(name || '').replace(/^(Redacción|The)\s+/i, '').replace(/\s+(Newsroom|Desk)$/i, '').trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return (words[0] || '?').slice(0, 2).toUpperCase();
}

/** Presentación del autor (E-E-A-T): quién escribe, cómo trabaja y cómo contactar. */
function authorIntro(ctx, author) {
  const { site } = ctx;
  const sections = authorSections(site, author);
  return html`<section class="box author-box">
${author.about ? html`<p>${author.about}</p>` : ''}
${sections.length ? html`<p><strong>${t(site, 'authorSections')}</strong> ${author.categories.filter((c) => site.categories[c]).map((c, i) => html`${i ? ', ' : ''}<a href="${categoryPath(site, c)}">${site.categories[c].name}</a>`)}.</p>` : ''}
${author.type === 'pen-name' ? html`<p class="disclosure" role="note">${raw(t(site, 'penNameNote', { name: escapeHtml(author.name), site: escapeHtml(site.name), editorial: pagePath(site, 'editorial') }))}</p>` : ''}
<p>${raw(t(site, 'howWeWork', { editorial: pagePath(site, 'editorial'), contact: pagePath(site, 'contact') }))}${site.contactEmail ? html` ${t(site, 'or')} <a href="mailto:${site.contactEmail}">${site.contactEmail}</a>` : ''}.</p>
</section>`;
}

export function breadcrumbs(items, site = {}) {
  return html`<nav class="crumbs" aria-label="${t(site, 'breadcrumbs')}"><ol>${items.map((it, i) => (i === items.length - 1 ? html`<li aria-current="page">${it.name}</li>` : html`<li><a href="${it.url}">${it.name}</a></li>`))}</ol></nav>`;
}

function shareLinks(site, url, title, slug = '') {
  const encTitle = encodeURIComponent(title);
  const u = (net) => encodeURIComponent(utmUrl(url, { source: net, medium: 'share', campaign: slug }));
  const links = [
    { net: 'x', name: 'X', href: `https://x.com/intent/post?text=${encTitle}&url=${u('x')}` },
    { net: 'linkedin', name: 'LinkedIn', href: `https://www.linkedin.com/sharing/share-offsite/?url=${u('linkedin')}` },
    { net: 'facebook', name: 'Facebook', href: `https://www.facebook.com/sharer/sharer.php?u=${u('facebook')}` },
    { net: 'whatsapp', name: 'WhatsApp', href: `https://wa.me/?text=${encTitle}%20${u('whatsapp')}` },
    { net: 'telegram', name: 'Telegram', href: `https://t.me/share/url?url=${u('telegram')}&text=${encTitle}` },
  ];
  return html`<div class="share" aria-label="${t(site, 'share')}"><strong>${t(site, 'shareColon')}</strong>${links.map((l) => html`<a href="${l.href}" data-net="${l.net}" rel="noopener noreferrer nofollow" target="_blank">${l.name}</a>`)}</div>`;
}

export function articleBody(ctx, post, { contentHtml, toc, minutes, infographic, related, url }) {
  const { site } = ctx;
  const cat = site.categories[post.category];
  const authorSlug = site.authors[post.author] ? post.author : site.defaultAuthor;
  const author = site.authors[authorSlug];
  const coverInfo = ctx.coverInfo.get(post.slug);
  const modified = post.updatedAt && new Date(post.updatedAt) - new Date(post.publishedAt) > 3600_000;
  const infographicHtml = infographic
    ? html`<figure class="infografia">
<img src="${infographic.src}" alt="${infographic.title}" width="${infographic.width}" height="${infographic.height}" loading="lazy" decoding="async">
<details><summary>${t(site, 'infographicData')}</summary>
<table><caption>${infographic.title}</caption><thead><tr><th scope="col">${t(site, 'concept')}</th><th scope="col">${t(site, 'value')}${infographic.unit ? ` (${infographic.unit})` : ''}</th></tr></thead>
<tbody>${infographic.items.map((it) => html`<tr><td>${it.label}</td><td>${String(it.value)}</td></tr>`)}</tbody></table>
</details></figure>`
    : '';
  // Coloca la infografía donde el redactor haya puesto [[infografia]] o, si no, al final del cuerpo.
  let bodyHtml = contentHtml;
  if (infographicHtml) {
    if (bodyHtml.includes('<p>[[infografia]]</p>')) bodyHtml = bodyHtml.replace('<p>[[infografia]]</p>', String(infographicHtml));
    else bodyHtml += String(infographicHtml);
  } else {
    bodyHtml = bodyHtml.replace('<p>[[infografia]]</p>', '');
  }

  // Sin anuncios en piezas fuera del índice (coherente con adsOn: ahí no se carga el script).
  const slot = (name) => (post.seo?.noindex ? '' : adSlot(ctx, name));
  const initials = authorInitials(author?.name || site.name);
  return html`<div class="article wrap">
${breadcrumbs([{ name: t(site, 'home'), url: '/' }, { name: cat?.name || t(site, 'articles'), url: categoryPath(site, post.category) }, { name: truncate(post.title, 60), url: `/${post.slug}/` }], site)}
<article class="art">
${coverInfo ? html`<figure class="cover">${picture(coverInfo, post.cover?.alt || post.title, { sizes: '(max-width: 800px) 100vw, 760px', eager: true })}${post.cover?.caption || post.cover?.credit ? html`<figcaption>${post.cover.caption}${post.cover.caption && post.cover.credit ? ' · ' : ''}${post.cover.credit}</figcaption>` : ''}</figure>` : ''}
<div class="in">
<header>
<div>${categoryPill(site, post.category)}</div>
<h1>${post.title}</h1>
${post.excerpt ? html`<p class="lead">${post.excerpt}</p>` : ''}
<div class="who"><span class="av" aria-hidden="true">${initials}</span><div><strong><a href="${authorPath(site, authorSlug)}" rel="author">${author.name}</a></strong>${author.type === 'pen-name' ? html` <span class="role">· ${t(site, 'penRole', { section: site.categories[post.category]?.short || site.categories[post.category]?.name || site.name })}</span>` : ''}
<div class="meta"><time datetime="${toIsoWithOffset(post.publishedAt, site.timezone)}">${fdate(site, post.publishedAt)}</time>${modified ? html`<span>· ${t(site, 'updatedOn')} <time datetime="${toIsoWithOffset(post.updatedAt, site.timezone)}">${fdate(site, post.updatedAt)}</time></span>` : ''}<span>· ${t(site, 'minRead', { n: minutes })}</span></div></div>
<button type="button" class="copy" data-copy data-url="${url}">${t(site, 'copyLink')}</button></div>
</header>
${toc.length >= 2 ? html`<nav class="keys" aria-label="${t(site, 'articleContents')}"><b>${t(site, 'whatYouWillRead')}</b><ol>${toc.map((h) => html`<li class="l${String(h.level)}"><a href="#${h.id}">${h.text}</a></li>`)}</ol></nav>` : ''}
<div class="content">${raw(insertAfterParagraph(bodyHtml, slot('inArticle')))}</div>
${post.faq?.length ? html`<section class="box faq"><h2>${t(site, 'faq')}</h2>${post.faq.map((f) => html`<details><summary>${f.q}</summary><p>${f.a}</p></details>`)}</section>` : ''}
${post.sources?.length ? html`<section class="box"><h2>${t(site, 'sources')}</h2><ul>${post.sources.map((s) => html`<li><a href="${s.url}" rel="noopener noreferrer nofollow" target="_blank">${s.title || s.url}</a>${s.name ? html` · ${s.name}` : ''}</li>`)}</ul></section>` : ''}
${post.tags.length ? html`<div class="tags">${post.tags.map((tg) => html`<a class="pill" href="${tagPath(site, slugify(tg))}" rel="tag">#${tg}</a>`)}</div>` : ''}
${shareLinks(site, url, post.title, post.slug)}
${cat?.disclaimer ? html`<p class="disclosure disclaimer" role="note"><strong>${t(site, 'notice')}</strong> ${cat.disclaimer}</p>` : ''}
${post.origin === 'auto' ? html`<p class="disclosure">${raw(t(site, 'aiNote', { pen: author.type === 'pen-name' ? t(site, 'aiNotePen', { name: escapeHtml(author.name) }) : '', site: escapeHtml(site.name), editorial: pagePath(site, 'editorial'), contact: pagePath(site, 'contact') }))}</p>` : ''}
</div>
</article>
${slot('articleEnd')}
</div>
${related.length ? html`<section class="related wrap" aria-label="${t(site, 'related')}"><div class="sec-h"><h2>${t(site, 'youMayLike')}</h2><a href="${categoryPath(site, post.category)}">${t(site, 'seeMore')}</a></div><div class="feed">${related.map((p) => postCard(ctx, p, { heading: 'h3' }))}</div></section>` : ''}`;
}

export function staticPageBody(ctx, page, contentHtml) {
  return html`<div class="wrap">${breadcrumbs([{ name: t(ctx.site, 'home'), url: '/' }, { name: page.title, url: `/${page.slug}/` }], ctx.site)}
<article class="prose">
<h1 class="page-title">${page.title}</h1>
<div class="content">${raw(contentHtml)}</div>
</article></div>`;
}

export function searchBody(site = {}) {
  return html`<div class="wrap"><div class="prose">
<h1 class="page-title">${t(site, 'search')}</h1>
<form id="search-form" class="search-form" role="search" action="${searchPath(site)}" method="get">
<label for="q" class="skip">${t(site, 'searchTerms')}</label>
<input id="q" name="q" type="search" placeholder="${t(site, 'searchPlaceholder')}" autocomplete="off" maxlength="100" required>
<button type="submit">${t(site, 'search')}</button>
</form>
<p id="search-status" role="status" aria-live="polite"></p>
<ul id="results" class="results"></ul>
<noscript><p>${raw(t(site, 'searchNoJs'))}</p></noscript>
</div></div>`;
}

export function notFoundBody(ctx, latest) {
  return html`<div class="wrap"><div class="prose">
<h1 class="page-title">${t(ctx.site, 'notFound')}</h1>
<p>${t(ctx.site, 'notFoundText')}</p>
<p><a class="btn" href="/">${t(ctx.site, 'backHome')}</a> <a href="${searchPath(ctx.site)}">${t(ctx.site, 'goSearch')}</a></p>
${latest.length ? html`<h2>${t(ctx.site, 'latestNews')}</h2><ul>${latest.map((p) => html`<li><a href="/${p.slug}/">${p.title}</a></li>`)}</ul>` : ''}
</div></div>`;
}

/**
 * Página de control (/panel/): estado del blog de un vistazo y accesos directos para gestionarlo
 * con la cuenta de GitHub del dueño (editar artículos, lanzar tareas). No muestra nada que no sea
 * ya público en el repositorio, y no se indexa.
 */
/** Celda "Google" de la tabla del panel: indexada / no indexada, clics e impresiones. */
function googleCell(r, gsc) {
  if (r.status !== 'published') return '—';
  if (!gsc) return html`<span class="gsc pending" title="Search Console aún no está conectado">Sin conectar</span>`;
  const g = r.gsc;
  if (!g) return html`<span class="gsc pending" title="Se comprobará en la próxima consulta diaria">Pendiente</span>`;
  const label = g.indexed ? 'Indexada' : g.inspectedAt ? 'No indexada' : 'Pendiente';
  const cls = g.indexed ? 'yes' : g.inspectedAt ? 'no' : 'pending';
  const perf = g.impressions ? html`<div class="panel-tip">${String(g.clicks)} clics · ${String(g.impressions)} impr.${g.position ? ` · pos. ${g.position}` : ''}</div>` : '';
  return html`<span class="gsc ${cls}" title="${g.coverage || ''}">${label}</span>${perf}`;
}

/** Bloque "Google Search Console" del panel. */
function googleSection(gsc, fmt, repoUrl) {
  const action = `${repoUrl}/actions/workflows/search-console.yml`;
  if (!gsc) {
    return html`<h2>Google Search Console</h2>
<p class="panel-note">Todavía no hay datos de Google. La consulta se hace sola cada día; también puedes <a href="${action}" rel="noopener noreferrer" target="_blank">lanzarla ahora</a>.</p>`;
  }
  const s = gsc.summary || { total: 0, indexed: 0 };
  const t = gsc.totals || {};
  const pct = (n) => `${(Number(n || 0) * 100).toFixed(1).replace('.', ',')} %`;
  const sm = (gsc.sitemaps || []).map((x) => {
    const name = String(x.path || '').split('/').pop();
    const state = x.errors ? `${x.errors} errores` : x.pending ? 'pendiente de leer' : x.lastDownloaded ? `leído el ${fmt(x.lastDownloaded)}` : 'enviado';
    return html`<li><strong>${name}</strong>: ${state}${x.submitted ? ` · ${x.submitted} URLs` : ''}</li>`;
  });
  return html`<h2>Google Search Console</h2>
<p class="panel-note">Consultado el ${fmt(gsc.checkedAt)}${gsc.range ? ` · rendimiento del ${gsc.range.start} al ${gsc.range.end}` : ''}. <a href="${action}" rel="noopener noreferrer" target="_blank">Actualizar ahora</a></p>
${gsc.ok ? '' : html`<p class="panel-tip">Última consulta con error: ${gsc.error || 'desconocido'}. Se muestran los datos anteriores.</p>`}
<div class="panel-stats">
<div><strong class="seo ${s.total && s.indexed === s.total ? 'good' : s.indexed ? 'ok' : 'bad'}">${String(s.indexed)}/${String(s.total)}</strong><span>páginas indexadas</span></div>
<div><strong>${gsc.home ? (gsc.home.indexed ? 'Sí' : 'No') : '—'}</strong><span>portada indexada</span></div>
<div><strong>${String(Math.round(t.clicks || 0))}</strong><span>clics (28 días)</span></div>
<div><strong>${String(Math.round(t.impressions || 0))}</strong><span>impresiones (28 días)</span></div>
<div><strong>${pct(t.ctr)}</strong><span>CTR medio</span></div>
<div><strong>${t.position ? String(Math.round(t.position * 10) / 10).replace('.', ',') : '—'}</strong><span>posición media</span></div>
</div>
${sm.length ? html`<ul class="panel-briefs">${sm}</ul>` : ''}`;
}

export function controlPanelBody(ctx, data) {
  const { site } = ctx;
  const { rows, briefs, avgScore, builtAt, repoUrl, queueSize, report, journalEntries = [], published = new Set(), readiness = null, gsc } = data;
  const fmt = (iso) => (iso ? `${formatDateEs(iso, site.timezone)} ${new Intl.DateTimeFormat('es-ES', { timeStyle: 'short', timeZone: site.timezone }).format(new Date(iso))}` : '—');
  const grade = (s) => (s >= 85 ? 'good' : s >= 65 ? 'ok' : 'bad');
  const statusLabel = { published: 'Publicado', scheduled: 'Programado', draft: 'Borrador', archived: 'Archivado' };
  const counts = rows.reduce((acc, r) => ({ ...acc, [r.status]: (acc[r.status] || 0) + 1 }), {});
  return html`<div class="wrap panel">
<h1>Panel de control</h1>
<p class="panel-note">Estado del blog actualizado el ${fmt(builtAt)}. Se actualiza solo con cada publicación.</p>
<div class="panel-stats">
<div><strong>${String(counts.published || 0)}</strong><span>publicados</span></div>
<div><strong>${String(counts.scheduled || 0)}</strong><span>programados</span></div>
<div><strong>${String(counts.draft || 0)}</strong><span>borradores</span></div>
<div><strong>${String(briefs.length)}</strong><span>temas pendientes de redactar</span></div>
<div><strong class="seo ${grade(avgScore)}">${String(avgScore)}</strong><span>nota SEO media</span></div>
<div><strong>${String(queueSize)}</strong><span>noticias recogidas</span></div>
</div>
${readiness ? adsenseSection(readiness) : ''}
${googleSection(gsc, fmt, repoUrl)}
${journalSection(ctx, journalEntries, published)}
${statsSection(ctx, report, repoUrl)}
<h2>Acciones</h2>
<p class="panel-note">Se abren en GitHub con tu cuenta. Nadie más puede usarlas.</p>
<ul class="panel-actions">
<li><a class="btn" href="${repoUrl}/actions/workflows/pipeline.yml" rel="noopener noreferrer" target="_blank">Publicar ahora o recoger noticias</a> <span>Pulsa «Run workflow» y elige <em>publish</em> (publicar lo programado), <em>morning</em> (recoger noticias) o <em>deploy</em> (regenerar la web).</span></li>
<li><a class="btn" href="${repoUrl}/actions" rel="noopener noreferrer" target="_blank">Ver el historial de tareas</a> <span>Cada recogida, publicación y despliegue, con su resultado.</span></li>
<li><a class="btn" href="${repoUrl}/new/main/content/posts" rel="noopener noreferrer" target="_blank">Escribir un artículo a mano</a> <span>Crea un fichero .json copiando la estructura de otro artículo.</span></li>
<li><a class="btn" href="${repoUrl}/blob/main/config/sources.yaml" rel="noopener noreferrer" target="_blank">Fuentes de noticias</a> <span>Medios, búsquedas y canales de YouTube que se vigilan.</span></li>
</ul>
<h2>Artículos</h2>
<div class="panel-table"><table>
<thead><tr><th>SEO</th><th>Título</th><th>Firma</th><th>Estado</th><th>Google</th><th>Fecha</th><th>Acciones</th></tr></thead>
<tbody>
${rows.map(
  (r) => html`<tr>
<td><span class="seo ${grade(r.score)}" title="${r.tips || 'Cumple todas las comprobaciones'}">${String(r.score)}</span></td>
<td>${r.status === 'published' ? html`<a href="/${r.slug}/">${r.title}</a>` : r.title}${r.tips ? html`<div class="panel-tip">Para subir la nota: ${r.tips}</div>` : ''}</td>
<td>${site.authors[r.author]?.name || r.author || '—'}</td>
<td><span class="state ${r.status}">${statusLabel[r.status] || r.status}</span></td>
<td>${googleCell(r, gsc)}</td>
<td>${fmt(r.date)}</td>
<td><a href="${repoUrl}/edit/main/content/posts/${r.slug}.json" rel="noopener noreferrer" target="_blank">Editar</a></td>
</tr>`,
)}
</tbody></table></div>
${briefs.length ? html`<h2>Temas pendientes de redactar</h2><ul class="panel-briefs">${briefs.map((b) => html`<li>${b}</li>`)}</ul>` : ''}
</div>`;
}

/** Lista de comprobación para pedir AdSense sin riesgo de rechazo ni de penalización por contenido IA. */
export function adsenseSection(readiness) {
  const mine = readiness.items.filter((i) => !i.ok && i.owner === 'Juan');
  return html`<h2>Anuncios (AdSense) y confianza de Google</h2>
<p class="panel-note">${String(readiness.done)} de ${String(readiness.total)} puntos listos.${mine.length ? ` Te tocan a ti: ${mine.map((i) => i.label).join('; ')}.` : ''} Los anuncios siguen apagados hasta que todo esté en verde y la cuenta esté aprobada.</p>
<div class="panel-table"><table>
<thead><tr><th>Estado</th><th>Requisito</th><th>Quién</th><th>Detalle</th></tr></thead>
<tbody>${readiness.items.map((i) => html`<tr><td><span class="seo ${i.ok ? 'good' : 'bad'}">${i.ok ? 'Sí' : 'No'}</span></td><td>${i.label}</td><td>${i.owner}</td><td>${i.detail}</td></tr>`)}</tbody>
</table></div>`;
}

// La CSP no permite estilos en línea: los tamaños de las barras van en clases de 5 en 5 (p0…p100).
const pct = (ratio) => `p${String(Math.max(0, Math.min(100, Math.round((Number(ratio) || 0) * 20) * 5)))}`;
const num = (n) => (n === null || n === undefined ? '—' : new Intl.NumberFormat('es-ES').format(n));

/** Tabla con barra horizontal (una sola magnitud, un solo color): nombre, barra y valor. */
function barTable(rows, { label = 'Nombre', value = 'Visitas', extra = [] } = {}) {
  if (!rows.length) return html`<p class="panel-note">Sin datos todavía.</p>`;
  const max = Math.max(1, ...rows.map((r) => r.value || 0));
  return html`<div class="panel-table"><table class="bars">
<thead><tr><th>${label}</th><th>${value}</th>${extra.map((e) => html`<th>${e}</th>`)}</tr></thead>
<tbody>${rows.map(
    (r) => html`<tr><td>${r.name}</td><td class="bar-cell" title="${r.name}: ${num(r.value)}"><span class="bar ${pct((r.value || 0) / max)}"></span><b>${num(r.value)}</b>${r.note ? html` <small>${r.note}</small>` : ''}</td>${(r.extra || []).map((x) => html`<td>${x}</td>`)}</tr>`,
  )}</tbody></table></div>`;
}

/** Sección de estadísticas del panel: solo cifras agregadas (sin datos personales). */
export function statsSection(ctx, report, repoUrl) {
  try {
    const a = ctx.analytics || {};
    const optout = html`<p><button type="button" id="gt-optout" class="btn" hidden>No contar mis visitas en este navegador</button></p>`;
    if (!a.enabled) {
      return html`<h2>Estadísticas</h2><p class="panel-note">La medición de visitas se activará en cuanto se dé de alta GoatCounter (gratis, sin cookies). Mientras tanto ya se preparan los enlaces con UTM para cada red.</p>`;
    }
    if (!report || !report.totals) {
      return html`<h2>Estadísticas</h2>
<p class="panel-note">La web ya está midiendo visitas. El primer informe aparecerá aquí tras el análisis diario${report?.notes?.length ? html` (${report.notes.join(' ')})` : ''}. Mientras tanto puedes ver los datos en directo en <a href="${a.dashboard}" rel="noopener noreferrer" target="_blank">GoatCounter</a>.</p>${optout}`;
    }
    const t = report.totals;
    const trend = t.viewsPrev7 ? Math.round(((t.views7 - t.viewsPrev7) / t.viewsPrev7) * 100) : null;
    const fmt = (iso) => (iso ? new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeStyle: 'short', timeZone: ctx.site.timezone }).format(new Date(iso)) : '—');
    const exp = report.experiments || {};
    const catName = (k) => ctx.site.categories?.[k]?.name || k;
    const days = (report.daily || []).slice(-30);
    const maxDay = Math.max(1, ...days.map((d) => d.views));
    const hourMax = Math.max(1, ...(report.hourly || [0]));
    const titleOf = new Map((report.articles || []).map((x) => [x.slug, x.title]));
    const headlineRows = Object.entries(exp.headlines || {});
    return html`<h2>Estadísticas (últimos ${String(report.periodDays || 30)} días)</h2>
<p class="panel-note">Informe del ${fmt(report.generatedAt)}. Sin cookies de terceros ni datos personales. Datos en directo en <a href="${report.dashboard || a.dashboard}" rel="noopener noreferrer" target="_blank">GoatCounter</a>.</p>
${optout}
${(report.notes || []).length ? html`<p class="panel-tip">${report.notes.join(' ')}</p>` : ''}
<div class="panel-stats">
<div><strong>${num(t.views)}</strong><span>visitas en ${String(report.periodDays || 30)} días</span></div>
<div><strong>${num(t.views7)}</strong><span>últimos 7 días${trend === null ? '' : ` (${trend >= 0 ? '+' : ''}${trend} % vs. semana anterior)`}</span></div>
<div><strong>${num(t.yesterday)}</strong><span>ayer · hoy ${num(t.today)}</span></div>
<div><strong>${num(t.reads)}</strong><span>lecturas medidas</span></div>
<div><strong>${num(t.shares)}</strong><span>veces compartido por lectores</span></div>
<div><strong>${num(t.articlesWithVisits)}</strong><span>artículos con visitas</span></div>
</div>
${ga4Block(report)}
<h3>Visitas por día</h3>
<div class="daybars" role="img" aria-label="Visitas diarias de los últimos ${String(days.length)} días">${days.map((d) => html`<span title="${d.day}: ${num(d.views)} visitas" class="${pct(d.views / maxDay)}"></span>`)}</div>
<details><summary>Ver tabla de visitas por día</summary>${barTable(days.slice().reverse().map((d) => ({ name: d.day, value: d.views })), { label: 'Día' })}</details>
<h3>De dónde llegan</h3>
${barTable((report.channels || []).map((c) => ({ name: c.label, value: c.views, note: `${c.share} %${c.refs?.length ? ` · ${c.refs.join(', ')}` : ''}` })), { label: 'Origen' })}
<h3>Redes sociales</h3>
${(report.networks || []).length
  ? html`<div class="panel-table"><table><thead><tr><th>Red</th><th>Visitas desde la red</th><th>Llegadas con enlace propio (UTM)</th><th>Veces compartido</th><th>Publicaciones</th><th>Me gusta</th><th>Compartidos</th><th>Respuestas</th><th>Interacción media</th></tr></thead>
<tbody>${report.networks.map((n) => html`<tr><td>${n.label}</td><td>${num(n.visits)}</td><td>${num(n.landings)}</td><td>${num(n.shares)}</td><td>${num(n.posts ?? null)}</td><td>${num(n.likes ?? null)}</td><td>${num(n.reposts ?? null)}</td><td>${num(n.replies ?? null)}</td><td>${num(n.engagement)}</td></tr>`)}</tbody></table></div>`
  : html`<p class="panel-note">Todavía no han llegado visitas desde redes. Las publicaciones automáticas y los botones de compartir ya llevan UTM, así que cada red se verá por separado en cuanto haya tráfico.</p>`}
<h3>Artículos</h3>
<div class="panel-table"><table><thead><tr><th>Artículo</th><th>Visitas</th><th>2 primeros días</th><th>Leído casi entero</th><th>Tiempo típico</th><th>Compartido</th><th>Origen principal</th></tr></thead>
<tbody>${(report.articles || []).slice(0, 40).map((x) => html`<tr><td><a href="/${x.slug}/">${x.title}</a><div class="panel-tip">${catName(x.category)} · publicado a las ${String(x.publishHour).padStart(2, '0')}:00 · ${num(x.words)} palabras</div></td><td>${num(x.views)}</td><td>${num(x.firstTwoDays)}</td><td>${x.deepRate === null ? '—' : `${x.deepRate} %`}</td><td>${x.medianTime || '—'}</td><td>${num(x.shares)}</td><td>${x.topSource || '—'}</td></tr>`)}</tbody></table></div>
<h3>Qué funciona mejor (visitas medias en los 2 primeros días)</h3>
<div class="panel-grid">
<div><h4>Por categoría</h4>${barTable((report.insights?.byCategory || []).map((g) => ({ name: `${g.label} (${g.articles})`, value: g.avgViews })), { label: 'Categoría', value: 'Media' })}</div>
<div><h4>Por hora de publicación</h4>${barTable((report.insights?.byHour || []).map((g) => ({ name: `${g.key} (${g.articles})`, value: g.avgViews })), { label: 'Hora', value: 'Media' })}</div>
<div><h4>Por longitud</h4>${barTable((report.insights?.byLength || []).map((g) => ({ name: `${g.key} (${g.articles})`, value: g.avgViews, note: g.deepRate === null ? '' : `${g.deepRate} % leído entero` })), { label: 'Longitud', value: 'Media' })}</div>
<div><h4>Infografía</h4>${barTable((report.insights?.byInfographic || []).map((g) => ({ name: `${g.key} (${g.articles})`, value: g.avgViews })), { label: 'Formato', value: 'Media' })}</div>
</div>
<h3>Cuándo leen (hora de Madrid)</h3>
<div class="daybars hours" role="img" aria-label="Visitas por hora del día">${(report.hourly || []).map((n, i) => html`<span title="${String(i).padStart(2, '0')}:00: ${num(n)} visitas" class="${pct(n / hourMax)}"></span>`)}</div>
<div class="hour-axis"><span>0 h</span><span>6 h</span><span>12 h</span><span>18 h</span><span>23 h</span></div>
<h3>Experimentos automáticos</h3>
<ul class="panel-exp">
<li><strong>Horas de publicación:</strong> ${(exp.publishSlots || []).join(', ') || ctx.site.schedule.publishSlots.join(', ')}. ${exp.publishSlotsReason || ''}</li>
<li><strong>Peso de cada sección al elegir temas:</strong> ${Object.entries(exp.categoryWeights || {}).map(([k, v]) => `${catName(k)} ×${v}`).join(' · ') || 'igual para todas'}</li>
<li><strong>Titulares A/B en portada:</strong> ${headlineRows.length ? `${headlineRows.filter(([, h]) => h.status === 'running').length} en prueba, ${headlineRows.filter(([, h]) => h.status === 'decided').length} decididos` : 'ninguno todavía'}</li>
</ul>
${headlineRows.length ? html`<details><summary>Ver pruebas de titulares</summary><div class="panel-table"><table><thead><tr><th>Artículo</th><th>Estado</th><th>Clics A / B</th><th>Resultado</th></tr></thead><tbody>${headlineRows.map(([slug, h]) => html`<tr><td>${titleOf.get(slug) || slug}</td><td>${h.status === 'decided' ? 'Decidido' : 'En prueba'}</td><td>${num(h.a)} / ${num(h.b)}</td><td>${h.reason}</td></tr>`)}</tbody></table></div></details>` : ''}
${(exp.writerTips || []).length ? html`<h4>Lo que la redacción está aplicando</h4><ul>${exp.writerTips.map((tip) => html`<li>${tip}</li>`)}</ul>` : ''}
${(exp.history || []).length ? html`<details><summary>Historial de cambios automáticos</summary><ul>${exp.history.slice().reverse().map((h) => html`<li>${fmt(h.at)}: ${h.change}</li>`)}</ul></details>` : ''}
<div class="panel-grid">
<div><h4>Dispositivos</h4>${barTable((report.tech?.devices || []).map((d) => ({ name: d.name, value: d.count })), { label: 'Tipo' })}</div>
<div><h4>Países</h4>${barTable((report.tech?.countries || []).map((d) => ({ name: d.name, value: d.count })), { label: 'País' })}</div>
<div><h4>Navegadores</h4>${barTable((report.tech?.browsers || []).map((d) => ({ name: d.name, value: d.count })), { label: 'Navegador' })}</div>
<div><h4>Sistemas</h4>${barTable((report.tech?.systems || []).map((d) => ({ name: d.name, value: d.count })), { label: 'Sistema' })}</div>
</div>
<div class="panel-grid">
<div><h4>Búsquedas en la web</h4>${barTable((report.search || []).map((x) => ({ name: x.term.replace(/-/g, ' '), value: x.count })), { label: 'Búsqueda', value: 'Veces' })}</div>
<div><h4>Fuentes más visitadas desde los artículos</h4>${barTable((report.outbound || []).map((x) => ({ name: x.host, value: x.count })), { label: 'Web', value: 'Clics' })}</div>
<div><h4>Páginas no encontradas (404)</h4>${barTable((report.notFound || []).map((x) => ({ name: x.path, value: x.count })), { label: 'Ruta', value: 'Veces' })}</div>
<div><h4>Velocidad real (Core Web Vitals)</h4>${['lcp', 'cls', 'inp'].some((k) => report.vitals?.[k])
  ? html`<ul>${[['lcp', 'Carga (LCP)'], ['cls', 'Estabilidad (CLS)'], ['inp', 'Respuesta (INP)']].map(([k, l]) => (report.vitals?.[k] ? html`<li>${l}: ${String(report.vitals[k].goodPct)} % bien, ${String(report.vitals[k].poorPct)} % mal (${num(report.vitals[k].samples)} muestras)</li>` : ''))}</ul>`
  : html`<p class="panel-note">Sin muestras todavía.</p>`}</div>
</div>
<p class="panel-note">Los datos completos están en <a href="${repoUrl}/blob/main/data/analytics/report.json" rel="noopener noreferrer" target="_blank">data/analytics/report.json</a>.</p>`;
  } catch {
    return html`<h2>Estadísticas</h2><p class="panel-note">No se pudo mostrar el informe de estadísticas.</p>`;
  }
}

/**
 * Diario de decisiones: qué ha hecho el sistema y por qué, por días (lo más reciente arriba).
 * @param {object[]} entries entradas de readJournal (ya ordenadas, más recientes primero)
 * @param {Set<string>} published slugs publicados (para enlazar solo lo que existe)
 */
export function journalSection(ctx, entries, published = new Set()) {
  try {
    const tz = ctx.site.timezone || 'Europe/Madrid';
    const dayKey = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date(iso));
    const dayLabel = (iso) => new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: tz }).format(new Date(iso));
    const time = (iso) => new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: tz }).format(new Date(iso));
    if (!entries.length) {
      return html`<h2>Diario de decisiones</h2><p class="panel-note">Aquí aparecerá cada paso del sistema con su motivo: temas elegidos y descartados, artículos, publicaciones y cambios automáticos. La primera entrada llegará con la próxima recogida de noticias.</p>`;
    }
    const days = [];
    for (const e of entries.slice(0, 300)) {
      const k = dayKey(e.at);
      if (!days.length || days[days.length - 1].key !== k) days.push({ key: k, label: dayLabel(e.at), items: [] });
      days[days.length - 1].items.push(e);
    }
    const counts = entries.reduce((acc, e) => ({ ...acc, [e.type]: (acc[e.type] || 0) + 1 }), {});
    const item = (e) => html`<li class="j-${e.type}">
<span class="j-time">${time(e.at)}</span>
<span class="j-type">${ENTRY_TYPES[e.type] || e.type}</span>
<div class="j-body"><strong>${e.slug && published.has(e.slug) ? html`<a href="/${e.slug}/">${e.title}</a>` : e.title}</strong>
${e.reason ? html`<p>${e.reason}</p>` : ''}
${e.details?.length ? html`<ul>${e.details.map((d) => html`<li>${d}</li>`)}</ul>` : ''}</div>
</li>`;
    const day = (d) => html`<h3 class="j-day">${d.label} <small>${String(d.items.length)} entradas</small></h3><ol class="journal">${d.items.map(item)}</ol>`;
    return html`<h2>Diario de decisiones</h2>
<p class="panel-note">Todo lo que hace el sistema y por qué, en los últimos 30 días: ${String(counts['tema-elegido'] || 0)} temas elegidos, ${String((counts['tema-descartado'] || 0) + (counts['encargo-descartado'] || 0))} descartados, ${String(counts['articulo-nuevo'] || 0)} artículos, ${String(counts['articulo-actualizado'] || 0)} actualizaciones, ${String(counts.publicado || 0)} publicaciones y ${String(counts.experimento || 0)} cambios automáticos.</p>
${days.slice(0, 3).map(day)}
${days.length > 3 ? html`<details><summary>Ver días anteriores</summary>${days.slice(3).map(day)}</details>` : ''}`;
  } catch {
    return html`<h2>Diario de decisiones</h2><p class="panel-note">No se pudo mostrar el diario.</p>`;
  }
}

/** Bloque estilo GA4: usuarios, sesiones, interacción, embudo, fuente/medio, últimas 24 h y consentimiento. */
export function ga4Block(report) {
  try {
    const g = report?.ga4;
    const h24 = report?.last24h || [];
    const max24 = Math.max(1, ...h24.map((x) => x.views));
    const now24 = h24.length ? h24[h24.length - 1].views : 0;
    const realtime = h24.length
      ? html`<h3>Últimas 24 horas <small class="panel-note">(se actualiza cada hora · esta hora: ${num(now24)} visitas)</small></h3>
<div class="daybars hours" role="img" aria-label="Visitas por hora en las últimas 24 horas">${h24.map((x) => html`<span title="${x.day} ${String(x.hour).padStart(2, '0')}:00: ${num(x.views)} visitas" class="${pct(x.views / max24)}"></span>`)}</div>
<div class="hour-axis"><span>hace 24 h</span><span>hace 12 h</span><span>ahora</span></div>`
      : '';
    if (!g || !g.hasData) {
      return html`${realtime}<h3>Usuarios y sesiones (estilo GA4)</h3><p class="panel-note">Se calculan solo con los visitantes que aceptan las estadísticas en el aviso de cookies. Aún no hay sesiones registradas.${g?.consent?.acceptRate !== null && g?.consent?.acceptRate !== undefined ? ` Aceptan el ${g.consent.acceptRate} % de quienes eligen.` : ''}</p>`;
    }
    const funnelMax = Math.max(1, g.funnel[0]?.count || 0);
    const mins = (s) => (s === null ? '—' : s >= 60 ? `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s` : `${s} s`);
    return html`${realtime}
<h3>Usuarios y sesiones (estilo GA4)</h3>
<p class="panel-note">Solo visitantes que aceptan las estadísticas en el aviso de cookies${g.consent.acceptRate !== null ? ` (aceptan el ${g.consent.acceptRate} %: ${num(g.consent.accepted)} sí, ${num(g.consent.rejected)} no)` : ''}. Las visitas totales de arriba incluyen a todos.</p>
<div class="panel-stats">
<div><strong>${num(g.activeUsersAvgDay)}</strong><span>usuarios activos al día (media 7 días)</span></div>
<div><strong>${num(g.monthUsers)}</strong><span>usuarios este mes · ${num(g.monthNew)} nuevos, ${num(g.monthReturning)} recurrentes</span></div>
<div><strong>${num(g.sessions)}</strong><span>sesiones · ${g.newSessionsPct === null ? '—' : `${g.newSessionsPct} %`} de usuarios nuevos</span></div>
<div><strong>${g.engagementRate === null ? '—' : `${g.engagementRate} %`}</strong><span>tasa de interacción (${num(g.engagedSessions)} sesiones con interacción)</span></div>
<div><strong>${num(g.pagesPerSession)}</strong><span>páginas por sesión</span></div>
<div><strong>${mins(g.avgEngagementSeconds)}</strong><span>tiempo medio de lectura por artículo</span></div>
</div>
<div class="panel-grid">
<div><h4>Embudo</h4>${barTable(g.funnel.map((f) => ({ name: f.step, value: f.count, note: `${Math.round((f.count / funnelMax) * 100)} %` })), { label: 'Paso', value: 'Total' })}</div>
<div><h4>Profundidad de la sesión</h4>${barTable([['1+ páginas', g.depth[1]], ['2+ páginas', g.depth[2]], ['3+ páginas', g.depth[3]], ['5+ páginas', g.depth[5]], ['10+ páginas', g.depth[10]]].map(([name, value]) => ({ name, value })), { label: 'Páginas vistas', value: 'Sesiones' })}</div>
</div>
<h4>Fuente / medio de las sesiones</h4>
<div class="panel-table"><table><thead><tr><th>Fuente / medio</th><th>Sesiones</th><th>Usuarios nuevos</th><th>Con interacción</th><th>Tasa de interacción</th></tr></thead>
<tbody>${g.sourceMedium.map((x) => html`<tr><td>${x.key}</td><td>${num(x.sessions)}</td><td>${num(x.newUsers)}</td><td>${num(x.engaged)}</td><td>${x.engagementRate === null ? '—' : `${x.engagementRate} %`}</td></tr>`)}</tbody></table></div>
<div class="panel-grid">
<div><h4>Páginas de entrada</h4>${barTable(g.landingPages.map((x) => ({ name: x.page.replace(/^articulo-/, ''), value: x.count })), { label: 'Entrada', value: 'Sesiones' })}</div>
<div><h4>Usuarios activos y sesiones por día</h4>${barTable(g.daily.slice(-14).reverse().map((d) => ({ name: d.day, value: d.sessions, note: `${num(d.users)} usuarios` })), { label: 'Día', value: 'Sesiones' })}</div>
</div>`;
  } catch {
    return html`<p class="panel-note">No se pudo mostrar el resumen de usuarios y sesiones.</p>`;
  }
}

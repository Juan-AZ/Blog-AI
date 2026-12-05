// src/build/templates.js
// Plantillas HTML del sitio público. Todas usan html`` (escape automático).

import { html, raw, jsonForScript, truncate } from '../lib/html.js';
import { formatDateEs, toIsoWithOffset } from '../lib/time.js';
import { srcsetOf } from '../lib/images.js';
import { slugify } from '../lib/slug.js';
import { absoluteUrl } from './seo.js';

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
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  dot: '<circle cx="12" cy="12" r="6"/>',
};
const SHORT_NAMES = { 'inteligencia-artificial': 'IA', 'coches-electricos': 'Eléctricos' };

function icon(name) {
  return raw(`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS[name] || ICONS.dot}</svg>`);
}

/** La sección activa: la propia página o la categoría del artículo que se está leyendo. */
function isCurrent(url, currentPath, section) {
  if (url === '/') return currentPath === '/' || /^\/page\/\d+\/$/.test(currentPath || '');
  return currentPath === url || (section && url === `/categoria/${section}/`) || (url !== '/buscar/' && currentPath?.startsWith(url));
}

function navItems(ctx) {
  return [{ url: '/', name: 'Para ti', short: 'Para ti', icon: 'home' }, ...Object.entries(ctx.site.categories).map(([slug, c]) => ({ url: `/categoria/${slug}/`, name: c.name, short: c.short || SHORT_NAMES[slug] || c.name, icon: slug }))];
}

function navLinks(ctx, currentPath, section) {
  return html`<ul>${navItems(ctx).map((i) => html`<li><a href="${i.url}"${raw(isCurrent(i.url, currentPath, section) ? ' aria-current="page"' : '')}>${i.name}</a></li>`)}</ul>`;
}

function tabBar(ctx, currentPath, section) {
  const items = [...navItems(ctx), { url: '/buscar/', name: 'Buscar', short: 'Buscar', icon: 'search' }];
  return html`<nav class="tabs" aria-label="Secciones">${items.map((i) => html`<a href="${i.url}"${raw(isCurrent(i.url, currentPath, section) ? ' aria-current="page"' : '')}>${icon(i.icon)}${i.short}</a>`)}</nav>`;
}

function modeSwitch() {
  return html`<div class="mode" role="group" aria-label="Tema de color">
<button type="button" data-set-mode="light" aria-pressed="false" aria-label="Tema claro" title="Claro">${icon('sun')}</button>
<button type="button" data-set-mode="dark" aria-pressed="false" aria-label="Tema oscuro" title="Oscuro">${icon('moon')}</button>
<button type="button" data-set-mode="system" aria-pressed="true" aria-label="Tema del sistema" title="Sistema">${icon('tecnologia')}</button>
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
${html`<html lang="${p.lang || site.language || 'es'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${truncate(fullTitle, 90)}</title>
<meta name="description" content="${truncate(p.description || site.description, 165)}">
<meta name="robots" content="${robots}">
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
${p.jsonLd ? raw(`<script type="application/ld+json">${jsonForScript(p.jsonLd)}</script>`) : ''}
</head>
<body>
<a class="skip" href="#contenido">Saltar al contenido</a>
<header class="site-header"><div class="wrap bar">
<a class="brand" href="/" aria-label="${site.name}, ir a la portada"><span class="ic" aria-hidden="true">${site.name.slice(0, 2).toLowerCase()}</span><span>${site.name}</span></a>
<nav class="nav" aria-label="Principal">${navLinks(ctx, p.path, p.section)}</nav>
<a class="icon-btn" href="/buscar/" aria-label="Buscar">${icon('search')}</a>
${modeSwitch()}
</div></header>
<main id="contenido">
${raw(p.body)}
</main>
<footer class="site-footer"><div class="wrap">
<div class="cols">
<div><h2>${site.name}</h2><p>${site.tagline}</p></div>
<div><h2>Secciones</h2><ul>${Object.entries(site.categories).map(([slug, c]) => html`<li><a href="/categoria/${slug}/">${c.name}</a></li>`)}</ul></div>
<div><h2>Información</h2><ul>${ctx.pages.map((pg) => html`<li><a href="/${pg.slug}/">${pg.title}</a></li>`)}<li><a href="/feed.xml">RSS</a></li></ul></div>
${ctx.socialLinks.length ? html`<div><h2>Síguenos</h2><ul>${ctx.socialLinks.map((s) => html`<li><a href="${s.url}" rel="me noopener">${s.name}</a></li>`)}</ul></div>` : ''}
</div>
<p class="copy-line">© ${new Date().getFullYear()} ${site.name}. Todos los derechos reservados.</p>
</div></footer>
${tabBar(ctx, p.path, p.section)}
<div class="toast" id="toast" role="status" aria-live="polite"></div>
${(p.scripts || []).map((s) => html`<script src="${s}" defer></script>`)}
</body>
</html>`}`;
}

export function categoryPill(site, slug) {
  const c = site.categories[slug];
  if (!c) return '';
  return html`<a class="pill" href="/categoria/${slug}/">${c.name}</a>`;
}

export function postCard(ctx, post, { heading = 'h2' } = {}) {
  const info = ctx.coverInfo.get(post.slug);
  const date = html`<time datetime="${toIsoWithOffset(post.publishedAt, ctx.site.timezone)}">${formatDateEs(post.publishedAt, ctx.site.timezone)}</time>`;
  const title = html`<a href="/${post.slug}/">${post.title}</a>`;
  return html`<article class="card">
${info ? html`<div class="thumb">${picture(info, '', { sizes: '128px' })}</div>` : ''}
<div class="body">
<div>${categoryPill(ctx.site, post.category)}</div>
${heading === 'h3' ? html`<h3>${title}</h3>` : html`<h2>${title}</h2>`}
<div class="meta">${date}${post._minutes ? html`<span>· ${String(post._minutes)} min</span>` : ''}</div>
</div>
</article>`;
}

export function pager(prev, next) {
  if (!prev && !next) return '';
  return html`<nav class="pager wrap" aria-label="Paginación">
${prev ? html`<a href="${prev}" rel="prev">← Más recientes</a>` : raw('<span></span>')}
${next ? html`<a href="${next}" rel="next">Más antiguos →</a>` : raw('<span></span>')}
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
  return [...map.values()].filter((t) => t.count >= 2).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'es')).slice(0, limit);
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
          return latest ? storyBubble(ctx, `/categoria/${slug}/`, c.name, latest) : '';
        }),
        ...topTags(all, 12).filter((t) => !ctx.site.categories[t.slug]).slice(0, 8).map((t) => storyBubble(ctx, `/etiqueta/${t.slug}/`, t.name, t.post)),
      ]
    : [];
  const featured = page === 1 && first
    ? html`<section class="feat" aria-label="Destacado">
<a class="thumb" href="/${first.slug}/" tabindex="-1" aria-hidden="true">${picture(ctx.coverInfo.get(first.slug), '', { sizes: '(max-width: 820px) 100vw, 610px', eager: true })}</a>
<div class="in">
<div>${categoryPill(ctx.site, first.category)}</div>
<h2><a href="/${first.slug}/">${first.title}</a></h2>
${first.excerpt ? html`<p class="quick"><b>En 30 segundos</b>${first.excerpt}</p>` : ''}
<div class="meta"><time datetime="${toIsoWithOffset(first.publishedAt, ctx.site.timezone)}">${formatDateEs(first.publishedAt, ctx.site.timezone)}</time>${first._minutes ? html`<span>· ${String(first._minutes)} min de lectura</span>` : ''}</div>
</div>
</section>`
    : '';
  const list = page === 1 ? rest : posts;
  return html`<div class="wrap">
<section class="hi"><h1>${page === 1 ? ctx.site.tagline : `Últimas noticias · Página ${page}`}</h1>${page === 1 ? html`<p>Lo que se mueve hoy en inteligencia artificial, tecnología y coches eléctricos.</p>` : ''}</section>
${stories.length ? html`<nav class="stories" aria-label="Secciones y temas">${stories}</nav>` : ''}
${featured}
${posts.length === 0 ? html`<p>Todavía no hay artículos publicados.</p>` : ''}
${list.length ? html`<div class="sec-h"><h2>${page === 1 ? 'Para ti' : 'Más noticias'}</h2></div><section class="feed" aria-label="Últimos artículos">${list.map((p) => postCard(ctx, p))}</section>` : ''}
</div>
${pager(prev, next)}`;
}

export function archiveBody(ctx, { title, description, posts, prev, next, crumbs, total, chipsFrom, path: current }) {
  const chips = chipsFrom ? topTags(chipsFrom, 12) : [];
  return html`<div class="wrap">
${crumbs ? breadcrumbs(crumbs) : ''}
<section class="chead">${typeof total === 'number' ? html`<span class="pill">${String(total)} ${total === 1 ? 'noticia' : 'noticias'}</span>` : ''}<h1 class="page-title">${title}</h1>${description ? html`<p>${description}</p>` : ''}</section>
${chips.length ? html`<nav class="chips" aria-label="Temas de esta sección">${chips.map((t) => html`<a href="/etiqueta/${t.slug}/"${raw(current === `/etiqueta/${t.slug}/` ? ' aria-current="page"' : '')}>${t.name}</a>`)}</nav>` : ''}
${posts.length === 0 ? html`<p>No hay artículos todavía.</p>` : ''}
<section class="feed">${posts.map((p) => postCard(ctx, p))}</section>
</div>
${pager(prev, next)}`;
}

export function breadcrumbs(items) {
  return html`<nav class="crumbs" aria-label="Migas de pan"><ol>${items.map((it, i) => (i === items.length - 1 ? html`<li aria-current="page">${it.name}</li>` : html`<li><a href="${it.url}">${it.name}</a></li>`))}</ol></nav>`;
}

function shareLinks(site, url, title) {
  const u = encodeURIComponent(url);
  const t = encodeURIComponent(title);
  const links = [
    { name: 'X', href: `https://x.com/intent/post?text=${t}&url=${u}` },
    { name: 'LinkedIn', href: `https://www.linkedin.com/sharing/share-offsite/?url=${u}` },
    { name: 'Facebook', href: `https://www.facebook.com/sharer/sharer.php?u=${u}` },
    { name: 'WhatsApp', href: `https://wa.me/?text=${t}%20${u}` },
    { name: 'Telegram', href: `https://t.me/share/url?url=${u}&text=${t}` },
  ];
  return html`<div class="share" aria-label="Compartir"><strong>Compartir:</strong>${links.map((l) => html`<a href="${l.href}" rel="noopener noreferrer nofollow" target="_blank">${l.name}</a>`)}</div>`;
}

export function articleBody(ctx, post, { contentHtml, toc, minutes, infographic, related, url }) {
  const { site } = ctx;
  const cat = site.categories[post.category];
  const author = site.authors[post.author] || site.authors[site.defaultAuthor];
  const coverInfo = ctx.coverInfo.get(post.slug);
  const modified = post.updatedAt && new Date(post.updatedAt) - new Date(post.publishedAt) > 3600_000;
  const infographicHtml = infographic
    ? html`<figure class="infografia">
<img src="${infographic.src}" alt="${infographic.title}" width="${infographic.width}" height="${infographic.height}" loading="lazy" decoding="async">
<details><summary>Ver datos de la infografía</summary>
<table><caption>${infographic.title}</caption><thead><tr><th scope="col">Concepto</th><th scope="col">Valor${infographic.unit ? ` (${infographic.unit})` : ''}</th></tr></thead>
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

  const initials = String(author?.name || site.name).replace(/^Redacción\s+/i, '').slice(0, 2).toUpperCase();
  return html`<div class="article wrap">
${breadcrumbs([{ name: 'Portada', url: '/' }, { name: cat?.name || 'Artículos', url: `/categoria/${post.category}/` }, { name: truncate(post.title, 60), url: `/${post.slug}/` }])}
<article class="art">
${coverInfo ? html`<figure class="cover">${picture(coverInfo, post.cover?.alt || post.title, { sizes: '(max-width: 800px) 100vw, 760px', eager: true })}${post.cover?.caption || post.cover?.credit ? html`<figcaption>${post.cover.caption}${post.cover.caption && post.cover.credit ? ' · ' : ''}${post.cover.credit}</figcaption>` : ''}</figure>` : ''}
<div class="in">
<header>
<div>${categoryPill(site, post.category)}</div>
<h1>${post.title}</h1>
${post.excerpt ? html`<p class="lead">${post.excerpt}</p>` : ''}
<div class="who"><span class="av" aria-hidden="true">${initials}</span><div><strong><a href="/autor/${post.author}/" rel="author">${author.name}</a></strong>
<div class="meta"><time datetime="${toIsoWithOffset(post.publishedAt, site.timezone)}">${formatDateEs(post.publishedAt, site.timezone)}</time>${modified ? html`<span>· Actualizado el <time datetime="${toIsoWithOffset(post.updatedAt, site.timezone)}">${formatDateEs(post.updatedAt, site.timezone)}</time></span>` : ''}<span>· ${String(minutes)} min de lectura</span></div></div>
<button type="button" class="copy" data-copy data-url="${url}">Copiar enlace</button></div>
</header>
${toc.length >= 2 ? html`<nav class="keys" aria-label="Contenido del artículo"><b>Lo que vas a leer</b><ol>${toc.map((h) => html`<li class="l${String(h.level)}"><a href="#${h.id}">${h.text}</a></li>`)}</ol></nav>` : ''}
<div class="content">${raw(bodyHtml)}</div>
${post.faq?.length ? html`<section class="box faq"><h2>Preguntas frecuentes</h2>${post.faq.map((f) => html`<details><summary>${f.q}</summary><p>${f.a}</p></details>`)}</section>` : ''}
${post.sources?.length ? html`<section class="box"><h2>Fuentes consultadas</h2><ul>${post.sources.map((s) => html`<li><a href="${s.url}" rel="noopener noreferrer nofollow" target="_blank">${s.title || s.url}</a>${s.name ? html` · ${s.name}` : ''}</li>`)}</ul></section>` : ''}
${post.tags.length ? html`<div class="tags">${post.tags.map((t) => html`<a class="pill" href="/etiqueta/${slugify(t)}/" rel="tag">#${t}</a>`)}</div>` : ''}
${shareLinks(site, url, post.title)}
${post.origin === 'auto' ? html`<p class="disclosure">Este artículo ha sido elaborado por la redacción de ${site.name} con ayuda de herramientas de inteligencia artificial, a partir de las fuentes citadas, y está sujeto a revisión editorial.</p>` : ''}
</div>
</article>
</div>
${related.length ? html`<section class="related wrap" aria-label="Artículos relacionados"><div class="sec-h"><h2>Te puede interesar</h2><a href="/categoria/${post.category}/">Ver más</a></div><div class="feed">${related.map((p) => postCard(ctx, p, { heading: 'h3' }))}</div></section>` : ''}`;
}

export function staticPageBody(ctx, page, contentHtml) {
  return html`<div class="wrap">${breadcrumbs([{ name: 'Portada', url: '/' }, { name: page.title, url: `/${page.slug}/` }])}
<article class="prose">
<h1 class="page-title">${page.title}</h1>
<div class="content">${raw(contentHtml)}</div>
</article></div>`;
}

export function searchBody() {
  return html`<div class="wrap"><div class="prose">
<h1 class="page-title">Buscar</h1>
<form id="search-form" class="search-form" role="search" action="/buscar/" method="get">
<label for="q" class="skip">Términos de búsqueda</label>
<input id="q" name="q" type="search" placeholder="Busca noticias: IA, Tesla, chips…" autocomplete="off" maxlength="100" required>
<button type="submit">Buscar</button>
</form>
<p id="search-status" role="status" aria-live="polite"></p>
<ul id="results" class="results"></ul>
<noscript><p>El buscador necesita JavaScript. También puedes navegar por <a href="/">la portada</a> o por secciones.</p></noscript>
</div></div>`;
}

export function notFoundBody(ctx, latest) {
  return html`<div class="wrap"><div class="prose">
<h1 class="page-title">Página no encontrada</h1>
<p>Lo sentimos, la página que buscas no existe o se ha movido.</p>
<p><a class="btn" href="/">Volver a la portada</a> <a href="/buscar/">Ir al buscador</a></p>
${latest.length ? html`<h2>Últimas noticias</h2><ul>${latest.map((p) => html`<li><a href="/${p.slug}/">${p.title}</a></li>`)}</ul>` : ''}
</div></div>`;
}

/**
 * Página de control (/panel/): estado del blog de un vistazo y accesos directos para gestionarlo
 * con la cuenta de GitHub del dueño (editar artículos, lanzar tareas). No muestra nada que no sea
 * ya público en el repositorio, y no se indexa.
 */
export function controlPanelBody(ctx, data) {
  const { site } = ctx;
  const { rows, briefs, avgScore, builtAt, repoUrl, queueSize } = data;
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
<thead><tr><th>SEO</th><th>Título</th><th>Estado</th><th>Fecha</th><th>Acciones</th></tr></thead>
<tbody>
${rows.map(
  (r) => html`<tr>
<td><span class="seo ${grade(r.score)}" title="${r.tips || 'Cumple todas las comprobaciones'}">${String(r.score)}</span></td>
<td>${r.status === 'published' ? html`<a href="/${r.slug}/">${r.title}</a>` : r.title}${r.tips ? html`<div class="panel-tip">Para subir la nota: ${r.tips}</div>` : ''}</td>
<td><span class="state ${r.status}">${statusLabel[r.status] || r.status}</span></td>
<td>${fmt(r.date)}</td>
<td><a href="${repoUrl}/edit/main/content/posts/${r.slug}.json" rel="noopener noreferrer" target="_blank">Editar</a></td>
</tr>`,
)}
</tbody></table></div>
${briefs.length ? html`<h2>Temas pendientes de redactar</h2><ul class="panel-briefs">${briefs.map((b) => html`<li>${b}</li>`)}</ul>` : ''}
</div>`;
}

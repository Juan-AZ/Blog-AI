// src/build/templates.js
// Plantillas HTML del sitio público. Todas usan html`` (escape automático).

import { html, raw, jsonForScript, truncate } from '../lib/html.js';
import { formatDateEs, toIsoWithOffset } from '../lib/time.js';
import { srcsetOf } from '../lib/images.js';
import { slugify } from '../lib/slug.js';
import { absoluteUrl } from './seo.js';
import { utmUrl } from '../lib/utm.js';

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

function navLinks(ctx, currentPath) {
  const items = [{ url: '/', name: 'Portada' }, ...Object.entries(ctx.site.categories).map(([slug, c]) => ({ url: `/categoria/${slug}/`, name: c.name })), { url: '/buscar/', name: 'Buscar' }];
  return html`<ul>${items.map((i) => html`<li><a href="${i.url}"${raw(currentPath === i.url ? ' aria-current="page"' : '')}>${i.name}</a></li>`)}</ul>`;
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
  if (pth === '/buscar/') return 'search';
  if (pth === '/' || /^\/pagina\/\d+\/$/.test(pth)) return 'home';
  if (/^\/(categoria|etiqueta|autor)\//.test(pth)) return 'archive';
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
<meta name="theme-color" content="#4f46e5">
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
<body data-gt="${pageType(p)}"${p.article ? raw(` data-slug="${String(p.path).replace(/[^a-z0-9-]/g, '')}"`) : ''}>
<a class="skip" href="#contenido">Saltar al contenido</a>
<header class="site-header"><div class="wrap">
<a class="brand" href="/" aria-label="${site.name}, ir a la portada">${site.name}<span>.</span></a>
<nav class="nav" aria-label="Principal">${navLinks(ctx, p.path)}</nav>
<details class="menu"><summary aria-label="Abrir menú">Menú</summary><nav aria-label="Menú móvil">${navLinks(ctx, p.path)}</nav></details>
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
<p>© ${new Date().getFullYear()} ${site.name}. Todos los derechos reservados.</p>
</div></footer>
${(p.scripts || []).map((s) => html`<script src="${s}" defer></script>`)}
${ctx.analytics?.endpoint ? html`<script src="/assets/gt.js" data-gc="${ctx.analytics.endpoint}" data-vitals="${String(ctx.analytics.vitalsSample)}" defer></script>` : ''}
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
  const title = titleLink(ctx, post);
  return html`<article class="card">
${info ? html`<a class="thumb" href="/${post.slug}/" tabindex="-1" aria-hidden="true">${picture(info, '', { sizes: '(max-width: 680px) 100vw, 380px' })}</a>` : ''}
<div class="body">
<div class="meta">${categoryPill(ctx.site, post.category)} ${date}</div>
${heading === 'h3' ? html`<h3>${title}</h3>` : html`<h2>${title}</h2>`}
<p>${truncate(post.excerpt, 180)}</p>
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

export function homeBody(ctx, posts, { page, prev, next }) {
  const [first, ...rest] = posts;
  const featured = page === 1 && first
    ? html`<section class="featured" aria-label="Destacado">
<a class="thumb" href="/${first.slug}/" tabindex="-1" aria-hidden="true">${picture(ctx.coverInfo.get(first.slug), '', { sizes: '(max-width: 860px) 100vw, 680px', eager: true })}</a>
<div>
<div class="meta">${categoryPill(ctx.site, first.category)} <time datetime="${toIsoWithOffset(first.publishedAt, ctx.site.timezone)}">${formatDateEs(first.publishedAt, ctx.site.timezone)}</time></div>
<h2>${titleLink(ctx, first)}</h2>
<p class="lead">${first.excerpt}</p>
</div>
</section>`
    : '';
  const list = page === 1 ? rest : posts;
  return html`<div class="wrap">
<section class="hero"><h1 class="page-title">${page === 1 ? ctx.site.tagline : `Últimas noticias · Página ${page}`}</h1></section>
${featured}
${posts.length === 0 ? html`<p>Todavía no hay artículos publicados.</p>` : ''}
<section class="grid" aria-label="Últimos artículos">${list.map((p) => postCard(ctx, p))}</section>
</div>
${pager(prev, next)}`;
}

export function archiveBody(ctx, { title, description, posts, prev, next, crumbs }) {
  return html`<div class="wrap">
${crumbs ? breadcrumbs(crumbs) : ''}
<section class="hero"><h1 class="page-title">${title}</h1>${description ? html`<p class="lead">${description}</p>` : ''}</section>
${posts.length === 0 ? html`<p>No hay artículos todavía.</p>` : ''}
<section class="grid">${posts.map((p) => postCard(ctx, p))}</section>
</div>
${pager(prev, next)}`;
}

export function breadcrumbs(items) {
  return html`<nav class="crumbs" aria-label="Migas de pan"><ol>${items.map((it, i) => (i === items.length - 1 ? html`<li aria-current="page">${it.name}</li>` : html`<li><a href="${it.url}">${it.name}</a></li>`))}</ol></nav>`;
}

function shareLinks(site, url, title, slug = '') {
  const t = encodeURIComponent(title);
  const u = (net) => encodeURIComponent(utmUrl(url, { source: net, medium: 'share', campaign: slug }));
  const links = [
    { net: 'x', name: 'X', href: `https://x.com/intent/post?text=${t}&url=${u('x')}` },
    { net: 'linkedin', name: 'LinkedIn', href: `https://www.linkedin.com/sharing/share-offsite/?url=${u('linkedin')}` },
    { net: 'facebook', name: 'Facebook', href: `https://www.facebook.com/sharer/sharer.php?u=${u('facebook')}` },
    { net: 'whatsapp', name: 'WhatsApp', href: `https://wa.me/?text=${t}%20${u('whatsapp')}` },
    { net: 'telegram', name: 'Telegram', href: `https://t.me/share/url?url=${u('telegram')}&text=${t}` },
  ];
  return html`<div class="share" aria-label="Compartir"><strong>Compartir:</strong>${links.map((l) => html`<a href="${l.href}" data-net="${l.net}" rel="noopener noreferrer nofollow" target="_blank">${l.name}</a>`)}</div>`;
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

  return html`<article class="article wrap">
${breadcrumbs([{ name: 'Portada', url: '/' }, { name: cat?.name || 'Artículos', url: `/categoria/${post.category}/` }, { name: truncate(post.title, 60), url: `/${post.slug}/` }])}
<header>
<div class="meta">${categoryPill(site, post.category)}</div>
<h1>${post.title}</h1>
${post.excerpt ? html`<p class="lead">${post.excerpt}</p>` : ''}
<div class="meta">
<span>Por <a href="/autor/${post.author}/" rel="author">${author.name}</a></span>
<span>·</span>
<time datetime="${toIsoWithOffset(post.publishedAt, site.timezone)}">${formatDateEs(post.publishedAt, site.timezone)}</time>
${modified ? html`<span>· Actualizado el <time datetime="${toIsoWithOffset(post.updatedAt, site.timezone)}">${formatDateEs(post.updatedAt, site.timezone)}</time></span>` : ''}
<span>· ${String(minutes)} min de lectura</span>
</div>
</header>
${coverInfo ? html`<figure class="cover">${picture(coverInfo, post.cover?.alt || post.title, { sizes: '(max-width: 780px) 100vw, 740px', eager: true })}${post.cover?.caption || post.cover?.credit ? html`<figcaption>${post.cover.caption}${post.cover.caption && post.cover.credit ? ' · ' : ''}${post.cover.credit}</figcaption>` : ''}</figure>` : ''}
${toc.length >= 3 ? html`<details class="toc" open><summary>Contenido del artículo</summary><ol>${toc.map((h) => html`<li class="l${String(h.level)}"><a href="#${h.id}">${h.text}</a></li>`)}</ol></details>` : ''}
<div class="content">${raw(bodyHtml)}</div>
${post.faq?.length ? html`<section class="box faq"><h2>Preguntas frecuentes</h2>${post.faq.map((f) => html`<details><summary>${f.q}</summary><p>${f.a}</p></details>`)}</section>` : ''}
${post.sources?.length ? html`<section class="box"><h2>Fuentes consultadas</h2><ul>${post.sources.map((s) => html`<li><a href="${s.url}" rel="noopener noreferrer nofollow" target="_blank">${s.title || s.url}</a>${s.name ? html` · ${s.name}` : ''}</li>`)}</ul></section>` : ''}
${post.tags.length ? html`<div class="tags">${post.tags.map((t) => html`<a class="pill" href="/etiqueta/${slugify(t)}/" rel="tag">#${t}</a>`)}</div>` : ''}
${shareLinks(site, url, post.title, post.slug)}
${post.origin === 'auto' ? html`<p class="disclosure">Este artículo ha sido elaborado por la redacción de ${site.name} con ayuda de herramientas de inteligencia artificial, a partir de las fuentes citadas, y está sujeto a revisión editorial.</p>` : ''}
</article>
${related.length ? html`<section class="related wrap" aria-label="Artículos relacionados"><h2>También te puede interesar</h2><div class="grid">${related.map((p) => postCard(ctx, p, { heading: 'h3' }))}</div></section>` : ''}`;
}

export function staticPageBody(ctx, page, contentHtml) {
  return html`<article class="prose wrap">
${breadcrumbs([{ name: 'Portada', url: '/' }, { name: page.title, url: `/${page.slug}/` }])}
<h1 class="page-title">${page.title}</h1>
<div class="content">${raw(contentHtml)}</div>
</article>`;
}

export function searchBody() {
  return html`<div class="prose wrap">
<h1 class="page-title">Buscar</h1>
<form id="search-form" class="search-form" role="search" action="/buscar/" method="get">
<label for="q" class="skip">Términos de búsqueda</label>
<input id="q" name="q" type="search" placeholder="Busca noticias: IA, Tesla, chips…" autocomplete="off" maxlength="100" required>
<button type="submit">Buscar</button>
</form>
<p id="search-status" role="status" aria-live="polite"></p>
<ul id="results" class="results"></ul>
<noscript><p>El buscador necesita JavaScript. También puedes navegar por <a href="/">la portada</a> o por secciones.</p></noscript>
</div>`;
}

export function notFoundBody(ctx, latest) {
  return html`<div class="prose wrap">
<h1 class="page-title">Página no encontrada</h1>
<p>Lo sentimos, la página que buscas no existe o se ha movido.</p>
<p><a class="btn" href="/">Volver a la portada</a> <a href="/buscar/">Ir al buscador</a></p>
${latest.length ? html`<h2>Últimas noticias</h2><ul>${latest.map((p) => html`<li><a href="/${p.slug}/">${p.title}</a></li>`)}</ul>` : ''}
</div>`;
}

/**
 * Página de control (/panel/): estado del blog de un vistazo y accesos directos para gestionarlo
 * con la cuenta de GitHub del dueño (editar artículos, lanzar tareas). No muestra nada que no sea
 * ya público en el repositorio, y no se indexa.
 */
export function controlPanelBody(ctx, data) {
  const { site } = ctx;
  const { rows, briefs, avgScore, builtAt, repoUrl, queueSize, report } = data;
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
<p class="panel-note">Informe del ${fmt(report.generatedAt)}. Sin cookies ni datos personales. Datos en directo en <a href="${report.dashboard || a.dashboard}" rel="noopener noreferrer" target="_blank">GoatCounter</a>.</p>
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

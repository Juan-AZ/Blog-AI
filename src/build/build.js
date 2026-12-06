// src/build/build.js
// Generador del sitio estático. Produce dist/ con HTML, imágenes optimizadas, feeds,
// sitemaps, robots.txt, cabeceras de seguridad e índice de búsqueda.

import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { PATHS, ensureDir, writeFileAtomic, safeJoin, shortHash, fileExists } from '../lib/fsutil.js';
import { getSiteConfig } from '../lib/config.js';
import { listPosts, listPages, publishedPosts, normalizeMediaPath } from '../lib/posts.js';
import { renderMarkdown, extractImageSources, readingStats } from '../lib/markdown.js';
import { processResponsive, makeOgImage, srcsetOf } from '../lib/images.js';
import { renderInfographicSvg } from '../lib/infographic.js';
import { buildCoverSvg } from '../lib/cover.js';
import { slugify } from '../lib/slug.js';
import { toIsoWithOffset } from '../lib/time.js';
import { truncate } from '../lib/html.js';
import { createLogger } from '../lib/log.js';
import { scoreArticle } from '../lib/seo-score.js';
import * as T from './templates.js';
import * as SEO from './seo.js';
import { buildRss, buildSitemaps, buildNewsSitemap, buildRobots, buildCsp, buildHeadersFile } from './feeds.js';
import { analyticsSettings, readReport } from '../analytics/state.js';
import { readJournal } from '../lib/journal.js';
import { adsSettings, adsTxt, applyAdsBlocks, adsenseReadiness } from '../lib/monetization.js';
import { t, routes, categoryPath, categorySlug, tagPath, authorPath, searchPath, pagePath as rolePath, intlLocale, langOf } from '../lib/i18n.js';

const log = createLogger('build');
const ASSETS_DIR = path.join(PATHS.root, 'src', 'build', 'assets');
const MEDIA_CACHE = path.join(PATHS.cache, 'media');

// Prefijo de ruta cuando el sitio no vive en la raíz del dominio
// (por ejemplo https://usuario.github.io/Blog-AI → "/Blog-AI"). Vacío en un dominio propio.
let BASE_PATH = '';

/** Calcula el prefijo de ruta a partir de site.url ("" si está en la raíz). */
export function basePathOf(siteUrl) {
  try {
    return new URL(siteUrl).pathname.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

/** Antepone el prefijo a las rutas absolutas del HTML (href, src, action, srcset). */
export function applyBasePath(htmlText, base = BASE_PATH) {
  const text = String(htmlText);
  if (!base) return text;
  return text
    .replace(/(\s(?:href|src|action|poster)=")\/(?!\/)/g, `$1${base}/`)
    .replace(/(\s(?:srcset|imagesrcset)=")([^"]*)"/g, (m, attr, value) => {
      const fixed = value
        .split(',')
        .map((part) => part.replace(/^(\s*)\/(?!\/)/, `$1${base}/`))
        .join(',');
      return `${attr}${fixed}"`;
    });
}

async function writePage(dist, urlPath, content) {
  const clean = urlPath.replace(/^\/+|\/+$/g, '');
  const file = clean ? safeJoin(dist, clean, 'index.html') : path.join(dist, 'index.html');
  await writeFileAtomic(file, applyBasePath(content));
}

/** Escribe la página de control /panel/ (noindex) con el estado del blog. */
async function writeControlPanel(dist, ctx, site, allPosts, now, allPages = []) {
  try {
    const rows = allPosts
      .map((p) => {
        const { score, checks } = scoreArticle(p, { siteUrl: site.url });
        const tips = checks.filter((c) => !c.ok).slice(0, 3).map((c) => c.tip).join(' ');
        return { slug: p.slug, title: p.title, author: p.author, status: p.status, score, tips, date: p.status === 'scheduled' ? p.publishAt : p.publishedAt || p.updatedAt };
      })
      .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
    const briefs = [];
    for (const file of (await fs.readdir(PATHS.briefs).catch(() => [])).filter((f) => f.endsWith('.json'))) {
      try {
        const brief = JSON.parse(await fs.readFile(path.join(PATHS.briefs, file), 'utf8'));
        if (brief?.topic?.title) briefs.push(String(brief.topic.title));
      } catch {
        // Encargo ilegible: se omite del panel.
      }
    }
    let queueSize = 0;
    try {
      queueSize = (JSON.parse(await fs.readFile(path.join(PATHS.queue, 'items.json'), 'utf8')).items || []).length;
    } catch {
      queueSize = 0;
    }
    // Estado de Google Search Console (lo escribe `node src/cli.js gsc` en data/gsc/status.json).
    let gsc = null;
    try {
      const raw = JSON.parse(await fs.readFile(path.join(PATHS.data, 'gsc', 'status.json'), 'utf8'));
      const bySlug = new Map();
      for (const [url, info] of Object.entries(raw.pages || {})) {
        try {
          const segs = new URL(url).pathname.split('/').filter(Boolean);
          const slug = segs.length > basePathOf(site.url).split('/').filter(Boolean).length ? segs[segs.length - 1] : '';
          bySlug.set(slug, info);
        } catch {
          // URL inválida en el fichero de estado: se ignora.
        }
      }
      for (const r of rows) r.gsc = r.status === 'published' ? bySlug.get(r.slug) || null : null;
      gsc = { ...raw, home: bySlug.get('') || null };
    } catch {
      gsc = null;
    }
    const avgScore = rows.length ? Math.round(rows.reduce((a, r) => a + r.score, 0) / rows.length) : 0;
    const repo = process.env.GITHUB_REPOSITORY || site.repository || '';
    const repoUrl = /^[\w.-]+\/[\w.-]+$/.test(repo) ? `https://github.com/${repo}` : 'https://github.com';
    const report = await readReport();
    const journalEntries = await readJournal({ days: 30, now });
    const published = new Set(allPosts.filter((p) => p.status === 'published').map((p) => p.slug));
    let readiness = null;
    try {
      readiness = adsenseReadiness(site, allPosts, allPages, now);
    } catch (err) {
      log.warn(`No se pudo calcular la preparación para AdSense: ${err.message}`);
    }
    const body = String(T.controlPanelBody(ctx, { rows, briefs, avgScore, builtAt: now.toISOString(), repoUrl, queueSize, report, journalEntries, published, readiness, gsc }));
    await writePage(dist, '/panel/', T.layout(ctx, { path: '/panel/', title: 'Panel de control', description: '', noindex: true, body }));
  } catch (err) {
    log.warn(`No se pudo generar el panel de control: ${err.message}`);
  }
}

/** Procesa una imagen de content/media a variantes en caché y devuelve la info pública. */
async function processMedia(relPath, cacheMap) {
  const rel = normalizeMediaPath(relPath);
  if (cacheMap.has(rel)) return cacheMap.get(rel);
  const source = safeJoin(PATHS.media, rel);
  if (!(await fileExists(source))) {
    log.warn(`Imagen no encontrada: content/media/${rel}`);
    cacheMap.set(rel, null);
    return null;
  }
  const st = await fs.stat(source);
  const dir = path.dirname(rel) === '.' ? '' : path.dirname(rel);
  const base = `${path.basename(rel, path.extname(rel))}-${shortHash(`${rel}:${st.size}:${st.mtimeMs}`, 8)}`;
  const outDir = safeJoin(MEDIA_CACHE, dir);
  const info = await processResponsive(source, outDir, `/media${dir ? `/${dir}` : ''}`, base);
  info.source = source;
  info.base = base;
  info.dir = dir;
  cacheMap.set(rel, info);
  return info;
}

function escapeXml(v) {
  return String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);
}

async function buildBrandAssets(site, dist) {
  // Logo de marca: círculo verde con "GO", igual que en la cabecera y la firma de los artículos.
  const mark = escapeXml(site.name.trim().slice(0, 2).toUpperCase() || 'GO');
  const circle = (bg) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${bg ? `<rect width="512" height="512" fill="${bg}"/>` : ''}<circle cx="256" cy="256" r="${bg ? 220 : 256}" fill="#0b8a55"/><text x="256" y="${bg ? 322 : 330}" text-anchor="middle" font-family="'Plus Jakarta Sans', Inter, 'DejaVu Sans', Arial, sans-serif" font-size="${bg ? 180 : 210}" font-weight="800" fill="#ffffff">${mark}</text></svg>`;
  const svg = circle('');
  // iOS no admite transparencia en el icono de inicio: círculo sobre el fondo claro de la web.
  const appleSvg = circle('#f1f8f4');
  const assets = path.join(dist, 'assets');
  await ensureDir(assets);
  await writeFileAtomic(path.join(dist, 'favicon.svg'), svg);
  const buf = Buffer.from(svg);
  await sharp(buf).resize(512, 512).png().toFile(path.join(assets, 'logo.png'));
  await sharp(Buffer.from(appleSvg)).resize(180, 180).png().toFile(path.join(assets, 'apple-touch-icon.png'));
  await sharp(buf).resize(192, 192).png().toFile(path.join(assets, 'icon-192.png'));
  await sharp(buf).resize(32, 32).png().toFile(path.join(assets, 'favicon-32.png'));
  // Los navegadores aceptan PNG servido como /favicon.ico; evita 404 en cada visita.
  await sharp(buf).resize(32, 32).png().toFile(path.join(dist, 'favicon.ico'));
  // Imagen social por defecto con el mismo estándar visual que las portadas (red neuronal).
  const ogSvg = buildCoverSvg({ title: site.tagline || site.name, categorySlug: 'inteligencia-artificial', categoryName: site.name, siteName: site.name, seed: 'og-default', motif: 'brain' });
  await sharp(Buffer.from(ogSvg)).resize(1200, 630, { fit: 'cover', position: 'centre' }).jpeg({ quality: 85, mozjpeg: true }).toFile(path.join(assets, 'og-default.jpg'));
  const manifest = {
    name: site.name,
    short_name: site.name.slice(0, 12),
    description: site.description,
    lang: langOf(site),
    start_url: `${BASE_PATH}/`,
    display: 'standalone',
    background_color: '#f1f8f4',
    theme_color: '#0b8a55',
    icons: [
      { src: `${BASE_PATH}/assets/icon-192.png`, sizes: '192x192', type: 'image/png' },
      { src: `${BASE_PATH}/assets/logo.png`, sizes: '512x512', type: 'image/png' },
    ],
  };
  await writeFileAtomic(path.join(dist, 'site.webmanifest'), JSON.stringify(manifest));
}

/**
 * Redirecciones de URL antiguas (config/redirects.json: { "/ruta-vieja/": "/ruta-nueva/" }).
 * GitHub Pages no admite redirecciones del servidor: se escribe en cada ruta vieja una página mínima
 * con canonical a la nueva, noindex y meta refresh inmediato (Google la trata como redirección).
 * Nunca pisa una página real ni redirige a una ruta que no exista.
 * @returns {Promise<number>} redirecciones escritas
 */
export async function writeRedirects(dist, site, posts = []) {
  let map = {};
  try {
    map = JSON.parse(await fs.readFile(path.join(PATHS.root, 'config', 'redirects.json'), 'utf8'));
  } catch (err) {
    if (err.code !== 'ENOENT') log.warn(`config/redirects.json ilegible: ${err.message}`);
    return 0;
  }
  const live = new Set(posts.map((p) => `/${p.slug}/`));
  let count = 0;
  for (const [from, to] of Object.entries(map || {})) {
    try {
      if (from.startsWith('_') || typeof to !== 'string') continue;
      if (!/^\/[a-z0-9/-]*\/$/.test(from) || !/^\/[a-z0-9/-]*\/?$/.test(to) || from === to) {
        log.warn(`Redirección ignorada (ruta no válida): ${from} → ${to}`);
        continue;
      }
      if (live.has(from)) continue;
      const target = safeJoin(dist, from.replace(/^\/+|\/+$/g, ''), 'index.html');
      if (await fileExists(target)) continue;
      const dest = SEO.absoluteUrl(site, to);
      const page = `<!doctype html>\n<html lang="${langOf(site)}"><head><meta charset="utf-8"><title>${site.name}</title><link rel="canonical" href="${dest}"><meta name="robots" content="noindex, follow"><meta http-equiv="refresh" content="0; url=${dest}"></head><body><p><a href="${dest}">${dest}</a></p></body></html>\n`;
      await writeFileAtomic(target, page);
      count += 1;
    } catch (err) {
      log.warn(`No se pudo escribir la redirección ${from}: ${err.message}`);
    }
  }
  return count;
}

function paginate(items, perPage) {
  const pages = [];
  for (let i = 0; i < Math.max(items.length, 1); i += perPage) pages.push(items.slice(i, i + perPage));
  return pages;
}

function pagePath(basePath, n) {
  return n === 1 ? basePath : `${basePath}page/${n}/`;
}

/** Artículos relacionados por categoría y etiquetas compartidas. */
function relatedPosts(post, all, limit = 3) {
  const tags = new Set(post.tags.map((t) => slugify(t)));
  return all
    .filter((p) => p.id !== post.id)
    .map((p) => ({ p, score: (p.category === post.category ? 2 : 0) + p.tags.filter((t) => tags.has(slugify(t))).length * 3 }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || new Date(b.p.publishedAt) - new Date(a.p.publishedAt))
    .slice(0, limit)
    .map((x) => x.p);
}

/**
 * Construye el sitio completo.
 * @param {{now?: Date}} [options]
 * @returns {Promise<{pages: number, posts: number, dist: string}>}
 */
export async function build(options = {}) {
  const started = Date.now();
  const now = options.now || new Date();
  const site = await getSiteConfig();
  const dist = PATHS.dist;
  const siteHost = new URL(site.url).host;
  BASE_PATH = basePathOf(site.url);

  const allPosts = await listPosts();
  const posts = publishedPosts(allPosts, now);
  const allPages = await listPages();
  const pages = allPages.filter((p) => p.status !== 'draft');
  log.info(`Artículos publicados: ${posts.length} (de ${allPosts.length}); páginas: ${pages.length}`);

  await fs.rm(dist, { recursive: true, force: true });
  await ensureDir(dist);

  // Las url(/assets/...) del CSS van en línea y applyBasePath no las ve: se ajustan aquí, antes del hash CSP.
  const css = (await fs.readFile(path.join(ASSETS_DIR, 'style.css'), 'utf8')).replaceAll('url(/assets/', `url(${BASE_PATH}/assets/`);
  const styleHash = `sha256-${crypto.createHash('sha256').update(css).digest('base64')}`;
  const socialLinks = Object.entries(site.social || {})
    .filter(([, url]) => typeof url === 'string' && /^https:\/\//.test(url))
    .map(([name, url]) => ({ name: name.charAt(0).toUpperCase() + name.slice(1), url }));

  const analytics = analyticsSettings(site);
  const ads = adsSettings(site);
  const experimentsCfg = site.experiments && typeof site.experiments === 'object' ? site.experiments : {};
  const ctx = {
    site,
    css,
    cspMeta: buildCsp(styleHash, { forMeta: true, analyticsOrigin: analytics.origin, ads: ads.active }),
    analytics,
    ads,
    experiments: {
      headlinesEnabled: experimentsCfg.enabled !== false && experimentsCfg.headlines?.enabled !== false,
      headlines: site.experimentDecisions?.headlines || {},
    },
    pages: pages.filter((p) => p.footer !== false),
    socialLinks,
    coverInfo: new Map(),
    allPosts: posts,
  };

  // 1) Imágenes: portadas, imágenes del cuerpo e imágenes OG.
  const mediaMap = new Map();
  const ogDir = path.join(MEDIA_CACHE, 'og');
  for (const post of posts) {
    if (post.cover?.src) {
      try {
        const info = await processMedia(post.cover.src, mediaMap);
        if (info) {
          ctx.coverInfo.set(post.slug, info);
          const ogFile = path.join(ogDir, `${post.slug}-${info.base.slice(-8)}.jpg`);
          await makeOgImage(info.source, ogFile);
          info.og = `/media/og/${path.basename(ogFile)}`;
        }
      } catch (err) {
        log.warn(`Portada de "${post.slug}" no procesada: ${err.message}`);
      }
    }
    for (const src of extractImageSources(post.body)) {
      if (!src.startsWith('/media/')) continue;
      try {
        await processMedia(src, mediaMap);
      } catch (err) {
        log.warn(`Imagen ${src} de "${post.slug}" no procesada: ${err.message}`);
      }
    }
  }
  // Copia a dist solo los ficheros en uso (la caché puede contener versiones antiguas).
  const usedMedia = new Set();
  for (const info of mediaMap.values()) {
    if (!info) continue;
    for (const v of [...info.avif, ...info.webp]) usedMedia.add(v.src);
    usedMedia.add(info.fallback);
    if (info.og) usedMedia.add(info.og);
  }
  for (const publicPath of usedMedia) {
    const rel = publicPath.replace(/^\/media\//, '');
    const target = safeJoin(dist, 'media', rel);
    await ensureDir(path.dirname(target));
    await fs.copyFile(safeJoin(MEDIA_CACHE, rel), target);
  }

  const resolveImage = (src) => {
    if (!src.startsWith('/media/')) return null;
    try {
      const info = mediaMap.get(normalizeMediaPath(src));
      if (!info) return null;
      return { src: info.fallback, srcset: srcsetOf(info.webp), sizes: '(max-width: 780px) 100vw, 740px', width: info.width, height: info.height };
    } catch {
      return null;
    }
  };
  const coverUrl = (p) => {
    const info = ctx.coverInfo.get(p.slug);
    return info?.og ? SEO.absoluteUrl(site, info.og) : '';
  };

  // 2) Artículos.
  const contentById = new Map();
  const searchIndex = [];
  const tagMap = new Map();
  const infographicDir = path.join(dist, 'media', 'infografias');
  // Se renderiza todo antes para que las tarjetas (relacionados, portada) conozcan los minutos de lectura.
  const rendered = new Map();
  for (const post of posts) {
    const r = renderMarkdown(post.body, { resolveImage, siteHost });
    const stats = readingStats(r.text);
    rendered.set(post.id, { ...r, stats });
    post._minutes = stats.minutes;
  }
  for (const post of posts) {
    const url = SEO.absoluteUrl(site, `/${post.slug}/`);
    const { html: contentHtml, toc, text, stats } = rendered.get(post.id);
    contentById.set(post.id, contentHtml);
    for (const tag of post.tags) {
      const ts = slugify(tag);
      if (!tagMap.has(ts)) tagMap.set(ts, { name: tag, posts: [] });
      tagMap.get(ts).posts.push(post);
    }

    let infographic = null;
    if (post.infographic) {
      const svg = renderInfographicSvg(post.infographic, site.categories[post.category]?.color, post.category, site.name, langOf(site));
      const file = `${post.slug}-${shortHash(svg, 8)}.svg`;
      await writeFileAtomic(path.join(infographicDir, file), svg);
      const dims = /viewBox="0 0 (\d+) (\d+)"/.exec(svg);
      infographic = { ...post.infographic, src: `/media/infografias/${file}`, width: Number(dims[1]), height: Number(dims[2]) };
    }

    const info = ctx.coverInfo.get(post.slug);
    const images = info ? [SEO.absoluteUrl(site, info.og), SEO.absoluteUrl(site, info.fallback)] : [SEO.absoluteUrl(site, '/assets/og-default.jpg')];
    const cat = site.categories[post.category];
    const jsonLd = SEO.graph(
      SEO.newsArticleLd(site, post, { url, images, wordCount: stats.words }),
      SEO.breadcrumbLd(site, [
        { name: t(site, 'home'), url: '/' },
        { name: cat?.name || post.category, url: categoryPath(site, post.category) },
        { name: post.title, url: `/${post.slug}/` },
      ]),
      SEO.faqLd(post.faq),
      SEO.organizationLd(site),
    );
    const body = String(
      T.articleBody(ctx, post, { contentHtml, toc, minutes: stats.minutes, infographic, related: relatedPosts(post, posts), url }),
    );
    await writePage(
      dist,
      `/${post.slug}/`,
      T.layout(ctx, {
        path: `/${post.slug}/`,
        title: post.seo?.title || post.title,
        description: post.seo?.description || post.excerpt,
        noindex: post.seo?.noindex,
        ogType: 'article',
        section: post.category,
        image: info ? { src: info.og, alt: post.cover?.alt || post.title } : null,
        preloadImage: info,
        article: {
          published: toIsoWithOffset(post.publishedAt, site.timezone),
          modified: toIsoWithOffset(post.updatedAt || post.publishedAt, site.timezone),
          section: cat?.name || '',
          tags: post.tags,
        },
        jsonLd,
        body,
      }),
    );
    searchIndex.push({
      u: `${BASE_PATH}/${post.slug}/`,
      t: post.title,
      e: truncate(post.excerpt || text, 200),
      c: cat?.name || '',
      k: post.tags,
      p: post.publishedAt,
      f: new Intl.DateTimeFormat(intlLocale(site), { dateStyle: 'medium', timeZone: site.timezone }).format(new Date(post.publishedAt)),
    });
  }

  // 3) Portada y paginación.
  const homePages = paginate(posts, site.postsPerPage);
  for (let i = 0; i < homePages.length; i += 1) {
    const n = i + 1;
    const p = pagePath('/', n);
    const prev = n > 1 ? pagePath('/', n - 1) : null;
    const next = n < homePages.length ? pagePath('/', n + 1) : null;
    await writePage(
      dist,
      p,
      T.layout(ctx, {
        path: p,
        title: n === 1 ? site.name : `${site.name} · ${t(site, 'pageN', { n })}`,
        description: site.description,
        prev,
        next,
        jsonLd: n === 1 ? SEO.graph(SEO.websiteLd(site), SEO.organizationLd(site)) : SEO.graph(SEO.collectionLd(site, { url: SEO.absoluteUrl(site, p), name: `${site.name} · ${t(site, 'pageN', { n })}`, description: site.description })),
        body: String(T.homeBody(ctx, homePages[i], { page: n, prev, next })),
      }),
    );
  }

  // 4) Archivos: categorías, etiquetas y autores.
  const archives = [
    ...Object.entries(site.categories).map(([slug, c]) => ({
      base: categoryPath(site, slug),
      title: c.name,
      description: c.description || '',
      posts: posts.filter((p) => p.category === slug),
      crumbs: [{ name: t(site, 'home'), url: '/' }, { name: c.name, url: categoryPath(site, slug) }],
      feed: { slug: categorySlug(site, slug) },
      section: slug,
    })),
    ...[...tagMap.entries()].map(([slug, tg]) => ({
      base: tagPath(site, slug),
      title: t(site, 'tagTitle', { tag: tg.name }),
      description: t(site, 'tagDescription', { site: site.name, tag: tg.name }),
      posts: tg.posts,
      crumbs: [{ name: t(site, 'home'), url: '/' }, { name: `#${tg.name}`, url: tagPath(site, slug) }],
      // Las etiquetas con un solo artículo se marcan noindex para evitar contenido escaso.
      noindex: tg.posts.length < 2,
    })),
    ...Object.entries(site.authors).map(([slug, a]) => ({
      base: authorPath(site, slug),
      title: a.name,
      description: a.bio || '',
      posts: posts.filter((p) => p.author === slug),
      crumbs: [{ name: t(site, 'home'), url: '/' }, { name: a.name, url: authorPath(site, slug) }],
      author: { slug, ...a },
    })),
  ];
  for (const arch of archives) {
    const chunks = paginate(arch.posts, site.postsPerPage);
    for (let i = 0; i < chunks.length; i += 1) {
      const n = i + 1;
      const p = pagePath(arch.base, n);
      const prev = n > 1 ? pagePath(arch.base, n - 1) : null;
      const next = n < chunks.length ? pagePath(arch.base, n + 1) : null;
      const title = n === 1 ? arch.title : `${arch.title} · ${t(site, 'pageN', { n })}`;
      await writePage(
        dist,
        p,
        T.layout(ctx, {
          path: p,
          title,
          description: arch.description,
          noindex: arch.noindex || arch.posts.length === 0,
          prev,
          next,
          jsonLd: SEO.graph(SEO.collectionLd(site, { url: SEO.absoluteUrl(site, p), name: title, description: arch.description }), SEO.breadcrumbLd(site, arch.crumbs), arch.author ? SEO.authorLd(site, arch.author.slug) : null),
          section: arch.section,
          body: String(T.archiveBody(ctx, { title, description: n === 1 ? arch.description : '', posts: chunks[i], prev, next, crumbs: arch.crumbs, total: arch.posts.length, chipsFrom: arch.section ? arch.posts : null, path: p, author: n === 1 ? arch.author : null })),
        }),
      );
    }
    if (arch.feed) {
      await writeFileAtomic(
        safeJoin(dist, routes(site).category, arch.feed.slug, 'feed.xml'),
        buildRss(site, arch.posts, { title: `${arch.title} · ${site.name}`, description: arch.description, selfPath: `${arch.base}feed.xml`, linkPath: arch.base }, contentById, coverUrl),
      );
    }
  }

  // 5) Páginas estáticas (aviso legal, privacidad, sobre nosotros...).
  for (const page of pages) {
    const { html: contentHtml } = renderMarkdown(applyAdsBlocks(page.body, ads.active), { resolveImage, siteHost });
    await writePage(
      dist,
      `/${page.slug}/`,
      T.layout(ctx, {
        path: `/${page.slug}/`,
        title: page.title,
        description: page.description || truncate(contentHtml.replace(/<[^>]+>/g, ' '), 160),
        noindex: Boolean(page.noindex),
        jsonLd: SEO.graph(
          SEO.breadcrumbLd(site, [{ name: t(site, 'home'), url: '/' }, { name: page.title, url: `/${page.slug}/` }]),
          ['about', 'editorial', 'contact'].map((r) => rolePath(site, r)).includes(`/${page.slug}/`) ? SEO.organizationLd(site) : null,
        ),
        body: String(T.staticPageBody(ctx, page, contentHtml)),
      }),
    );
  }

  // 6) Buscador, 404, feeds, sitemaps, robots, cabeceras, IndexNow.
  await writePage(dist, searchPath(site), T.layout(ctx, { path: searchPath(site), title: t(site, 'search'), description: t(site, 'searchDescription', { site: site.name }), noindex: true, body: String(T.searchBody(site)), scripts: ['/assets/search.js'] }));
  await writeControlPanel(dist, ctx, site, allPosts, now, allPages);
  await writeFileAtomic(path.join(dist, '404.html'), applyBasePath(T.layout(ctx, { path: '/404.html', title: t(site, 'notFound'), description: '', noindex: true, body: String(T.notFoundBody(ctx, posts.slice(0, 5))) })));
  await ensureDir(path.join(dist, 'assets'));
  await fs.copyFile(path.join(ASSETS_DIR, 'search.js'), path.join(dist, 'assets', 'search.js'));
  await fs.copyFile(path.join(ASSETS_DIR, 'theme.js'), path.join(dist, 'assets', 'theme.js'));
  await ensureDir(path.join(dist, 'assets', 'fonts'));
  for (const f of ['plus-jakarta-sans.woff2', 'OFL.txt']) await fs.copyFile(path.join(ASSETS_DIR, 'fonts', f), path.join(dist, 'assets', 'fonts', f));
  if (analytics.enabled) {
    await fs.copyFile(path.join(ASSETS_DIR, 'gt.js'), path.join(dist, 'assets', 'gt.js'));
    await fs.copyFile(path.join(ASSETS_DIR, 'consent.js'), path.join(dist, 'assets', 'consent.js'));
  }
  // Anuncios: ads.txt en cuanto hay código ca-pub (verificación de AdSense); el script, solo con la cuenta aprobada.
  if (ads.verify) await writeFileAtomic(path.join(dist, 'ads.txt'), adsTxt(ads));
  if (ads.active) await fs.copyFile(path.join(ASSETS_DIR, 'ads.js'), path.join(dist, 'assets', 'ads.js'));
  await writeFileAtomic(path.join(dist, 'search-index.json'), JSON.stringify(searchIndex));
  await writeFileAtomic(path.join(dist, 'feed.xml'), buildRss(site, posts, { title: site.name, description: site.description, selfPath: '/feed.xml' }, contentById, coverUrl));
  const sitemaps = buildSitemaps(site, { posts, pages, tags: new Map([...tagMap].filter(([, t]) => t.posts.length >= 2)), coverUrl });
  for (const [name, xml] of Object.entries(sitemaps)) await writeFileAtomic(path.join(dist, name), xml);
  await writeFileAtomic(path.join(dist, 'news-sitemap.xml'), buildNewsSitemap(site, posts, now));
  await writeFileAtomic(path.join(dist, 'robots.txt'), buildRobots(site));
  // Dominio propio: GitHub Pages necesita el fichero CNAME con el host (sin protocolo ni ruta).
  try {
    const host = new URL(site.url).hostname;
    if (!/\.github\.io$/i.test(host)) await writeFileAtomic(path.join(dist, 'CNAME'), `${host}\n`);
  } catch (err) {
    log.warn(`No se pudo escribir CNAME: ${err?.message || err}`);
  }
  await writeFileAtomic(path.join(dist, '_headers'), buildHeadersFile(buildCsp(styleHash, { analyticsOrigin: analytics.origin, ads: ads.active }), { ads: ads.active }));
  // GitHub Pages: sin procesado Jekyll (sirve tal cual los ficheros que empiezan por _).
  await writeFileAtomic(path.join(dist, '.nojekyll'), '');
  const indexNowKey = process.env.INDEXNOW_KEY || site.indexnow?.key;
  if (indexNowKey && /^[a-zA-Z0-9-]{8,128}$/.test(indexNowKey)) {
    await writeFileAtomic(path.join(dist, `${indexNowKey}.txt`), indexNowKey);
  }
  await buildBrandAssets(site, dist);
  const redirectCount = await writeRedirects(dist, site, posts);
  if (redirectCount) log.info(`Redirecciones de URL antiguas: ${redirectCount}`);

  const ms = Date.now() - started;
  log.info(`Sitio generado en ${path.relative(PATHS.root, dist) || dist} (${posts.length} artículos) en ${ms} ms`);
  return { posts: posts.length, pages: pages.length, dist };
}

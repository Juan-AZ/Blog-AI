// src/social/index.js
// Orquestador de redes sociales: publica los artículos recién publicados en cada red configurada,
// guarda el resultado en el propio artículo (campo social) y nunca publica dos veces lo mismo.

import { getSiteConfig } from '../lib/config.js';
import { listPosts, publishedPosts, savePost } from '../lib/posts.js';
import { createLogger } from '../lib/log.js';
import { twitter } from './twitter.js';
import { bluesky, telegram, facebook, instagram, linkedin, tiktok, youtube } from './others.js';
import { utmUrl } from '../lib/utm.js';
import { journal } from '../lib/journal.js';

const log = createLogger('social');
export const ADAPTERS = [twitter, bluesky, telegram, facebook, instagram, linkedin, tiktok, youtube];
const MAX_ATTEMPTS = 3;
const MAX_AGE_HOURS = 48;

/** Redes activas: SOCIAL_NETWORKS="twitter,bluesky" o, si no se define, todas las configuradas. */
export function activeAdapters() {
  const list = (process.env.SOCIAL_NETWORKS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  return ADAPTERS.filter((a) => (list.length ? list.includes(a.name) : true) && a.isConfigured());
}

/**
 * @param {{now?: Date, dryRun?: boolean, slug?: string}} [options]
 */
export async function publishSocial(options = {}) {
  const now = options.now || new Date();
  const site = await getSiteConfig();
  const adapters = activeAdapters();
  if (!adapters.length) {
    log.info('No hay redes sociales configuradas (revisa las variables X_*, BLUESKY_*, TELEGRAM_*...).');
    return { results: [] };
  }
  const candidates = publishedPosts(await listPosts(), now).filter(
    (p) => (options.slug ? p.slug === options.slug : now - new Date(p.publishedAt) <= MAX_AGE_HOURS * 3600_000) && !p.seo?.noindex,
  );
  const results = [];
  for (const post of candidates) {
    const baseUrl = `${site.url}/${post.slug}/`;
    const social = { ...(post.social || {}) };
    let changed = false;
    for (const adapter of adapters) {
      const st = social[adapter.name] || {};
      // Enlace con UTM: así las estadísticas saben qué red trajo cada visita.
      const url = utmUrl(baseUrl, { source: adapter.name === 'twitter' ? 'x' : adapter.name, medium: 'social', campaign: post.slug });
      if (st.status === 'done' || (st.attempts || 0) >= MAX_ATTEMPTS) continue;
      if (options.dryRun) {
        log.info(`[simulación] ${adapter.label} → ${post.slug}:\n${adapter.compose(post, url)}`);
        continue;
      }
      try {
        const imageUrl = post.cover?.src ? await ogImageUrl(site, post) : '';
        const res = await adapter.publish(post, url, { imageUrl });
        social[adapter.name] = { status: 'done', id: res.id || '', url: res.url || '', at: now.toISOString(), attempts: (st.attempts || 0) + 1 };
        log.info(`${adapter.label}: publicado ${post.slug} ${res.url || ''}`);
        results.push({ slug: post.slug, network: adapter.name, ok: true, title: post.title, label: adapter.label, url: res.url || '' });
      } catch (err) {
        social[adapter.name] = { status: 'error', error: String(err.message).slice(0, 300), at: now.toISOString(), attempts: (st.attempts || 0) + 1 };
        log.error(`${adapter.label}: error con ${post.slug}: ${err.message}`);
        results.push({ slug: post.slug, network: adapter.name, ok: false, error: err.message, title: post.title, label: adapter.label });
      }
      changed = true;
    }
    if (changed) await savePost({ ...post, social }, site, { previousSlug: post.slug, keepUpdatedAt: true });
  }
  await journal(
    'redes',
    results.map((r) =>
      r.ok
        ? { type: 'redes', title: r.title, slug: r.slug, reason: `Publicado en ${r.label} con enlace marcado (UTM) para medir las visitas que trae.`, details: r.url ? [r.url] : [] }
        : { type: 'error', title: r.title, slug: r.slug, reason: `No se pudo publicar en ${r.label}: ${String(r.error).slice(0, 200)}` },
    ),
    { now, timezone: site.timezone },
  );
  return { results };
}

/** URL pública de la imagen OG del artículo (se lee del HTML generado para no duplicar lógica). */
async function ogImageUrl(site, post) {
  try {
    const fs = await import('node:fs/promises');
    const { PATHS, safeJoin } = await import('../lib/fsutil.js');
    const htmlText = await fs.readFile(safeJoin(PATHS.dist, post.slug, 'index.html'), 'utf8');
    const m = /<meta property="og:image" content="([^"]+)"/.exec(htmlText);
    return m ? m[1].replace(/&amp;/g, '&') : '';
  } catch {
    return '';
  }
}

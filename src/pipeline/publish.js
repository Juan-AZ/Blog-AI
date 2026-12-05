// src/pipeline/publish.js
// Publica los artículos programados cuya hora ya ha llegado y registra cuáles son nuevos
// (para IndexNow y redes sociales).

import path from 'node:path';
import { PATHS, writeJson, readJson } from '../lib/fsutil.js';
import { getSiteConfig } from '../lib/config.js';
import { listPosts, savePost } from '../lib/posts.js';
import { createLogger } from '../lib/log.js';

const log = createLogger('publish');
export const LAST_PUBLISHED_FILE = path.join(PATHS.state, 'last-published.json');

export async function publishDue(options = {}) {
  const now = options.now || new Date();
  const site = await getSiteConfig();
  const posts = await listPosts();
  const due = posts.filter((p) => p.status === 'scheduled' && p.publishAt && new Date(p.publishAt) <= now);
  const published = [];
  for (const post of due) {
    try {
      const saved = await savePost({ ...post, status: 'published', publishedAt: post.publishAt }, site, { previousSlug: post.slug, updatedAt: post.publishAt });
      published.push(saved.slug);
      log.info(`Publicado: ${saved.slug}`);
    } catch (err) {
      log.error(`No se pudo publicar ${post.slug}: ${err.message}`);
    }
  }
  const previous = await readJson(LAST_PUBLISHED_FILE, { slugs: [] });
  // Se acumulan hasta que IndexNow los haya notificado.
  const pending = [...new Set([...(previous.slugs || []), ...published])];
  await writeJson(LAST_PUBLISHED_FILE, { updatedAt: now.toISOString(), slugs: pending });
  log.info(`Artículos publicados ahora: ${published.length}`);
  return { published };
}

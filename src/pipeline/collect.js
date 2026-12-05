// src/pipeline/collect.js
// Recolector de noticias: consulta los feeds de config/sources.yaml respetando el intervalo
// mínimo, ETag/Last-Modified y un User-Agent propio. Guarda solo metadatos en data/queue/items.json.

import path from 'node:path';
import crypto from 'node:crypto';
import { PATHS, readJson, writeJson } from '../lib/fsutil.js';
import { getSiteConfig } from '../lib/config.js';
import { safeFetchText } from '../lib/net.js';
import { createLogger } from '../lib/log.js';
import { loadSources } from './sources.js';
import { parseFeed } from './feedparser.js';

const log = createLogger('collect');
export const QUEUE_FILE = path.join(PATHS.queue, 'items.json');
const FEED_STATE_FILE = path.join(PATHS.state, 'feeds.json');

export function itemId(url, title) {
  return crypto.createHash('sha256').update(`${url}|${title}`).digest('hex').slice(0, 16);
}

function normalizeTitle(t) {
  return String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

async function mapLimit(list, limit, fn) {
  const results = new Array(list.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, list.length) }, async () => {
    while (next < list.length) {
      const i = next;
      next += 1;
      results[i] = await fn(list[i], i);
    }
  });
  await Promise.all(workers);
  return results;
}

/**
 * Ejecuta la recogida.
 * @param {{force?: boolean, now?: Date}} [options] force ignora el intervalo mínimo entre consultas
 */
export async function collect(options = {}) {
  const now = options.now || new Date();
  const site = await getSiteConfig();
  const { defaults, schedule, feeds } = await loadSources();
  const feedState = await readJson(FEED_STATE_FILE, {});
  const queue = await readJson(QUEUE_FILE, { items: [] });
  const host = new URL(site.url).host;
  const userAgent = String(defaults.user_agent || 'GoTrends-NewsBot/1.0').replace('TU-DOMINIO', host);

  const byId = new Map(queue.items.map((i) => [i.id, i]));
  const titleKeys = new Set(queue.items.map((i) => normalizeTitle(i.title)));
  const urlKeys = new Set(queue.items.map((i) => i.url));
  const stats = { feeds: feeds.length, fetched: 0, skipped: 0, notModified: 0, failed: 0, added: 0 };

  await mapLimit(feeds, 6, async (feed) => {
    const st = feedState[feed.id] || {};
    const minMs = (Number(defaults.min_interval_minutes) || 60) * 60_000;
    if (!options.force && st.lastFetchedAt && now - new Date(st.lastFetchedAt) < minMs) {
      stats.skipped += 1;
      return;
    }
    try {
      const headers = {};
      if (st.etag) headers['If-None-Match'] = st.etag;
      if (st.lastModified) headers['If-Modified-Since'] = st.lastModified;
      const res = await safeFetchText(feed.url, { timeoutMs: (Number(defaults.timeout_seconds) || 20) * 1000, headers, userAgent });
      feedState[feed.id] = { ...st, lastFetchedAt: now.toISOString(), lastStatus: res.status };
      if (res.notModified) {
        stats.notModified += 1;
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      feedState[feed.id].etag = res.etag;
      feedState[feed.id].lastModified = res.lastModified;
      const entries = parseFeed(res.text).slice(0, Number(defaults.max_items_per_feed) || 30);
      stats.fetched += 1;
      for (const e of entries) {
        const tKey = normalizeTitle(e.title);
        if (urlKeys.has(e.url) || titleKeys.has(tKey)) continue;
        const id = itemId(e.url, e.title);
        if (byId.has(id)) continue;
        const item = {
          id,
          feedId: feed.id,
          feedName: feed.name,
          kind: feed.kind,
          lang: feed.lang,
          categories: feed.categories,
          priority: feed.priority,
          primary: feed.primary,
          title: e.title,
          url: e.url,
          summary: e.summary,
          author: e.author,
          publisher: e.publisher || (feed.kind === 'google_news' ? '' : feed.name),
          publisherUrl: e.publisherUrl,
          videoId: e.videoId,
          publishedAt: e.publishedAt,
          collectedAt: now.toISOString(),
          used: false,
        };
        byId.set(id, item);
        urlKeys.add(e.url);
        titleKeys.add(tKey);
        stats.added += 1;
      }
      feedState[feed.id].lastError = null;
    } catch (err) {
      stats.failed += 1;
      feedState[feed.id] = { ...st, lastFetchedAt: now.toISOString(), lastError: String(err.message).slice(0, 300) };
      log.warn(`Feed ${feed.id} falló: ${err.message}`);
    }
  });

  // Ventana deslizante: solo se conservan las noticias recientes.
  const windowMs = (Number(schedule.dedupe_window_hours) || 72) * 3600_000;
  const items = [...byId.values()]
    .filter((i) => now - new Date(i.publishedAt || i.collectedAt) <= windowMs)
    .sort((a, b) => new Date(b.publishedAt || b.collectedAt) - new Date(a.publishedAt || a.collectedAt));

  await writeJson(QUEUE_FILE, { updatedAt: now.toISOString(), items });
  await writeJson(FEED_STATE_FILE, feedState);
  log.info(`Feeds: ${stats.feeds}, consultados: ${stats.fetched}, sin cambios: ${stats.notModified}, saltados por intervalo: ${stats.skipped}, con error: ${stats.failed}. Noticias nuevas: ${stats.added}. En cola: ${items.length}`);
  return { ...stats, queued: items.length };
}

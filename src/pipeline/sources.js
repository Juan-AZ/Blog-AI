// src/pipeline/sources.js
// Lee config/sources.yaml (lista de fuentes investigada y verificada) y la convierte en
// una lista plana de feeds a consultar: RSS de medios, búsquedas de Google News y YouTube.

import path from 'node:path';
import fs from 'node:fs/promises';
import YAML from 'yaml';
import { PATHS } from '../lib/fsutil.js';

const VALID_ID = /^[a-z0-9][a-z0-9-]*$/;

function asList(v) {
  return Array.isArray(v) ? v : [];
}

export function parseSourcesYaml(text) {
  let doc;
  try {
    doc = YAML.parse(text, { maxAliasCount: 50 });
  } catch (err) {
    throw new Error(`config/sources.yaml no es YAML válido: ${err.message}`);
  }
  if (!doc || typeof doc !== 'object') throw new Error('config/sources.yaml está vacío');

  const defaults = {
    min_interval_minutes: 60,
    timeout_seconds: 20,
    max_items_per_feed: 30,
    user_agent: 'GoTrends-NewsBot/1.0',
    ...(doc.defaults || {}),
  };
  const schedule = {
    min_sources_per_topic: 2,
    dedupe_window_hours: 72,
    max_articles_per_day: 6,
    ...(doc.schedule || {}),
  };

  const feeds = [];
  const seen = new Set();
  const add = (feed) => {
    if (!VALID_ID.test(feed.id)) throw new Error(`sources.yaml: id inválido "${feed.id}"`);
    if (seen.has(feed.id)) throw new Error(`sources.yaml: id duplicado "${feed.id}"`);
    seen.add(feed.id);
    feeds.push(feed);
  };

  for (const s of asList(doc.rss)) {
    if (s.enabled === false) continue;
    add({
      id: String(s.id),
      name: String(s.name || s.id),
      kind: 'rss',
      url: String(s.url),
      lang: s.lang || 'es',
      categories: asList(s.categories),
      priority: Number(s.priority) || 2,
      primary: Boolean(s.primary),
    });
  }

  const gn = doc.google_news;
  if (gn && Array.isArray(gn.queries)) {
    const base = gn.base_url || 'https://news.google.com/rss/search';
    for (const q of gn.queries) {
      if (q.enabled === false) continue;
      const url = new URL(base);
      url.searchParams.set('q', String(q.q));
      if (q.hl) url.searchParams.set('hl', String(q.hl));
      if (q.gl) url.searchParams.set('gl', String(q.gl));
      if (q.ceid) url.searchParams.set('ceid', String(q.ceid));
      add({
        id: String(q.id),
        name: `Google News: ${q.q}`,
        kind: 'google_news',
        url: url.toString(),
        lang: String(q.hl || 'es').slice(0, 2),
        categories: asList(q.categories),
        priority: 3,
        primary: false,
      });
    }
  }

  const yt = doc.youtube;
  if (yt && Array.isArray(yt.channels)) {
    const template = yt.feed_template || 'https://www.youtube.com/feeds/videos.xml?channel_id={channel_id}';
    for (const c of yt.channels) {
      if (c.enabled === false) continue;
      if (!/^UC[A-Za-z0-9_-]{22}$/.test(String(c.channel_id || ''))) {
        throw new Error(`sources.yaml: channel_id inválido en "${c.id}"`);
      }
      add({
        id: String(c.id),
        name: String(c.name || c.id),
        kind: 'youtube',
        url: template.replace('{channel_id}', encodeURIComponent(c.channel_id)),
        lang: c.lang || 'es',
        categories: asList(c.categories),
        priority: Number(c.priority) || 2,
        primary: false,
      });
    }
  }

  for (const f of feeds) {
    const u = new URL(f.url);
    if (u.protocol !== 'https:') throw new Error(`sources.yaml: "${f.id}" debe usar https`);
  }

  return { defaults, schedule, feeds, categories: asList(doc.categories) };
}

export async function loadSources(file = path.join(PATHS.config, 'sources.yaml')) {
  const text = await fs.readFile(file, 'utf8');
  return parseSourcesYaml(text);
}

// src/analytics/social-metrics.js
// Interacción de cada publicación en redes (me gusta, compartidos, respuestas, impresiones).
// Solo lee publicaciones que el propio sistema hizo (campo "social" de cada artículo) y solo en las
// redes con credenciales configuradas; Bluesky no necesita credenciales para leer.
// Las cifras que una red no da quedan a null. Un fallo en una red nunca para el informe.

import { requestJson } from '../social/http.js';
import { oauth1Header } from '../social/oauth1.js';
import { createLogger } from '../lib/log.js';

const log = createLogger('social-metrics');
const GRAPH = () => `https://graph.facebook.com/${process.env.META_GRAPH_VERSION || 'v23.0'}`;
const MAX_AGE_DAYS = 30;

function chunk(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/** Publicaciones hechas por el sistema en los últimos 30 días: [{slug, network, id, url}]. */
export function socialPostsOf(posts, now = new Date()) {
  const out = [];
  for (const p of posts) {
    if (p.status !== 'published' || !p.social || typeof p.social !== 'object') continue;
    if (now - new Date(p.publishedAt) > MAX_AGE_DAYS * 86400_000) continue;
    for (const [network, st] of Object.entries(p.social)) {
      if (st?.status === 'done' && st.id) out.push({ slug: p.slug, network, id: String(st.id), url: st.url || '' });
    }
  }
  return out;
}

const metric = (slug, network, url, m) => ({ slug, network, url, likes: m.likes ?? null, reposts: m.reposts ?? null, replies: m.replies ?? null, impressions: m.impressions ?? null });

async function twitterMetrics(items, fetchJson) {
  const keys = ['X_API_KEY', 'X_API_SECRET', 'X_ACCESS_TOKEN', 'X_ACCESS_TOKEN_SECRET'];
  if (!keys.every((k) => process.env[k])) return [];
  const out = [];
  for (const group of chunk(items, 100)) {
    const url = `https://api.x.com/2/tweets?ids=${group.map((i) => encodeURIComponent(i.id)).join(',')}&tweet.fields=public_metrics`;
    const auth = oauth1Header({ method: 'GET', url, consumerKey: process.env.X_API_KEY, consumerSecret: process.env.X_API_SECRET, token: process.env.X_ACCESS_TOKEN, tokenSecret: process.env.X_ACCESS_TOKEN_SECRET });
    const data = await fetchJson(url, { headers: { Authorization: auth } });
    for (const t of data?.data || []) {
      const it = group.find((i) => i.id === t.id);
      const pm = t.public_metrics || {};
      if (it) out.push(metric(it.slug, 'twitter', it.url, { likes: pm.like_count, reposts: (pm.retweet_count || 0) + (pm.quote_count || 0), replies: pm.reply_count, impressions: pm.impression_count }));
    }
  }
  return out;
}

async function blueskyMetrics(items, fetchJson) {
  const out = [];
  for (const group of chunk(items.filter((i) => i.id.startsWith('at://')), 25)) {
    const qs = group.map((i) => `uris=${encodeURIComponent(i.id)}`).join('&');
    const data = await fetchJson(`https://public.api.bsky.app/xrpc/app.bsky.feed.getPosts?${qs}`);
    for (const p of data?.posts || []) {
      const it = group.find((i) => i.id === p.uri);
      if (it) out.push(metric(it.slug, 'bluesky', it.url, { likes: p.likeCount, reposts: (p.repostCount || 0) + (p.quoteCount || 0), replies: p.replyCount }));
    }
  }
  return out;
}

async function facebookMetrics(items, fetchJson) {
  const token = process.env.FACEBOOK_PAGE_TOKEN;
  if (!token) return [];
  const out = [];
  for (const it of items) {
    const fields = 'shares,reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0)';
    const d = await fetchJson(`${GRAPH()}/${encodeURIComponent(it.id)}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(token)}`);
    out.push(metric(it.slug, 'facebook', it.url, { likes: d?.reactions?.summary?.total_count, reposts: d?.shares?.count ?? 0, replies: d?.comments?.summary?.total_count }));
  }
  return out;
}

async function instagramMetrics(items, fetchJson) {
  const token = process.env.INSTAGRAM_TOKEN;
  if (!token) return [];
  const out = [];
  for (const it of items) {
    const d = await fetchJson(`${GRAPH()}/${encodeURIComponent(it.id)}?fields=like_count,comments_count&access_token=${encodeURIComponent(token)}`);
    out.push(metric(it.slug, 'instagram', it.url, { likes: d?.like_count, replies: d?.comments_count }));
  }
  return out;
}

const READERS = { twitter: twitterMetrics, bluesky: blueskyMetrics, facebook: facebookMetrics, instagram: instagramMetrics };

/** Lee las métricas de todas las redes posibles. Nunca lanza. */
export async function collectSocialMetrics(posts, { now = new Date(), fetchJson = requestJson } = {}) {
  const items = socialPostsOf(posts, now);
  const results = [];
  for (const [network, reader] of Object.entries(READERS)) {
    const mine = items.filter((i) => i.network === network);
    if (!mine.length) continue;
    try {
      results.push(...(await reader(mine, fetchJson)));
    } catch (err) {
      log.warn(`${network}: no se pudieron leer las métricas (${String(err.message).slice(0, 160)})`);
    }
  }
  return results;
}

// src/pipeline/generate.js
// Elige los temas más relevantes de la cola, redacta artículos originales con Claude,
// genera su portada y los deja programados para la franja de publicación de la tarde.

import path from 'node:path';
import { PATHS, readJson, writeJson } from '../lib/fsutil.js';
import { getSiteConfig } from '../lib/config.js';
import { listPosts, savePost } from '../lib/posts.js';
import { slugify, uniqueSlug } from '../lib/slug.js';
import { createCover } from '../lib/cover.js';
import { localDateKey, slotToDate } from '../lib/time.js';
import { createLogger } from '../lib/log.js';
import { loadSources } from './sources.js';
import { clusterTopics, isAlreadyCovered } from './topics.js';
import { researchTopic, writeArticle } from './claude.js';
import { QUEUE_FILE } from './collect.js';

const log = createLogger('generate');
const COVERED_FILE = path.join(PATHS.state, 'covered.json');

/** Siguiente franja horaria libre de hoy (o null si no queda ninguna). */
export function nextFreeSlot(site, takenIso, now = new Date()) {
  const taken = new Set(takenIso.map((d) => new Date(d).getTime()));
  for (const slot of site.schedule.publishSlots) {
    const date = slotToDate(slot, now, site.timezone);
    if (date.getTime() <= now.getTime() + 5 * 60_000) continue;
    if (!taken.has(date.getTime())) return date;
  }
  return null;
}

/**
 * @param {{max?: number, dryRun?: boolean, now?: Date}} [options]
 */
export async function generate(options = {}) {
  const now = options.now || new Date();
  const site = await getSiteConfig();
  const { schedule } = await loadSources();
  const queue = await readJson(QUEUE_FILE, { items: [] });
  const covered = await readJson(COVERED_FILE, { topics: [] });
  const posts = await listPosts();
  const today = localDateKey(now, site.timezone);

  const autoToday = posts.filter((p) => p.origin === 'auto' && localDateKey(new Date(p.createdAt), site.timezone) === today);
  const maxPerDay = Math.min(Number(site.schedule.maxArticlesPerDay) || 6, Number(schedule.max_articles_per_day) || 6);
  const remainingToday = Math.max(0, maxPerDay - autoToday.length);
  const max = Math.min(options.max ?? site.schedule.maxArticlesPerRun ?? 3, remainingToday);
  if (max <= 0) {
    log.info(`Límite diario alcanzado (${maxPerDay} artículos automáticos hoy). No se genera nada.`);
    return { generated: [] };
  }

  const windowMs = (Number(schedule.dedupe_window_hours) || 72) * 3600_000;
  const recentTitles = [
    ...posts.filter((p) => now - new Date(p.createdAt) <= windowMs).map((p) => p.title),
    ...covered.topics.filter((t) => now - new Date(t.at) <= windowMs).map((t) => t.title),
  ];
  const freshItems = queue.items.filter((i) => !i.used);
  const topics = clusterTopics(freshItems, {
    minSources: Number(schedule.min_sources_per_topic) || 2,
    validCategories: Object.keys(site.categories),
    now,
  })
    .filter((t) => t.eligible && !isAlreadyCovered(t, recentTitles))
    // Exige al menos una fuente con URL directa citable (no solo Google News).
    .filter((t) => t.items.some((i) => i.kind !== 'google_news'));

  log.info(`Temas candidatos: ${topics.length}. Se redactarán hasta ${max}.`);
  if (options.dryRun) {
    for (const t of topics.slice(0, 10)) log.info(`  [${t.score}] (${t.distinctSources} fuentes, ${t.category}) ${t.title}`);
    return { generated: [], candidates: topics.slice(0, 10) };
  }

  const takenSlots = posts.filter((p) => p.status === 'scheduled' && p.publishAt).map((p) => p.publishAt);
  const generated = [];
  const usedIds = new Set();

  for (const topic of topics) {
    if (generated.length >= max) break;
    if (isAlreadyCovered(topic, [...recentTitles, ...generated.map((g) => g.title)])) continue;
    try {
      log.info(`Investigando y redactando: "${topic.title}" (${topic.distinctSources} fuentes)`);
      const research = await researchTopic(topic, site);
      const art = await writeArticle(topic, site, research);

      const existingSlugs = new Set((await listPosts()).map((p) => p.slug));
      const slug = uniqueSlug(slugify(art.slug || art.title), existingSlugs);
      const cover = await createCover({ slug, title: art.title, categorySlug: art.category, imagePrompt: art.image_prompt, alt: art.cover_alt }, site);

      const slot = nextFreeSlot(site, takenSlots, now);
      const autoPublish = site.generation.autoPublish !== false;
      const publishAt = slot || new Date(now.getTime() + 15 * 60_000);
      const sourceUrls = new Set(art.sources_used || []);
      const sources = topic.items
        .filter((i) => i.kind !== 'google_news' || sourceUrls.has(i.url))
        .slice(0, 8)
        .map((i) => ({ name: i.publisher || i.feedName, title: i.title, url: i.url }));
      for (const url of sourceUrls) {
        if (!sources.some((s) => s.url === url) && /^https:\/\//.test(url) && sources.length < 12) {
          sources.push({ name: new URL(url).hostname.replace(/^www\./, ''), title: '', url });
        }
      }
      const post = await savePost(
        {
          slug,
          title: art.title.slice(0, 160),
          excerpt: art.excerpt.slice(0, 400),
          body: art.body_markdown,
          status: autoPublish ? 'scheduled' : 'draft',
          publishAt: autoPublish ? publishAt.toISOString() : null,
          category: art.category,
          tags: (art.tags || []).slice(0, 8).map((t) => String(t).slice(0, 40)),
          cover,
          seo: { title: art.seo_title.slice(0, 70), description: art.seo_description.slice(0, 170) },
          faq: art.faq,
          infographic: art.infographic?.items?.length >= 2 ? art.infographic : null,
          sources,
          origin: 'auto',
          sourceItemIds: topic.items.map((i) => i.id),
          socialText: art.social,
        },
        site,
      );
      takenSlots.push(post.publishAt);
      generated.push(post);
      for (const i of topic.items) usedIds.add(i.id);
      covered.topics.push({ title: topic.title, key: topic.key, at: now.toISOString(), slug: post.slug });
      log.info(`Guardado "${post.slug}" como ${post.status}${post.publishAt ? ` para ${post.publishAt}` : ''}`);
    } catch (err) {
      log.error(`No se pudo generar "${topic.title}": ${err.message}`);
      // Se marca como cubierto para no reintentar en bucle un tema problemático.
      covered.topics.push({ title: topic.title, key: topic.key, at: now.toISOString(), failed: true });
    }
  }

  if (usedIds.size) {
    for (const item of queue.items) if (usedIds.has(item.id)) item.used = true;
    await writeJson(QUEUE_FILE, queue);
  }
  covered.topics = covered.topics.filter((t) => now - new Date(t.at) <= windowMs * 2);
  await writeJson(COVERED_FILE, covered);
  log.info(`Generados ${generated.length} artículos.`);
  return { generated };
}

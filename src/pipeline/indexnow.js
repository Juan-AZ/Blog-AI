// src/pipeline/indexnow.js
// Notifica URLs nuevas o actualizadas a los buscadores compatibles con IndexNow
// (Bing, Yandex, Seznam, Naver...). Google descubre los cambios vía sitemap y news-sitemap.

import { readJson, writeJson } from '../lib/fsutil.js';
import { getSiteConfig } from '../lib/config.js';
import { createLogger } from '../lib/log.js';
import { LAST_PUBLISHED_FILE } from './publish.js';

const log = createLogger('indexnow');

export async function notifyIndexNow(extraUrls = []) {
  const site = await getSiteConfig();
  const key = process.env.INDEXNOW_KEY || site.indexnow?.key;
  if (site.indexnow?.enabled === false) return { sent: 0, skipped: 'desactivado' };
  if (!key || !/^[a-zA-Z0-9-]{8,128}$/.test(key)) {
    log.warn('Clave de IndexNow (INDEXNOW_KEY o indexnow.key) no definida o inválida (8-128 caracteres alfanuméricos); se omite IndexNow.');
    return { sent: 0, skipped: 'sin clave' };
  }
  const state = await readJson(LAST_PUBLISHED_FILE, { slugs: [] });
  const urls = [...new Set([...(state.slugs || []).map((s) => `${site.url}/${s}/`), ...extraUrls])];
  if (!urls.length) return { sent: 0 };
  urls.push(`${site.url}/`, `${site.url}/news-sitemap.xml`);
  const host = new URL(site.url).host;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const res = await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ host, key, keyLocation: `${site.url}/${key}.txt`, urlList: urls.slice(0, 10_000) }),
    });
    if (![200, 202].includes(res.status)) {
      throw new Error(`IndexNow respondió ${res.status}: ${(await res.text()).slice(0, 200)}`);
    }
    await writeJson(LAST_PUBLISHED_FILE, { updatedAt: new Date().toISOString(), slugs: [] });
    log.info(`IndexNow notificado: ${urls.length} URLs`);
    return { sent: urls.length };
  } catch (err) {
    log.error(`IndexNow falló: ${err.name === 'AbortError' ? 'tiempo de espera agotado' : err.message}`);
    return { sent: 0, error: err.message };
  } finally {
    clearTimeout(timer);
  }
}

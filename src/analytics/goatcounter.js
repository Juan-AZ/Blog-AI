// src/analytics/goatcounter.js
// Cliente mínimo de la API de GoatCounter (https://www.goatcounter.com/api.html) para leer estadísticas.
// Necesita GOATCOUNTER_TOKEN (secreto de GitHub con permiso de lectura de estadísticas).

import { requestJson } from '../social/http.js';
import { createLogger } from '../lib/log.js';

const log = createLogger('goatcounter');
const PAUSE_MS = 400; // GoatCounter limita la frecuencia de peticiones: se espacian.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Redondea a la hora (la API lo pide así) y devuelve ISO sin milisegundos. */
export function hourIso(date) {
  const d = new Date(date);
  d.setUTCMinutes(0, 0, 0);
  return d.toISOString().replace('.000Z', 'Z');
}

export function createClient({ apiBase, token, fetchJson = requestJson }) {
  if (!/^https:\/\/[a-z0-9-]+\.goatcounter\.com\/api\/v0$/.test(String(apiBase))) throw new Error('apiBase de GoatCounter inválido');
  if (!token || typeof token !== 'string') throw new Error('Falta GOATCOUNTER_TOKEN');
  let last = 0;
  async function get(pathname, params = {}) {
    const wait = last + PAUSE_MS - Date.now();
    if (wait > 0) await sleep(wait);
    last = Date.now();
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v === undefined || v === null || v === '') continue;
      qs.set(k, Array.isArray(v) ? v.join(',') : String(v));
    }
    const url = `${apiBase}${pathname}${qs.toString() ? `?${qs}` : ''}`;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        return await fetchJson(url, { headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, timeoutMs: 30_000 });
      } catch (err) {
        if (err.status === 429 && attempt < 3) {
          await sleep(3000 * attempt);
          continue;
        }
        throw err;
      }
    }
    return null;
  }

  return {
    /** Todas las rutas (páginas y eventos) con su serie diaria y horaria. */
    async hits({ start, end, maxPages = 8 }) {
      const out = [];
      const seen = [];
      for (let page = 0; page < maxPages; page += 1) {
        const data = await get('/stats/hits', { start, end, limit: 100, exclude_paths: seen.length ? seen : undefined });
        const hits = Array.isArray(data?.hits) ? data.hits : [];
        for (const h of hits) {
          out.push(h);
          if (Number.isInteger(h.path_id)) seen.push(h.path_id);
        }
        if (!data?.more || !hits.length) break;
      }
      return out;
    },
    /** Total de visitas del periodo. */
    async total({ start, end }) {
      return get('/stats/total', { start, end });
    },
    /** Referencias (de dónde llegan) de una ruta concreta. */
    async refs(pathId, { start, end, limit = 30 }) {
      const data = await get(`/stats/hits/${encodeURIComponent(pathId)}`, { start, end, limit });
      return Array.isArray(data?.refs) ? data.refs : [];
    },
    /** browsers, systems, locations, languages, sizes, campaigns o toprefs. */
    async stats(page, { start, end, limit = 30 }) {
      if (!['browsers', 'systems', 'locations', 'languages', 'sizes', 'campaigns', 'toprefs'].includes(page)) throw new Error(`Estadística desconocida: ${page}`);
      try {
        const data = await get(`/stats/${page}`, { start, end, limit });
        return Array.isArray(data?.stats) ? data.stats : [];
      } catch (err) {
        log.warn(`No se pudo leer ${page}: ${err.message}`);
        return [];
      }
    },
  };
}

/**
 * Descarga todo lo necesario para el informe en un objeto "raw" independiente del proveedor.
 * @returns {Promise<object>} { start, end, pages, events, refsByPath, toprefs, campaigns, browsers, systems, sizes, locations, languages }
 */
export async function fetchRaw(client, { now = new Date(), days = 30, refsFor = 40 } = {}) {
  const end = hourIso(new Date(now.getTime() + 3600_000));
  const start = hourIso(new Date(now.getTime() - days * 86400_000));
  const hits = await client.hits({ start, end });
  const pages = [];
  const events = [];
  for (const h of hits) {
    const stats = Array.isArray(h.stats) ? h.stats : [];
    const daily = {};
    const hourly = new Array(24).fill(0);
    const hourlyByDay = {};
    const recent = stats.filter((s) => typeof s.day === 'string').map((s) => s.day).sort().slice(-2);
    for (const s of stats) {
      if (typeof s.day === 'string') daily[s.day] = (daily[s.day] || 0) + (Number(s.daily) || 0);
      if (Array.isArray(s.hourly)) {
        s.hourly.forEach((n, i) => (hourly[i] += Number(n) || 0));
        if (recent.includes(s.day)) hourlyByDay[s.day] = s.hourly.map((n) => Number(n) || 0);
      }
    }
    const row = { pathId: h.path_id, path: String(h.path || ''), title: String(h.title || ''), count: Number(h.count) || 0, daily, hourly, hourlyByDay };
    (h.event ? events : pages).push(row);
  }
  // Referencias por artículo: solo las rutas con más visitas, para no gastar peticiones.
  const refsByPath = {};
  for (const p of [...pages].sort((a, b) => b.count - a.count).slice(0, refsFor)) {
    if (!Number.isInteger(p.pathId) || p.count <= 0) continue;
    try {
      refsByPath[p.path] = (await client.refs(p.pathId, { start, end })).map((r) => ({ name: String(r.name || ''), count: Number(r.count) || 0 }));
    } catch (err) {
      log.warn(`Referencias de ${p.path}: ${err.message}`);
    }
  }
  const simple = async (page) => (await client.stats(page, { start, end })).map((s) => ({ name: String(s.name || ''), count: Number(s.count) || 0 }));
  return {
    start,
    end,
    days,
    pages,
    events,
    refsByPath,
    toprefs: await simple('toprefs'),
    campaigns: await simple('campaigns'),
    browsers: await simple('browsers'),
    systems: await simple('systems'),
    sizes: await simple('sizes'),
    locations: await simple('locations'),
    languages: await simple('languages'),
  };
}

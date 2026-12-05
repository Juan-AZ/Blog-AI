// src/pipeline/search-console.js
// Conexión con Google Search Console mediante una cuenta de servicio (sin dependencias):
//   - Autenticación sin claves (GSC_ACCESS_TOKEN, identidad federada de GitHub con Google Cloud)
//     o, como alternativa, JWT (RS256) con una clave JSON en el secreto GSC_SERVICE_ACCOUNT.
//   - Envía (o reenvía) sitemap.xml y news-sitemap.xml.
//   - Inspecciona cada URL publicada con la URL Inspection API (¿está indexada?).
//   - Descarga clics, impresiones y posición media de los últimos 28 días por página.
// El resultado se guarda en data/gsc/status.json y lo muestra la página /panel/.
// Solo se guarda el estado de indexación y métricas públicas de rendimiento: nunca la clave.

import crypto from 'node:crypto';
import path from 'node:path';
import { PATHS, readJson, writeJson } from '../lib/fsutil.js';
import { getSiteConfig } from '../lib/config.js';
import { listPosts, publishedPosts } from '../lib/posts.js';
import { createLogger } from '../lib/log.js';

const log = createLogger('search-console');

export const GSC_STATUS_FILE = path.join(PATHS.data, 'gsc', 'status.json');
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const API = 'https://searchconsole.googleapis.com';
const WEBMASTERS = 'https://www.googleapis.com/webmasters/v3';
const SCOPE = 'https://www.googleapis.com/auth/webmasters';
// Límite de la URL Inspection API: 2.000 consultas/día y 600/minuto por propiedad.
const MAX_INSPECTIONS = 400;
// Una URL ya indexada no se vuelve a inspeccionar hasta pasado este tiempo.
const RECHECK_INDEXED_MS = 3 * 24 * 3600 * 1000;

/** Lee y valida la clave de la cuenta de servicio (JSON tal cual o en base64). */
export function loadServiceAccount(raw = process.env.GSC_SERVICE_ACCOUNT) {
  if (!raw || !String(raw).trim()) return null;
  let text = String(raw).trim();
  if (!text.startsWith('{')) {
    try {
      text = Buffer.from(text, 'base64').toString('utf8');
    } catch {
      throw new Error('GSC_SERVICE_ACCOUNT no es un JSON válido ni base64.');
    }
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('GSC_SERVICE_ACCOUNT no contiene un JSON válido.');
  }
  if (!data || typeof data.client_email !== 'string' || typeof data.private_key !== 'string' || !data.private_key.includes('PRIVATE KEY')) {
    throw new Error('La clave de la cuenta de servicio no tiene client_email o private_key.');
  }
  return { clientEmail: data.client_email, privateKey: data.private_key, tokenUri: data.token_uri || TOKEN_URL };
}

const b64url = (input) => Buffer.from(input).toString('base64url');

/** Construye el JWT firmado para pedir un token de acceso a Google. */
export function buildJwt(account, now = Math.floor(Date.now() / 1000)) {
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(JSON.stringify({ iss: account.clientEmail, scope: SCOPE, aud: account.tokenUri, iat: now, exp: now + 3600 }));
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${header}.${claims}`);
  return `${header}.${claims}.${signer.sign(account.privateKey).toString('base64url')}`;
}

async function request(url, { method = 'GET', headers = {}, body, timeoutMs = 30_000, retries = 2 } = {}) {
  for (let attempt = 0; ; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { method, headers, body, signal: controller.signal });
      const text = await res.text();
      if ((res.status === 429 || res.status >= 500) && attempt < retries) {
        await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
        continue;
      }
      let json = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        json = null;
      }
      if (!res.ok) {
        const msg = json?.error?.message || json?.error_description || text.slice(0, 200);
        const err = new Error(`HTTP ${res.status}: ${msg}`);
        err.status = res.status;
        throw err;
      }
      return json;
    } catch (err) {
      if (err.name === 'AbortError') {
        if (attempt < retries) continue;
        throw new Error(`Tiempo de espera agotado: ${new URL(url).pathname}`);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
}

async function getAccessToken(account) {
  const body = new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: buildJwt(account) });
  const json = await request(account.tokenUri, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body.toString() });
  if (!json?.access_token) throw new Error('Google no devolvió un token de acceso.');
  return json.access_token;
}

/** Resume la respuesta de la URL Inspection API en campos simples para el panel. */
export function summarizeInspection(result) {
  const idx = result?.inspectionResult?.indexStatusResult || {};
  const verdict = idx.verdict || 'VERDICT_UNSPECIFIED';
  const coverage = idx.coverageState || '';
  // "Submitted and indexed" / "Indexed, not submitted in sitemap" (y sus traducciones) = indexada.
  const indexed = verdict === 'PASS' || (/indexed|indexada/i.test(coverage) && !/not indexed|no indexada|sin indexar/i.test(coverage));
  return {
    indexed,
    verdict,
    coverage: coverage || 'Sin datos de Google todavía',
    lastCrawl: idx.lastCrawlTime && !idx.lastCrawlTime.startsWith('1970') ? idx.lastCrawlTime : null,
    robots: idx.robotsTxtState || null,
    fetch: idx.pageFetchState || null,
    canonicalOk: idx.googleCanonical && idx.userCanonical ? idx.googleCanonical === idx.userCanonical : null,
  };
}

function isoDate(d) {
  return d.toISOString().slice(0, 10);
}

/**
 * Consulta Search Console y guarda data/gsc/status.json.
 * @returns {Promise<{ok: boolean, skipped?: string, inspected?: number}>}
 */
export async function checkSearchConsole({ now = new Date(), maxInspections = MAX_INSPECTIONS } = {}) {
  // Preferente: token de acceso de corta duración obtenido sin claves (identidad federada de
  // GitHub Actions con Google Cloud). Alternativa: clave JSON de cuenta de servicio.
  const directToken = String(process.env.GSC_ACCESS_TOKEN || '').trim();
  let account = null;
  if (!directToken) {
    try {
      account = loadServiceAccount();
    } catch (err) {
      log.error(err.message);
      return { ok: false, skipped: err.message };
    }
    if (!account) {
      log.warn('Sin GSC_ACCESS_TOKEN ni GSC_SERVICE_ACCOUNT: se omite Search Console.');
      return { ok: false, skipped: 'sin clave' };
    }
  }

  const site = await getSiteConfig();
  const siteUrl = String(process.env.SITE_URL || site.url).replace(/\/+$/, '');
  const property = process.env.GSC_PROPERTY || site.searchConsole?.property || `${siteUrl}/`;
  const previous = await readJson(GSC_STATUS_FILE, { pages: {} });
  const status = {
    property,
    checkedAt: now.toISOString(),
    ok: true,
    error: null,
    sitemaps: [],
    totals: { clicks: 0, impressions: 0, ctr: 0, position: 0 },
    pages: {},
  };

  try {
    const token = directToken || (await getAccessToken(account));
    const auth = { Authorization: `Bearer ${token}` };
    const enc = encodeURIComponent(property);

    // 1) Sitemaps: se envían en cada ejecución (es idempotente) y se lee su estado.
    for (const name of ['sitemap.xml', 'news-sitemap.xml']) {
      const feed = `${siteUrl}/${name}`;
      try {
        await request(`${WEBMASTERS}/sites/${enc}/sitemaps/${encodeURIComponent(feed)}`, { method: 'PUT', headers: auth });
      } catch (err) {
        log.warn(`No se pudo enviar ${name}: ${err.message}`);
      }
    }
    try {
      const list = await request(`${WEBMASTERS}/sites/${enc}/sitemaps`, { headers: auth });
      status.sitemaps = (list?.sitemap || []).map((s) => ({
        path: s.path,
        lastSubmitted: s.lastSubmitted || null,
        lastDownloaded: s.lastDownloaded || null,
        pending: Boolean(s.isPending),
        errors: Number(s.errors || 0),
        warnings: Number(s.warnings || 0),
        submitted: (s.contents || []).reduce((a, c) => a + Number(c.submitted || 0), 0),
      }));
    } catch (err) {
      log.warn(`No se pudo leer el estado de los sitemaps: ${err.message}`);
    }

    // 2) Rendimiento de los últimos 28 días (los datos de Google llegan con ~2 días de retraso).
    const end = new Date(now.getTime() - 2 * 86400_000);
    const start = new Date(end.getTime() - 27 * 86400_000);
    const perf = new Map();
    try {
      const body = JSON.stringify({ startDate: isoDate(start), endDate: isoDate(end), dimensions: ['page'], rowLimit: 5000 });
      const res = await request(`${WEBMASTERS}/sites/${enc}/searchAnalytics/query`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body });
      for (const row of res?.rows || []) perf.set(row.keys[0], row);
      const totalsBody = JSON.stringify({ startDate: isoDate(start), endDate: isoDate(end) });
      const totals = await request(`${WEBMASTERS}/sites/${enc}/searchAnalytics/query`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: totalsBody });
      const t = totals?.rows?.[0];
      if (t) status.totals = { clicks: t.clicks || 0, impressions: t.impressions || 0, ctr: t.ctr || 0, position: t.position || 0 };
      status.range = { start: isoDate(start), end: isoDate(end) };
    } catch (err) {
      log.warn(`No se pudo leer el rendimiento: ${err.message}`);
    }

    // 3) Inspección de URLs: portada + artículos publicados (los más recientes primero).
    const posts = publishedPosts(await listPosts(), now).sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt));
    const urls = [`${siteUrl}/`, ...posts.map((p) => `${siteUrl}/${p.slug}/`)];
    let inspected = 0;
    for (const url of urls) {
      const prev = previous.pages?.[url];
      const fresh = prev?.indexed && prev.inspectedAt && now - new Date(prev.inspectedAt) < RECHECK_INDEXED_MS;
      let entry = prev ? { ...prev } : null;
      if (!fresh && inspected < maxInspections) {
        try {
          const res = await request(`${API}/v1/urlInspection/index:inspect`, {
            method: 'POST',
            headers: { ...auth, 'Content-Type': 'application/json' },
            body: JSON.stringify({ inspectionUrl: url, siteUrl: property, languageCode: 'es' }),
          });
          entry = { ...summarizeInspection(res), inspectedAt: now.toISOString() };
          inspected++;
        } catch (err) {
          log.warn(`Inspección fallida para ${url}: ${err.message}`);
          if (err.status === 403 || err.status === 401) throw err;
          entry = entry || { indexed: false, coverage: 'No se pudo consultar', inspectedAt: null };
        }
      }
      if (!entry) entry = { indexed: false, coverage: 'Pendiente de comprobar', inspectedAt: null };
      const p = perf.get(url);
      status.pages[url] = { ...entry, clicks: p?.clicks || 0, impressions: p?.impressions || 0, position: p ? Math.round(p.position * 10) / 10 : null };
    }
    const list = Object.values(status.pages);
    status.summary = { total: list.length, indexed: list.filter((x) => x.indexed).length, inspectedNow: inspected };
    log.info(`Search Console: ${status.summary.indexed}/${status.summary.total} URLs indexadas (${inspected} inspeccionadas ahora).`);
  } catch (err) {
    status.ok = false;
    status.error = err.status === 403 ? 'Sin permiso en Search Console: falta añadir la cuenta de servicio como usuario de la propiedad.' : err.message;
    // Se conservan los últimos datos buenos para que el panel no quede vacío.
    status.pages = previous.pages || {};
    status.sitemaps = status.sitemaps.length ? status.sitemaps : previous.sitemaps || [];
    status.summary = previous.summary || null;
    log.error(`Search Console: ${status.error}`);
  }

  await writeJson(GSC_STATUS_FILE, status);
  return { ok: status.ok, inspected: status.summary?.inspectedNow || 0 };
}

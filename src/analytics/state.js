// src/analytics/state.js
// Ficheros de estadísticas que se guardan en el repositorio (solo datos agregados, sin datos personales):
//   data/analytics/report.json     informe del último análisis (lo pinta el panel /panel/)
//   data/analytics/decisions.json  decisiones automáticas de los experimentos (horas, titulares, temas)

import path from 'node:path';
import { readFileSync } from 'node:fs';
import { PATHS, readJson, writeJson } from '../lib/fsutil.js';

export const ANALYTICS_DIR = path.join(PATHS.data, 'analytics');
export const REPORT_FILE = path.join(ANALYTICS_DIR, 'report.json');
export const DECISIONS_FILE = path.join(ANALYTICS_DIR, 'decisions.json');

export const EMPTY_DECISIONS = Object.freeze({ updatedAt: null, publishSlots: [], publishSlotsReason: '', headlines: {}, categoryWeights: {}, writerTips: [], history: [] });

/** Valida y completa un objeto de decisiones leído del disco (nunca lanza). */
export function sanitizeDecisions(input) {
  const d = input && typeof input === 'object' ? input : {};
  const slots = Array.isArray(d.publishSlots) ? d.publishSlots.filter((s) => typeof s === 'string' && /^([01]?\d|2[0-3]):[0-5]\d$/.test(s)) : [];
  const weights = {};
  if (d.categoryWeights && typeof d.categoryWeights === 'object') {
    for (const [k, v] of Object.entries(d.categoryWeights)) {
      const n = Number(v);
      if (/^[a-z0-9-]+$/.test(k) && Number.isFinite(n)) weights[k] = Math.max(0.5, Math.min(1.5, n));
    }
  }
  const headlines = {};
  if (d.headlines && typeof d.headlines === 'object') {
    for (const [slug, h] of Object.entries(d.headlines)) {
      if (!/^[a-z0-9-]+$/.test(slug) || !h || typeof h !== 'object') continue;
      headlines[slug] = {
        status: h.status === 'decided' ? 'decided' : 'running',
        winner: h.winner === 'b' ? 'b' : 'a',
        a: Math.max(0, Number(h.a) || 0),
        b: Math.max(0, Number(h.b) || 0),
        startedAt: typeof h.startedAt === 'string' ? h.startedAt : null,
        decidedAt: typeof h.decidedAt === 'string' ? h.decidedAt : null,
        reason: typeof h.reason === 'string' ? h.reason.slice(0, 200) : '',
      };
    }
  }
  return {
    updatedAt: typeof d.updatedAt === 'string' ? d.updatedAt : null,
    publishSlots: [...new Set(slots)].sort(),
    publishSlotsReason: typeof d.publishSlotsReason === 'string' ? d.publishSlotsReason.slice(0, 400) : '',
    headlines,
    categoryWeights: weights,
    writerTips: Array.isArray(d.writerTips) ? d.writerTips.filter((t) => typeof t === 'string').slice(0, 8).map((t) => t.slice(0, 300)) : [],
    publishHourStats: d.publishHourStats && typeof d.publishHourStats === 'object' ? d.publishHourStats : {},
    history: Array.isArray(d.history)
      ? d.history
          .filter((h) => h && typeof h.change === 'string')
          .slice(-40)
          .map((h) => ({ at: h.at, change: h.change.slice(0, 300), reason: typeof h.reason === 'string' ? h.reason.slice(0, 600) : '', details: Array.isArray(h.details) ? h.details.filter((x) => typeof x === 'string').slice(0, 8) : [] }))
      : [],
  };
}

/** Lectura síncrona (la usa getSiteConfig). Devuelve decisiones vacías si no hay fichero o está mal. */
export function readDecisionsSync(file = DECISIONS_FILE) {
  try {
    return sanitizeDecisions(JSON.parse(readFileSync(file, 'utf8')));
  } catch {
    return sanitizeDecisions(EMPTY_DECISIONS);
  }
}

export async function readDecisions(file = DECISIONS_FILE) {
  return sanitizeDecisions(await readJson(file, EMPTY_DECISIONS).catch(() => EMPTY_DECISIONS));
}

export async function readReport(file = REPORT_FILE) {
  try {
    const r = await readJson(file, null);
    return r && typeof r === 'object' ? r : null;
  } catch {
    return null;
  }
}

export async function saveAnalytics({ report, decisions }) {
  if (report) await writeJson(REPORT_FILE, report);
  if (decisions) await writeJson(DECISIONS_FILE, sanitizeDecisions(decisions));
}

/** Configuración de medición del sitio: endpoint público de GoatCounter o null si no está activada. */
export function analyticsSettings(site) {
  const a = site?.analytics && typeof site.analytics === 'object' ? site.analytics : {};
  const code = String(process.env.GOATCOUNTER_CODE || a.goatcounter?.code || '').trim().toLowerCase();
  if (!/^[a-z0-9-]{2,50}$/.test(code)) return { enabled: false, code: '', endpoint: '', origin: '', apiBase: '', vitalsSample: 0 };
  const origin = `https://${code}.goatcounter.com`;
  const vitals = Number(a.vitalsSample);
  return {
    enabled: true,
    code,
    origin,
    endpoint: `${origin}/count`,
    apiBase: `${origin}/api/v0`,
    dashboard: origin,
    vitalsSample: Number.isFinite(vitals) ? Math.max(0, Math.min(1, vitals)) : 0.25,
    // Recuento básico agregado (sin almacenamiento) antes de que el visitante elija. false = nada sin consentimiento.
    basicWithoutConsent: a.basicWithoutConsent !== false,
  };
}

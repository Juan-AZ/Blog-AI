// src/lib/journal.js
// Diario de decisiones del sistema: qué se ha hecho y POR QUÉ (temas elegidos y descartados, artículos
// redactados, actualizados y publicados, publicaciones en redes y cambios automáticos de los experimentos).
// Se muestra en /panel/. Un fichero por día y por proceso (data/journal/AAAA-MM-DD-<proceso>.json) para
// que dos tareas que escriben a la vez nunca choquen al guardar en git.

import fs from 'node:fs/promises';
import path from 'node:path';
import { PATHS, readJson, writeJson, listFiles } from './fsutil.js';
import { localDateKey } from './time.js';
import { createLogger } from './log.js';

const log = createLogger('journal');
export const JOURNAL_DIR = path.join(PATHS.data, 'journal');
const KEEP_DAYS = 90;
const SOURCES = ['recogida', 'redaccion', 'publicacion', 'redes', 'estadisticas', 'manual'];

/** Tipos de entrada y su etiqueta en el panel. */
export const ENTRY_TYPES = {
  recogida: 'Recogida de noticias',
  'tema-elegido': 'Tema elegido',
  'tema-descartado': 'Tema descartado',
  'actualizacion-encargada': 'Actualización encargada',
  'articulo-nuevo': 'Artículo redactado',
  'articulo-actualizado': 'Artículo actualizado',
  'encargo-descartado': 'Encargo descartado',
  publicado: 'Publicado',
  redes: 'Redes sociales',
  experimento: 'Cambio automático',
  analisis: 'Análisis diario',
  error: 'Incidencia',
};

function clean(value, max) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

/** Normaliza una entrada (nunca lanza). */
export function normalizeEntry(e, now = new Date()) {
  const type = ENTRY_TYPES[e?.type] ? e.type : 'error';
  const entry = { at: typeof e?.at === 'string' && !Number.isNaN(Date.parse(e.at)) ? e.at : now.toISOString(), type, title: clean(e?.title, 200), reason: clean(e?.reason, 600) };
  if (typeof e?.slug === 'string' && /^[a-z0-9-]{1,120}$/.test(e.slug)) entry.slug = e.slug;
  if (Array.isArray(e?.details)) {
    const details = e.details.map((d) => clean(d, 300)).filter(Boolean).slice(0, 8);
    if (details.length) entry.details = details;
  }
  return entry;
}

/**
 * Añade entradas al diario. Nunca interrumpe la tarea que lo llama: si falla, solo avisa en el log.
 * @param {'recogida'|'redaccion'|'publicacion'|'redes'|'estadisticas'|'manual'} source proceso que escribe
 * @param {object|object[]} entries { type, title, slug?, reason, details? }
 */
export async function journal(source, entries, { now = new Date(), timezone = 'Europe/Madrid', dir = JOURNAL_DIR } = {}) {
  try {
    const list = (Array.isArray(entries) ? entries : [entries]).filter(Boolean).map((e) => normalizeEntry(e, now));
    if (!list.length) return;
    const src = SOURCES.includes(source) ? source : 'manual';
    const file = path.join(dir, `${localDateKey(now, timezone)}-${src}.json`);
    const current = await readJson(file, []).catch(() => []);
    await writeJson(file, [...(Array.isArray(current) ? current : []), ...list]);
  } catch (err) {
    log.warn(`No se pudo escribir en el diario: ${err.message}`);
  }
}

/** Lee las entradas de los últimos `days` días (más recientes primero) y borra ficheros muy antiguos. */
export async function readJournal({ days = 30, now = new Date(), dir = JOURNAL_DIR, prune = false } = {}) {
  const out = [];
  let files = [];
  try {
    files = await listFiles(dir, '.json');
  } catch {
    return out;
  }
  for (const file of files) {
    const m = /^(\d{4}-\d{2}-\d{2})-[a-z]+\.json$/.exec(path.basename(file));
    if (!m) continue;
    const age = (now - new Date(`${m[1]}T12:00:00Z`)) / 86400_000;
    if (age > KEEP_DAYS && prune) {
      await fs.rm(file, { force: true }).catch(() => {});
      continue;
    }
    if (age > days + 1) continue;
    try {
      const list = await readJson(file, []);
      if (Array.isArray(list)) for (const e of list) out.push(normalizeEntry(e, now));
    } catch {
      // Fichero dañado: se ignora.
    }
  }
  return out.sort((a, b) => new Date(b.at) - new Date(a.at));
}

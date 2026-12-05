// src/lib/fsutil.js
// Utilidades de sistema de ficheros: rutas seguras, escritura atómica y JSON.

import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

/** Raíz del repositorio (dos niveles por encima de src/lib). */
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export const PATHS = {
  root: ROOT,
  config: path.join(ROOT, 'config'),
  content: path.join(ROOT, 'content'),
  posts: path.join(ROOT, 'content', 'posts'),
  pages: path.join(ROOT, 'content', 'pages'),
  media: path.join(ROOT, 'content', 'media'),
  data: path.join(ROOT, 'data'),
  queue: path.join(ROOT, 'data', 'queue'),
  briefs: path.join(ROOT, 'data', 'briefs'),
  state: path.join(ROOT, 'data', 'state'),
  cache: path.join(ROOT, 'data', 'cache'),
  videos: path.join(ROOT, 'data', 'videos'),
  dist: process.env.BLOG_DIST_DIR ? path.resolve(process.env.BLOG_DIST_DIR) : path.join(ROOT, 'dist'),
};

/**
 * Une rutas garantizando que el resultado queda dentro de `base` (evita path traversal).
 * Lanza un error si el resultado escapa del directorio base.
 */
export function safeJoin(base, ...segments) {
  const resolvedBase = path.resolve(base);
  const target = path.resolve(resolvedBase, ...segments.map((s) => String(s)));
  if (target !== resolvedBase && !target.startsWith(resolvedBase + path.sep)) {
    throw new Error(`Ruta fuera del directorio permitido: ${segments.join('/')}`);
  }
  return target;
}

export async function ensureDir(dir) {
  await fs.mkdir(dir, { recursive: true });
}

/** Escritura atómica: escribe en un temporal y renombra (no deja ficheros a medias). */
export async function writeFileAtomic(file, data, options = {}) {
  await ensureDir(path.dirname(file));
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  try {
    await fs.writeFile(tmp, data, { mode: options.mode ?? 0o644 });
    await fs.rename(tmp, file);
  } catch (err) {
    await fs.rm(tmp, { force: true }).catch(() => {});
    throw err;
  }
}

export async function readJson(file, fallback = undefined) {
  try {
    const text = await fs.readFile(file, 'utf8');
    return JSON.parse(text);
  } catch (err) {
    if (err.code === 'ENOENT' && fallback !== undefined) return fallback;
    if (err instanceof SyntaxError) {
      throw new Error(`JSON inválido en ${path.relative(ROOT, file)}: ${err.message}`);
    }
    throw err;
  }
}

export async function writeJson(file, data, options = {}) {
  await writeFileAtomic(file, `${JSON.stringify(data, null, 2)}\n`, options);
}

export async function listFiles(dir, extension) {
  if (!existsSync(dir)) return [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  return entries
    .filter((e) => e.isFile() && (!extension || e.name.endsWith(extension)))
    .map((e) => path.join(dir, e.name))
    .sort();
}

export async function copyDir(src, dest) {
  if (!existsSync(src)) return;
  await fs.cp(src, dest, { recursive: true, force: true });
}

export async function fileExists(file) {
  try {
    await fs.access(file);
    return true;
  } catch {
    return false;
  }
}

/** Hash corto (para nombres de ficheros cacheables). */
export function shortHash(data, length = 10) {
  return crypto.createHash('sha256').update(data).digest('hex').slice(0, length);
}

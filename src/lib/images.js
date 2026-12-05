// src/lib/images.js
// Procesado de imágenes con sharp: variantes responsive AVIF/WebP, fallback JPEG, imagen OG
// y saneado de subidas (re-codificación completa: elimina metadatos y cualquier carga oculta).

import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { ensureDir } from './fsutil.js';

export const RESPONSIVE_WIDTHS = [480, 800, 1200, 1600];
const MAX_INPUT_PIXELS = 40_000_000; // 40 MP: evita "bombas" de descompresión
const ALLOWED_UPLOAD_FORMATS = new Set(['jpeg', 'png', 'webp', 'avif', 'gif']);

sharp.cache({ memory: 200, files: 0 });

async function isFresh(output, sourceMtimeMs) {
  try {
    const st = await fs.stat(output);
    return st.mtimeMs >= sourceMtimeMs;
  } catch {
    return false;
  }
}

/**
 * Genera variantes responsive de una imagen.
 * @param {string} sourceAbs ruta absoluta de la imagen original
 * @param {string} outDirAbs directorio de salida absoluto
 * @param {string} publicBase prefijo público (p. ej. "/media/2026/12")
 * @param {string} baseName nombre base sin extensión
 */
export async function processResponsive(sourceAbs, outDirAbs, publicBase, baseName, widths = RESPONSIVE_WIDTHS) {
  const srcStat = await fs.stat(sourceAbs);
  const meta = await sharp(sourceAbs, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
  if (!meta.width || !meta.height) throw new Error(`Imagen sin dimensiones: ${sourceAbs}`);
  const isSvg = meta.format === 'svg';
  const originalWidth = meta.width;
  const targetWidths = [...new Set(widths.filter((w) => w < originalWidth).concat(Math.min(originalWidth, Math.max(...widths))))].sort((a, b) => a - b);
  await ensureDir(outDirAbs);

  const result = { width: 0, height: 0, avif: [], webp: [], fallback: '' };
  for (const w of targetWidths) {
    const h = Math.round((meta.height / meta.width) * w);
    for (const format of ['avif', 'webp']) {
      const file = `${baseName}-${w}.${format}`;
      const out = path.join(outDirAbs, file);
      if (!(await isFresh(out, srcStat.mtimeMs))) {
        const pipeline = sharp(sourceAbs, { limitInputPixels: MAX_INPUT_PIXELS, density: isSvg ? 144 : undefined }).rotate().resize({ width: w, withoutEnlargement: !isSvg });
        if (format === 'avif') await pipeline.avif({ quality: 55, effort: 4 }).toFile(out);
        else await pipeline.webp({ quality: 78, effort: 5 }).toFile(out);
      }
      result[format].push({ width: w, src: `${publicBase}/${file}` });
    }
    result.width = w;
    result.height = h;
  }
  const fallbackFile = `${baseName}-${result.width}.jpg`;
  const fallbackOut = path.join(outDirAbs, fallbackFile);
  if (!(await isFresh(fallbackOut, srcStat.mtimeMs))) {
    await sharp(sourceAbs, { limitInputPixels: MAX_INPUT_PIXELS, density: isSvg ? 144 : undefined })
      .rotate()
      .resize({ width: result.width, withoutEnlargement: !isSvg })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 80, mozjpeg: true, progressive: true })
      .toFile(fallbackOut);
  }
  result.fallback = `${publicBase}/${fallbackFile}`;
  return result;
}

/** Imagen para redes sociales (Open Graph / X): 1200x630 JPEG recortada al centro. */
export async function makeOgImage(sourceAbs, outAbs) {
  const srcStat = await fs.stat(sourceAbs);
  if (await isFresh(outAbs, srcStat.mtimeMs)) return;
  await ensureDir(path.dirname(outAbs));
  await sharp(sourceAbs, { limitInputPixels: MAX_INPUT_PIXELS, density: 144 })
    .rotate()
    .resize(1200, 630, { fit: 'cover', position: 'attention' })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 82, mozjpeg: true, progressive: true })
    .toFile(outAbs);
}

/**
 * Valida y re-codifica una imagen subida. Devuelve {buffer, ext, width, height}.
 * Rechaza formatos no permitidos (incluido SVG, que puede contener scripts).
 */
export async function sanitizeUpload(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) throw new Error('Fichero vacío');
  let meta;
  try {
    meta = await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
  } catch {
    throw new Error('El fichero no es una imagen válida');
  }
  if (!ALLOWED_UPLOAD_FORMATS.has(meta.format)) throw new Error(`Formato no permitido: ${meta.format}`);
  const base = sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS, animated: false })
    .rotate()
    .resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true });
  // Sin withMetadata(): sharp elimina EXIF/GPS/ICC por defecto.
  if (meta.hasAlpha && meta.format !== 'jpeg') {
    const { data, info } = await base.png({ compressionLevel: 9 }).toBuffer({ resolveWithObject: true });
    return { buffer: data, ext: 'png', width: info.width, height: info.height };
  }
  const { data, info } = await base.jpeg({ quality: 88, mozjpeg: true }).toBuffer({ resolveWithObject: true });
  return { buffer: data, ext: 'jpg', width: info.width, height: info.height };
}

/** Construye el atributo srcset a partir de una lista de variantes. */
export function srcsetOf(variants) {
  return variants.map((v) => `${v.src} ${v.width}w`).join(', ');
}

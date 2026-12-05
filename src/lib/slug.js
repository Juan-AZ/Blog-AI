// src/lib/slug.js
// Generación y validación de slugs (URLs amigables).

export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const MAX_SLUG_LENGTH = 90;

export function slugify(input, maxLength = 80) {
  const base = String(input ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/ñ/g, 'n')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (base.length <= maxLength) return base;
  const cut = base.slice(0, maxLength);
  const lastDash = cut.lastIndexOf('-');
  return (lastDash > maxLength * 0.5 ? cut.slice(0, lastDash) : cut).replace(/-+$/g, '');
}

export function isValidSlug(slug) {
  return typeof slug === 'string' && slug.length > 0 && slug.length <= MAX_SLUG_LENGTH && SLUG_RE.test(slug);
}

/** Devuelve un slug único añadiendo sufijo numérico si ya existe. */
export function uniqueSlug(desired, existing) {
  const taken = existing instanceof Set ? existing : new Set(existing);
  let slug = slugify(desired) || 'articulo';
  if (!taken.has(slug)) return slug;
  for (let i = 2; i < 1000; i += 1) {
    const candidate = `${slug.slice(0, MAX_SLUG_LENGTH - 5)}-${i}`;
    if (!taken.has(candidate)) return candidate;
  }
  throw new Error(`No se pudo generar un slug único para "${desired}"`);
}

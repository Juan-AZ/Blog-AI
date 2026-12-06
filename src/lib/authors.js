// Firmas editoriales por sección: quién firma cada artículo según su categoría.
//
// Cada autor de config/site.json puede declarar "categories": [...]. Un artículo nuevo se asigna
// al autor de su categoría; si varios cubren la misma, al que menos artículos firma en total (reparto
// de trabajo equilibrado entre la redacción y resultado estable). Sin candidato, firma el autor por defecto (la Redacción).
//
// Las firmas con "type": "pen-name" son seudónimos editoriales: se declaran como tales en su página de
// autor y en la política editorial (no son periodistas reales ni llevan foto ni currículum inventado).

/** Autores que cubren una categoría, en el orden de config/site.json. */
export function authorsForCategory(site, category) {
  if (!site || !site.authors || typeof category !== 'string') return [];
  return Object.entries(site.authors)
    .filter(([, a]) => Array.isArray(a?.categories) && a.categories.includes(category))
    .map(([slug]) => slug);
}

/**
 * Elige quién firma un artículo de la categoría dada.
 * @param {object} site configuración del sitio
 * @param {string} category slug de la categoría
 * @param {Array<{author?: string, slug?: string}>} posts artículos existentes (para equilibrar la carga total)
 * @param {{exclude?: string}} [opts] slug del artículo que se está reasignando (no cuenta para el reparto)
 * @returns {string} slug del autor (siempre uno existente)
 */
export function pickAuthor(site, category, posts = [], { exclude = '' } = {}) {
  const fallback = site?.authors?.[site?.defaultAuthor] ? site.defaultAuthor : Object.keys(site?.authors || {})[0];
  const candidates = authorsForCategory(site, category);
  if (!candidates.length) return fallback;
  if (candidates.length === 1) return candidates[0];
  const load = new Map(candidates.map((c) => [c, 0]));
  for (const p of Array.isArray(posts) ? posts : []) {
    if (!p || p.slug === exclude || !load.has(p.author)) continue;
    load.set(p.author, load.get(p.author) + 1);
  }
  // Menor carga primero; a igualdad, el orden de la configuración (resultado estable).
  return candidates.reduce((best, c) => (load.get(c) < load.get(best) ? c : best), candidates[0]);
}

/** Nombres de las secciones que cubre un autor (para su ficha). */
export function authorSections(site, author) {
  if (!author || !Array.isArray(author.categories)) return [];
  return author.categories.map((c) => site.categories?.[c]?.name).filter(Boolean);
}

/**
 * Reparte los artículos entre las firmas de su sección, en orden de publicación, como si se hubieran
 * asignado al escribirlos. Devuelve solo los cambios ({slug, from, to}); no escribe nada.
 * @param {object} site
 * @param {Array<object>} posts
 * @param {{all?: boolean}} [opts] all = reasignar también los que ya tienen una firma de su sección
 */
export function planAuthorAssignments(site, posts, { all = false } = {}) {
  const sorted = [...(Array.isArray(posts) ? posts : [])]
    .filter((p) => p && typeof p.slug === 'string')
    .sort((a, b) => String(a.publishedAt || a.publishAt || a.createdAt || '').localeCompare(String(b.publishedAt || b.publishAt || b.createdAt || '')));
  const assigned = [];
  const changes = [];
  for (const p of sorted) {
    // Los artículos escritos a mano (origin manual) conservan la firma que eligió la persona.
    const keep = p.origin !== 'auto' || (!all && authorsForCategory(site, p.category).includes(p.author));
    const to = keep ? p.author : pickAuthor(site, p.category, assigned);
    if (to !== p.author) changes.push({ slug: p.slug, from: p.author, to });
    assigned.push({ slug: p.slug, category: p.category, author: to });
  }
  return changes;
}

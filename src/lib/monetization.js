// src/lib/monetization.js
// Publicidad (Google AdSense) y preparación del sitio para que Google lo considere contenido útil.
//
// Fases (todo se controla desde config/site.json → "ads"):
//   1. Sin cuenta: client vacío. No se publica nada de anuncios; el panel muestra qué falta.
//   2. Cuenta solicitada: client = "ca-pub-…". Se publica la meta google-adsense-account y ads.txt
//      para que AdSense verifique el sitio, pero todavía no se cargan anuncios.
//   3. Cuenta aprobada: enabled = true. Se carga adsbygoogle.js (que trae el mensaje de consentimiento
//      certificado de Google, TCF) y se pintan los huecos con anuncio.

import { publishedPosts } from './posts.js';
import { pagePath } from './i18n.js';

const CLIENT_RE = /^ca-pub-\d{10,20}$/;
const SLOT_RE = /^\d{6,20}$/;
// Hosts que pertenecen a otra empresa: AdSense exige poder gestionar la raíz del dominio (ads.txt).
const SHARED_HOSTS = /(\.github\.io|\.netlify\.app|\.vercel\.app|\.pages\.dev|\.onrender\.com|\.web\.app|\.firebaseapp\.com)$/i;
const PLACEHOLDER_RE = /\[(?:NOMBRE|NIF|CIF|DIRECCI[ÓO]N|DOMICILIO|NAME|TAX ID|ADDRESS)[^\]]*\]|pendiente de (?:completar|revisar)|to be completed/i;

// Páginas de confianza por papel; su slug depende del idioma del sitio (src/lib/i18n.js PAGE_SLUGS).
export const REQUIRED_PAGES = Object.freeze([
  { role: 'about', name: 'Sobre nosotros' },
  { role: 'editorial', name: 'Política editorial' },
  { role: 'contact', name: 'Contacto' },
  { role: 'legal', name: 'Aviso legal' },
  { role: 'privacy', name: 'Política de privacidad' },
  { role: 'cookies', name: 'Política de cookies' },
]);

/** Slug de una página de confianza en el idioma del sitio. */
function roleSlug(site, role) {
  return pagePath(site, role).replace(/^\/+|\/+$/g, '');
}

/**
 * Lee y valida la configuración de anuncios. Nunca lanza: ante cualquier dato raro, anuncios apagados.
 * @returns {{client: string, pubId: string, verify: boolean, active: boolean, slots: Record<string, string>, consentMessageReady: boolean, minPostsForReview: number}}
 */
export function adsSettings(site) {
  const cfg = site && typeof site.ads === 'object' && site.ads ? site.ads : {};
  const client = typeof cfg.client === 'string' && CLIENT_RE.test(cfg.client.trim()) ? cfg.client.trim() : '';
  const slots = {};
  if (cfg.slots && typeof cfg.slots === 'object') {
    for (const [name, id] of Object.entries(cfg.slots)) {
      if (/^[a-zA-Z]+$/.test(name) && typeof id === 'string' && SLOT_RE.test(id.trim())) slots[name] = id.trim();
    }
  }
  const minPosts = Number(cfg.minPostsForReview);
  return {
    client,
    pubId: client ? client.replace(/^ca-/, '') : '',
    verify: Boolean(client),
    active: Boolean(client) && cfg.enabled === true,
    slots,
    consentMessageReady: cfg.consentMessageReady === true,
    minPostsForReview: Number.isInteger(minPosts) && minPosts > 0 && minPosts <= 500 ? minPosts : 30,
  };
}

/** Contenido de ads.txt (IAB). f08c47fec0942fa0 es el identificador público de Google en ads.txt. */
export function adsTxt(ads) {
  if (!ads?.pubId) return '';
  return `google.com, ${ads.pubId}, DIRECT, f08c47fec0942fa0\n`;
}

/** ¿El sitio vive en un dominio propio (no en un subdominio de GitHub Pages, Netlify, etc.)? */
export function hasOwnDomain(siteUrl) {
  try {
    const u = new URL(siteUrl);
    return !SHARED_HOSTS.test(u.hostname) && (u.pathname === '/' || u.pathname === '');
  } catch {
    return false;
  }
}

/**
 * Bloques condicionales en las páginas fijas, para que privacidad y cookies digan la verdad
 * con y sin anuncios:  <!--si-anuncios-->…<!--/si-anuncios-->  y  <!--sin-anuncios-->…<!--/sin-anuncios-->
 */
export function applyAdsBlocks(markdown, adsActive) {
  const text = String(markdown ?? '');
  const keep = adsActive ? 'si-anuncios' : 'sin-anuncios';
  const drop = adsActive ? 'sin-anuncios' : 'si-anuncios';
  return text
    .replace(new RegExp(`<!--${drop}-->[\\s\\S]*?<!--/${drop}-->\\n?`, 'g'), '')
    .replace(new RegExp(`<!--/?${keep}-->\\n?`, 'g'), '');
}

function wordCount(body) {
  return String(body || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`|[\]-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean).length;
}

/**
 * Lista de comprobación para pedir AdSense y para no parecer «contenido a escala» ante Google.
 * Cada punto dice quién tiene que hacerlo: Juan (cuentas, datos legales, dominio) o el sistema.
 * @returns {{ready: boolean, done: number, total: number, items: Array<{id: string, label: string, ok: boolean, detail: string, owner: 'Juan'|'Sistema'}>}}
 */
export function adsenseReadiness(site, allPosts = [], pages = [], now = new Date()) {
  const items = [];
  const add = (id, label, ok, detail, owner = 'Sistema') => items.push({ id, label, ok: Boolean(ok), detail, owner });
  const ads = adsSettings(site);
  const posts = publishedPosts(allPosts, now);
  const pageBySlug = new Map(pages.filter((p) => p && p.status !== 'draft').map((p) => [p.slug, p]));

  const ownDomain = hasOwnDomain(site.url);
  add('domain', 'Dominio propio (p. ej. gotrends.es)', ownDomain, ownDomain ? site.url : 'AdSense no acepta subdominios de GitHub Pages: hay que comprar el dominio y apuntarlo a la web.', 'Juan');

  const legal = pageBySlug.get(roleSlug(site, 'legal'));
  const legalOk = Boolean(legal) && !PLACEHOLDER_RE.test(String(legal.body || ''));
  add('legal', 'Datos del titular en el aviso legal (nombre, NIF y domicilio)', legalOk, legalOk ? 'Completo.' : 'Obligatorio por la LSSI-CE al tener ingresos por publicidad. Faltan los datos reales del titular.', 'Juan');

  const privacy = pageBySlug.get(roleSlug(site, 'privacy'));
  const privacyOk = Boolean(privacy) && !PLACEHOLDER_RE.test(String(privacy.body || ''));
  add('privacy-owner', 'Responsable del tratamiento en la política de privacidad', privacyOk, privacyOk ? 'Completo.' : 'Falta el nombre del responsable del tratamiento (el mismo titular del aviso legal).', 'Juan');

  const missing = REQUIRED_PAGES.filter((p) => !pageBySlug.has(roleSlug(site, p.role))).map((p) => p.name);
  add('pages', 'Páginas de confianza publicadas', missing.length === 0, missing.length ? `Faltan: ${missing.join(', ')}.` : REQUIRED_PAGES.map((p) => p.name).join(', ') + '.');

  add('volume', `Al menos ${ads.minPostsForReview} artículos publicados`, posts.length >= ads.minPostsForReview, `Hay ${posts.length}. AdSense rechaza sitios con poco contenido («contenido de poco valor»).`);

  const minWords = Number(site.generation?.minWords) || 450;
  // Las piezas marcadas noindex (p. ej. la presentación del blog) no salen en Google ni llevan anuncios.
  const thin = posts.filter((p) => !p.seo?.noindex && wordCount(p.body) < Math.round(minWords * 0.8));
  add('thin', 'Ningún artículo escaso', thin.length === 0, thin.length ? `Revisar o ampliar: ${thin.slice(0, 5).map((p) => p.slug).join(', ')}${thin.length > 5 ? '…' : ''}.` : `Todos superan ~${Math.round(minWords * 0.8)} palabras.`);

  const unsourced = posts.filter((p) => p.origin === 'auto' && !(Array.isArray(p.sources) && p.sources.some((s) => /^https?:\/\//.test(String(s?.url || '')))));
  add('sources', 'Cada artículo automático cita y enlaza sus fuentes', unsourced.length === 0, unsourced.length ? `Sin fuentes: ${unsourced.slice(0, 5).map((p) => p.slug).join(', ')}.` : 'Todos citan sus fuentes.');

  const maxPerDay = Number(site.schedule?.maxArticlesPerDay) || 3;
  const since = now.getTime() - 14 * 86400_000;
  const recent = posts.filter((p) => new Date(p.publishedAt).getTime() >= since).length;
  const perDay = recent / 14;
  add('pace', `Ritmo de publicación razonable (≤ ${maxPerDay} al día de media)`, perDay <= maxPerDay, `${perDay.toFixed(1)} artículos al día de media en las dos últimas semanas. Publicar en masa es una señal de «abuso de contenido a escala».`);

  add('ai-note', 'Nota de transparencia sobre el uso de IA en cada artículo', true, 'La añade la web sola en cada artículo automático y enlaza a la política editorial.');

  add('account', 'Cuenta de AdSense solicitada (código ca-pub en site.json)', ads.verify, ads.verify ? `${ads.client} (meta de verificación y ads.txt publicados).` : 'Se pide en adsense.google.com con la cuenta de la marca cuando lo anterior esté listo.', 'Juan');

  add('ads-txt', 'ads.txt en la raíz del dominio', ads.verify && ownDomain, ads.verify && ownDomain ? `${new URL(site.url).origin}/ads.txt` : 'Se genera solo con el código ca-pub, pero solo vale en la raíz de un dominio propio.');

  add('cmp', 'Mensaje de consentimiento de Google (TCF) para la UE creado en AdSense', ads.consentMessageReady, ads.consentMessageReady ? 'Listo.' : 'En AdSense → Privacidad y mensajes → Mensaje de reglamentos europeos (gratis). Sin él no hay anuncios personalizados en la UE.', 'Juan');

  const done = items.filter((i) => i.ok).length;
  return { ready: done === items.length, done, total: items.length, items };
}

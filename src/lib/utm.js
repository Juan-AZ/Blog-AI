// src/lib/utm.js
// Enlaces con parámetros UTM (utm_source = red social) para saber de dónde llega cada visita.

/**
 * @param {string} url URL absoluta
 * @param {{source: string, medium: string, campaign?: string, content?: string}} utm
 * @returns {string} la URL con UTM, o la original si no es válida
 */
export function utmUrl(url, { source, medium, campaign = '', content = '' } = {}) {
  try {
    const u = new URL(url);
    if (source) u.searchParams.set('utm_source', String(source));
    if (medium) u.searchParams.set('utm_medium', String(medium));
    if (campaign) u.searchParams.set('utm_campaign', String(campaign));
    if (content) u.searchParams.set('utm_content', String(content));
    return u.toString();
  } catch {
    return url;
  }
}

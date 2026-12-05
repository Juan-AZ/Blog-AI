// src/social/oauth1.js
// Firma OAuth 1.0a (HMAC-SHA1) según RFC 5849, necesaria para publicar en X con contexto de usuario.

import crypto from 'node:crypto';

/** Codificación porcentual estricta de RFC 3986. */
export function percentEncode(value) {
  return encodeURIComponent(String(value)).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

/**
 * Construye la cabecera Authorization OAuth 1.0a.
 * @param {{method: string, url: string, params?: Record<string,string>, consumerKey: string, consumerSecret: string, token: string, tokenSecret: string, nonce?: string, timestamp?: string}} o
 */
export function oauth1Header(o) {
  const url = new URL(o.url);
  const oauth = {
    oauth_consumer_key: o.consumerKey,
    oauth_nonce: o.nonce || crypto.randomBytes(16).toString('hex'),
    oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: o.timestamp || String(Math.floor(Date.now() / 1000)),
    oauth_token: o.token,
    oauth_version: '1.0',
  };
  const all = [];
  for (const [k, v] of url.searchParams) all.push([k, v]);
  for (const [k, v] of Object.entries(o.params || {})) all.push([k, v]);
  for (const [k, v] of Object.entries(oauth)) all.push([k, v]);
  const paramString = all
    .map(([k, v]) => [percentEncode(k), percentEncode(v)])
    .sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : 1) : a[0] < b[0] ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join('&');
  const baseUrl = `${url.protocol}//${url.host}${url.pathname}`;
  const base = [o.method.toUpperCase(), percentEncode(baseUrl), percentEncode(paramString)].join('&');
  const signingKey = `${percentEncode(o.consumerSecret)}&${percentEncode(o.tokenSecret)}`;
  const signature = crypto.createHmac('sha1', signingKey).update(base).digest('base64');
  const header = { ...oauth, oauth_signature: signature };
  return `OAuth ${Object.entries(header)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([k, v]) => `${percentEncode(k)}="${percentEncode(v)}"`)
    .join(', ')}`;
}

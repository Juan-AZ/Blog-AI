// src/lib/net.js
// Descargas HTTP seguras para el recolector: solo http(s), bloqueo de IPs privadas (anti-SSRF)
// validado en el propio "lookup" de la conexión (inmune a DNS rebinding), redirecciones
// revalidadas, descompresión limitada, límite de tamaño y tiempo de espera.

import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';
import zlib from 'node:zlib';

const USER_AGENT = 'GoTrends-NewsBot/1.0 (lector de feeds RSS)';

const blockList4 = new net.BlockList();
const blockList6 = new net.BlockList();
for (const [addr, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3],
]) blockList4.addSubnet(addr, prefix, 'ipv4');
for (const [addr, prefix] of [
  ['::', 96], // incluye :: , ::1 y direcciones compatibles IPv4
  ['::ffff:0:0', 96], // IPv4 mapeadas
  ['64:ff9b::', 96], ['64:ff9b:1::', 48], // NAT64
  ['100::', 64], ['2001::', 32], ['2001:db8::', 32], ['2002::', 16], // descarte, Teredo, documentación, 6to4
  ['fc00::', 7], ['fe80::', 10], ['fec0::', 10], ['ff00::', 8],
]) blockList6.addSubnet(addr, prefix, 'ipv6');

/** true si la IP pertenece a rangos privados, locales, reservados, de traducción o de metadatos cloud. */
export function isPrivateIp(ip) {
  const family = net.isIP(ip);
  if (family === 4) return blockList4.check(ip, 'ipv4');
  if (family === 6) {
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
    if (mapped) return true;
    return blockList6.check(ip, 'ipv6');
  }
  return true;
}

/** lookup que rechaza cualquier IP no pública: se ejecuta en la conexión real. */
function safeLookup(hostname, options, callback) {
  dns.lookup(hostname, { ...options, all: true, verbatim: true }, (err, addresses) => {
    if (err) return callback(err);
    const list = Array.isArray(addresses) ? addresses : [{ address: addresses, family: options.family || 4 }];
    if (!list.length) return callback(new Error(`No se pudo resolver ${hostname}`));
    const bad = list.find((a) => isPrivateIp(a.address));
    if (bad && !process.env.ALLOW_PRIVATE_FETCH) return callback(new Error(`Destino no permitido (${hostname} resuelve a una IP privada)`));
    if (options.all) return callback(null, list);
    return callback(null, list[0].address, list[0].family);
  });
}

function requestOnce(url, { headers, timeoutMs, maxBytes }) {
  return new Promise((resolve, reject) => {
    const lib = url.protocol === 'https:' ? https : http;
    const host = url.hostname.replace(/^\[|\]$/g, '');
    if (net.isIP(host) && isPrivateIp(host) && !process.env.ALLOW_PRIVATE_FETCH) {
      reject(new Error(`Destino no permitido (IP privada): ${host}`));
      return;
    }
    const req = lib.request(
      url,
      { method: 'GET', headers, lookup: safeLookup, timeout: timeoutMs, agent: false },
      (res) => {
        const status = res.statusCode || 0;
        if (status >= 300 && status < 400) {
          res.resume();
          resolve({ status, headers: res.headers, body: Buffer.alloc(0) });
          return;
        }
        const declared = Number(res.headers['content-length'] || 0);
        if (declared > maxBytes) {
          res.destroy();
          reject(new Error(`Respuesta demasiado grande (${declared} bytes)`));
          return;
        }
        const encoding = String(res.headers['content-encoding'] || '').toLowerCase();
        let stream = res;
        if (encoding === 'gzip' || encoding === 'x-gzip') stream = res.pipe(zlib.createGunzip());
        else if (encoding === 'deflate') stream = res.pipe(zlib.createInflate());
        else if (encoding === 'br') stream = res.pipe(zlib.createBrotliDecompress());
        const chunks = [];
        let total = 0;
        stream.on('data', (chunk) => {
          total += chunk.length;
          if (total > maxBytes) {
            req.destroy();
            stream.destroy();
            reject(new Error(`Respuesta demasiado grande (> ${maxBytes} bytes)`));
            return;
          }
          chunks.push(chunk);
        });
        stream.on('end', () => resolve({ status, headers: res.headers, body: Buffer.concat(chunks) }));
        stream.on('error', (err) => reject(new Error(`Error al leer la respuesta: ${err.message}`)));
      },
    );
    req.on('timeout', () => req.destroy(new Error(`Tiempo de espera agotado (${timeoutMs} ms) para ${url.host}`)));
    req.on('error', reject);
    req.end();
  });
}

/**
 * Descarga una URL de forma segura.
 * @param {string} url
 * @param {{timeoutMs?: number, maxBytes?: number, accept?: string, maxRedirects?: number, headers?: Record<string,string>, userAgent?: string}} [opts]
 * @returns {Promise<{url: string, status: number, ok: boolean, notModified: boolean, contentType: string, text: string, etag: string, lastModified: string}>}
 */
export async function safeFetchText(url, opts = {}) {
  const timeoutMs = opts.timeoutMs ?? 20_000;
  const maxBytes = opts.maxBytes ?? 3_000_000;
  const maxRedirects = opts.maxRedirects ?? 5;
  let current = url;

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    let parsed;
    try {
      parsed = new URL(current);
    } catch {
      throw new Error(`URL inválida: ${current}`);
    }
    if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error(`Protocolo no permitido: ${parsed.protocol}`);
    if (parsed.username || parsed.password) throw new Error('No se permiten credenciales en la URL');

    const res = await requestOnce(parsed, {
      timeoutMs,
      maxBytes,
      headers: {
        'User-Agent': opts.userAgent || process.env.BOT_USER_AGENT || USER_AGENT,
        Accept: opts.accept || 'application/rss+xml, application/atom+xml, application/xml, text/xml, text/html;q=0.9, */*;q=0.5',
        'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
        'Accept-Encoding': 'gzip, deflate, br',
        ...(opts.headers || {}),
      },
    });
    const etag = String(res.headers.etag || '');
    const lastModified = String(res.headers['last-modified'] || '');

    if (res.status === 304) {
      return { url: parsed.toString(), status: 304, ok: true, notModified: true, contentType: '', text: '', etag, lastModified };
    }
    if (res.status >= 300 && res.status < 400 && res.headers.location) {
      current = new URL(String(res.headers.location), parsed).toString();
      continue;
    }
    const contentType = String(res.headers['content-type'] || '');
    const charset = /charset=([\w-]+)/i.exec(contentType)?.[1]?.toLowerCase() || 'utf-8';
    let text;
    try {
      text = new TextDecoder(charset).decode(res.body);
    } catch {
      text = new TextDecoder('utf-8').decode(res.body);
    }
    return { url: parsed.toString(), status: res.status, ok: res.status >= 200 && res.status < 300, notModified: false, contentType, text, etag, lastModified };
  }
  throw new Error(`Demasiadas redirecciones para ${url}`);
}

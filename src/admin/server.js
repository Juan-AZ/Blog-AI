// src/admin/server.js
// Panel de administración. Servidor HTTP mínimo (sin frameworks) pensado para ejecutarse
// en local (127.0.0.1) o detrás de un proxy HTTPS con acceso restringido (Cloudflare Access,
// Tailscale...). El sitio público es estático y NO depende de este servidor.
//
// Defensas: contraseña scrypt + TOTP obligatorio, sesiones con caducidad y rotación,
// cookies HttpOnly/SameSite=Strict(/Secure), token CSRF + comprobación de Origin,
// validación de Host (anti DNS rebinding), CSP estricta, límites de tamaño y de intentos.

import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import Busboy from 'busboy';
import { getSiteConfig, loadDotEnv } from '../lib/config.js';
import { PATHS, safeJoin, writeFileAtomic, readJson, ensureDir } from '../lib/fsutil.js';
import { listPosts, getPost, savePost, deletePost, normalizeMediaPath } from '../lib/posts.js';
import { slugify, isValidSlug } from '../lib/slug.js';
import { renderMarkdown } from '../lib/markdown.js';
import { sanitizeUpload } from '../lib/images.js';
import { createCover } from '../lib/cover.js';
import { zonedDate } from '../lib/time.js';
import { createLogger } from '../lib/log.js';
import { pickAuthor } from '../lib/authors.js';
import { SessionStore, LoginLimiter, loadCredentials, saveCredentials, verifyPassword, verifyTotp, safeEqual } from './auth.js';
import * as V from './views.js';

loadDotEnv();
const log = createLogger('admin');
const STATIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'static');
const MAX_FORM_BYTES = 2 * 1024 * 1024;
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

// ---------- Configuración ----------
export function adminConfig(env = process.env) {
  const port = Number(env.ADMIN_PORT || 4321);
  const host = env.ADMIN_HOST || '127.0.0.1';
  // En GitHub Codespaces el panel se abre por el puerto reenviado (HTTPS y solo para tu cuenta de GitHub).
  const codespaceUrl =
    env.CODESPACE_NAME && env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN ? `https://${env.CODESPACE_NAME}-${port}.${env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}` : '';
  const publicUrl = (env.ADMIN_PUBLIC_URL || codespaceUrl || `http://localhost:${port}`).replace(/\/+$/, '');
  const pub = new URL(publicUrl);
  const secure = pub.protocol === 'https:';
  const allowedHosts = new Set(
    (env.ADMIN_ALLOWED_HOSTS ? env.ADMIN_ALLOWED_HOSTS.split(',') : [pub.host, `127.0.0.1:${port}`, `localhost:${port}`]).map((h) => h.trim().toLowerCase()).filter(Boolean),
  );
  const allowedOrigins = new Set([...allowedHosts].map((h) => `${secure ? 'https' : 'http'}://${h}`).concat(pub.origin));
  const loopback = ['127.0.0.1', '::1', 'localhost'].includes(host);
  return { port, host, publicUrl, secure, allowedHosts, allowedOrigins, loopback, trustProxy: env.ADMIN_TRUST_PROXY === '1', cookieName: secure ? '__Host-blogai_admin' : 'blogai_admin' };
}

// ---------- Utilidades HTTP ----------
function securityHeaders(res, cfg) {
  res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; connect-src 'self'");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  // same-origin (no "no-referrer"): con no-referrer los navegadores envían "Origin: null" en los POST y la comprobación de origen fallaría.
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  if (cfg.secure) res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains');
}

function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (k && !(k in out)) out[k] = decodeURIComponent(v);
  }
  return out;
}

function setSessionCookie(res, cfg, id, maxAgeSec = 8 * 3600) {
  const attrs = [`${cfg.cookieName}=${id}`, 'Path=/', 'HttpOnly', 'SameSite=Strict', `Max-Age=${maxAgeSec}`];
  if (cfg.secure) attrs.push('Secure');
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function send(res, status, body, type = 'text/html; charset=utf-8') {
  res.statusCode = status;
  res.setHeader('Content-Type', type);
  res.end(body);
}

function redirect(res, location) {
  res.statusCode = 303;
  res.setHeader('Location', location);
  res.end();
}

function clientIp(req, cfg) {
  if (cfg.trustProxy) {
    const cf = req.headers['cf-connecting-ip'];
    if (typeof cf === 'string' && cf) return cf.trim();
    const xff = req.headers['x-forwarded-for'];
    if (typeof xff === 'string' && xff) return xff.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'desconocida';
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function readUrlEncoded(req) {
  return new Promise((resolve, reject) => {
    const type = String(req.headers['content-type'] || '');
    if (!type.startsWith('application/x-www-form-urlencoded')) return reject(new HttpError(415, 'Tipo de contenido no admitido'));
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_FORM_BYTES) {
        reject(new HttpError(413, 'Formulario demasiado grande'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      const params = new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
      const out = {};
      for (const [k, v] of params) if (!(k in out)) out[k] = v;
      resolve(out);
    });
    req.on('error', reject);
  });
}

function readMultipart(req) {
  return new Promise((resolve, reject) => {
    let bb;
    try {
      bb = Busboy({ headers: req.headers, limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 60, fieldSize: 400 * 1024, parts: 80 } });
    } catch {
      reject(new HttpError(415, 'Formulario no válido'));
      return;
    }
    const fields = {};
    let file = null;
    let failed = null;
    bb.on('field', (name, value, info) => {
      if (info.valueTruncated) failed = new HttpError(413, `El campo ${name} es demasiado largo`);
      if (!(name in fields)) fields[name] = value;
    });
    bb.on('file', (name, stream, info) => {
      const chunks = [];
      stream.on('data', (c) => chunks.push(c));
      stream.on('limit', () => {
        failed = new HttpError(413, 'La imagen supera 10 MB');
      });
      stream.on('close', () => {
        const buffer = Buffer.concat(chunks);
        if (buffer.length > 0 && !failed) file = { field: name, filename: info.filename, buffer };
      });
    });
    bb.on('partsLimit', () => {
      failed = new HttpError(413, 'Formulario demasiado grande');
    });
    bb.on('error', (err) => reject(new HttpError(400, `Formulario no válido: ${err.message}`)));
    bb.on('close', () => (failed ? reject(failed) : resolve({ fields, file })));
    req.pipe(bb);
  });
}

// ---------- Conversión formulario -> artículo ----------
function parseLines(text) {
  return String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

export function formToPost(f, existing, site) {
  const title = String(f.title || '').trim();
  const slug = String(f.slug || '').trim() || slugify(title);
  let publishAt = null;
  if (f.publishAt) {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(String(f.publishAt));
    if (!m) throw new Error('Fecha de programación inválida');
    publishAt = zonedDate(+m[1], +m[2], +m[3], +m[4], +m[5], site.timezone).toISOString();
  }
  const sources = parseLines(f.sources).map((line) => {
    const [url, t, name] = line.split('|').map((s) => s.trim());
    return { url, title: t || '', name: name || '' };
  });
  const faq = parseLines(f.faq).map((line) => {
    const i = line.indexOf('|');
    return i > 0 ? { q: line.slice(0, i).trim(), a: line.slice(i + 1).trim() } : { q: line, a: '' };
  });
  const infoItems = parseLines(f.infographicItems).map((line) => {
    const i = line.lastIndexOf('|');
    return { label: line.slice(0, i).trim(), value: Number(String(line.slice(i + 1)).trim().replace(',', '.')) };
  });
  const status = String(f.status || 'draft');
  return {
    id: existing?.id || f.id || undefined,
    title,
    slug,
    excerpt: f.excerpt || '',
    body: f.body || '',
    status,
    publishAt: status === 'scheduled' ? publishAt : existing?.publishAt || publishAt,
    publishedAt: status === 'published' ? existing?.publishedAt || publishAt || null : existing?.publishedAt || null,
    category: f.category,
    tags: f.tags || '',
    // Vacío = firma de la sección del artículo (ver src/lib/authors.js).
    author: f.author || (site?.authors ? pickAuthor(site, f.category) : undefined),
    cover: f.coverSrc ? { src: f.coverSrc, alt: f.coverAlt || title, caption: f.coverCaption || '', credit: f.coverCredit || '' } : null,
    seo: { title: f.seoTitle || '', description: f.seoDescription || '', noindex: f.noindex === '1', focusKeyword: f.focusKeyword || '' },
    sources,
    faq,
    infographic: infoItems.length >= 2 ? { title: f.infographicTitle || '', unit: f.infographicUnit || '', source: f.infographicSource || '', items: infoItems } : null,
    origin: existing?.origin || 'manual',
    sourceItemIds: existing?.sourceItemIds || [],
    socialText: {
      ...(existing?.socialText || {}),
      twitter: f.socialTwitter || '',
      instagram: f.socialInstagram || '',
      facebook: f.socialFacebook || '',
    },
    social: existing?.social || {},
    createdAt: existing?.createdAt,
  };
}

async function storeUpload(buffer, baseName) {
  const clean = await sanitizeUpload(buffer);
  const now = new Date();
  const dir = `uploads/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const name = `${slugify(baseName, 50) || 'imagen'}-${crypto.randomBytes(4).toString('hex')}.${clean.ext}`;
  await writeFileAtomic(safeJoin(PATHS.media, dir, name), clean.buffer);
  return `${dir}/${name}`;
}

async function listMediaFiles() {
  const out = [];
  async function walk(dir, rel) {
    let entries = [];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) await walk(path.join(dir, e.name), r);
      else if (/\.(jpe?g|png|webp|avif)$/i.test(e.name)) out.push(r);
    }
  }
  await walk(PATHS.media, '');
  return out.sort().reverse().slice(0, 300);
}

// ---------- Tareas en segundo plano ----------
const jobs = { running: null, history: [] };

async function runJob(name) {
  if (jobs.running) throw new Error(`Ya hay una tarea en curso: ${jobs.running}`);
  const entry = { name, startedAt: new Date().toISOString(), status: 'running', detail: '' };
  jobs.running = name;
  jobs.history.unshift(entry);
  jobs.history = jobs.history.slice(0, 20);
  (async () => {
    try {
      let result;
      if (name === 'collect') result = await (await import('../pipeline/collect.js')).collect({ force: true });
      else if (name === 'generate') result = await (await import('../pipeline/generate.js')).generate();
      else if (name === 'publish') result = await (await import('../pipeline/publish.js')).publishDue();
      else if (name === 'build') result = await (await import('../build/build.js')).build();
      else if (name === 'social') result = await (await import('../social/index.js')).publishSocial();
      else if (name === 'sync') result = await (await import('../lib/git.js')).syncContent();
      else throw new Error('Tarea desconocida');
      entry.status = 'ok';
      entry.detail = typeof result === 'string' ? result : JSON.stringify(result, (k, v) => (k === 'generated' && Array.isArray(v) ? v.map((p) => p.slug) : v)).slice(0, 500);
    } catch (err) {
      entry.status = 'error';
      entry.detail = String(err.message).slice(0, 500);
      log.error(`Tarea ${name} falló: ${err.message}`);
    } finally {
      jobs.running = null;
    }
  })();
}

// ---------- Servidor ----------
export function createAdminServer(options = {}) {
  const cfg = options.config || adminConfig();
  const sessions = new SessionStore();
  const limiter = new LoginLimiter();
  const staticFiles = new Map();
  const sweeper = setInterval(() => sessions.sweep(), 60_000);
  sweeper.unref();

  async function staticFile(name) {
    if (!staticFiles.has(name)) staticFiles.set(name, await fs.readFile(path.join(STATIC_DIR, name)));
    return staticFiles.get(name);
  }

  function checkOrigin(req) {
    const origin = req.headers.origin;
    if (origin) return cfg.allowedOrigins.has(String(origin).toLowerCase());
    const referer = req.headers.referer;
    if (referer) {
      try {
        return cfg.allowedOrigins.has(new URL(referer).origin.toLowerCase());
      } catch {
        return false;
      }
    }
    return false;
  }

  async function handle(req, res) {
    securityHeaders(res, cfg);
    const hostHeader = String(req.headers.host || '').toLowerCase();
    if (!cfg.allowedHosts.has(hostHeader)) throw new HttpError(421, 'Host no permitido');
    const url = new URL(req.url, `http://${hostHeader}`);
    const pathname = decodeURIComponent(url.pathname);
    const method = req.method;
    const site = await getSiteConfig();
    const render = (title, body, session, status = 200) => {
      const flash = session?.flash;
      if (session) session.flash = null;
      send(res, status, V.page({ title, body: String(body), session, flash, siteName: site.name }));
    };

    // Estáticos del panel (públicos: los necesita la página de login).
    if (method === 'GET' && (pathname === '/static/admin.css' || pathname === '/static/admin.js')) {
      res.setHeader('Cache-Control', 'no-cache');
      return send(res, 200, await staticFile(path.basename(pathname)), pathname.endsWith('.css') ? 'text/css; charset=utf-8' : 'text/javascript; charset=utf-8');
    }
    if (method === 'GET' && pathname === '/favicon.ico') return send(res, 204, '');

    const cookies = parseCookies(req.headers.cookie);
    let session = sessions.get(cookies[cfg.cookieName]);

    if (!['GET', 'POST'].includes(method)) throw new HttpError(405, 'Método no permitido');

    let body = {};
    let file = null;
    if (method === 'POST') {
      if (!checkOrigin(req)) throw new HttpError(403, 'Origen de la petición no permitido');
      const sfs = req.headers['sec-fetch-site'];
      if (sfs && !['same-origin', 'none'].includes(String(sfs))) throw new HttpError(403, 'Petición entre sitios bloqueada');
      if (String(req.headers['content-type'] || '').startsWith('multipart/form-data')) {
        if (!session?.user) throw new HttpError(401, 'Sesión caducada. Vuelve a entrar.');
        ({ fields: body, file } = await readMultipart(req));
      } else {
        body = await readUrlEncoded(req);
      }
      if (!session || !safeEqual(body.csrf, session.csrf)) throw new HttpError(403, 'Token CSRF inválido o sesión caducada. Recarga la página.');
    }

    // ----- Login -----
    if (pathname === '/login') {
      if (method === 'GET') {
        if (session?.user) return redirect(res, '/');
        if (!session) {
          session = sessions.create();
          setSessionCookie(res, cfg, session.id);
        }
        return render('Acceso', V.loginView({ csrf: session.csrf }), null);
      }
      const ip = clientIp(req, cfg);
      const gate = limiter.check(ip);
      if (!gate.allowed) {
        res.setHeader('Retry-After', String(gate.retryAfter));
        return render('Acceso', V.loginView({ csrf: session.csrf, error: `Demasiados intentos. Espera ${Math.ceil(gate.retryAfter / 60)} min.` }), null, 429);
      }
      // El intento se cuenta ANTES de calcular scrypt: las peticiones en paralelo no esquivan el límite.
      limiter.fail(ip);
      const creds = await loadCredentials();
      if (!creds) return render('Acceso', V.loginView({ csrf: session.csrf, error: 'El panel no está configurado. Ejecuta "npm run admin:setup".' }), null, 503);
      const userOk = safeEqual(String(body.username || ''), creds.username);
      const passOk = await verifyPassword(String(body.password || ''), creds.passwordHash);
      const counter = userOk && passOk ? verifyTotp(String(body.totp || ''), creds.totpSecret, { lastCounter: creds.lastTotpCounter ?? -1 }) : -1;
      if (!userOk || !passOk || counter < 0) {
        log.warn(`Login fallido desde ${ip}`);
        // Mensaje genérico: no revela qué dato falló.
        return render('Acceso', V.loginView({ csrf: session.csrf, error: 'Datos de acceso incorrectos.' }), null, 401);
      }
      limiter.success(ip);
      creds.lastTotpCounter = counter;
      creds.lastLoginAt = new Date().toISOString();
      await saveCredentials(creds);
      session.user = creds.username;
      session = sessions.rotate(session);
      setSessionCookie(res, cfg, session.id);
      log.info(`Login correcto de ${creds.username} desde ${ip}`);
      return redirect(res, '/');
    }

    // A partir de aquí todo requiere sesión iniciada.
    if (!session?.user) return redirect(res, '/login');

    if (method === 'POST' && pathname === '/logout') {
      sessions.destroy(session.id);
      setSessionCookie(res, cfg, '', 0);
      return redirect(res, '/login');
    }

    if (method === 'GET' && pathname === '/') {
      const filter = ['draft', 'scheduled', 'published', 'archived'].includes(url.searchParams.get('estado')) ? url.searchParams.get('estado') : '';
      const posts = (await listPosts()).sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
      return render('Artículos', V.dashboardView({ posts, site, filter, csrf: session.csrf }), session);
    }

    if (method === 'GET' && pathname === '/posts/new') {
      return render('Nuevo artículo', V.editView({ post: null, site, csrf: session.csrf, isNew: true }), session);
    }

    let m = /^\/posts\/([a-z0-9-]+)\/(edit|preview)$/.exec(pathname);
    if (method === 'GET' && m) {
      if (!isValidSlug(m[1])) throw new HttpError(404, 'Artículo no encontrado');
      const post = await getPost(m[1]);
      if (!post) throw new HttpError(404, 'Artículo no encontrado');
      if (m[2] === 'edit') return render(`Editar: ${post.title}`, V.editView({ post, site, csrf: session.csrf, isNew: false }), session);
      const { html: contentHtml } = renderMarkdown(post.body, {
        siteHost: new URL(site.url).host,
        resolveImage: (src) => (src.startsWith('/media/') ? { src: `/media-file/${src.slice(7)}` } : null),
      });
      return render(`Vista previa: ${post.title}`, V.previewView({ post, contentHtml, site }), session);
    }

    if (method === 'POST' && pathname === '/posts/save') {
      const previousSlug = isValidSlug(body.previousSlug) ? body.previousSlug : null;
      const existing = previousSlug ? await getPost(previousSlug) : null;
      if (previousSlug && !existing) throw new HttpError(404, 'El artículo que editabas ya no existe');
      let input;
      try {
        input = formToPost(body, existing, site);
        if (!isValidSlug(input.slug)) throw new Error('Slug inválido: usa minúsculas, números y guiones');
        if (file) {
          input.cover = { src: await storeUpload(file.buffer, input.slug), alt: body.coverAlt || input.title, caption: body.coverCaption || '', credit: body.coverCredit || '' };
        } else if (body.regenerateCover === '1') {
          const cover = await createCover({ slug: input.slug, title: input.title, categorySlug: input.category, alt: body.coverAlt, tags: input.tags || [] }, site);
          input.cover = { ...cover, caption: body.coverCaption || '', credit: body.coverCredit || cover.credit };
        } else if (input.cover?.src) {
          normalizeMediaPath(input.cover.src);
        }
        const saved = await savePost(input, site, { previousSlug });
        session.flash = { type: 'ok', message: `Guardado «${saved.title}» (${{ draft: 'borrador', scheduled: 'programado', published: 'publicado', archived: 'archivado' }[saved.status]}). Recuerda sincronizar con GitHub para publicarlo en la web.` };
        log.info(`Artículo guardado: ${saved.slug} por ${session.user}`);
        return redirect(res, `/posts/${saved.slug}/edit`);
      } catch (err) {
        if (err instanceof HttpError) throw err;
        return render('Editar artículo', V.editView({ post: { ...(existing || {}), ...(input || {}), tags: String(input?.tags || '').split(',').map((t) => t.trim()).filter(Boolean) }, site, csrf: session.csrf, isNew: !previousSlug, error: err.message }), session, 422);
      }
    }

    m = /^\/posts\/([a-z0-9-]+)\/delete$/.exec(pathname);
    if (method === 'POST' && m) {
      if (!isValidSlug(m[1])) throw new HttpError(404, 'Artículo no encontrado');
      await deletePost(m[1]);
      session.flash = { type: 'ok', message: `Artículo «${m[1]}» eliminado.` };
      log.info(`Artículo eliminado: ${m[1]} por ${session.user}`);
      return redirect(res, '/');
    }

    if (method === 'GET' && pathname === '/media') {
      return render('Medios', V.mediaView({ files: await listMediaFiles(), csrf: session.csrf }), session);
    }

    if (method === 'POST' && pathname === '/media/upload') {
      if (!file) throw new HttpError(400, 'No se ha recibido ninguna imagen');
      try {
        const rel = await storeUpload(file.buffer, path.parse(String(file.filename || 'imagen')).name);
        session.flash = { type: 'ok', message: `Imagen subida. Úsala en Markdown así: ![Descripción](/media/${rel})` };
      } catch (err) {
        session.flash = { type: 'error', message: err.message };
      }
      return redirect(res, '/media');
    }

    if (method === 'GET' && pathname.startsWith('/media-file/')) {
      let rel;
      try {
        rel = normalizeMediaPath(pathname.slice('/media-file/'.length));
      } catch {
        throw new HttpError(404, 'Imagen no encontrada');
      }
      const ext = path.extname(rel).toLowerCase();
      const types = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.avif': 'image/avif', '.gif': 'image/gif' };
      if (!types[ext]) throw new HttpError(404, 'Imagen no encontrada');
      let data;
      try {
        data = await fs.readFile(safeJoin(PATHS.media, rel));
      } catch {
        throw new HttpError(404, 'Imagen no encontrada');
      }
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      res.setHeader('Cache-Control', 'private, max-age=300');
      return send(res, 200, data, types[ext]);
    }

    if (method === 'GET' && pathname === '/pipeline') {
      const queue = await readJson(path.join(PATHS.queue, 'items.json'), { items: [] });
      const queueInfo = { total: queue.items.length, unused: queue.items.filter((i) => !i.used).length, updatedAt: queue.updatedAt };
      return render('Automatización', V.pipelineView({ csrf: session.csrf, jobs: jobs.history, queueInfo }), session);
    }

    m = /^\/pipeline\/(collect|generate|publish|build|social|sync)$/.exec(pathname);
    if (method === 'POST' && m) {
      try {
        await runJob(m[1]);
        session.flash = { type: 'ok', message: `Tarea «${m[1]}» iniciada. Recarga esta página para ver el resultado.` };
      } catch (err) {
        session.flash = { type: 'error', message: err.message };
      }
      return redirect(res, '/pipeline');
    }

    throw new HttpError(404, 'Página no encontrada');
  }

  const server = http.createServer((req, res) => {
    req.setTimeout(60_000);
    handle(req, res).catch(async (err) => {
      const status = err instanceof HttpError ? err.status : 500;
      if (status === 500) log.error(`Error interno en ${req.method} ${req.url}: ${err.stack || err.message}`);
      if (res.headersSent) {
        res.end();
        return;
      }
      try {
        const site = await getSiteConfig();
        send(res, status, V.page({ title: `Error ${status}`, body: String(V.errorView(status, status === 500 ? 'Error interno. Revisa el registro del servidor.' : err.message)), session: null, flash: null, siteName: site.name }));
      } catch {
        send(res, status, 'Error', 'text/plain; charset=utf-8');
      }
    });
  });
  server.headersTimeout = 30_000;
  server.requestTimeout = 120_000;
  server.on('close', () => clearInterval(sweeper));
  return { server, cfg, sessions };
}

async function main() {
  const cfg = adminConfig();
  if (!cfg.loopback && !cfg.secure && process.env.ADMIN_ALLOW_INSECURE !== '1') {
    console.error('Por seguridad, el panel solo escucha en una IP pública si ADMIN_PUBLIC_URL es https:// (detrás de un proxy TLS). Usa ADMIN_HOST=127.0.0.1 o configura HTTPS.');
    process.exit(1);
  }
  if (!(await loadCredentials())) {
    console.error('No hay credenciales. Ejecuta primero: npm run admin:setup');
    process.exit(1);
  }
  await ensureDir(PATHS.posts);
  const { server } = createAdminServer({ config: cfg });
  server.listen(cfg.port, cfg.host, () => {
    log.info(`Panel disponible en ${cfg.publicUrl} (escuchando en ${cfg.host}:${cfg.port})`);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

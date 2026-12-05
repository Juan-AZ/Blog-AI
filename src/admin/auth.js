// src/admin/auth.js
// Autenticación del panel: contraseña con scrypt (parámetros altos), segundo factor TOTP
// obligatorio (RFC 6238) con protección anti-reutilización, sesiones en memoria con caducidad
// por inactividad y absoluta, tokens CSRF y limitación de intentos por IP.

import crypto from 'node:crypto';
import path from 'node:path';
import { PATHS, readJson, writeJson } from '../lib/fsutil.js';

// ---------- Contraseñas (scrypt) ----------
const SCRYPT = { N: 2 ** 17, r: 8, p: 1, keylen: 64, maxmem: 256 * 1024 * 1024 };

function scryptAsync(password, salt, params) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, params.keylen, { N: params.N, r: params.r, p: params.p, maxmem: params.maxmem }, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

export async function hashPassword(password, params = SCRYPT) {
  if (typeof password !== 'string' || password.length < 12) throw new Error('La contraseña debe tener al menos 12 caracteres');
  if (password.length > 1024) throw new Error('Contraseña demasiado larga');
  const salt = crypto.randomBytes(16);
  const key = await scryptAsync(password.normalize('NFKC'), salt, params);
  return `scrypt$${params.N}$${params.r}$${params.p}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(password, stored) {
  try {
    if (typeof password !== 'string' || password.length > 1024) return false;
    const [scheme, N, r, p, saltB64, keyB64] = String(stored).split('$');
    if (scheme !== 'scrypt') return false;
    const expected = Buffer.from(keyB64, 'base64');
    const key = await scryptAsync(password.normalize('NFKC'), Buffer.from(saltB64, 'base64'), {
      N: Number(N),
      r: Number(r),
      p: Number(p),
      keylen: expected.length,
      maxmem: SCRYPT.maxmem,
    });
    return key.length === expected.length && crypto.timingSafeEqual(key, expected);
  } catch {
    return false;
  }
}

// ---------- TOTP (RFC 6238) ----------
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buf) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(str) {
  const clean = String(str).toUpperCase().replace(/[\s=-]/g, '');
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx === -1) throw new Error('Secreto TOTP inválido');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function generateTotpSecret() {
  return base32Encode(crypto.randomBytes(20));
}

export function hotp(secretBuf, counter, digits = 6, algorithm = 'sha1') {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const mac = crypto.createHmac(algorithm, secretBuf).update(msg).digest();
  const offset = mac[mac.length - 1] & 0x0f;
  const code = ((mac[offset] & 0x7f) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3];
  return String(code % 10 ** digits).padStart(digits, '0');
}

export function totp(secretB32, timeMs = Date.now(), step = 30, digits = 6) {
  return hotp(base32Decode(secretB32), Math.floor(timeMs / 1000 / step), digits);
}

/**
 * Verifica un código TOTP con ventana de ±1 paso. Devuelve el contador usado o -1.
 * `lastCounter` evita reutilizar un código ya aceptado (ataques de repetición).
 */
export function verifyTotp(code, secretB32, { timeMs = Date.now(), window = 1, lastCounter = -1 } = {}) {
  if (!/^\d{6}$/.test(String(code || ''))) return -1;
  const secret = base32Decode(secretB32);
  const current = Math.floor(timeMs / 1000 / 30);
  for (let w = -window; w <= window; w += 1) {
    const counter = current + w;
    if (counter <= lastCounter) continue;
    const expected = Buffer.from(hotp(secret, counter));
    if (crypto.timingSafeEqual(expected, Buffer.from(String(code)))) return counter;
  }
  return -1;
}

export function otpauthUri(secret, account, issuer) {
  const label = encodeURIComponent(`${issuer}:${account}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

// ---------- Credenciales ----------
export function credentialsFile() {
  return process.env.ADMIN_CREDENTIALS_FILE ? path.resolve(process.env.ADMIN_CREDENTIALS_FILE) : path.join(PATHS.root, '.admin', 'credentials.json');
}

export async function loadCredentials() {
  const creds = await readJson(credentialsFile(), null);
  if (!creds || !creds.username || !creds.passwordHash || !creds.totpSecret) return null;
  return creds;
}

export async function saveCredentials(creds) {
  await writeJson(credentialsFile(), creds, { mode: 0o600 });
}

// ---------- Sesiones ----------
const IDLE_MS = Number(process.env.ADMIN_SESSION_IDLE_MINUTES || 30) * 60_000;
const ABSOLUTE_MS = Number(process.env.ADMIN_SESSION_MAX_HOURS || 8) * 3600_000;
const MAX_SESSIONS = 1000;

export class SessionStore {
  constructor() {
    this.sessions = new Map();
  }

  create(meta = {}) {
    if (this.sessions.size >= MAX_SESSIONS) this.sweep(true);
    const id = crypto.randomBytes(32).toString('base64url');
    const now = Date.now();
    const session = { id, createdAt: now, lastSeen: now, csrf: crypto.randomBytes(32).toString('base64url'), user: null, ...meta };
    this.sessions.set(id, session);
    return session;
  }

  get(id) {
    if (typeof id !== 'string' || id.length > 100) return null;
    const s = this.sessions.get(id);
    if (!s) return null;
    const now = Date.now();
    if (now - s.lastSeen > IDLE_MS || now - s.createdAt > ABSOLUTE_MS) {
      this.sessions.delete(id);
      return null;
    }
    s.lastSeen = now;
    return s;
  }

  /** Emite un id nuevo conservando los datos (evita la fijación de sesión tras el login). */
  rotate(old) {
    this.sessions.delete(old.id);
    const fresh = this.create();
    fresh.user = old.user;
    fresh.createdAt = Date.now();
    return fresh;
  }

  destroy(id) {
    this.sessions.delete(id);
  }

  sweep(force = false) {
    const now = Date.now();
    for (const [id, s] of this.sessions) {
      if (force && !s.user) this.sessions.delete(id);
      else if (now - s.lastSeen > IDLE_MS || now - s.createdAt > ABSOLUTE_MS) this.sessions.delete(id);
    }
  }
}

export function safeEqual(a, b) {
  const ba = Buffer.from(String(a ?? ''));
  const bb = Buffer.from(String(b ?? ''));
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

// ---------- Limitación de intentos ----------
export class LoginLimiter {
  constructor({ maxFailures = 5, lockMs = 15 * 60_000, windowMs = 15 * 60_000 } = {}) {
    this.maxFailures = maxFailures;
    this.lockMs = lockMs;
    this.windowMs = windowMs;
    this.entries = new Map();
    this.globalFailures = [];
  }

  check(ip) {
    const now = Date.now();
    const e = this.entries.get(ip);
    if (e?.lockedUntil && e.lockedUntil > now) return { allowed: false, retryAfter: Math.ceil((e.lockedUntil - now) / 1000) };
    // Freno global ante ataques distribuidos: más de 50 fallos en la ventana bloquea 1 minuto.
    this.globalFailures = this.globalFailures.filter((t) => now - t < this.windowMs);
    if (this.globalFailures.length > 50) return { allowed: false, retryAfter: 60 };
    return { allowed: true };
  }

  fail(ip) {
    const now = Date.now();
    const e = this.entries.get(ip) || { failures: [], lockedUntil: 0 };
    e.failures = e.failures.filter((t) => now - t < this.windowMs);
    e.failures.push(now);
    if (e.failures.length >= this.maxFailures) {
      e.lockedUntil = now + this.lockMs;
      e.failures = [];
    }
    this.entries.set(ip, e);
    this.globalFailures.push(now);
    if (this.entries.size > 10_000) this.entries.clear();
  }

  success(ip) {
    this.entries.delete(ip);
  }
}

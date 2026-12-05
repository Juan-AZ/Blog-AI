// tests/admin.test.js
// Prueba de integración del panel: cabeceras, Host, CSRF, Origin y login con 2FA.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';

const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'blogai-admin-'));
process.env.ADMIN_CREDENTIALS_FILE = path.join(tmp, 'credentials.json');

const { hashPassword, saveCredentials, totp, generateTotpSecret } = await import('../src/admin/auth.js');
const { createAdminServer, adminConfig } = await import('../src/admin/server.js');

const secret = generateTotpSecret();
let server;
let base;
let cfg;

before(async () => {
  await saveCredentials({
    username: 'juan',
    passwordHash: await hashPassword('contraseña-de-prueba-larga', { N: 2 ** 12, r: 8, p: 1, keylen: 64, maxmem: 64 * 1024 * 1024 }),
    totpSecret: secret,
    lastTotpCounter: -1,
  });
  cfg = adminConfig({ ADMIN_PORT: '4399' });
  ({ server } = createAdminServer({ config: cfg }));
  await new Promise((r) => server.listen(4399, '127.0.0.1', r));
  base = 'http://localhost:4399';
});

after(async () => {
  await new Promise((r) => server.close(r));
  await fs.rm(tmp, { recursive: true, force: true });
});

function cookieFrom(res) {
  return (res.headers.get('set-cookie') || '').split(';')[0];
}

async function loginPage() {
  const res = await fetch(`${base}/login`);
  const body = await res.text();
  return { res, cookie: cookieFrom(res), csrf: /name="csrf" value="([^"]+)"/.exec(body)[1] };
}

test('cabeceras de seguridad y redirección a login', async () => {
  const res = await fetch(`${base}/`, { redirect: 'manual' });
  assert.equal(res.status, 303);
  assert.equal(res.headers.get('location'), '/login');
  assert.match(res.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.equal(res.headers.get('cache-control'), 'no-store');
});

test('rechaza Host no permitido (DNS rebinding)', async () => {
  const http = await import('node:http');
  const status = await new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: 4399, path: '/login', headers: { Host: 'evil.example' } }, (res) => resolve(res.statusCode));
    req.on('error', reject);
    req.end();
  });
  assert.equal(status, 421);
});

test('cookie de sesión HttpOnly y SameSite=Strict', async () => {
  const { res } = await loginPage();
  const c = res.headers.get('set-cookie');
  assert.match(c, /HttpOnly/);
  assert.match(c, /SameSite=Strict/);
});

test('POST sin token CSRF u Origin ajeno se rechaza', async () => {
  const { cookie } = await loginPage();
  const noCsrf = await fetch(`${base}/login`, { method: 'POST', headers: { cookie, origin: base, 'content-type': 'application/x-www-form-urlencoded' }, body: 'username=juan' });
  assert.equal(noCsrf.status, 403);
  const { cookie: c2, csrf } = await loginPage();
  const evil = await fetch(`${base}/login`, { method: 'POST', headers: { cookie: c2, origin: 'https://evil.example', 'content-type': 'application/x-www-form-urlencoded' }, body: `csrf=${csrf}` });
  assert.equal(evil.status, 403);
});

test('login: falla sin 2FA correcto y funciona con contraseña + TOTP', async () => {
  let { cookie, csrf } = await loginPage();
  const bad = await fetch(`${base}/login`, {
    method: 'POST',
    redirect: 'manual',
    headers: { cookie, origin: base, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ csrf, username: 'juan', password: 'contraseña-de-prueba-larga', totp: '000000' }).toString(),
  });
  assert.equal(bad.status, 401);

  ({ cookie, csrf } = await loginPage());
  const ok = await fetch(`${base}/login`, {
    method: 'POST',
    redirect: 'manual',
    headers: { cookie, origin: base, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ csrf, username: 'juan', password: 'contraseña-de-prueba-larga', totp: totp(secret) }).toString(),
  });
  assert.equal(ok.status, 303);
  const session = cookieFrom(ok);
  assert.notEqual(session, cookie, 'el id de sesión rota tras el login');
  const dash = await fetch(`${base}/`, { headers: { cookie: session } });
  assert.equal(dash.status, 200);
  assert.match(await dash.text(), /Artículos/);
  const old = await fetch(`${base}/`, { headers: { cookie }, redirect: 'manual' });
  assert.equal(old.status, 303, 'la sesión anterior ya no es válida');
});

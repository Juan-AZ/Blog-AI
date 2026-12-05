// tests/auth.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, verifyPassword, hotp, totp, verifyTotp, base32Encode, base32Decode, LoginLimiter, SessionStore } from '../src/admin/auth.js';

test('scrypt: verifica la contraseña correcta y rechaza la incorrecta', async () => {
  const fast = { N: 2 ** 12, r: 8, p: 1, keylen: 64, maxmem: 64 * 1024 * 1024 };
  const h = await hashPassword('una-frase-de-paso-larga', fast);
  assert.ok(await verifyPassword('una-frase-de-paso-larga', h));
  assert.ok(!(await verifyPassword('otra-cosa-distinta', h)));
  assert.ok(!(await verifyPassword('x', 'basura')));
  await assert.rejects(() => hashPassword('corta'), /12 caracteres/);
});

test('HOTP/TOTP: vectores de prueba de las RFC 4226 y 6238', () => {
  const secret = Buffer.from('12345678901234567890');
  assert.equal(hotp(secret, 0), '755224');
  assert.equal(hotp(secret, 9), '520489');
  const b32 = base32Encode(secret);
  assert.deepEqual(base32Decode(b32), secret);
  // RFC 6238, T = 59 s -> 94287082 (8 dígitos); con 6 dígitos -> 287082
  assert.equal(totp(b32, 59_000), '287082');
});

test('TOTP: ventana ±1 y bloqueo de reutilización', () => {
  const b32 = base32Encode(Buffer.from('12345678901234567890'));
  const t = 1_700_000_000_000;
  const code = totp(b32, t);
  const counter = verifyTotp(code, b32, { timeMs: t });
  assert.ok(counter > 0);
  assert.equal(verifyTotp(code, b32, { timeMs: t, lastCounter: counter }), -1);
  assert.equal(verifyTotp('000000', b32, { timeMs: t }) === counter, false);
  assert.equal(verifyTotp('abc', b32, { timeMs: t }), -1);
});

test('LoginLimiter bloquea tras 5 fallos', () => {
  const l = new LoginLimiter();
  for (let i = 0; i < 5; i += 1) l.fail('1.2.3.4');
  assert.equal(l.check('1.2.3.4').allowed, false);
  assert.equal(l.check('5.6.7.8').allowed, true);
});

test('SessionStore: rotación cambia el id y conserva el usuario', () => {
  const s = new SessionStore();
  const a = s.create();
  a.user = 'juan';
  const b = s.rotate(a);
  assert.notEqual(a.id, b.id);
  assert.equal(s.get(a.id), null);
  assert.equal(s.get(b.id).user, 'juan');
});

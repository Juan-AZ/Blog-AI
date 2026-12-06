// tests/search-console.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { loadServiceAccount, buildJwt, summarizeInspection } from '../src/pipeline/search-console.js';

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
const json = JSON.stringify({ type: 'service_account', client_email: 'bot@proyecto.iam.gserviceaccount.com', private_key: pem });

test('loadServiceAccount acepta JSON, base64 y vacío', () => {
  assert.equal(loadServiceAccount(''), null);
  assert.equal(loadServiceAccount(json).clientEmail, 'bot@proyecto.iam.gserviceaccount.com');
  assert.equal(loadServiceAccount(Buffer.from(json).toString('base64')).clientEmail, 'bot@proyecto.iam.gserviceaccount.com');
  assert.throws(() => loadServiceAccount('{"client_email":"x"}'), /private_key/);
  assert.throws(() => loadServiceAccount('{no json'), /JSON/);
});

test('buildJwt firma con RS256 y la firma es verificable', () => {
  const account = loadServiceAccount(json);
  const jwt = buildJwt(account, 1_700_000_000);
  const [h, c, sig] = jwt.split('.');
  const claims = JSON.parse(Buffer.from(c, 'base64url').toString());
  assert.equal(claims.iss, account.clientEmail);
  assert.equal(claims.exp - claims.iat, 3600);
  assert.match(claims.scope, /webmasters/);
  const ok = crypto.createVerify('RSA-SHA256').update(`${h}.${c}`).verify(publicKey, Buffer.from(sig, 'base64url'));
  assert.ok(ok);
});

test('summarizeInspection distingue indexada y no indexada', () => {
  const yes = summarizeInspection({ inspectionResult: { indexStatusResult: { verdict: 'PASS', coverageState: 'Enviada e indexada', lastCrawlTime: '2026-12-01T10:00:00Z' } } });
  assert.equal(yes.indexed, true);
  assert.equal(yes.lastCrawl, '2026-12-01T10:00:00Z');
  const no = summarizeInspection({ inspectionResult: { indexStatusResult: { verdict: 'NEUTRAL', coverageState: 'Discovered - currently not indexed' } } });
  assert.equal(no.indexed, false);
  const unknown = summarizeInspection({ inspectionResult: { indexStatusResult: { verdict: 'NEUTRAL', coverageState: 'URL is unknown to Google' } } });
  assert.equal(unknown.indexed, false);
  assert.equal(summarizeInspection(null).indexed, false);
});

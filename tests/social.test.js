// tests/social.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { oauth1Header, percentEncode } from '../src/social/oauth1.js';
import { twitter } from '../src/social/twitter.js';
import { fitText } from '../src/social/http.js';

test('OAuth 1.0a: firma del ejemplo oficial de la documentación de X', () => {
  // Ejemplo "Creating a signature" de developer.x.com (valores públicos de documentación).
  const header = oauth1Header({
    method: 'POST',
    url: 'https://api.twitter.com/1.1/statuses/update.json?include_entities=true',
    params: { status: 'Hello Ladies + Gentlemen, a signed OAuth request!' },
    consumerKey: 'xvz1evFS4wEEPTGEFPHBog',
    consumerSecret: 'kAcSOqF21Fu85e7zjz7ZN2U4ZRhfV3WpwPAoE3Z7kBw',
    token: '370773112-GmHxMAgYyLbNEtIKZeRNFsMKPR9EyMZeS9weJAEb',
    tokenSecret: 'LswwdoUaIvS8ltyTt5jkRh4J50vUPVVHtR2YPi5kE',
    nonce: 'kYjzVBB8Y0ZFabxSWbWovY3uYSQ2pTgmZeNu2VS4cg',
    timestamp: '1318622958',
  });
  assert.match(header, /oauth_signature="hCtSmYh%2BiHYCEqBWrE7C7hYmtUk%3D"/);
  assert.equal(percentEncode("!*'()"), '%21%2A%27%28%29');
});

test('X: el texto con enlace nunca supera 280 caracteres', () => {
  const text = twitter.compose({ title: 't', socialText: { twitter: 'a '.repeat(300) } }, 'https://example.com/un-articulo-con-slug-largo/');
  const withoutUrl = text.slice(0, text.lastIndexOf('\n\n'));
  assert.ok(withoutUrl.length + 2 + 23 <= 280);
  assert.ok(text.endsWith('https://example.com/un-articulo-con-slug-largo/'));
  assert.equal(fitText('hola', 10), 'hola');
});

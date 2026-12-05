// tests/html.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { html, raw, escapeHtml, jsonForScript, escapeXml, truncate } from '../src/lib/html.js';

test('html`` escapa valores interpolados', () => {
  const out = String(html`<p title="${'"x"'}">${'<script>alert(1)</script>'}</p>`);
  assert.equal(out, '<p title="&quot;x&quot;">&lt;script&gt;alert(1)&lt;/script&gt;</p>');
});

test('raw() no se escapa y los arrays se concatenan', () => {
  assert.equal(String(html`<ul>${['a', 'b'].map((x) => html`<li>${x}</li>`)}${raw('<li>c</li>')}</ul>`), '<ul><li>a</li><li>b</li><li>c</li></ul>');
});

test('jsonForScript impide cerrar el <script>', () => {
  const s = jsonForScript({ a: '</script><script>alert(1)</script>' });
  assert.ok(!s.includes('</script>'));
  assert.deepEqual(JSON.parse(s), { a: '</script><script>alert(1)</script>' });
});

test('escapeXml elimina caracteres de control', () => {
  assert.equal(escapeXml('a\u0001<b>&'), 'a&lt;b&gt;&amp;');
});

test('truncate no parte palabras', () => {
  assert.equal(truncate('palabra '.repeat(10), 30), 'palabra palabra palabra…');
  assert.equal(escapeHtml(null), '');
});

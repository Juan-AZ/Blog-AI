// tests/markdown.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderMarkdown, extractImageSources } from '../src/lib/markdown.js';

test('elimina scripts, manejadores de eventos y enlaces javascript:', () => {
  const md = '# Hola\n\n<script>alert(1)</script>\n\n<img src="x" onerror="alert(1)">\n\n[malo](javascript:alert(1)) <a href="data:text/html,x">d</a>\n\n<iframe src="https://evil"></iframe>';
  const { html } = renderMarkdown(md, { siteHost: 'blog.example' });
  assert.ok(!/<script/i.test(html));
  assert.ok(!/onerror/i.test(html));
  assert.ok(!/javascript:/i.test(html));
  assert.ok(!/data:text/i.test(html));
  assert.ok(!/<iframe/i.test(html));
});

test('h1 pasa a h2 con id y se genera índice', () => {
  const { html, toc } = renderMarkdown('# Título\n\n## Sección uno\n\n### Detalle\n\n## Sección uno');
  assert.match(html, /<h2 id="titulo">/);
  assert.equal(toc.length, 4);
  assert.equal(toc[3].id, 'seccion-uno-2');
});

test('enlaces externos llevan rel noopener y los internos no', () => {
  const { html } = renderMarkdown('[a](https://otro.example/x) [b](/interno/) [c](https://blog.example/y)', { siteHost: 'blog.example' });
  assert.match(html, /href="https:\/\/otro.example\/x" rel="noopener noreferrer"/);
  assert.match(html, /<a href="\/interno\/">b<\/a>/);
  assert.match(html, /<a href="https:\/\/blog.example\/y">c<\/a>/);
});

test('imágenes: lazy y srcset resuelto', () => {
  const { html } = renderMarkdown('![Alt](/media/a.jpg)', { resolveImage: () => ({ src: '/media/a-800.jpg', srcset: '/media/a-800.webp 800w', width: 800, height: 450 }) });
  assert.match(html, /loading="lazy"/);
  assert.match(html, /srcset="\/media\/a-800.webp 800w"/);
  assert.match(html, /width="800"/);
  assert.deepEqual(extractImageSources('![a](/media/a.jpg) <img src="/media/b.png">'), ['/media/a.jpg', '/media/b.png']);
});

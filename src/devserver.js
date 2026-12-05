// src/devserver.js
// Servidor local para previsualizar dist/ (solo desarrollo, escucha en 127.0.0.1).
// Aplica las mismas cabeceras que _headers para detectar problemas de CSP antes de desplegar.

import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { PATHS, safeJoin } from './lib/fsutil.js';

const PORT = Number(process.env.PORT || 8080);
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.xml': 'application/xml; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif',
  '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json',
};

async function headersFor() {
  try {
    const text = await fs.readFile(path.join(PATHS.dist, '_headers'), 'utf8');
    const block = text.split(/\n(?=\/)/)[0];
    return block.split('\n').slice(1).map((l) => l.trim()).filter(Boolean).map((l) => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(':') + 1).trim()]);
  } catch {
    return [];
  }
}

http
  .createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      let p = decodeURIComponent(url.pathname);
      if (p.endsWith('/')) p += 'index.html';
      let file = safeJoin(PATHS.dist, `.${p}`);
      let status = 200;
      try {
        const st = await fs.stat(file);
        if (st.isDirectory()) file = path.join(file, 'index.html');
        await fs.access(file);
      } catch {
        file = path.join(PATHS.dist, '404.html');
        status = 404;
      }
      for (const [k, v] of await headersFor()) if (k !== 'Strict-Transport-Security' && !v.includes('upgrade-insecure')) res.setHeader(k, v);
      res.setHeader('Content-Security-Policy', ((await headersFor()).find(([k]) => k === 'Content-Security-Policy')?.[1] || '').replace('; upgrade-insecure-requests', ''));
      res.writeHead(status, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
      res.end(await fs.readFile(file));
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(`Petición no válida: ${err.message}`);
    }
  })
  .listen(PORT, '127.0.0.1', () => console.log(`Vista previa en http://localhost:${PORT}`));

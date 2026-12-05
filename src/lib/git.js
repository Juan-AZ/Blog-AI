// src/lib/git.js
// Sincronización del contenido con el repositorio (sin shell: execFile con argumentos fijos).

import { execFile } from 'node:child_process';
import { PATHS } from './fsutil.js';

function git(args, timeout = 120_000) {
  return new Promise((resolve, reject) => {
    execFile('git', args, { cwd: PATHS.root, timeout, maxBuffer: 5 * 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }, (err, stdout, stderr) => {
      if (err) reject(new Error(`git ${args[0]} falló: ${(stderr || err.message).trim().slice(0, 500)}`));
      else resolve(stdout.trim());
    });
  });
}

/** Descarga cambios remotos, confirma el contenido local y lo sube. Devuelve un resumen. */
export async function syncContent(message = 'Contenido: actualización desde el panel') {
  const branch = await git(['rev-parse', '--abbrev-ref', 'HEAD']);
  await git(['add', '-A', '--', 'content', 'data']);
  const status = await git(['status', '--porcelain', '--', 'content', 'data']);
  let committed = false;
  if (status) {
    await git(['-c', 'user.name=GoTrends Panel', '-c', 'user.email=panel@localhost', 'commit', '-m', message, '--', 'content', 'data']);
    committed = true;
  }
  await git(['pull', '--rebase', '--autostash', 'origin', branch]);
  await git(['push', 'origin', branch]);
  return `Rama ${branch}: ${committed ? 'cambios confirmados y subidos' : 'sin cambios locales; sincronizado con el remoto'}`;
}

// src/admin/setup.js
// Asistente para crear (o cambiar) el usuario del panel: contraseña + segundo factor TOTP.
// Uso: npm run admin:setup
// Las credenciales se guardan en .admin/credentials.json (permisos 600, fuera de git).

import readline from 'node:readline';
import { Writable } from 'node:stream';
import { hashPassword, generateTotpSecret, otpauthUri, verifyTotp, saveCredentials, credentialsFile } from './auth.js';
import { getSiteConfig } from '../lib/config.js';

function ask(question, { hidden = false } = {}) {
  return new Promise((resolve) => {
    let muted = false;
    const output = new Writable({
      write(chunk, encoding, cb) {
        if (!muted) process.stdout.write(chunk, encoding);
        cb();
      },
    });
    const rl = readline.createInterface({ input: process.stdin, output, terminal: true });
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write('\n');
      resolve(answer.trim());
    });
    muted = hidden;
  });
}

function passwordStrengthProblems(pw) {
  const problems = [];
  if (pw.length < 12) problems.push('mínimo 12 caracteres');
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((re) => re.test(pw)).length;
  if (pw.length < 20 && classes < 3) problems.push('mezcla mayúsculas, minúsculas, números y símbolos (o usa una frase de 20+ caracteres)');
  return problems;
}

async function main() {
  const site = await getSiteConfig();
  console.log(`\nConfiguración del panel de ${site.name}\n`);
  const username = await ask('Usuario: ');
  if (!/^[a-zA-Z0-9._-]{3,40}$/.test(username)) throw new Error('Usuario inválido (3-40 caracteres: letras, números, punto, guion)');

  let password;
  for (;;) {
    password = await ask('Contraseña: ', { hidden: true });
    const problems = passwordStrengthProblems(password);
    if (problems.length) {
      console.log(`Contraseña débil: ${problems.join('; ')}`);
      continue;
    }
    const repeat = await ask('Repite la contraseña: ', { hidden: true });
    if (repeat !== password) {
      console.log('No coinciden. Inténtalo otra vez.');
      continue;
    }
    break;
  }

  const secret = generateTotpSecret();
  const uri = otpauthUri(secret, username, site.name);
  console.log('\nAñade esta cuenta en tu app de autenticación (Google Authenticator, 1Password, Authy, Aegis...).');
  console.log(`Clave manual: ${secret.match(/.{1,4}/g).join(' ')}`);
  console.log(`URI (puedes convertirla en QR con tu gestor de contraseñas): ${uri}\n`);

  let counter = -1;
  for (let i = 0; i < 3 && counter < 0; i += 1) {
    const code = await ask('Introduce el código de 6 dígitos que muestra la app: ');
    counter = verifyTotp(code, secret);
    if (counter < 0) console.log('Código incorrecto.');
  }
  if (counter < 0) throw new Error('No se pudo verificar el segundo factor. Vuelve a ejecutar el asistente.');

  console.log('Calculando hash de la contraseña (puede tardar un segundo)...');
  const passwordHash = await hashPassword(password);
  await saveCredentials({ username, passwordHash, totpSecret: secret, lastTotpCounter: counter, createdAt: new Date().toISOString() });
  console.log(`\nListo. Credenciales guardadas en ${credentialsFile()} (no se sube a git).`);
  console.log('Arranca el panel con: npm run admin\n');
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});

// src/lib/log.js
// Logger mínimo con niveles y marca de tiempo. Nunca imprime secretos: usa redact().

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
const current = LEVELS[(process.env.LOG_LEVEL || 'info').toLowerCase()] ?? LEVELS.info;

const SECRET_PATTERNS = [
  /sk-ant-[A-Za-z0-9_-]+/g,
  /(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi,
  /(oauth_signature=")[^"]+/g,
  /(access_token=)[^&\s]+/g,
];

export function redact(text) {
  let out = String(text);
  for (const re of SECRET_PATTERNS) {
    out = out.replace(re, (match, prefix) => (typeof prefix === 'string' ? `${prefix}[REDACTED]` : '[REDACTED]'));
  }
  return out;
}

function write(level, scope, args) {
  if (LEVELS[level] < current) return;
  const time = new Date().toISOString();
  const msg = args
    .map((a) => (a instanceof Error ? `${a.message}${process.env.LOG_STACK ? `\n${a.stack}` : ''}` : typeof a === 'string' ? a : JSON.stringify(a)))
    .join(' ');
  const line = `${time} ${level.toUpperCase().padEnd(5)} [${scope}] ${redact(msg)}`;
  if (level === 'error' || level === 'warn') console.error(line);
  else console.log(line);
}

export function createLogger(scope) {
  return {
    debug: (...a) => write('debug', scope, a),
    info: (...a) => write('info', scope, a),
    warn: (...a) => write('warn', scope, a),
    error: (...a) => write('error', scope, a),
  };
}

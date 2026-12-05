// src/lib/time.js
// Utilidades de fecha con zona horaria (por defecto Europe/Madrid), sin dependencias.

export const DEFAULT_TZ = 'Europe/Madrid';

/** Devuelve {year, month, day, hour, minute, second} de `date` en la zona `tz`. */
export function zonedParts(date = new Date(), tz = DEFAULT_TZ) {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
  };
}

/** Desfase en minutos de la zona `tz` respecto a UTC en el instante `date`. */
export function tzOffsetMinutes(date, tz = DEFAULT_TZ) {
  const p = zonedParts(date, tz);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60000);
}

/** Construye un Date para una hora local (año, mes, día, hh, mm) en la zona `tz`. */
export function zonedDate(year, month, day, hour, minute, tz = DEFAULT_TZ) {
  const guess = new Date(Date.UTC(year, month - 1, day, hour, minute, 0));
  const offset1 = tzOffsetMinutes(guess, tz);
  let result = new Date(guess.getTime() - offset1 * 60000);
  const offset2 = tzOffsetMinutes(result, tz);
  if (offset2 !== offset1) result = new Date(guess.getTime() - offset2 * 60000);
  return result;
}

/** Fecha local YYYY-MM-DD en la zona `tz`. */
export function localDateKey(date = new Date(), tz = DEFAULT_TZ) {
  const p = zonedParts(date, tz);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/** Convierte "HH:MM" del día local de `date` en un Date absoluto. */
export function slotToDate(slot, date = new Date(), tz = DEFAULT_TZ) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(slot).trim());
  if (!m) throw new Error(`Hora de publicación inválida: "${slot}" (usa HH:MM)`);
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (hour > 23 || minute > 59) throw new Error(`Hora de publicación fuera de rango: "${slot}"`);
  const p = zonedParts(date, tz);
  return zonedDate(p.year, p.month, p.day, hour, minute, tz);
}

/** ISO 8601 con desfase local (p. ej. 2026-12-05T17:00:00+01:00), ideal para schema.org. */
export function toIsoWithOffset(input, tz = DEFAULT_TZ) {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return '';
  const p = zonedParts(date, tz);
  const off = tzOffsetMinutes(date, tz);
  const sign = off >= 0 ? '+' : '-';
  const abs = Math.abs(off);
  const pad = (n) => String(n).padStart(2, '0');
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}:${pad(p.second)}${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

const MONTHS_ES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** "5 de diciembre de 2026" */
export function formatDateEs(input, tz = DEFAULT_TZ) {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return '';
  const p = zonedParts(date, tz);
  return `${p.day} de ${MONTHS_ES[p.month - 1]} de ${p.year}`;
}

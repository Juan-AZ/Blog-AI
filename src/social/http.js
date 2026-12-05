// src/social/http.js
// fetch con tiempo de espera y errores legibles (sin filtrar secretos en los mensajes).

export async function requestJson(url, { method = 'GET', headers = {}, body, timeoutMs = 30_000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { method, headers, body, signal: controller.signal });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = { raw: text.slice(0, 300) };
    }
    if (!res.ok) {
      const detail = data?.detail || data?.error?.message || data?.title || data?.message || data?.description || text.slice(0, 300);
      const err = new Error(`HTTP ${res.status}: ${detail}`);
      err.status = res.status;
      throw err;
    }
    return data;
  } catch (err) {
    if (err.name === 'AbortError') throw new Error(`Tiempo de espera agotado (${timeoutMs} ms)`);
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/** Recorta un texto a `max` caracteres (contando grafemas) sin partir palabras. */
export function fitText(text, max) {
  const segs = [...new Intl.Segmenter('es', { granularity: 'grapheme' }).segment(String(text || ''))].map((s) => s.segment);
  if (segs.length <= max) return segs.join('');
  const cut = segs.slice(0, max - 1).join('');
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

// src/lib/infographic.js
// Infografías como SVG accesible generadas a partir de datos (gráfico de barras horizontales),
// con el mismo estilo visual que las portadas.
// Al generarse desde datos numéricos validados, no hay riesgo de inyección.

import { escapeXml } from './html.js';
import { coverPalette, wrapTitle } from './cover.js';

function formatNumber(value, locale = 'en-US') {
  const abs = Math.abs(value);
  const digits = abs >= 100 ? 0 : abs >= 10 ? 1 : 2;
  try {
    return new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(value);
  } catch {
    return String(value);
  }
}

/** Textos de la infografía por idioma ('en' o 'es'). */
const INFO_TEXT = { en: { data: 'Key figures', source: 'Source', locale: 'en-US' }, es: { data: 'Datos clave', source: 'Fuente', locale: 'es-ES' } };

/**
 * Infografía con el mismo estándar visual que las portadas ("ilustración temática"):
 * fondo oscuro con la paleta de la categoría, barras en degradado con brillo y textos claros.
 * @param {{title: string, unit: string, source: string, items: Array<{label: string, value: number}>}} data
 * @param {string} color color de la categoría (#rrggbb), para categorías sin paleta propia
 * @param {string} categorySlug slug de la categoría (elige la paleta afinada si existe)
 * @param {string} siteName nombre del sitio para la firma
 * @returns {string} SVG
 */
export function renderInfographicSvg(data, color = '#4338ca', categorySlug = '', siteName = 'GoTrends', lang = 'en') {
  const L = INFO_TEXT[lang] || INFO_TEXT.en;
  const items = (Array.isArray(data?.items) ? data.items : [])
    .filter((i) => i && Number.isFinite(Number(i.value)))
    .slice(0, 12)
    .map((i) => ({ label: String(i.label ?? ''), value: Number(i.value) }));
  const p = coverPalette(categorySlug, color);
  const width = 800;
  const barHeight = 30;
  const gap = 18;
  const titleLines = wrapTitle(String(data?.title || L.data), 46, 3);
  const top = 92 + titleLines.length * 32;
  const labelWidth = 250;
  // Se reserva a la derecha el ancho del valor más largo para que nunca se salga del lienzo.
  const longestValue = Math.max(...items.map((i) => `${formatNumber(i.value, L.locale)}${data.unit ? ` ${data.unit}` : ''}`.length), 4);
  const chartWidth = Math.max(160, width - labelWidth - 40 - Math.round(longestValue * 9.6));
  const height = top + items.length * (barHeight + gap) + 70;
  const max = Math.max(...items.map((i) => Math.abs(i.value)), 1);
  const titleId = `t${Math.abs(hashCode(data?.title || 'grafico'))}`;

  const grid = [];
  for (let k = 1; k <= 4; k += 1) {
    const x = labelWidth + Math.round((chartWidth * k) / 4);
    grid.push(`<line x1="${x}" y1="${top - 12}" x2="${x}" y2="${top + items.length * (barHeight + gap) - gap + 12}"/>`);
  }
  const rows = items
    .map((item, idx) => {
      const y = top + idx * (barHeight + gap);
      const w = Math.max(4, Math.round((Math.abs(item.value) / max) * chartWidth));
      const isMax = Math.abs(item.value) === max;
      const valueText = `${formatNumber(item.value, L.locale)}${data.unit ? ` ${data.unit}` : ''}`;
      const label = item.label.length > 30 ? `${item.label.slice(0, 29)}…` : item.label;
      return `<g>
<text x="${labelWidth - 14}" y="${y + barHeight / 2 + 6}" text-anchor="end" font-size="16" fill="#e5e7eb">${escapeXml(label)}</text>
<rect x="${labelWidth}" y="${y}" width="${chartWidth}" height="${barHeight}" rx="${barHeight / 2}" fill="#ffffff" fill-opacity="0.05"/>
<rect x="${labelWidth}" y="${y}" width="${w}" height="${barHeight}" rx="${barHeight / 2}" fill="url(#bar)"${isMax ? ' filter="url(#glow)"' : ' fill-opacity="0.85"'}/>
<text x="${labelWidth + w + 12}" y="${y + barHeight / 2 + 6}" font-size="16" font-weight="800" fill="#ffffff">${escapeXml(valueText)}</text>
</g>`;
    })
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-labelledby="${titleId}" font-family="Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif">
<title id="${titleId}">${escapeXml(data?.title || 'Gráfico')}</title>
<defs>
<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${p.bg2}"/><stop offset="1" stop-color="${p.bg1}"/></linearGradient>
<linearGradient id="bar" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${p.a}"/><stop offset="1" stop-color="${p.b}"/></linearGradient>
<radialGradient id="sun" cx="0.85" cy="0.1" r="0.7"><stop offset="0" stop-color="${p.a}" stop-opacity="0.28"/><stop offset="1" stop-color="${p.a}" stop-opacity="0"/></radialGradient>
<filter id="glow" x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
</defs>
<rect width="100%" height="100%" rx="18" fill="url(#bg)"/>
<rect width="100%" height="100%" rx="18" fill="url(#sun)"/>
<rect x="28" y="30" width="5" height="22" fill="${p.a}"/>
<text x="44" y="48" font-size="14" font-weight="700" fill="${p.a}" letter-spacing="2.5">DATOS</text>
${titleLines.map((line, i) => `<text x="28" y="${88 + i * 32}" font-size="25" font-weight="800" fill="#ffffff">${escapeXml(line)}</text>`).join('')}
<g stroke="#ffffff" stroke-opacity="0.08" stroke-width="1">${grid.join('')}</g>
${rows}
${data?.source ? `<text x="28" y="${height - 26}" font-size="13" fill="#cbd5e1" fill-opacity="0.85">${L.source}: ${escapeXml(String(data.source).slice(0, 110))}</text>` : ''}
<text x="${width - 28}" y="${height - 26}" text-anchor="end" font-size="15" font-weight="800" fill="#ffffff">${escapeXml(siteName)}<tspan fill="${p.a}">.</tspan></text>
</svg>`;
}

function hashCode(s) {
  let h = 0;
  for (let i = 0; i < s.length; i += 1) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return h;
}

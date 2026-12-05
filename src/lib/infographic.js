// src/lib/infographic.js
// Infografías como SVG accesible generadas a partir de datos (gráfico de barras horizontales).
// Al generarse desde datos numéricos validados, no hay riesgo de inyección.

import { escapeXml } from './html.js';

function formatNumber(value) {
  const abs = Math.abs(value);
  const digits = abs >= 100 ? 0 : abs >= 10 ? 1 : 2;
  return new Intl.NumberFormat('es-ES', { maximumFractionDigits: digits }).format(value);
}

/**
 * @param {{title: string, unit: string, source: string, items: Array<{label: string, value: number}>}} data
 * @param {string} color color principal (#rrggbb)
 * @returns {string} SVG
 */
export function renderInfographicSvg(data, color = '#4338ca') {
  const items = data.items.slice(0, 12);
  const width = 800;
  const barHeight = 34;
  const gap = 16;
  const top = 70;
  const labelWidth = 240;
  const chartWidth = width - labelWidth - 140;
  const height = top + items.length * (barHeight + gap) + 50;
  const max = Math.max(...items.map((i) => Math.abs(i.value)), 1);
  const fill = /^#[0-9a-f]{6}$/i.test(color) ? color : '#4338ca';
  const titleId = `t${Math.abs(hashCode(data.title || 'grafico'))}`;

  const rows = items
    .map((item, idx) => {
      const y = top + idx * (barHeight + gap);
      const w = Math.max(2, Math.round((Math.abs(item.value) / max) * chartWidth));
      const valueText = `${formatNumber(item.value)}${data.unit ? ` ${data.unit}` : ''}`;
      return `<g>
<text x="${labelWidth - 12}" y="${y + barHeight / 2 + 6}" text-anchor="end" font-size="16" fill="#1f2937">${escapeXml(item.label)}</text>
<rect x="${labelWidth}" y="${y}" width="${w}" height="${barHeight}" rx="6" fill="${fill}"/>
<text x="${labelWidth + w + 10}" y="${y + barHeight / 2 + 6}" font-size="16" font-weight="700" fill="#111827">${escapeXml(valueText)}</text>
</g>`;
    })
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-labelledby="${titleId}" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif">
<title id="${titleId}">${escapeXml(data.title || 'Gráfico')}</title>
<rect width="100%" height="100%" fill="#ffffff"/>
<text x="24" y="40" font-size="22" font-weight="800" fill="#111827">${escapeXml(data.title || '')}</text>
${rows}
${data.source ? `<text x="24" y="${height - 18}" font-size="13" fill="#6b7280">Fuente: ${escapeXml(data.source)}</text>` : ''}
</svg>`;
}

function hashCode(s) {
  let h = 0;
  for (let i = 0; i < s.length; i += 1) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return h;
}

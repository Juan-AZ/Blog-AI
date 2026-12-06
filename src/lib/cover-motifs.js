// src/lib/cover-motifs.js
// Catálogo de ilustraciones vectoriales para las portadas (estilo "ilustración temática").
// Cada motivo es una función (paleta, aleatorio) => SVG centrado en (0,0), de unos 600x560 px.
// Todo es dibujo propio generado por código: sin imágenes de terceros ni licencias.

const f1 = (n) => Number(n).toFixed(1);

/** Esfera neuronal (IA genérica). */
function brain(p, r) {
  const R = 240;
  const N = 130;
  const rot = r() * Math.PI;
  const pts = [];
  for (let i = 0; i < N; i += 1) {
    const y = 1 - (i / (N - 1)) * 2;
    const rad = Math.sqrt(1 - y * y);
    const th = Math.PI * (3 - Math.sqrt(5)) * i + rot;
    const x = Math.cos(th) * rad;
    const z = Math.sin(th) * rad;
    const tilt = 0.35;
    pts.push({ x: x * R, y: (y * Math.cos(tilt) - z * Math.sin(tilt)) * R, z: y * Math.sin(tilt) + z * Math.cos(tilt) });
  }
  const lines = [];
  for (let i = 0; i < N; i += 1) {
    const near = pts
      .map((q, j) => [j, (q.x - pts[i].x) ** 2 + (q.y - pts[i].y) ** 2 + ((q.z - pts[i].z) * R) ** 2])
      .sort((a, b) => a[1] - b[1])
      .slice(1, 4);
    for (const [j] of near) {
      if (j > i) lines.push(`<line x1="${f1(pts[i].x)}" y1="${f1(pts[i].y)}" x2="${f1(pts[j].x)}" y2="${f1(pts[j].y)}" stroke-opacity="${(0.12 + 0.25 * (pts[i].z + pts[j].z + 2)).toFixed(2)}"/>`);
    }
  }
  const dots = pts.map((q) => {
    const t = (q.z + 1) / 2;
    return `<circle cx="${f1(q.x)}" cy="${f1(q.y)}" r="${f1(2 + 6 * t)}" fill="${t > 0.6 ? '#ffffff' : p.a}" fill-opacity="${(0.3 + 0.7 * t).toFixed(2)}"/>`;
  });
  const orbits = [0, 1, 2]
    .map((k) => `<ellipse rx="${R + 60 + k * 40}" ry="${f1((R + 60 + k * 40) * 0.28)}" transform="rotate(${-18 + k * 14})" fill="none" stroke="${k % 2 ? p.b : p.a}" stroke-opacity="${(0.5 - k * 0.12).toFixed(2)}" stroke-width="2"${k === 1 ? ' stroke-dasharray="4 10"' : ''}/>`)
    .join('');
  return `${orbits}<g stroke="${p.a}" stroke-width="1.6">${lines.join('')}</g><g filter="url(#glow)">${dots.join('')}</g><circle r="64" fill="#ffffff" fill-opacity="0.10" filter="url(#glow)"/>`;
}

/** Chip con pistas de circuito. */
function chip(p, r) {
  const s = 230;
  const traces = [];
  const ends = [];
  for (let side = 0; side < 4; side += 1) {
    for (let k = 0; k < 8; k += 1) {
      const off = -s / 2 + 20 + k * ((s - 40) / 7);
      const len = 70 + r() * 150;
      const bend = (r() - 0.5) * 120;
      const h = s / 2;
      let d;
      if (side === 0) { d = `M${f1(off)} ${-h} V${f1(-h - len * 0.5)} l${f1(bend)} ${f1(-Math.abs(bend))} V${f1(-h - len)}`; ends.push([off + bend, -h - len]); }
      if (side === 1) { d = `M${f1(off)} ${h} V${f1(h + len * 0.5)} l${f1(bend)} ${f1(Math.abs(bend))} V${f1(h + len)}`; ends.push([off + bend, h + len]); }
      if (side === 2) { d = `M${-h} ${f1(off)} H${f1(-h - len * 0.5)} l${f1(-Math.abs(bend))} ${f1(bend)} H${f1(-h - len)}`; ends.push([-h - len, off + bend]); }
      if (side === 3) { d = `M${h} ${f1(off)} H${f1(h + len * 0.5)} l${f1(Math.abs(bend))} ${f1(bend)} H${f1(h + len)}`; ends.push([h + len, off + bend]); }
      traces.push(`<path d="${d}" stroke="${k % 3 ? p.a : p.b}"/>`);
    }
  }
  const grid = [];
  for (let i = 1; i < 6; i += 1) {
    const t = -s / 2 + 30 + (i * (s - 60)) / 6;
    grid.push(`<line x1="${f1(t)}" y1="${-s / 2 + 36}" x2="${f1(t)}" y2="${s / 2 - 36}"/><line x1="${-s / 2 + 36}" y1="${f1(t)}" x2="${s / 2 - 36}" y2="${f1(t)}"/>`);
  }
  return `<g fill="none" stroke-width="3" stroke-opacity="0.75" stroke-linejoin="round">${traces.join('')}</g>
<g filter="url(#glow)">${ends.map(([x, y], i) => `<circle cx="${f1(x)}" cy="${f1(y)}" r="7" fill="${i % 3 ? p.a : '#ffffff'}"/>`).join('')}</g>
<rect x="${-s / 2 - 14}" y="${-s / 2 - 14}" width="${s + 28}" height="${s + 28}" rx="26" fill="${p.bg2}" stroke="${p.a}" stroke-width="4"/>
<rect x="${-s / 2 + 30}" y="${-s / 2 + 30}" width="${s - 60}" height="${s - 60}" rx="14" fill="url(#duo)" stroke="#ffffff" stroke-opacity="0.35"/>
<g stroke="#ffffff" stroke-opacity="0.18" stroke-width="1.5">${grid.join('')}</g>`;
}

/** Oblea de silicio. */
function wafer(p) {
  const R = 250;
  const cells = [];
  for (let x = -R; x < R; x += 44) {
    for (let y = -R; y < R; y += 44) {
      const cx = x + 22;
      const cy = y + 22;
      if (cx * cx + cy * cy < (R - 28) ** 2) {
        const tone = (((x + y) / 44) % 3 + 3) % 3;
        cells.push(`<rect x="${x + 4}" y="${y + 4}" width="36" height="36" rx="4" fill="${(x * 7 + y * 3) % 5 === 0 ? p.a : p.b}" fill-opacity="${(0.15 + tone * 0.15).toFixed(2)}" stroke="#ffffff" stroke-opacity="0.25"/>`);
      }
    }
  }
  return `<g transform="rotate(-12)"><circle r="${R + 6}" fill="${p.bg2}" stroke="${p.a}" stroke-width="8"/>${cells.join('')}
<path d="M-${R} 0 A${R} ${R} 0 0 1 ${R} 0" fill="#ffffff" fill-opacity="0.06"/>
<rect x="-22" y="${R - 6}" width="44" height="18" fill="${p.bg1}"/></g>
<path d="M-290 -110 L290 60" stroke="#ffffff" stroke-opacity="0.08" stroke-width="60" stroke-linecap="round"/>`;
}

/** Batería con rayo. */
function battery(p) {
  const ring = [0, 1, 2, 3, 4, 5, 6, 7]
    .map((i) => {
      const a = (i / 8) * Math.PI * 2;
      return `<circle cx="${f1(250 * Math.cos(a))}" cy="${f1(-20 + 250 * Math.sin(a))}" r="${i % 2 ? 9 : 14}" fill="${i % 2 ? p.b : '#fde047'}" filter="url(#glow)"/>`;
    })
    .join('');
  return `<rect x="-150" y="-250" width="300" height="470" rx="46" fill="${p.bg2}" fill-opacity="0.6" stroke="${p.a}" stroke-width="8"/>
<rect x="-60" y="-290" width="120" height="44" rx="12" fill="none" stroke="${p.a}" stroke-width="8"/>
${[0, 1, 2, 3].map((i) => `<rect x="-110" y="${120 - i * 92}" width="220" height="68" rx="16" fill="${i < 3 ? p.a : 'none'}" fill-opacity="${(0.35 + i * 0.18).toFixed(2)}" stroke="${p.b}" stroke-width="4"/>`).join('')}
<path d="M18 -200 L-58 -40 L-6 -40 L-34 70 L70 -96 L14 -96 L48 -200 Z" fill="#ffffff" filter="url(#glow)"/>
${ring}<circle cx="0" cy="-20" r="250" fill="none" stroke="${p.b}" stroke-opacity="0.4" stroke-width="2" stroke-dasharray="6 12"/>`;
}

/** Brazo robótico y placa. */
function robot(p) {
  return `<g fill="none" stroke-linecap="round" stroke-linejoin="round">
<path d="M-220 250 H300" stroke="${p.b}" stroke-width="6" stroke-opacity="0.6"/>
<rect x="-170" y="190" width="140" height="60" rx="14" fill="${p.bg2}" stroke="${p.a}" stroke-width="7"/>
<path d="M-100 190 L-60 -40" stroke="${p.a}" stroke-width="44"/><path d="M-100 190 L-60 -40" stroke="${p.bg1}" stroke-width="28"/>
<path d="M-60 -40 L170 -150" stroke="${p.a}" stroke-width="38"/><path d="M-60 -40 L170 -150" stroke="${p.bg1}" stroke-width="22"/>
<circle cx="-100" cy="190" r="30" fill="${p.bg2}" stroke="#ffffff" stroke-width="6"/>
<circle cx="-60" cy="-40" r="34" fill="${p.bg2}" stroke="#ffffff" stroke-width="6"/>
<circle cx="170" cy="-150" r="26" fill="${p.bg2}" stroke="#ffffff" stroke-width="6"/>
<path d="M190 -130 L240 -70 M190 -130 L250 -120 M240 -70 L232 -40 M250 -120 L280 -100" stroke="#ffffff" stroke-width="10"/>
</g>
<rect x="80" y="140" width="190" height="110" rx="10" fill="${p.bg2}" stroke="${p.b}" stroke-width="5"/>
${[0, 1, 2, 3, 4].map((i) => `<rect x="${100 + i * 34}" y="128" width="16" height="12" fill="${p.b}"/>`).join('')}
<rect x="140" y="170" width="70" height="50" rx="6" fill="${p.a}" fill-opacity="0.8"/>
<path d="M175 140 C 175 60, 170 0, 170 -120" stroke="${p.b}" stroke-width="3" stroke-dasharray="8 10" fill="none" filter="url(#glow)"/>
<circle cx="170" cy="-150" r="70" fill="none" stroke="${p.a}" stroke-opacity="0.5" stroke-width="2" filter="url(#glow)"/>`;
}

/** Coche eléctrico con sensores. */
function car(p) {
  const waves = [1, 2, 3]
    .map((k) => `<path d="M${-40 - k * 10} ${-130 - k * 46} A${60 + k * 70} ${40 + k * 46} 0 0 1 ${120 + k * 70} ${-130 - k * 46}" fill="none" stroke="${p.b}" stroke-opacity="${(0.9 - k * 0.22).toFixed(2)}" stroke-width="5" filter="url(#glow)"/>`)
    .join('');
  const wheels = [-180, 200].map((x) => `<circle cx="${x}" cy="60" r="62" fill="${p.bg1}" stroke="${p.a}" stroke-width="8"/><circle cx="${x}" cy="60" r="26" fill="none" stroke="#ffffff" stroke-width="5"/>`).join('');
  const dashes = [0, 1, 2, 3].map((i) => `<path d="M${-380 + i * 70} 150 h40" stroke="#ffffff" stroke-opacity="${(0.15 + i * 0.1).toFixed(2)}" stroke-width="6" stroke-linecap="round"/>`).join('');
  return `${waves}
<path d="M-300 60 C -300 10, -270 -10, -200 -20 L -110 -40 C -60 -100, -10 -125, 70 -125 C 150 -125, 200 -95, 250 -40 L 290 -30 C 320 -22, 330 0, 330 40 L 330 60 Z" fill="${p.bg2}" stroke="${p.a}" stroke-width="8" stroke-linejoin="round"/>
<path d="M-90 -45 C -45 -95, 0 -108, 60 -108 L 60 -45 Z M 80 -108 C 140 -106, 180 -85, 220 -45 L 80 -45 Z" fill="${p.b}" fill-opacity="0.25" stroke="#ffffff" stroke-opacity="0.6" stroke-width="4"/>
<rect x="30" y="-140" width="60" height="16" rx="6" fill="#ffffff"/>
<path d="M300 0 h26" stroke="#fde047" stroke-width="10" stroke-linecap="round" filter="url(#glow)"/>
${wheels}<path d="M-380 125 H420" stroke="${p.b}" stroke-width="5" stroke-opacity="0.7"/>${dashes}`;
}

/** Punto de recarga con cable y conector. */
function charger(p) {
  return `<rect x="-230" y="-250" width="170" height="480" rx="28" fill="${p.bg2}" stroke="${p.a}" stroke-width="8"/>
<rect x="-200" y="-210" width="110" height="150" rx="14" fill="url(#duo)" fill-opacity="0.85"/>
<path d="M-140 -195 L-172 -130 L-148 -130 L-160 -78 L-112 -150 L-138 -150 L-120 -195 Z" fill="#ffffff" filter="url(#glow)"/>
${[0, 1, 2].map((i) => `<rect x="-200" y="${-30 + i * 36}" width="${110 - i * 30}" height="14" rx="7" fill="${p.b}" fill-opacity="${(0.8 - i * 0.2).toFixed(2)}"/>`).join('')}
<path d="M-60 120 C 40 120, 10 -40, 120 -40 C 200 -40, 230 30, 230 90" fill="none" stroke="${p.a}" stroke-width="18" stroke-linecap="round"/>
<path d="M-60 120 C 40 120, 10 -40, 120 -40 C 200 -40, 230 30, 230 90" fill="none" stroke="${p.b}" stroke-width="4" stroke-dasharray="2 18" stroke-linecap="round" filter="url(#glow)"/>
<rect x="190" y="80" width="80" height="110" rx="22" fill="${p.bg2}" stroke="#ffffff" stroke-width="6"/>
<circle cx="215" cy="150" r="10" fill="${p.a}"/><circle cx="245" cy="150" r="10" fill="${p.a}"/>
<path d="M-300 240 H320" stroke="${p.b}" stroke-width="5" stroke-opacity="0.6"/>
<circle cx="230" cy="135" r="110" fill="none" stroke="${p.a}" stroke-opacity="0.35" stroke-width="2" filter="url(#glow)"/>`;
}

/** Fábrica. */
function factory(p) {
  const windows = [];
  for (let i = 0; i < 6; i += 1) {
    for (let j = 0; j < 2; j += 1) {
      windows.push(`<rect x="${-240 + i * 80}" y="${80 + j * 60}" width="50" height="36" rx="6" fill="${(i + j) % 3 ? p.a : '#fde047'}" fill-opacity="${(i + j) % 3 ? 0.7 : 0.9}"/>`);
    }
  }
  return `<path d="M-200 -60 V-250 H-150 V-60 M-90 -60 V-210 H-45 V-60" fill="${p.bg2}" stroke="${p.a}" stroke-width="7"/>
<path d="M-175 -270 c -30 -30, 10 -50, -10 -80 M-68 -230 c -30 -30, 10 -50, -10 -80" fill="none" stroke="#ffffff" stroke-opacity="0.35" stroke-width="10" stroke-linecap="round"/>
<path d="M-280 230 V-20 L-180 -90 V-20 L-80 -90 V-20 L20 -90 V-20 L120 -90 V-20 L220 -90 V-20 L280 -60 V230 Z" fill="${p.bg2}" stroke="${p.a}" stroke-width="8" stroke-linejoin="round"/>
<g filter="url(#glow)">${windows.join('')}</g>
<rect x="160" y="150" width="80" height="80" rx="6" fill="${p.bg1}" stroke="${p.b}" stroke-width="5"/>
<path d="M-340 232 H340" stroke="${p.b}" stroke-width="5" stroke-opacity="0.7"/>`;
}

/** Gráfico de barras con tendencia. */
function chart(p) {
  const vals = [0.35, 0.5, 0.42, 0.68, 0.6, 0.86];
  const bars = vals.map((v, i) => `<rect x="${-240 + i * 84}" y="${f1(200 - v * 400)}" width="56" height="${f1(v * 400)}" rx="8" fill="url(#duo)" fill-opacity="${(0.45 + i * 0.09).toFixed(2)}"/>`).join('');
  const pts = vals.map((v, i) => [-212 + i * 84, 170 - v * 400]);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${f1(y)}`).join(' ');
  return `<path d="M-280 -260 V200 H300" fill="none" stroke="#ffffff" stroke-opacity="0.6" stroke-width="5" stroke-linecap="round"/>
${[0, 1, 2, 3].map((i) => `<path d="M-270 ${100 - i * 100} H290" stroke="#ffffff" stroke-opacity="0.08" stroke-width="2"/>`).join('')}
${bars}<path d="${line}" fill="none" stroke="#ffffff" stroke-width="6" stroke-linejoin="round" filter="url(#glow)"/>
<g filter="url(#glow)">${pts.map(([x, y]) => `<circle cx="${x}" cy="${f1(y)}" r="11" fill="${p.bg1}" stroke="#ffffff" stroke-width="5"/>`).join('')}</g>
<path d="M208 -220 L250 -250 L242 -200" fill="none" stroke="#fde047" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>`;
}

/** Pilas de monedas con símbolo de euro. */
function money(p) {
  const stack = (x, n) => {
    const out = [];
    for (let i = 0; i < n; i += 1) {
      const y = 200 - i * 34;
      out.push(`<path d="M${x - 80} ${y} v-24 a80 22 0 0 0 160 0 v24 a80 22 0 0 1 -160 0 Z" fill="${p.bg2}" stroke="${p.a}" stroke-width="5"/><ellipse cx="${x}" cy="${y - 24}" rx="80" ry="22" fill="${p.bg2}" stroke="${i === n - 1 ? '#ffffff' : p.a}" stroke-width="5"/>`);
    }
    return out.join('');
  };
  return `${stack(-200, 5)}${stack(-20, 9)}
<circle cx="170" cy="-40" r="150" fill="${p.bg2}" stroke="${p.a}" stroke-width="10"/>
<circle cx="170" cy="-40" r="122" fill="url(#duo)" fill-opacity="0.35" stroke="#ffffff" stroke-opacity="0.5" stroke-width="3"/>
<g filter="url(#glow)" fill="none" stroke="#ffffff" stroke-width="20" stroke-linecap="round">
<path d="M225 -110 A80 80 0 1 0 225 30"/><path d="M95 -60 H190 M95 -15 H180"/></g>
<path d="M-300 205 H340" stroke="${p.b}" stroke-width="5" stroke-opacity="0.6"/>`;
}

/** Balanza de la justicia con anillo de estrellas (regulación, UE). */
function law(p) {
  const stars = [];
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    const cx = 270 * Math.cos(a);
    const cy = 270 * Math.sin(a);
    const pts = [];
    for (let k = 0; k < 10; k += 1) {
      const rr = k % 2 ? 7 : 17;
      const b = (k / 10) * Math.PI * 2 - Math.PI / 2;
      pts.push(`${f1(cx + rr * Math.cos(b))},${f1(cy + rr * Math.sin(b))}`);
    }
    stars.push(`<polygon points="${pts.join(' ')}" fill="#fde047"/>`);
  }
  const pan = (x) => `<path d="M${x} -110 L${x - 70} 40 M${x} -110 L${x + 70} 40" stroke="#ffffff" stroke-opacity="0.7" stroke-width="3"/><path d="M${x - 90} 40 A90 44 0 0 0 ${x + 90} 40 Z" fill="${p.bg2}" stroke="${p.a}" stroke-width="7" stroke-linejoin="round"/>`;
  return `<g filter="url(#glow)">${stars.join('')}</g>
<path d="M0 -170 V170 M-70 190 H70 M-150 -110 H150" stroke="${p.a}" stroke-width="14" stroke-linecap="round"/>
<circle cx="0" cy="-175" r="20" fill="${p.bg2}" stroke="#ffffff" stroke-width="6"/>
${pan(-150)}${pan(150)}
<rect x="-90" y="170" width="180" height="40" rx="10" fill="${p.bg2}" stroke="${p.b}" stroke-width="6"/>`;
}

/** Señal de tráfico de prohibición (restricciones de circulación). */
function sign() {
  return `<rect x="-14" y="80" width="28" height="200" rx="6" fill="#94a3b8"/>
<circle cx="0" cy="-60" r="200" fill="#ffffff" stroke="#ef4444" stroke-width="40" filter="url(#glow)"/>
<g transform="translate(0 -40) scale(0.42)">
<path d="M-300 60 C -300 10, -270 -10, -200 -20 L -110 -40 C -60 -100, -10 -125, 70 -125 C 150 -125, 200 -95, 250 -40 L 290 -30 C 320 -22, 330 0, 330 40 L 330 60 Z" fill="#111827"/>
<circle cx="-180" cy="60" r="62" fill="#111827"/><circle cx="200" cy="60" r="62" fill="#111827"/></g>
<path d="M-300 290 H300" stroke="#ffffff" stroke-opacity="0.3" stroke-width="5"/>`;
}

/** Burbujas de conversación (chatbots, asistentes). */
function chat(p) {
  const spark = (x, y, s) => `<path d="M${x} ${y - s} Q${x} ${y} ${x + s} ${y} Q${x} ${y} ${x} ${y + s} Q${x} ${y} ${x - s} ${y} Q${x} ${y} ${x} ${y - s} Z" fill="#ffffff"/>`;
  return `<path d="M-260 -220 H120 a40 40 0 0 1 40 40 V20 a40 40 0 0 1 -40 40 H-150 L-220 120 V60 H-260 a40 40 0 0 1 -40 -40 V-180 a40 40 0 0 1 40 -40 Z" fill="${p.bg2}" stroke="${p.a}" stroke-width="8" stroke-linejoin="round"/>
<g filter="url(#glow)">${[-180, -80, 20].map((x) => `<circle cx="${x}" cy="-80" r="24" fill="${p.a}"/>`).join('')}</g>
<path d="M-20 100 H260 a36 36 0 0 1 36 36 V230 a36 36 0 0 1 -36 36 H240 V320 L180 266 H-20 a36 36 0 0 1 -36 -36 V136 a36 36 0 0 1 36 -36 Z" fill="url(#duo)" fill-opacity="0.9"/>
${[0, 1].map((i) => `<rect x="10" y="${148 + i * 50}" width="${i ? 170 : 250}" height="18" rx="9" fill="#ffffff" fill-opacity="0.85"/>`).join('')}
<g filter="url(#glow)">${spark(230, -240, 34)}${spark(290, -150, 18)}</g>`;
}

/** Disco de freno con pinza. */
function brake(p) {
  const holes = [];
  for (let i = 0; i < 24; i += 1) {
    const a = (i / 24) * Math.PI * 2;
    const rr = i % 2 ? 175 : 205;
    holes.push(`<circle cx="${f1(rr * Math.cos(a))}" cy="${f1(rr * Math.sin(a))}" r="9" fill="${p.bg1}"/>`);
  }
  const bolts = [0, 1, 2, 3, 4].map((i) => {
    const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
    return `<circle cx="${f1(70 * Math.cos(a))}" cy="${f1(70 * Math.sin(a))}" r="13" fill="${p.bg1}" stroke="#ffffff" stroke-width="4"/>`;
  });
  return `<circle r="250" fill="${p.bg2}" stroke="${p.a}" stroke-width="8"/>${holes.join('')}
<circle r="130" fill="${p.bg1}" stroke="${p.b}" stroke-width="6"/><circle r="110" fill="url(#duo)" fill-opacity="0.35"/>${bolts.join('')}<circle r="28" fill="${p.bg1}" stroke="#ffffff" stroke-width="5"/>
<path d="M120 -250 A280 280 0 0 1 270 -100 L210 -60 A210 210 0 0 0 90 -190 Z" fill="${p.a}" stroke="#ffffff" stroke-width="6" stroke-linejoin="round" filter="url(#glow)"/>
<path d="M290 120 c 0 0, -40 50, -40 80 a40 40 0 0 0 80 0 c 0 -30, -40 -80, -40 -80 Z" fill="#fde047" fill-opacity="0.9" filter="url(#glow)"/>`;
}

/** Notas musicales y ondas de sonido. */
function music(p, r) {
  const bars = [];
  for (let i = 0; i < 22; i += 1) {
    const h = 20 + Math.abs(Math.sin(i * 0.7 + r() * 0.6)) * 120;
    bars.push(`<rect x="${-300 + i * 28}" y="${f1(200 - h / 2)}" width="14" height="${f1(h)}" rx="7" fill="${i % 4 ? p.a : p.b}" fill-opacity="0.75"/>`);
  }
  return `${bars.join('')}
<g filter="url(#glow)">
<path d="M-100 -200 L180 -250 V-200 L-100 -150 Z" fill="#ffffff"/>
<path d="M-100 -180 V40 M180 -230 V0" stroke="#ffffff" stroke-width="16"/>
<ellipse cx="-140" cy="50" rx="58" ry="42" transform="rotate(-20 -140 50)" fill="${p.a}" stroke="#ffffff" stroke-width="6"/>
<ellipse cx="140" cy="10" rx="58" ry="42" transform="rotate(-20 140 10)" fill="${p.b}" stroke="#ffffff" stroke-width="6"/>
</g>
<circle cx="20" cy="-90" r="250" fill="none" stroke="${p.a}" stroke-opacity="0.3" stroke-width="2" stroke-dasharray="4 12"/>`;
}

/** Escudo (seguridad, fraude, privacidad). */
function shield(p) {
  return `<path d="M0 -260 L220 -180 V-20 C 220 120, 120 210, 0 260 C -120 210, -220 120, -220 -20 V-180 Z" fill="${p.bg2}" stroke="${p.a}" stroke-width="10" stroke-linejoin="round"/>
<path d="M0 -210 L170 -148 V-20 C 170 90, 95 165, 0 205 C -95 165, -170 90, -170 -20 V-148 Z" fill="url(#duo)" fill-opacity="0.3"/>
<rect x="-70" y="-30" width="140" height="120" rx="18" fill="${p.bg1}" stroke="#ffffff" stroke-width="7"/>
<path d="M-42 -30 V-70 a42 42 0 0 1 84 0 V-30" fill="none" stroke="#ffffff" stroke-width="12"/>
<circle cx="0" cy="22" r="14" fill="${p.a}" filter="url(#glow)"/><rect x="-6" y="22" width="12" height="36" fill="${p.a}"/>
${[0, 1, 2].map((i) => `<path d="M-300 ${-120 + i * 120} H-240 M240 ${-60 + i * 120} H300" stroke="${p.b}" stroke-width="5" stroke-opacity="0.6" stroke-linecap="round"/>`).join('')}`;
}

/** Velas japonesas de bolsa con flecha de tendencia (mercados, acciones). */
function candles(p, r) {
  const out = [];
  let level = 60;
  for (let i = 0; i < 9; i += 1) {
    const x = -300 + i * 72;
    const delta = (r() - 0.35) * 90;
    const open = level;
    const close = Math.max(-200, Math.min(170, level - delta));
    level = close;
    const top = Math.min(open, close);
    const h = Math.max(18, Math.abs(open - close));
    const up = close < open;
    out.push(`<path d="M${x} ${f1(top - 30 - r() * 30)} V${f1(top + h + 30 + r() * 30)}" stroke="#ffffff" stroke-opacity="0.7" stroke-width="5" stroke-linecap="round"/>`);
    out.push(`<rect x="${x - 22}" y="${f1(top)}" width="44" height="${f1(h)}" rx="6" fill="${up ? p.b : p.a}" stroke="#ffffff" stroke-opacity="0.35" stroke-width="3"/>`);
  }
  return `<path d="M-340 230 H340" stroke="#ffffff" stroke-opacity="0.5" stroke-width="5" stroke-linecap="round"/>
${[0, 1, 2, 3].map((i) => `<path d="M-340 ${130 - i * 100} H340" stroke="#ffffff" stroke-opacity="0.08" stroke-width="2"/>`).join('')}
${out.join('')}
<g filter="url(#glow)" fill="none" stroke="${p.b}" stroke-width="12" stroke-linecap="round" stroke-linejoin="round">
<path d="M-320 170 L-140 60 L-20 110 L160 -90 L300 -200"/><path d="M220 -210 L300 -200 L290 -120"/></g>`;
}

/** Moneda digital genérica sobre una red de bloques (criptomonedas, blockchain). */
function coin(p) {
  const nodes = [[-260, -170], [-280, 120], [260, -200], [280, 150], [-120, 250], [120, -280]];
  const links = nodes.map(([x, y]) => `<path d="M0 0 L${x} ${y}" stroke="${p.b}" stroke-opacity="0.45" stroke-width="4" stroke-dasharray="10 10"/>`).join('');
  const blocks = nodes.map(([x, y]) => `<rect x="${x - 34}" y="${y - 34}" width="68" height="68" rx="12" fill="${p.bg2}" stroke="${p.b}" stroke-width="5"/>`).join('');
  const hex = [0, 1, 2, 3, 4, 5].map((i) => {
    const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
    return `${f1(95 * Math.cos(a))} ${f1(95 * Math.sin(a))}`;
  });
  return `${links}${blocks}
<circle r="190" fill="${p.bg2}" stroke="${p.a}" stroke-width="12"/>
<circle r="160" fill="url(#duo)" fill-opacity="0.3" stroke="#ffffff" stroke-opacity="0.45" stroke-width="3"/>
<g filter="url(#glow)"><path d="M${hex.join(' L')} Z" fill="none" stroke="#ffffff" stroke-width="12" stroke-linejoin="round"/>
<path d="M0 -95 V95 M-82 -47 L82 47 M82 -47 L-82 47" stroke="#ffffff" stroke-opacity="0.55" stroke-width="5"/></g>`;
}

export const MOTIFS = { brain, chip, wafer, battery, robot, car, charger, factory, chart, money, law, sign, chat, brake, music, shield, candles, coin };
export const MOTIF_NAMES = Object.keys(MOTIFS);

// Reglas por palabras clave (en orden de prioridad). Se aplican al titular y las etiquetas.
const RULES = [
  ['coin', /bitcoin|cripto|crypto|ethereum|blockchain|stablecoin|\btoken/],
  ['candles', /\bbolsa\b|acciones en bolsa|sus acciones|acciones de la (compa|empresa|firma|tecnol)|wall street|nasdaq|ibex|cotiza|burs[aá]til|dividend|\bopv\b|\bipo\b|s&p ?500|mercados? financier|\bstocks?\b|\bshares\b|stock market|dow jones/],
  ['battery', /bater[ií]a|batter(y|ies)|celdas?\b|\bcells?\b|litio|lithium|azufre|sulfur|sulphur|sodio|sodium|estado s[oó]lido|solid-state|wh\/kg/],
  ['charger', /\bcarga\b|cargador|recarga|supercargador|enchufe|electrolinera|charging|charger|supercharger/],
  ['brake', /fren[oa]|\bbrakes?\b|neum[aá]tic|\btyres?\b|\btires?\b|euro 7|suspensi[oó]n|suspension/],
  ['sign', /etiqueta|\bzbe\b|bajas emisiones|low-emission zone|emissions sticker|\bdgt\b|tr[aá]fico|traffic|circulando|circular por/],
  ['wafer', /tsmc|semiconductor|oblea|wafer|fundici[oó]n|foundry|nan[oó]metro|nanometer|asml/],
  ['chip', /\bchips?\b|procesador|processor|\bgpu|nvidia|\bhw\d|hardware|cu[aá]ntic|quantum|superordenador|supercomputer/],
  ['robot', /robot|humanoide|humanoid|raspberry|automatizaci|automation/],
  ['factory', /f[aá]brica|factory|planta de|\bplant\b|producci[oó]n|production|gigafactor|ensambl|assembly/],
  ['music', /m[uú]sica|music|canci[oó]n|\bsongs?\b|spotify|audio|sonido|podcast/],
  ['chat', /chatgpt|chatbot|asistente|assistant|gemini|copilot|conversaci/],
  ['law', /\bley\b|\blaw\b|regulaci|regulat|bruselas|brussels|comisi[oó]n europea|european commission|\bue\b|\beu\b|tribunal|court|lawsuit|\bdsa\b|\bdma\b|ai act|demanda|sanci[oó]n|\bfine[ds]?\b|antitrust|\bsec\b/],
  ['shield', /ciberseg|cyber|ciberataque|hacke|fraude|fraud|privacidad|privacy|estafa|\bscams?\b|seguridad|security/],
  ['chart', /gr[aá]fico|\bchart\b|encuesta|survey|\bpoll\b|estudio|\bstudy\b|informe|\breport\b|ranking|porcentaje|percent|\d+\s?%/],
  ['money', /millones|millions?|billions?|euros|d[oó]lares|dollars|\$\d|inversi[oó]n|investment|ingresos|revenue|gasto|spending|precio|price|ahorr|saving|bolsa|financ|valoraci|valuation/],
];
const CATEGORY_DEFAULT = { 'inteligencia-artificial': 'brain', tecnologia: 'chip', 'coches-electricos': 'car', finanzas: 'candles' };

/**
 * Elige el motivo de la portada: el indicado explícitamente si es válido; si no, por palabras clave;
 * si no, el de la categoría.
 */
export function pickMotif({ title = '', tags = [], categorySlug = '', motif = '' } = {}) {
  if (motif && Object.hasOwn(MOTIFS, motif)) return motif;
  // Primero manda el titular; las etiquetas solo desempatan cuando el titular no dice nada.
  const texts = [String(title).toLowerCase(), (Array.isArray(tags) ? tags.join(' ') : '').toLowerCase()];
  for (const text of texts) {
    for (const [name, re] of RULES) if (re.test(text)) return name;
  }
  return CATEGORY_DEFAULT[categorySlug] || 'brain';
}

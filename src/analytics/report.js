// src/analytics/report.js
// Convierte los datos en bruto (GoatCounter + redes) en un informe agregado y decide los experimentos.
// Todo son funciones puras: se prueban sin red (tests/analytics.test.js).

import { localDateKey, zonedParts } from '../lib/time.js';

/** Canales de origen: redes sociales, buscadores, directo y otras webs. */
const CHANNELS = [
  { id: 'x', label: 'X (Twitter)', kind: 'social', re: /(^|\.|\b)(t\.co|x\.com|twitter(\.com)?|^x$)/i },
  { id: 'facebook', label: 'Facebook', kind: 'social', re: /facebook|^fb$|fb\.me|l\.facebook/i },
  { id: 'instagram', label: 'Instagram', kind: 'social', re: /instagram|^ig$/i },
  { id: 'tiktok', label: 'TikTok', kind: 'social', re: /tiktok/i },
  { id: 'linkedin', label: 'LinkedIn', kind: 'social', re: /linkedin|lnkd\.in/i },
  { id: 'whatsapp', label: 'WhatsApp', kind: 'social', re: /whatsapp|\bwa\.me\b/i },
  { id: 'telegram', label: 'Telegram', kind: 'social', re: /telegram|\bt\.me\b/i },
  { id: 'bluesky', label: 'Bluesky', kind: 'social', re: /bsky|bluesky/i },
  { id: 'youtube', label: 'YouTube', kind: 'social', re: /youtube|youtu\.be/i },
  { id: 'reddit', label: 'Reddit', kind: 'social', re: /reddit/i },
  { id: 'ai', label: 'Asistentes de IA', kind: 'ai', re: /chatgpt|openai|perplexity|claude\.ai|gemini|copilot/i },
  { id: 'news', label: 'Google Discover / News', kind: 'search', re: /news\.google|discover|googlequicksearch/i },
  { id: 'search', label: 'Buscadores', kind: 'search', re: /google|bing|duckduckgo|yahoo|ecosia|yandex|brave|qwant|startpage|baidu/i },
];

export function classifyRef(name) {
  const n = String(name || '').trim();
  if (!n || /^\(?(no data|unknown|direct)\)?$/i.test(n)) return { id: 'direct', label: 'Directo o desconocido', kind: 'direct' };
  for (const c of CHANNELS) if (c.re.test(n)) return { id: c.id, label: c.label, kind: c.kind };
  return { id: 'web', label: 'Otras webs', kind: 'web' };
}

export const NETWORK_LABELS = Object.fromEntries(CHANNELS.filter((c) => c.kind === 'social').map((c) => [c.id, c.label]));
/** utm_source o nombre del adaptador → id de red ("twitter" y "x" son la misma). */
export function networkId(source) {
  const s = String(source || '').toLowerCase();
  if (s === 'twitter' || s === 'x') return 'x';
  return classifyRef(s).kind === 'social' ? classifyRef(s).id : s;
}

const slugOfPath = (p) => String(p || '').replace(/^\/+|\/+$/g, '');
const sum = (arr) => arr.reduce((a, b) => a + b, 0);
const round = (n, d = 1) => Math.round(n * 10 ** d) / 10 ** d;
const top = (list, n = 8) => [...list].sort((a, b) => b.count - a.count).slice(0, n);

function addDays(dayKey, n) {
  const d = new Date(`${dayKey}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Interpreta los eventos de gt.js. */
export function parseEvents(events) {
  const out = { reading: {}, shares: {}, landings: {}, headlines: {}, related: {}, outbound: {}, search: {}, notFound: {}, vitals: { lcp: {}, cls: {}, inp: {} } };
  const bump = (obj, key, n) => (obj[key] = (obj[key] || 0) + n);
  for (const e of events || []) {
    const n = Number(e.count) || 0;
    const parts = String(e.path || '').replace(/^\/+/, '').split('/');
    const [kind, a, b, c] = parts;
    if (kind === 'lectura' && a) {
      const r = (out.reading[a] ||= { total: 0, scroll: {}, time: {} });
      r.total += n;
      if (b) bump(r.scroll, b, n);
      if (c) bump(r.time, c, n);
    } else if (kind === 'compartir' && a) {
      const net = networkId(a);
      (out.shares[net] ||= { total: 0, bySlug: {} }).total += n;
      bump(out.shares[net].bySlug, b || '-', n);
    } else if (kind === 'red' && a) {
      const net = networkId(a);
      (out.landings[net] ||= { total: 0, bySlug: {}, byContent: {} }).total += n;
      bump(out.landings[net].bySlug, b || '-', n);
      bump(out.landings[net].byContent, c || '-', n);
    } else if (kind === 'titular' && a && (b === 'a' || b === 'b')) {
      bump((out.headlines[a] ||= { a: 0, b: 0 }), b, n);
    } else if (kind === 'relacionado' && a) {
      bump(out.related, a, n);
    } else if (kind === 'salida' && a) {
      bump(out.outbound, a, n);
    } else if (kind === 'buscar' && a) {
      bump(out.search, a, n);
    } else if (kind === '404') {
      bump(out.notFound, `/${parts.slice(1).join('/')}`, n);
    } else if (kind === 'vitales') {
      for (const p of parts.slice(1)) {
        const m = /^(lcp|cls|inp)-(good|ni|poor|na)$/.exec(p);
        if (m && m[2] !== 'na') bump(out.vitals[m[1]], m[2], n);
      }
    }
  }
  return out;
}

const DEEP = ['s75', 's100'];
const TIME_ORDER = ['t15', 't45', 't120', 't300', 't300plus'];
const TIME_LABEL = { t15: '<15 s', t45: '15-45 s', t120: '45 s-2 min', t300: '2-5 min', t300plus: '+5 min' };

function readingSummary(r) {
  if (!r || !r.total) return { reads: 0, deepRate: null, medianTime: '' };
  const deep = sum(DEEP.map((k) => r.scroll[k] || 0));
  let acc = 0;
  let median = '';
  for (const k of TIME_ORDER) {
    acc += r.time[k] || 0;
    if (!median && acc >= r.total / 2) median = TIME_LABEL[k];
  }
  return { reads: r.total, deepRate: round((deep / r.total) * 100, 0), medianTime: median };
}

function wordsOf(body) {
  return String(body || '').split(/\s+/).filter(Boolean).length;
}

/**
 * Informe agregado.
 * @param {object} raw datos de fetchRaw (o null si la medición no está configurada)
 * @param {object[]} posts artículos (content/posts)
 * @param {object} site configuración
 * @param {object} [extra] { now, socialMetrics, configured }
 */
export function buildReport(raw, posts, site, { now = new Date(), socialMetrics = [], configured = true } = {}) {
  const tz = site.timezone || 'Europe/Madrid';
  const today = localDateKey(now, tz);
  const report = { generatedAt: now.toISOString(), provider: 'goatcounter', configured, periodDays: raw?.days || 30, notes: [] };
  const published = posts.filter((p) => p.status === 'published' && p.publishedAt);
  const bySlug = new Map(published.map((p) => [p.slug, p]));
  if (!raw) {
    report.notes.push('La medición todavía no está activada: falta dar de alta GoatCounter.');
    report.socialEngagement = socialMetrics;
    return report;
  }

  const pages = raw.pages || [];
  const ev = parseEvents(raw.events);

  // Serie diaria y totales.
  const daily = {};
  const hourly = new Array(24).fill(0);
  for (const p of pages) {
    for (const [day, n] of Object.entries(p.daily || {})) daily[day] = (daily[day] || 0) + n;
    (p.hourly || []).forEach((n, i) => (hourly[i] += n));
  }
  const days = [];
  for (let i = (raw.days || 30) - 1; i >= 0; i -= 1) {
    const d = addDays(today, -i);
    days.push({ day: d, views: daily[d] || 0 });
  }
  const last = (n, offset = 0) => sum(days.slice(days.length - n - offset, days.length - offset).map((d) => d.views));
  report.totals = {
    views: sum(days.map((d) => d.views)),
    views7: last(7),
    viewsPrev7: last(7, 7),
    today: daily[today] || 0,
    yesterday: daily[addDays(today, -1)] || 0,
    articlesWithVisits: pages.filter((p) => bySlug.has(slugOfPath(p.path)) && p.count > 0).length,
    shares: sum(Object.values(ev.shares).map((s) => s.total)),
    reads: sum(Object.values(ev.reading).map((r) => r.total)),
  };
  report.daily = days;
  report.hourly = hourly;

  // Origen del tráfico (toprefs de todo el sitio + resto como directo).
  const channels = {};
  for (const r of raw.toprefs || []) {
    const c = classifyRef(r.name);
    const ch = (channels[c.id] ||= { id: c.id, label: c.label, kind: c.kind, views: 0, refs: [] });
    ch.views += r.count;
    if (ch.refs.length < 4 && r.name) ch.refs.push(r.name);
  }
  const fromRefs = sum(Object.values(channels).map((c) => c.views));
  if (report.totals.views > fromRefs) {
    const d = (channels.direct ||= { id: 'direct', label: 'Directo o desconocido', kind: 'direct', views: 0, refs: [] });
    d.views += report.totals.views - fromRefs;
  }
  report.channels = Object.values(channels)
    .map((c) => ({ ...c, share: report.totals.views ? round((c.views / report.totals.views) * 100, 0) : 0 }))
    .sort((a, b) => b.views - a.views);

  // Redes sociales: visitas (referencias + UTM), veces compartido por los lectores y llegadas con UTM.
  const nets = {};
  const net = (id) => (nets[id] ||= { id, label: NETWORK_LABELS[id] || id, visits: 0, landings: 0, shares: 0 });
  for (const c of report.channels) if (c.kind === 'social') net(c.id).visits += c.views;
  for (const [id, l] of Object.entries(ev.landings)) net(id).landings += l.total;
  for (const [id, s] of Object.entries(ev.shares)) net(id).shares += s.total;
  for (const m of socialMetrics) {
    const n = net(networkId(m.network));
    n.posts = (n.posts || 0) + 1;
    n.likes = (n.likes || 0) + (m.likes || 0);
    n.reposts = (n.reposts || 0) + (m.reposts || 0);
    n.replies = (n.replies || 0) + (m.replies || 0);
    n.impressions = (n.impressions || 0) + (m.impressions || 0);
  }
  report.networks = Object.values(nets)
    .map((n) => ({ ...n, engagement: n.posts ? round(((n.likes || 0) + (n.reposts || 0) + (n.replies || 0)) / n.posts, 1) : null }))
    .sort((a, b) => b.visits + b.landings + b.shares - (a.visits + a.landings + a.shares));

  // Artículos.
  const pageBySlug = new Map(pages.map((p) => [slugOfPath(p.path), p]));
  report.articles = published
    .map((post) => {
      const pg = pageBySlug.get(post.slug);
      const pubDay = localDateKey(new Date(post.publishedAt), tz);
      const complete = addDays(pubDay, 1) < today;
      const first2 = pg ? (pg.daily[pubDay] || 0) + (pg.daily[addDays(pubDay, 1)] || 0) : 0;
      const refs = (raw.refsByPath || {})[pg?.path] || [];
      const sources = {};
      for (const r of refs) {
        const c = classifyRef(r.name);
        sources[c.label] = (sources[c.label] || 0) + r.count;
      }
      const topSource = Object.entries(sources).sort((a, b) => b[1] - a[1])[0];
      const reading = readingSummary(ev.reading[post.slug]);
      const shares = sum(Object.values(ev.shares).map((s) => s.bySlug[post.slug] || 0));
      const landings = {};
      for (const [id, l] of Object.entries(ev.landings)) if (l.bySlug[post.slug]) landings[id] = l.bySlug[post.slug];
      return {
        slug: post.slug,
        title: post.title,
        category: post.category,
        publishedAt: post.publishedAt,
        publishHour: zonedParts(new Date(post.publishedAt), tz).hour,
        origin: post.origin || 'manual',
        words: wordsOf(post.body),
        infographic: Boolean(post.infographic),
        faq: Array.isArray(post.faq) && post.faq.length > 0,
        views: pg ? pg.count : 0,
        firstTwoDays: complete ? first2 : null,
        reads: reading.reads,
        deepRate: reading.deepRate,
        medianTime: reading.medianTime,
        shares,
        socialLandings: landings,
        topSource: topSource ? topSource[0] : '',
        sources,
      };
    })
    .sort((a, b) => b.views - a.views);

  // Comparativas para aprender qué funciona.
  const group = (keyFn) => {
    const g = {};
    for (const a of report.articles) {
      if (a.firstTwoDays === null) continue;
      const k = keyFn(a);
      const x = (g[k] ||= { key: k, articles: 0, views: 0, deep: [], label: k });
      x.articles += 1;
      x.views += a.firstTwoDays;
      if (a.deepRate !== null) x.deep.push(a.deepRate);
    }
    return Object.values(g)
      .map((x) => ({ key: x.key, articles: x.articles, avgViews: round(x.views / x.articles, 1), deepRate: x.deep.length ? round(sum(x.deep) / x.deep.length, 0) : null }))
      .sort((a, b) => b.avgViews - a.avgViews);
  };
  report.insights = {
    byCategory: group((a) => a.category).map((g) => ({ ...g, label: site.categories?.[g.key]?.name || g.key })),
    byHour: group((a) => `${String(a.publishHour).padStart(2, '0')}:00`),
    byLength: group((a) => (a.words < 700 ? 'corto (<700)' : a.words < 950 ? 'medio (700-950)' : 'largo (950+)')),
    byInfographic: group((a) => (a.infographic ? 'con infografía' : 'sin infografía')),
    byFaq: group((a) => (a.faq ? 'con FAQ' : 'sin FAQ')),
  };

  // Titulares A/B, búsquedas, 404, salidas, velocidad y tecnología.
  report.headlines = ev.headlines;
  // Solo búsquedas repetidas (al menos 2 veces): evita publicar textos sueltos que alguien escribió.
  report.search = Object.entries(ev.search).filter(([, n]) => n >= 2).map(([term, count]) => ({ term, count })).sort((a, b) => b.count - a.count).slice(0, 15);
  report.notFound = Object.entries(ev.notFound).map(([pathName, count]) => ({ path: pathName, count })).sort((a, b) => b.count - a.count).slice(0, 10);
  report.outbound = Object.entries(ev.outbound).map(([host, count]) => ({ host, count })).sort((a, b) => b.count - a.count).slice(0, 10);
  report.related = sum(Object.values(ev.related));
  const vit = (m) => {
    const v = ev.vitals[m];
    const total = (v.good || 0) + (v.ni || 0) + (v.poor || 0);
    return total ? { samples: total, goodPct: round(((v.good || 0) / total) * 100, 0), poorPct: round(((v.poor || 0) / total) * 100, 0) } : null;
  };
  report.vitals = { lcp: vit('lcp'), cls: vit('cls'), inp: vit('inp') };
  const devices = { Móvil: 0, Tableta: 0, Ordenador: 0 };
  for (const s of raw.sizes || []) {
    const w = Number(String(s.name).split(/[,x ]/)[0]) || 0;
    const n = /phone|móvil/i.test(s.name) ? 'Móvil' : /tablet/i.test(s.name) ? 'Tableta' : w && w < 768 ? 'Móvil' : w && w < 1100 ? 'Tableta' : 'Ordenador';
    devices[n] += s.count;
  }
  report.tech = {
    devices: Object.entries(devices).map(([name, count]) => ({ name, count })).filter((d) => d.count > 0),
    browsers: top(raw.browsers || [], 6),
    systems: top(raw.systems || [], 6),
    countries: top(raw.locations || [], 8),
    languages: top(raw.languages || [], 6),
    campaigns: top(raw.campaigns || [], 10),
  };
  report.ga4 = buildGa4(raw, { today, days: raw.days || 30, ev });
  report.last24h = last24Hours(pages, now, tz);
  report.socialEngagement = socialMetrics;
  if (report.totals.views < 100) report.notes.push('Aún hay pocas visitas: los experimentos siguen explorando y no se sacan conclusiones fuertes.');
  return report;
}

/**
 * Decide los experimentos a partir del informe. Cambios acotados y explicados en "history".
 * @param {object} report informe de buildReport
 * @param {object} previous decisiones anteriores (sanitizeDecisions)
 * @param {object} site configuración (site.experiments)
 */
export function decideExperiments(report, previous, site, { now = new Date(), posts = [] } = {}) {
  const cfg = site.experiments && typeof site.experiments === 'object' ? site.experiments : {};
  const enabled = cfg.enabled !== false;
  const decisions = {
    ...previous,
    updatedAt: now.toISOString(),
    headlines: { ...(previous.headlines || {}) },
    categoryWeights: { ...(previous.categoryWeights || {}) },
    history: [...(previous.history || [])],
  };
  const log = (change, reason = '', details = []) => decisions.history.push({ at: now.toISOString(), change, reason, details });
  if (!enabled || !report?.totals) return decisions;
  const enoughTraffic = report.totals.views >= (Number(cfg.minViews) || 100);

  // 1) Horas de publicación: explotar las mejores y dejar siempre una franja para explorar.
  const ph = cfg.publishHours || {};
  if (ph.enabled !== false) {
    const candidates = (Array.isArray(ph.candidates) ? ph.candidates : []).filter((s) => /^([01]?\d|2[0-3]):00$/.test(s));
    const nSlots = Math.max(1, Math.min(Number(ph.slots) || 3, candidates.length || 1));
    const minSamples = Number(ph.minSamples) || 3;
    if (candidates.length >= nSlots) {
      const stats = Object.fromEntries(candidates.map((c) => [c, { n: 0, views: 0 }]));
      for (const a of report.articles || []) {
        const key = `${String(a.publishHour).padStart(2, '0')}:00`;
        if (a.firstTwoDays === null || !stats[key]) continue;
        stats[key].n += 1;
        stats[key].views += a.firstTwoDays;
      }
      const ranked = candidates
        .filter((c) => stats[c].n >= minSamples)
        .map((c) => ({ slot: c, mean: stats[c].views / stats[c].n }))
        .sort((a, b) => b.mean - a.mean);
      const exploit = enoughTraffic ? ranked.slice(0, nSlots - 1).map((r) => r.slot) : [];
      const current = (previous.publishSlots || []).filter((s) => candidates.includes(s));
      // Se completa con las franjas actuales (o las de site.json) hasta dejar hueco solo para la exploración.
      const fallback = [...current, ...(site.schedule?.publishSlots || []).filter((s) => candidates.includes(s)), ...candidates];
      const keep = [...exploit];
      for (const s of fallback) {
        if (keep.length >= nSlots - 1) break;
        if (!keep.includes(s)) keep.push(s);
      }
      // Exploración: la franja con menos muestras (desempate rotando por día del año).
      const dayOfYear = Math.floor((now - new Date(Date.UTC(now.getUTCFullYear(), 0, 0))) / 86400_000);
      const pool = candidates.filter((c) => !keep.includes(c)).sort((a, b) => stats[a].n - stats[b].n || 0);
      const minN = pool.length ? stats[pool[0]].n : 0;
      const least = pool.filter((c) => stats[c].n === minN);
      const explore = least.length ? least[dayOfYear % least.length] : null;
      const slots = [...new Set([...keep, ...(explore ? [explore] : [])])].slice(0, nSlots).sort();
      const reason = exploit.length
        ? `Mejores franjas por visitas en los 2 primeros días: ${exploit.map((s) => `${s} (${round(ranked.find((r) => r.slot === s).mean, 1)} de media)`).join(', ')}; ${explore || '-'} se prueba para comparar.`
        : `Aún no hay datos suficientes (mínimo ${minSamples} artículos por franja y ${Number(cfg.minViews) || 100} visitas): se mantienen ${keep.join(', ')} y se prueba ${explore || '-'}.`;
      if (slots.join(',') !== (previous.publishSlots || []).join(',')) log(`Horas de publicación: ${(previous.publishSlots || []).join(', ') || 'las de site.json'} → ${slots.join(', ')}`, reason, candidates.filter((c) => stats[c].n).map((c) => `${c}: ${stats[c].n} artículos, ${round(stats[c].views / stats[c].n, 1)} visitas de media en sus 2 primeros días`));
      decisions.publishSlots = slots;
      decisions.publishSlotsReason = reason;
      decisions.publishHourStats = Object.fromEntries(candidates.map((c) => [c, { articles: stats[c].n, avgViews: stats[c].n ? round(stats[c].views / stats[c].n, 1) : null }]));
    }
  }

  // 2) Titulares A/B: ganador cuando la diferencia es estadísticamente clara (z >= 1,96).
  const hl = cfg.headlines || {};
  if (hl.enabled !== false) {
    const minClicks = Number(hl.minClicks) || 20;
    const maxDays = Number(hl.maxDays) || 21;
    const withAlt = posts.filter((p) => p.status === 'published' && typeof p.titleAlt === 'string' && p.titleAlt.trim() && p.titleAlt !== p.title);
    for (const post of withAlt) {
      const prev = decisions.headlines[post.slug];
      if (prev?.status === 'decided') continue;
      const counts = report.headlines?.[post.slug] || { a: 0, b: 0 };
      const a = counts.a || 0;
      const b = counts.b || 0;
      const n = a + b;
      const startedAt = prev?.startedAt || now.toISOString();
      const ageDays = (now - new Date(startedAt)) / 86400_000;
      const z = n ? Math.abs(a - b) / Math.sqrt(n) : 0;
      if (n >= minClicks && z >= 1.96) {
        const winner = b > a ? 'b' : 'a';
        decisions.headlines[post.slug] = { status: 'decided', winner, a, b, startedAt, decidedAt: now.toISOString(), reason: `Gana el titular ${winner.toUpperCase()} (${a} clics A frente a ${b} B).` };
        log(`Titular de «${post.title.slice(0, 60)}»: gana ${winner.toUpperCase()} (${a}/${b} clics)`, `Con ${n} clics, la diferencia es demasiado grande para ser casualidad (z = ${round(z, 2)}): desde ahora la portada usa el ganador.`, [`A: «${post.title}» (${a} clics)`, `B: «${post.titleAlt}» (${b} clics)`]);
      } else if (ageDays >= maxDays) {
        decisions.headlines[post.slug] = { status: 'decided', winner: 'a', a, b, startedAt, decidedAt: now.toISOString(), reason: `Sin diferencia clara en ${maxDays} días (${a}/${b} clics): se queda el original.` };
        log(`Titular de «${post.title.slice(0, 60)}»: sin diferencia, se queda el original`, `Tras ${maxDays} días y ${n} clics no hay un ganador claro.`, [`A: «${post.title}» (${a} clics)`, `B: «${post.titleAlt}» (${b} clics)`]);
      } else {
        decisions.headlines[post.slug] = { status: 'running', winner: 'a', a, b, startedAt, decidedAt: null, reason: `En prueba: ${a} clics A, ${b} B (se decide con ${minClicks}+ clics y diferencia clara).` };
      }
    }
  }

  // 3) Peso de cada categoría al elegir temas: más temas de lo que más se lee, sin abandonar ninguna.
  const cw = cfg.categoryWeights || {};
  if (cw.enabled !== false) {
    const minW = Number(cw.min) || 0.8;
    const maxW = Number(cw.max) || 1.3;
    const cats = report.insights?.byCategory || [];
    const all = (report.articles || []).filter((a) => a.firstTwoDays !== null);
    const globalMean = all.length ? sum(all.map((a) => a.firstTwoDays)) / all.length : 0;
    const weights = {};
    for (const slug of Object.keys(site.categories || {})) {
      const c = cats.find((x) => x.key === slug);
      let w = 1;
      if (enoughTraffic && globalMean > 0 && c && c.articles >= 3) w = Math.max(minW, Math.min(maxW, 1 + 0.5 * (c.avgViews / globalMean - 1)));
      weights[slug] = round(w, 2);
    }
    const before = JSON.stringify(previous.categoryWeights || {});
    if (before !== JSON.stringify(weights) && Object.values(weights).some((w) => w !== 1)) log(`Peso de categorías: ${Object.entries(weights).map(([k, v]) => `${k} ${v}`).join(', ')}`, `Las secciones con más visitas por artículo reciben algo más de temas (media global ${round(globalMean, 1)} visitas en los 2 primeros días).`, cats.map((c) => `${c.label}: ${c.avgViews} de media en ${c.articles} artículos`));
    decisions.categoryWeights = weights;
  }

  // 4) Consejos para la redacción (los lee la sesión que escribe los artículos).
  const tips = [];
  const ins = report.insights || {};
  if (enoughTraffic) {
    const bestCat = ins.byCategory?.[0];
    if (bestCat && bestCat.articles >= 3) tips.push(`La categoría que más visitas consigue en sus dos primeros días es ${bestCat.label} (${bestCat.avgViews} de media).`);
    const len = ins.byLength || [];
    if (len.length >= 2 && len[0].articles >= 3) tips.push(`Los artículos de longitud ${len[0].key} rinden mejor (${len[0].avgViews} visitas de media${len[0].deepRate !== null ? `, ${len[0].deepRate} % los leen casi enteros` : ''}).`);
    const inf = ins.byInfographic || [];
    if (inf.length === 2 && inf.every((g) => g.articles >= 3)) tips.push(`Los artículos ${inf[0].key} consiguen más visitas (${inf[0].avgViews} frente a ${inf[1].avgViews}).`);
    const winners = Object.entries(decisions.headlines).filter(([, h]) => h.status === 'decided' && h.winner === 'b');
    if (winners.length) tips.push(`En ${winners.length} prueba(s) de titular ganó el alternativo: revisa en el panel qué estilo funciona mejor.`);
    const topArticles = (report.articles || []).slice(0, 3).filter((a) => a.views > 0);
    if (topArticles.length) tips.push(`Lo más leído del mes: ${topArticles.map((a) => `«${a.title}»`).join('; ')}.`);
  } else {
    tips.push('Aún hay pocas visitas para sacar conclusiones: escribe con el criterio habitual y propone siempre un titular alternativo (title_alt) distinto en enfoque.');
  }
  decisions.writerTips = tips.slice(0, 6);
  decisions.history = decisions.history.slice(-40);
  return decisions;
}

/** Visitas por hora de las últimas 24 horas (hora local), a partir de las series horarias de hoy y ayer. */
export function last24Hours(pages, now = new Date(), tz = 'Europe/Madrid') {
  const today = localDateKey(now, tz);
  const yesterday = addDays(today, -1);
  const hourNow = zonedParts(now, tz).hour;
  const out = [];
  for (let k = 23; k >= 0; k -= 1) {
    let h = hourNow - k;
    let day = today;
    if (h < 0) {
      h += 24;
      day = yesterday;
    }
    const views = sum((pages || []).map((p) => (p.hourlyByDay?.[day]?.[h] || 0)));
    out.push({ day, hour: h, views });
  }
  return out;
}

const TIME_MID = { t15: 8, t45: 30, t120: 80, t300: 210, t300plus: 420 };

/**
 * Métricas estilo GA4 a partir de los eventos de sesión y usuario de gt.js (solo visitantes que aceptan).
 */
export function buildGa4(raw, { today, days = 30, ev } = {}) {
  const events = raw?.events || [];
  const parts = (e) => String(e.path || '').replace(/^\/+/, '').split('/');
  const by = (kind) => events.filter((e) => parts(e)[0] === kind);
  const total = (list) => sum(list.map((e) => Number(e.count) || 0));
  const sessionsEv = by('sesion');
  const engagedEv = by('sesion-activa');
  const sessions = total(sessionsEv);
  const engaged = total(engagedEv);
  const newSessions = total(sessionsEv.filter((e) => parts(e)[1] === 'nuevo'));
  const steps = {};
  for (const e of by('sesion-paso')) steps[parts(e)[1]] = (steps[parts(e)[1]] || 0) + (Number(e.count) || 0);
  const usersDay = by('usuario-dia');
  const usersMonth = by('usuario-mes');
  const monthKey = String(today || '').slice(0, 7);
  const thisMonth = (e) => Object.entries(e.daily || {}).filter(([d]) => d.startsWith(monthKey)).reduce((a, [, n]) => a + n, 0);
  const monthNew = sum(usersMonth.filter((e) => parts(e)[1] === 'nuevo').map(thisMonth));
  const monthReturning = sum(usersMonth.filter((e) => parts(e)[1] === 'recurrente').map(thisMonth));

  // Series diarias de usuarios activos y sesiones.
  const series = {};
  for (let i = days - 1; i >= 0; i -= 1) series[addDays(today, -i)] = { users: 0, sessions: 0 };
  for (const e of usersDay) for (const [d, n] of Object.entries(e.daily || {})) if (series[d]) series[d].users += n;
  for (const e of sessionsEv) for (const [d, n] of Object.entries(e.daily || {})) if (series[d]) series[d].sessions += n;
  const daily = Object.entries(series).map(([day, v]) => ({ day, ...v }));
  const last7 = daily.slice(-7);

  // Fuente / medio y páginas de entrada.
  const sm = {};
  for (const e of sessionsEv) {
    const [, , src = 'direct', med = 'none', landing = ''] = parts(e);
    const k = `${src} / ${med}`;
    (sm[k] ||= { key: k, source: src, medium: med, sessions: 0, engaged: 0, newUsers: 0 }).sessions += Number(e.count) || 0;
    if (parts(e)[1] === 'nuevo') sm[k].newUsers += Number(e.count) || 0;
    e._landing = landing;
  }
  for (const e of engagedEv) {
    const [, src = 'direct', med = 'none'] = parts(e);
    const k = `${src} / ${med}`;
    (sm[k] ||= { key: k, source: src, medium: med, sessions: 0, engaged: 0, newUsers: 0 }).engaged += Number(e.count) || 0;
  }
  const landings = {};
  for (const e of sessionsEv) {
    const l = e._landing || 'otra';
    landings[l] = (landings[l] || 0) + (Number(e.count) || 0);
  }

  // Tiempo de interacción medio por página leída (artículos), con el punto medio de cada tramo.
  let readCount = 0;
  let readSeconds = 0;
  for (const r of Object.values(ev?.reading || {})) {
    for (const [k, n] of Object.entries(r.time || {})) {
      readCount += n;
      readSeconds += n * (TIME_MID[k] || 0);
    }
  }
  const deepReads = sum(Object.values(ev?.reading || {}).map((r) => (r.scroll?.s75 || 0) + (r.scroll?.s100 || 0)));
  const shares = sum(Object.values(ev?.shares || {}).map((s) => s.total));
  const consent = {};
  for (const e of by('consentimiento')) consent[parts(e)[1]] = (consent[parts(e)[1]] || 0) + (Number(e.count) || 0);
  const choices = (consent.acepta || 0) + (consent.rechaza || 0);

  return {
    hasData: sessions > 0,
    sessions,
    engagedSessions: engaged,
    engagementRate: sessions ? round((Math.min(engaged, sessions) / sessions) * 100, 0) : null,
    newSessionsPct: sessions ? round((newSessions / sessions) * 100, 0) : null,
    activeUsersAvgDay: last7.length ? round(sum(last7.map((d) => d.users)) / last7.length, 1) : 0,
    activeUsers7: sum(last7.map((d) => d.users)),
    monthUsers: monthNew + monthReturning,
    monthNew,
    monthReturning,
    // E[páginas] = suma de P(N ≥ k); con los hitos 2, 3, 5 y 10 da una cota inferior razonable.
    pagesPerSession: sessions ? round(1 + ((steps['2'] || 0) + (steps['3'] || 0) + 2 * (steps['5'] || 0) + 5 * (steps['10'] || 0)) / sessions, 1) : null,
    depth: { 1: sessions, 2: steps['2'] || 0, 3: steps['3'] || 0, 5: steps['5'] || 0, 10: steps['10'] || 0 },
    avgEngagementSeconds: readCount ? Math.round(readSeconds / readCount) : null,
    funnel: [
      { step: 'Llegan (sesiones)', count: sessions },
      { step: 'Interactúan (10 s o 2+ páginas)', count: Math.min(engaged, sessions) },
      { step: 'Leen un artículo casi entero', count: deepReads },
      { step: 'Siguen a otra página', count: steps['2'] || 0 },
      { step: 'Comparten', count: shares },
    ],
    sourceMedium: Object.values(sm)
      .map((x) => ({ ...x, engagementRate: x.sessions ? round((Math.min(x.engaged, x.sessions) / x.sessions) * 100, 0) : null }))
      .sort((a, b) => b.sessions - a.sessions)
      .slice(0, 15),
    landingPages: Object.entries(landings).map(([page, count]) => ({ page, count })).sort((a, b) => b.count - a.count).slice(0, 10),
    daily,
    consent: { accepted: consent.acepta || 0, rejected: consent.rechaza || 0, acceptRate: choices ? round(((consent.acepta || 0) / choices) * 100, 0) : null },
  };
}

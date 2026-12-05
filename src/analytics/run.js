// src/analytics/run.js
// Tarea diaria de estadísticas: descarga datos, genera el informe, decide los experimentos y lo guarda.
//   node src/cli.js analytics            (necesita GOATCOUNTER_TOKEN para leer las visitas)
//   node src/cli.js analytics --dry-run  (muestra el resultado sin guardar)

import { getSiteConfig } from '../lib/config.js';
import { listPosts } from '../lib/posts.js';
import { createLogger } from '../lib/log.js';
import { analyticsSettings, readDecisions, readReport, saveAnalytics } from './state.js';
import { createClient, fetchRaw } from './goatcounter.js';
import { buildReport, decideExperiments } from './report.js';
import { collectSocialMetrics } from './social-metrics.js';
import { journal, readJournal } from '../lib/journal.js';
import { localDateKey } from '../lib/time.js';

const log = createLogger('analytics');

export async function runAnalytics({ now = new Date(), dryRun = false, force = false } = {}) {
  const site = await getSiteConfig();
  const settings = analyticsSettings(site);
  const posts = await listPosts();
  const token = process.env.GOATCOUNTER_TOKEN || '';

  let raw = null;
  if (!settings.enabled) {
    log.warn('Medición no activada: falta analytics.goatcounter.code en config/site.json.');
  } else if (!token) {
    log.warn('Falta el secreto GOATCOUNTER_TOKEN: se registran las visitas pero no se pueden leer para el informe.');
  } else {
    try {
      raw = await fetchRaw(createClient({ apiBase: settings.apiBase, token }), { now, days: Number(site.analytics?.periodDays) || 30 });
      log.info(`GoatCounter: ${raw.pages.length} páginas y ${raw.events.length} tipos de evento en ${raw.days} días.`);
    } catch (err) {
      log.error(`No se pudieron leer las estadísticas de GoatCounter: ${err.message}`);
    }
  }

  const socialMetrics = await collectSocialMetrics(posts, { now });
  const report = buildReport(raw, posts, site, { now, socialMetrics, configured: settings.enabled && Boolean(token) });
  if (settings.enabled) report.dashboard = settings.dashboard;
  const previous = await readDecisions();
  // El informe se actualiza cada hora (casi en tiempo real); los experimentos se deciden una vez al día.
  const decideToday = Boolean(raw) && (force || !previous.updatedAt || localDateKey(new Date(previous.updatedAt), site.timezone) !== localDateKey(now, site.timezone));
  const decisions = decideToday ? decideExperiments(report, previous, site, { now, posts }) : previous;
  report.experiments = {
    publishSlots: decisions.publishSlots,
    publishSlotsReason: decisions.publishSlotsReason,
    publishHourStats: decisions.publishHourStats || {},
    headlines: decisions.headlines,
    categoryWeights: decisions.categoryWeights,
    writerTips: decisions.writerTips,
    history: decisions.history.slice(-12),
  };

  if (dryRun) {
    console.log(JSON.stringify({ totals: report.totals, channels: report.channels, experiments: report.experiments }, null, 2));
    return { report, decisions };
  }
  // Sin datos nuevos no se reescribe un informe vacío cada hora (evita commits y despliegues inútiles).
  const existing = raw ? null : await readReport();
  const keepOld = !raw && existing && existing.configured === report.configured;
  await saveAnalytics({ report: keepOld ? null : report, decisions: decideToday ? decisions : null });
  // Diario: cada cambio automático con su motivo, y un resumen del análisis del día.
  const changes = decideToday ? decisions.history.filter((h) => h.at === now.toISOString()) : [];
  const entries = changes.map((h) => ({ type: 'experimento', title: h.change, reason: h.reason, details: h.details }));
  if (decideToday) {
    const t = report.totals;
    const topChannel = (report.channels || [])[0];
    const topArticle = (report.articles || []).find((a) => a.views > 0);
    entries.push({
      type: 'analisis',
      title: `Ayer ${t.yesterday} visitas · ${t.views7} en 7 días`,
      reason: changes.length ? `Se han hecho ${changes.length} cambio(s) automático(s) según los datos.` : 'Sin cambios: los datos no justifican mover nada todavía.',
      details: [topChannel ? `Origen principal: ${topChannel.label} (${topChannel.share} %)` : '', topArticle ? `Lo más leído: «${topArticle.title}» (${topArticle.views} visitas)` : '', ...(report.notes || [])].filter(Boolean),
    });
  }
  await journal('estadisticas', entries, { now, timezone: site.timezone });
  await readJournal({ now, prune: true }); // borra entradas de más de 90 días
  log.info(`Informe guardado${raw ? ` (${report.totals.views} visitas en ${report.periodDays} días)` : ' (sin datos de visitas)'}.`);
  return { report, decisions };
}

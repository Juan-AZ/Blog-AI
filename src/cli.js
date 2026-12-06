#!/usr/bin/env node
// src/cli.js
// Punto de entrada de las tareas: build, collect, generate, briefs, import-article, covers, publish, indexnow, gsc, social, video-script.
// Ejemplos:
//   node src/cli.js collect --force
//   node src/cli.js generate --max=2 --dry-run
//   node src/cli.js generate --max=15 --ignore-limit   (tanda grande, sin límite diario)
//   node src/cli.js seo [--fix]                  (notas SEO; --fix añade enlaces internos)
//   node src/cli.js assign-authors [--all] [--dry-run]  (reparte los artículos entre las firmas de cada sección)
//   node src/cli.js adsense                      (qué falta para pedir AdSense; ver docs/adsense.md)
//   node src/cli.js briefs                       (lista los encargos pendientes)
//   node src/cli.js import-article --brief=data/briefs/x.json --article=/tmp/x.json [--update=<slug>]
//   node src/cli.js discard-brief --brief=data/briefs/x.json --reason="tema ya cubierto"
//   node src/cli.js video-script --slug=mi-articulo
//   node src/cli.js analytics [--dry-run]       (estadísticas y experimentos; ver docs/estadisticas.md)
//   node src/cli.js is-local-hour 8 12   (sale con código 0 si en Madrid es una de esas horas)

import { loadDotEnv, getSiteConfig } from './lib/config.js';
import { zonedParts } from './lib/time.js';
import { createLogger } from './lib/log.js';

loadDotEnv();
const log = createLogger('cli');

function parseArgs(argv) {
  const flags = {};
  const positional = [];
  for (const a of argv) {
    const m = /^--([a-z-]+)(?:=(.*))?$/.exec(a);
    if (m) flags[m[1]] = m[2] === undefined ? true : m[2];
    else positional.push(a);
  }
  return { flags, positional };
}

const COMMANDS = {
  async build() {
    const { build } = await import('./build/build.js');
    await build();
  },
  async collect(flags) {
    const { collect } = await import('./pipeline/collect.js');
    await collect({ force: Boolean(flags.force) });
  },
  async generate(flags) {
    const { generate } = await import('./pipeline/generate.js');
    const max = flags.max !== undefined ? Number(flags.max) : undefined;
    if (max !== undefined && (!Number.isInteger(max) || max < 0 || max > 20)) throw new Error('--max debe ser un entero entre 0 y 20');
    const minSources = flags['min-sources'] !== undefined ? Number(flags['min-sources']) : undefined;
    await generate({ max, dryRun: Boolean(flags['dry-run']), ignoreDailyLimit: Boolean(flags['ignore-limit']), minSources });
  },
  async briefs() {
    const { listBriefs } = await import('./pipeline/generate.js');
    const briefs = await listBriefs();
    if (!briefs.length) log.info('No hay encargos pendientes.');
    for (const { file, brief } of briefs) console.log(`${file}\t${brief.topic?.title || ''}`);
  },
  async 'import-article'(flags) {
    const { importArticle } = await import('./pipeline/generate.js');
    await importArticle({
      briefFile: typeof flags.brief === 'string' ? flags.brief : undefined,
      articleFile: typeof flags.article === 'string' ? flags.article : undefined,
      publishNow: Boolean(flags['publish-now']),
      updateSlug: typeof flags.update === 'string' ? flags.update : undefined,
      asNew: Boolean(flags['as-new']),
    });
  },
  async 'discard-brief'(flags) {
    const { discardBrief } = await import('./pipeline/generate.js');
    await discardBrief({
      briefFile: typeof flags.brief === 'string' ? flags.brief : undefined,
      reason: typeof flags.reason === 'string' ? flags.reason : '',
    });
  },
  async covers(flags) {
    const { regenerateCovers } = await import('./lib/cover.js');
    const { listPosts, savePost } = await import('./lib/posts.js');
    const { getSiteConfig } = await import('./lib/config.js');
    const site = await getSiteConfig();
    const updated = await regenerateCovers(await listPosts(), site, { onlySlug: typeof flags.slug === 'string' ? flags.slug : undefined });
    for (const post of updated) await savePost(post, site, { previousSlug: post.slug, keepUpdatedAt: true });
    log.info(`${updated.length} portadas regeneradas.`);
  },
  async adsense() {
    // Lista de comprobación para pedir AdSense sin riesgo de rechazo (ver docs/adsense.md).
    const { listPosts, listPages } = await import('./lib/posts.js');
    const { adsenseReadiness } = await import('./lib/monetization.js');
    const site = await getSiteConfig();
    const r = adsenseReadiness(site, await listPosts(), await listPages());
    for (const i of r.items) console.log(`${i.ok ? '[x]' : '[ ]'} ${i.label}  (${i.owner})\n      ${i.detail}`);
    console.log(`\n${r.done}/${r.total} listos${r.ready ? ': se puede solicitar AdSense.' : '.'}`);
  },
  async seo(flags) {
    // Informe de notas SEO. Con --fix añade enlaces internos a artículos relacionados.
    const { listPosts, savePost } = await import('./lib/posts.js');
    const { scoreArticle, withRelatedLinks } = await import('./lib/seo-score.js');
    const site = await getSiteConfig();
    const posts = await listPosts();
    let total = 0;
    for (const post of posts) {
      let current = post;
      if (flags.fix && post.status === 'published') {
        const body = withRelatedLinks(post, posts);
        if (body !== post.body) current = await savePost({ ...post, body }, site, { previousSlug: post.slug, keepUpdatedAt: true });
      }
      const { score, checks } = scoreArticle(current, { siteUrl: site.url });
      total += score;
      const pending = checks.filter((c) => !c.ok).map((c) => c.id).join(', ');
      console.log(`${String(score).padStart(3)}  ${current.slug}${pending ? `  (mejorable: ${pending})` : ''}`);
    }
    if (posts.length) console.log(`Media: ${Math.round(total / posts.length)}/100 en ${posts.length} artículos`);
  },
  async 'assign-authors'(flags) {
    // Reparte los artículos automáticos entre las firmas de su sección (config/site.json → authors).
    // Sin --all solo toca los que no tienen una firma de su sección; los manuales no se tocan nunca.
    const { listPosts, savePost } = await import('./lib/posts.js');
    const { planAuthorAssignments } = await import('./lib/authors.js');
    const site = await getSiteConfig();
    const posts = await listPosts();
    const changes = planAuthorAssignments(site, posts, { all: Boolean(flags.all) });
    let failed = 0;
    for (const c of changes) {
      console.log(`${c.slug}: ${site.authors[c.from]?.name || c.from} → ${site.authors[c.to]?.name || c.to}`);
      if (flags['dry-run']) continue;
      try {
        const post = posts.find((p) => p.slug === c.slug);
        // keepUpdatedAt: cambiar la firma no es una actualización del contenido.
        await savePost({ ...post, author: c.to }, site, { previousSlug: post.slug, keepUpdatedAt: true });
      } catch (err) {
        failed += 1;
        log.error(`No se pudo reasignar "${c.slug}": ${err.message}`);
      }
    }
    console.log(`${changes.length} artículos ${flags['dry-run'] ? 'por reasignar (simulación)' : 'reasignados'}${failed ? `, ${failed} con error` : ''}.`);
    if (failed) process.exitCode = 1;
  },
  async publish() {
    const { publishDue } = await import('./pipeline/publish.js');
    await publishDue();
  },
  async indexnow() {
    const { notifyIndexNow } = await import('./pipeline/indexnow.js');
    await notifyIndexNow();
  },
  async gsc() {
    // Consulta Google Search Console (indexación, sitemaps, clics) y guarda data/gsc/status.json.
    const { checkSearchConsole } = await import('./pipeline/search-console.js');
    const res = await checkSearchConsole();
    if (!res.ok && res.skipped !== 'sin clave') process.exitCode = 1;
  },
  async social(flags) {
    const { publishSocial } = await import('./social/index.js');
    await publishSocial({ dryRun: Boolean(flags['dry-run']), slug: typeof flags.slug === 'string' ? flags.slug : undefined });
  },
  async analytics(flags) {
    const { runAnalytics } = await import('./analytics/run.js');
    await runAnalytics({ dryRun: Boolean(flags['dry-run']), force: Boolean(flags.force) });
  },
  async 'video-script'(flags) {
    const { generateVideoScript } = await import('./video/script.js');
    await generateVideoScript({ slug: typeof flags.slug === 'string' ? flags.slug : undefined, weekly: Boolean(flags.weekly), force: Boolean(flags.force) });
  },
  async 'is-local-hour'(flags, positional) {
    const site = await getSiteConfig();
    const hours = positional.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 23);
    const now = zonedParts(new Date(), site.timezone);
    const match = hours.includes(now.hour);
    log.info(`Hora local (${site.timezone}): ${now.hour}:${String(now.minute).padStart(2, '0')}. ${match ? 'Coincide' : 'No coincide'} con ${hours.join(', ')}`);
    process.exitCode = match ? 0 : 3;
  },
};

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  const { flags, positional } = parseArgs(rest);
  const fn = COMMANDS[command];
  if (!fn) {
    console.error(`Uso: node src/cli.js <${Object.keys(COMMANDS).join('|')}> [opciones]`);
    process.exit(2);
  }
  await fn(flags, positional);
}

main().catch((err) => {
  log.error(err);
  process.exit(1);
});

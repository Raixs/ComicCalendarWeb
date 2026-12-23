#!/usr/bin/env node
// Genera la web completa en _site/: los ficheros estáticos actuales, una página HTML
// por evento (/eventos/<slug>-<id>/, con su imagen para compartir si aún no ha pasado),
// una por provincia (/provincias/<slug>/), por comunidad con varias provincias
// (/comunidades/<slug>/) y por tipo
// de evento (/tipos/<slug>/), con sus índices, un sitemap.xml con las indexables y un
// build-info.json con la versión del catálogo usada (la comprueba .github/workflows/deploy.yml
// para publicar solo cuando hay cambios).
//
// Uso:
//   node scripts/build-site.mjs
// Variables de entorno opcionales:
//   OUT_DIR      carpeta de salida (por defecto _site)
//   EVENTS_URL   catálogo de eventos (por defecto https://api.comicplan.com/v1/events/export)
//   EVENTS_FILE  JSON local con el catálogo, en lugar de descargarlo
//   LIMIT        generar solo los N eventos más recientes (para pruebas rápidas)

import { cp, mkdir, readFile, readdir, rm, writeFile, access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOMParser } from 'linkedom';

import { DateUtils } from '../js/modules/utils.js';
import { eventPath } from '../js/modules/slug.js';
import { eventCardHTML } from '../js/modules/components/event-card.js';
import { SITE_URL, renderEventPage, renderNotFoundPage, isIndexable, eventTiming } from './lib/event-page.mjs';
import { createAssetVersioner } from './lib/asset-version.mjs';
import { createEventImageRenderer, hasEventImage } from './lib/event-image.mjs';
import { buildEditionIndex, nextEdition } from './lib/editions.mjs';
import { applyHomeLayout } from './lib/home-layout.mjs';
import { prerenderAgenda } from './lib/home-agenda.mjs';
import {
    buildHubs, prerenderExplore, renderProvincePage, renderCommunityPage, renderTypePage, renderProvincesIndex, renderTypesIndex,
    hubLastModified
} from './lib/hub-pages.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.resolve(ROOT, process.env.OUT_DIR || '_site');
const EVENTS_URL = process.env.EVENTS_URL || 'https://api.comicplan.com/v1/events/export';
const EVENTS_FILE = process.env.EVENTS_FILE;
const LIMIT = Number(process.env.LIMIT) || 0;

// Lo que se publica tal cual de la web actual
const STATIC_ENTRIES = ['index.html', 'styles.css', 'robots.txt', 'CNAME', 'js', 'templates', 'images'];
// Tarjetas que se pintan en el HTML de la portada (las mismas que pide al cargar: las 21 más recientes)
const PRERENDERED_CARDS = 21;
const RELATED_COUNT = 6;
const WRITE_BATCH = 200;

async function exists(file) {
    try {
        await access(file);
        return true;
    } catch {
        return false;
    }
}

/**
 * Catálogo completo y su versión (el ETag de la exportación, o null si se lee de un fichero).
 * @returns {Promise<{ events: object[], etag: string|null }>}
 */
async function loadEvents() {
    if (EVENTS_FILE) {
        console.log(`📄 Leyendo eventos de ${EVENTS_FILE}`);
        return { events: JSON.parse(await readFile(path.resolve(ROOT, EVENTS_FILE), 'utf8')), etag: null };
    }
    console.log(`🌐 Descargando eventos de ${EVENTS_URL}`);
    const response = await fetch(EVENTS_URL, { headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error(`La API respondió ${response.status} ${response.statusText}`);
    const data = await response.json();
    return { events: Array.isArray(data) ? data : data.events, etag: response.headers.get('etag') };
}

function isValidEvent(event) {
    return Number.isInteger(event?.id) && typeof event.summary === 'string' && event.summary.trim()
        && DateUtils.parseDateTime(event.start_date);
}

const byStart = (a, b) => a.start_date.localeCompare(b.start_date) || a.id - b.id;

/** Próximos eventos de la misma provincia; si faltan, se completa con los próximos de toda España. */
function buildRelatedFinder(events, today) {
    const upcoming = events
        .filter((event) => eventTiming(event).endDay >= today)
        .sort(byStart);
    const byProvince = new Map();
    for (const event of upcoming) {
        const key = event.province || '';
        if (!byProvince.has(key)) byProvince.set(key, []);
        byProvince.get(key).push(event);
    }

    return (event) => {
        const sameProvince = (byProvince.get(event.province || '') || []).filter((other) => other.id !== event.id);
        const related = sameProvince.slice(0, RELATED_COUNT);
        const local = related.length > 0 && Boolean(event.province);
        if (related.length < RELATED_COUNT) {
            for (const other of upcoming) {
                if (related.length >= RELATED_COUNT) break;
                if (other.id !== event.id && !related.includes(other)) related.push(other);
            }
        }
        const title = local && related.every((other) => other.province === event.province)
            ? `Próximos eventos en ${event.province}`
            : 'Próximos eventos de cómic en España';
        return { related, title };
    };
}

function lastModified(event) {
    for (const value of [event.update_date, event.create_date]) {
        const p = DateUtils.parseDateTime(value);
        if (p && p.year > 1970) return `${p.year}-${String(p.month + 1).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
    }
    return null;
}

function buildSitemap(entries) {
    const urls = entries.map(({ loc, lastmod }) => [
        '    <url>',
        `        <loc>${loc}</loc>`,
        lastmod ? `        <lastmod>${lastmod}</lastmod>` : null,
        '    </url>'
    ].filter(Boolean).join('\n')).join('\n');
    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

async function main() {
    const started = Date.now();
    const today = DateUtils.todayInMadrid();

    const { events: raw, etag } = await loadEvents();
    let events = raw.filter(isValidEvent).map((event) => DateUtils.normalizeEventDates(event));
    const skipped = raw.length - events.length;
    // Con LIMIT se generan los eventos más recientes (los de id más alto)
    if (LIMIT) events = [...events].sort((a, b) => b.id - a.id).slice(0, LIMIT);
    console.log(`📅 ${events.length} eventos (${skipped} descartados por datos incompletos). Hoy: ${today}`);

    // Copia limpia de la web estática. Se vacía el contenido en lugar de borrar la
    // carpeta porque en Docker es un volumen montado y no se puede eliminar.
    await mkdir(OUT_DIR, { recursive: true });
    for (const entry of await readdir(OUT_DIR)) {
        await rm(path.join(OUT_DIR, entry), { recursive: true, force: true });
    }
    for (const entry of STATIC_ENTRIES) {
        const source = path.join(ROOT, entry);
        if (await exists(source)) await cp(source, path.join(OUT_DIR, entry), { recursive: true });
    }

    // Versión de los ficheros estáticos (evita mezclar versiones en caché tras publicar)
    const { version, versionHTML } = await createAssetVersioner(OUT_DIR);
    console.log(`🏷️  Versión de los ficheros: ${version}`);

    // Portada: se marca como "web con páginas de evento" (app.js usa entonces las URLs
    // /eventos/... y redirige los enlaces antiguos ?id=N) y se pintan las primeras tarjetas
    // en el HTML, para que se vean antes del JavaScript y Google siga sus enlaces.
    const indexFile = path.join(OUT_DIR, 'index.html');
    const latest = [...events].sort((a, b) => b.id - a.id).slice(0, PRERENDERED_CARDS);
    const cards = latest
        .map((event) => `<div class="col">${eventCardHTML(event, { DOMParserImpl: DOMParser })}</div>`)
        .join('\n');
    const eventsContainer = '<div id="events" class="row row-cols-1 row-cols-md-3 g-4"></div>';
    // Los huecos de las piezas comunes (cabecera, pie…) se rellenan lo primero.
    let indexHTML = applyHomeLayout(await readFile(indexFile, 'utf8'));
    if (!indexHTML.includes(eventsContainer)) throw new Error('index.html: no se encuentra el contenedor #events');
    indexHTML = indexHTML
        .replace('</head>', '    <meta name="comicplan:event-pages" content="1">\n</head>')
        .replace(eventsContainer, eventsContainer.replace('></div>', `>\n${cards}\n</div>`));

    // Agenda de la semana escrita en el HTML (el navegador la actualiza al cargar)
    const agenda = prerenderAgenda(indexHTML, events);
    indexHTML = agenda.html;
    console.log(`🗓️  Agenda de la portada: ${agenda.count} eventos`);

    // Páginas por provincia y por tipo: se enlazan desde la portada y desde cada evento
    const hubs = buildHubs(events, today);
    indexHTML = prerenderExplore(indexHTML, hubs);

    await writeFile(indexFile, versionHTML(indexHTML));

    await writeFile(path.join(OUT_DIR, '404.html'), versionHTML(renderNotFoundPage()));

    // Páginas de evento. Los que aún no han pasado llevan su propia imagen para compartir;
    // los pasados, la genérica (así cada publicación solo genera unas decenas de imágenes).
    const findRelated = buildRelatedFinder(events, today);
    const renderEventImage = await createEventImageRenderer();
    // Otras fechas del mismo evento (ediciones de otros años), con todo el catálogo
    const editionIndex = buildEditionIndex(events);
    let images = 0;
    let imageBytes = 0;
    const imagesStarted = Date.now();
    const sitemapEntries = [{ loc: `${SITE_URL}/`, lastmod: today }];
    let indexed = 0;

    for (let i = 0; i < events.length; i += WRITE_BATCH) {
        const batch = events.slice(i, i + WRITE_BATCH);
        await Promise.all(batch.map(async (event) => {
            const { related, title } = findRelated(event);
            const dir = path.join(OUT_DIR, eventPath(event));
            await mkdir(dir, { recursive: true });

            let image = null;
            if (hasEventImage(event, today)) {
                const { png, path: imagePath, alt } = await renderEventImage(event);
                await writeFile(path.join(OUT_DIR, imagePath), png);
                image = { path: imagePath, alt };
                images += 1;
                imageBytes += png.length;
            }

            const others = editionIndex.othersOf(event);
            const editions = others.length ? { others, next: nextEdition(others, today) } : null;
            const html = versionHTML(renderEventPage(event, {
                today, related, relatedTitle: title, DOMParserImpl: DOMParser, hubs: hubs.hubsOf(event), image, editions
            }));
            await writeFile(path.join(dir, 'index.html'), html);

            if (isIndexable(event, today)) {
                indexed += 1;
                sitemapEntries.push({ loc: `${SITE_URL}${eventPath(event)}`, lastmod: lastModified(event) });
            }
        }));
    }

    // Páginas por provincia y por tipo, y sus índices
    const hubPages = [
        { path: '/provincias/', html: renderProvincesIndex(hubs), indexable: true, lastmod: today },
        { path: '/tipos/', html: renderTypesIndex(hubs), indexable: true, lastmod: today },
        ...hubs.provinces.map((hub) => ({ path: hub.path, html: renderProvincePage(hub, { today, ...hubs }), indexable: hub.indexable, lastmod: hubLastModified(hub, lastModified) })),
        ...hubs.communities.map((hub) => ({ path: hub.path, html: renderCommunityPage(hub, { today, ...hubs }), indexable: hub.indexable, lastmod: hubLastModified(hub, lastModified) })),
        ...hubs.types.map((hub) => ({ path: hub.path, html: renderTypePage(hub, { today, ...hubs }), indexable: hub.indexable, lastmod: hubLastModified(hub, lastModified) }))
    ];
    for (const page of hubPages) {
        const dir = path.join(OUT_DIR, page.path);
        await mkdir(dir, { recursive: true });
        await writeFile(path.join(dir, 'index.html'), versionHTML(page.html));
    }
    const indexedHubs = hubPages.filter((page) => page.indexable);
    // Tras la portada, para que el sitemap las liste antes que los eventos
    sitemapEntries.splice(1, 0, ...indexedHubs.map((page) => ({ loc: `${SITE_URL}${page.path}`, lastmod: page.lastmod })));

    console.log(`🖼️  ${images} imágenes de evento (${(imageBytes / 1024 / 1024).toFixed(1)} MB; ~${((Date.now() - imagesStarted) / 1000).toFixed(1)} s con las páginas)`);

    await writeFile(path.join(OUT_DIR, 'sitemap.xml'), buildSitemap(sitemapEntries));

    // Qué catálogo y qué día se usaron. Con LIMIT o EVENTS_FILE no se guarda el ETag, para que
    // la próxima comprobación programada no tome esta web parcial o local por la publicada.
    await writeFile(path.join(OUT_DIR, 'build-info.json'), `${JSON.stringify({
        built_at: new Date().toISOString(),
        day: today,
        catalog_etag: LIMIT ? null : etag,
        events: events.length,
        version
    }, null, 2)}\n`);

    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    console.log(`🧭 ${hubs.provinces.length} provincias, ${hubs.communities.length} comunidades y ${hubs.types.length} tipos (${indexedHubs.length} páginas indexables con los índices)`);
    console.log(`✅ ${events.length} páginas de evento (${indexed} indexables en el sitemap) en ${OUT_DIR.startsWith(ROOT) ? path.relative(ROOT, OUT_DIR) : OUT_DIR}/ · ${seconds} s`);
}

main().catch((error) => {
    console.error('❌ Error generando la web:', error);
    process.exit(1);
});

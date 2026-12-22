// Plantilla de la página estática de un evento (/eventos/<slug>-<id>/).
// Todo texto que viene de la API pasa por escapeHTML() o sanitizeHTML().
import { DateUtils } from '../../js/modules/utils.js';
import { escapeHTML, sanitizeHTML, htmlToText } from '../../js/modules/sanitize.js';
import { eventPath } from '../../js/modules/slug.js';
import { cleanTitle } from './editions.mjs';
import {
    eventTiming, googleCalendarUrl, icsContent, mapsUrl, isoDate, truncate
} from '../../js/modules/calendar-links.js';

export { eventTiming, googleCalendarUrl, icsContent, mapsUrl };

export const SITE_URL = 'https://comicplan.com';
export const OG_IMAGE = `${SITE_URL}/images/og-image.png`;
export const OG_IMAGE_ALT = 'ComicPlan: calendario de eventos de cómic en España';

// Meses de margen para seguir indexando un evento ya pasado
const INDEX_PAST_DAYS = 365;

/* ------------------------------------------------------------------ */
/* Reglas de contenido                                                 */
/* ------------------------------------------------------------------ */

/** Estado del evento según su título ("[CANCELADO]", "Aplazado"...). */
export function eventStatus(summary) {
    const text = String(summary ?? '').toUpperCase();
    if (/CANCELAD|SUSPENDID/.test(text)) return { schema: 'https://schema.org/EventCancelled', label: 'Cancelado' };
    if (/APLAZAD|POSPUEST/.test(text)) return { schema: 'https://schema.org/EventPostponed', label: 'Aplazado' };
    return { schema: 'https://schema.org/EventScheduled', label: null };
}

/**
 * Se indexan los eventos futuros y los que terminaron hace menos de un año.
 * Los más antiguos se generan (por los enlaces externos) pero con noindex.
 */
export function isIndexable(event, today) {
    const end = DateUtils.parseDateTime(event.end_date) || DateUtils.parseDateTime(event.start_date);
    if (!end) return false;
    const t = DateUtils.parseDateTime(today);
    const ageDays = (Date.UTC(t.year, t.month, t.day) - Date.UTC(end.year, end.month, end.day)) / 86400000;
    return ageDays <= INDEX_PAST_DAYS;
}

export function isPast(event, today) {
    const end = DateUtils.parseDateTime(event.end_date) || DateUtils.parseDateTime(event.start_date);
    return Boolean(end) && isoDate(end) < today;
}

const STREET_PREFIX = /^(?:c\/|(?:c|calle|carrer|carrera|av|avda|avinguda|avenida|plaza|pza|plaça|paseo|passeig|pg|rúa|rua|camino|cami|ctra|carretera|ronda|travesía|travessera|glorieta|polígono|kalea|kale)(?=[\s.,]|$))/i;

/** Nombre del lugar: el primer tramo de la dirección si no parece una calle. */
export function placeName(address, city) {
    const first = String(address ?? '').split(',')[0].trim();
    if (!first || STREET_PREFIX.test(first) || /\d/.test(first) || first.length > 80) {
        return city || first || 'Lugar del evento';
    }
    return first;
}

/* ------------------------------------------------------------------ */
/* Datos estructurados                                                 */
/* ------------------------------------------------------------------ */

export function eventStructuredData(event, { timing, pageUrl, plainDescription, provinceHub = null, imageUrl = OG_IMAGE }) {
    const status = eventStatus(event.summary);
    const event_ = {
        '@type': 'Event',
        name: event.summary,
        startDate: timing.schemaStart,
        endDate: timing.schemaEnd,
        eventStatus: status.schema,
        eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
        location: {
            '@type': 'Place',
            name: placeName(event.address, event.city),
            address: {
                '@type': 'PostalAddress',
                streetAddress: event.address || undefined,
                addressLocality: event.city || undefined,
                addressRegion: event.province || undefined,
                addressCountry: 'ES'
            }
        },
        image: [imageUrl],
        url: pageUrl
    };
    if (plainDescription) event_.description = truncate(plainDescription, 500);

    const breadcrumb = {
        '@type': 'BreadcrumbList',
        itemListElement: [
            { name: 'Inicio', item: `${SITE_URL}/` },
            provinceHub ? { name: provinceHub.name, item: `${SITE_URL}${provinceHub.path}` } : null,
            { name: event.summary, item: pageUrl }
        ].filter(Boolean).map((item, i) => ({ '@type': 'ListItem', position: i + 1, ...item }))
    };

    // "<" escapado para que el JSON no pueda cerrar la etiqueta <script>
    return JSON.stringify({ '@context': 'https://schema.org', '@graph': [event_, breadcrumb] }, null, 2)
        .replace(/</g, '\\u003c');
}

/* ------------------------------------------------------------------ */
/* Cabecera, pie y cookies (comunes a las páginas generadas)           */
/* ------------------------------------------------------------------ */

/**
 * Hojas de estilo, iconos y manifest de las páginas generadas.
 * @param {{ display?: boolean }} [options] display: carga también Archivo (números y titulares de la agenda)
 */
export function headAssets({ display = false } = {}) {
    const fonts = display
        ? 'https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..100,600..800&family=Roboto:wght@400;700&display=swap'
        : 'https://fonts.googleapis.com/css2?family=Roboto:wght@400;700&display=swap';
    return `    <link rel="preconnect" href="https://cdn.jsdelivr.net">
    <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/css/bootstrap.min.css" rel="stylesheet">
    <link href="${fonts}" rel="stylesheet">
    <link rel="stylesheet" href="/styles.css">
    <meta name="theme-color" content="#111d33">
    <link rel="icon" href="/images/icons/favicon.ico" sizes="any">
    <link rel="icon" href="/images/icons/favicon.svg" type="image/svg+xml">
    <link rel="apple-touch-icon" href="/images/icons/apple-touch-icon.png">
    <link rel="manifest" href="/images/icons/site.webmanifest">`;
}

/** Cabecera con el mismo menú que la portada (los modales se abren en la portada con #...). */
export function siteHeader() {
    return `    <header class="site-header bg-primary shadow">
        <div class="container d-flex flex-wrap align-items-center justify-content-between gap-2 py-2">
            <a class="navbar-brand" href="/">
                <img src="/images/icons/logo1.png" alt="ComicPlan" width="180" height="40" style="height: 40px; width: auto;">
            </a>
            <nav class="site-nav" aria-label="Principal">
                <a href="/">Eventos</a>
                <a href="/provincias/">Provincias</a>
                <a href="/tipos/">Tipos</a>
                <a href="https://blog.comicplan.com/" target="_blank" rel="noopener">Blog</a>
                <a href="/#bot-telegram">Bot Telegram</a>
                <a href="/#graficas">Gráficas</a>
                <a href="/#contacto">Contacto</a>
            </nav>
        </div>
    </header>`;
}

/** Pie, banner de cookies y script común (cookies, Analytics con consentimiento y compartir). Mismo pie que index.html. */
export function siteFooter() {
    return `    <footer class="site-footer bg-primary text-white mt-5">
        <div class="container py-4">
            <div class="site-footer-cols">
                <div class="site-footer-about">
                    <p class="site-footer-brand">ComicPlan</p>
                    <p>Calendario de eventos de cómic en España: convenciones, ferias, presentaciones, firmas y exposiciones.</p>
                </div>
                <nav aria-labelledby="footer-agenda">
                    <h2 class="site-footer-title" id="footer-agenda">Agenda</h2>
                    <ul>
                        <li><a href="/provincias/">Por provincia y comunidad</a></li>
                        <li><a href="/tipos/">Por tipo de evento</a></li>
                        <li><a href="/#graficas">Gráficas</a></li>
                        <li><a href="https://blog.comicplan.com/" target="_blank" rel="noopener">Blog</a></li>
                    </ul>
                </nav>
                <nav aria-labelledby="footer-follow">
                    <h2 class="site-footer-title" id="footer-follow">Síguenos</h2>
                    <ul>
                        <li><a href="/#bot-telegram">Bot de Telegram</a></li>
                        <li><a href="https://x.com/ComicPlan" target="_blank" rel="noopener">X</a></li>
                        <li><a href="https://www.instagram.com/comicplan" target="_blank" rel="noopener">Instagram</a></li>
                    </ul>
                </nav>
                <nav aria-labelledby="footer-comicplan">
                    <h2 class="site-footer-title" id="footer-comicplan">ComicPlan</h2>
                    <ul>
                        <li><a href="/#contacto">Contacto</a></li>
                        <li><a href="https://github.com/Raixs/ComicCalendarWeb" target="_blank" rel="noopener">Colabora en GitHub</a></li>
                        <li><a href="/#politica-cookies">Política de cookies</a></li>
                        <li><button type="button" class="site-footer-button" data-cookie-settings>Configurar cookies</button></li>
                    </ul>
                </nav>
            </div>
        </div>
    </footer>

    <div class="cookie-banner shadow-lg" id="cookie-banner" role="region" aria-label="Aviso de cookies" hidden>
        <div class="container d-flex flex-column flex-md-row align-items-md-center gap-3 py-3">
            <p class="mb-0 flex-grow-1">Usamos cookies analíticas (Google Analytics) para saber cómo se usa la web, solo si las aceptas. <a href="/#politica-cookies">Política de cookies</a></p>
            <div class="d-flex gap-2 flex-shrink-0">
                <button type="button" class="btn btn-outline-light btn-sm" data-cookie-consent="necessary">Aceptar solo necesarias</button>
                <button type="button" class="btn btn-light btn-sm" data-cookie-consent="all">Aceptar todas</button>
            </div>
        </div>
    </div>

    <script type="module" src="/js/event-page.js"></script>`;
}

/**
 * Página 404 (la publica el generador; GitHub Pages la sirve en cualquier ruta que no exista).
 * js/not-found.js resuelve las URLs de evento sin página.
 */
export function renderNotFoundPage() {
    return `<!DOCTYPE html>
<html lang="es">

<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Página no encontrada | ComicPlan</title>
    <meta name="robots" content="noindex">
    <link rel="preconnect" href="https://api.comicplan.com" crossorigin>
    <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/css/bootstrap.min.css" rel="stylesheet">
    <link href="https://fonts.googleapis.com/css2?family=Roboto:wght@400;700&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="/styles.css">
    <meta name="theme-color" content="#111d33">
    <link rel="icon" href="/images/icons/favicon.ico" sizes="any">
    <link rel="icon" href="/images/icons/favicon.svg" type="image/svg+xml">
</head>

<body class="event-page">
${siteHeader()}

    <main class="container py-5" id="not-found">
        <h1 class="h2 fw-bold">Página no encontrada</h1>
        <p class="lead">La página que buscas no existe o ha cambiado de dirección.</p>
        <p><a class="btn btn-primary" href="/">Ver los próximos eventos de cómic</a></p>
    </main>

${siteFooter()}
    <!-- Si la URL es de un evento, lo busca en la API (título cambiado o evento aún sin página) -->
    <script type="module" src="/js/not-found.js"></script>
</body>

</html>
`;
}

/* ------------------------------------------------------------------ */
/* Página                                                              */
/* ------------------------------------------------------------------ */

function relatedList(related, title, moreLink = null) {
    if (!related.length) return '';
    const items = related.map((other) => {
        const timing = eventTiming(other);
        return `
                <li class="list-group-item">
                    <a href="${eventPath(other)}" class="fw-bold">${escapeHTML(other.summary)}</a>
                    <div class="small text-muted">${escapeHTML(timing.dateText)} · ${escapeHTML(other.city || other.province || '')}</div>
                </li>`;
    }).join('');
    return `
        <section class="mt-5" aria-labelledby="related-title">
            <h2 id="related-title" class="h4">${escapeHTML(title)}</h2>
            <ul class="list-group list-group-flush related-events">${items}
            </ul>${moreLink ? `
            <p class="mt-3 mb-0"><a href="${moreLink.path}" class="fw-bold">${escapeHTML(moreLink.text)}</a></p>` : ''}
        </section>`;
}

const MAX_OTHER_DATES = 8;

/** «Otras fechas de este evento» (ediciones de otros años), de la más reciente a la más antigua. */
function otherDatesList(others, today) {
    if (!others.length) return '';
    const shown = [...others].reverse().slice(0, MAX_OTHER_DATES);
    const items = shown.map((other) => {
        const timing = eventTiming(other);
        const upcoming = timing.endDay >= today;
        const status = eventStatus(other.summary).label;
        return `
                <li class="list-group-item">
                    <a href="${eventPath(other)}" class="fw-bold">${escapeHTML(timing.dateText)}</a>
                    <div class="small text-muted">${escapeHTML([cleanTitle(other.summary), other.city, upcoming ? 'Próximamente' : '', status || ''].filter(Boolean).join(' · '))}</div>
                </li>`;
    }).join('');
    const rest = others.length - shown.length;
    return `
        <section class="mt-5" aria-labelledby="other-dates-title">
            <h2 id="other-dates-title" class="h4">Otras fechas de este evento</h2>
            <ul class="list-group list-group-flush related-events">${items}
            </ul>${rest > 0 ? `
            <p class="small text-muted mt-2 mb-0">Y ${rest === 1 ? 'una fecha anterior más' : `${rest} fechas anteriores más`}.</p>` : ''}
        </section>`;
}

/** Aviso de evento pasado; si ya hay otra fecha del mismo evento, enlaza a ella. */
function pastNotice(next) {
    if (!next) return '<p class="past-notice">Este evento ya se ha celebrado. <a href="/">Mira los próximos eventos</a>.</p>';
    return `<p class="past-notice">Este evento ya se ha celebrado. <strong>Ya hay nueva fecha:</strong> <a href="${eventPath(next)}">${escapeHTML(cleanTitle(next.summary))}, ${escapeHTML(eventTiming(next).dateText)}</a>.</p>`;
}

/**
 * @param {object} event Evento de la API (fechas ya normalizadas)
 * @param {{ today: string, related?: object[], relatedTitle?: string, DOMParserImpl?: typeof DOMParser,
 *   hubs?: { province: {name: string, path: string}|null, type: {name: string, heading: string, path: string}|null } }} options
 *   hubs: páginas de su provincia y de su tipo (scripts/lib/hub-pages.mjs), para enlazarlas
 *   image: imagen propia para compartir ({ path, alt }, de scripts/lib/event-image.mjs); sin ella, la genérica
 *   editions: otras fechas del mismo evento ({ others, next }, de scripts/lib/editions.mjs)
 */
export function renderEventPage(event, { today, related = [], relatedTitle = '', DOMParserImpl, hubs = {}, image = null, editions = null } = {}) {
    const provinceHub = hubs.province || null;
    const typeHub = hubs.type || null;
    const imageUrl = image ? `${SITE_URL}${image.path}` : OG_IMAGE;
    const imageAlt = image ? image.alt : OG_IMAGE_ALT;
    const path = eventPath(event);
    const pageUrl = `${SITE_URL}${path}`;
    const timing = eventTiming(event);
    const status = eventStatus(event.summary);
    const past = isPast(event, today);
    const indexable = isIndexable(event, today);

    const descriptionHTML = sanitizeHTML(event.description, { DOMParserImpl });
    const plainDescription = htmlToText(event.description, { DOMParserImpl });
    const year = timing.start ? timing.start.year : '';

    const title = `${event.summary}${year ? ` (${year})` : ''} | ComicPlan`;
    const where = [event.city, event.province].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(', ');
    const metaDescription = truncate(
        `${event.type ? `${event.type}: ` : ''}${event.summary}, ${timing.dateText}${where ? ` en ${where}` : ''}.${plainDescription ? ` ${plainDescription}` : ''}`,
        160
    );

    const icsHref = `data:text/calendar;charset=utf-8,${encodeURIComponent(icsContent(event, timing, pageUrl, plainDescription))}`;
    const updated = event.update_date && !event.update_date.startsWith('1970')
        ? DateUtils.formatEventDate(event.update_date, event.update_date) : '';

    return `<!DOCTYPE html>
<html lang="es">

<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${escapeHTML(title)}</title>
    <meta name="description" content="${escapeHTML(metaDescription)}">
    <link rel="canonical" href="${pageUrl}">
    ${indexable ? '' : '<meta name="robots" content="noindex, follow">'}

    <meta property="og:type" content="website">
    <meta property="og:site_name" content="ComicPlan">
    <meta property="og:locale" content="es_ES">
    <meta property="og:url" content="${pageUrl}">
    <meta property="og:title" content="${escapeHTML(title)}">
    <meta property="og:description" content="${escapeHTML(metaDescription)}">
    <meta property="og:image" content="${escapeHTML(imageUrl)}">
    <meta property="og:image:type" content="image/png">
    <meta property="og:image:width" content="1200">
    <meta property="og:image:height" content="630">
    <meta property="og:image:alt" content="${escapeHTML(imageAlt)}">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${escapeHTML(title)}">
    <meta name="twitter:description" content="${escapeHTML(metaDescription)}">
    <meta name="twitter:image" content="${escapeHTML(imageUrl)}">
    <meta name="twitter:image:alt" content="${escapeHTML(imageAlt)}">

    <script type="application/ld+json">
${eventStructuredData(event, { timing, pageUrl, plainDescription, provinceHub, imageUrl })}
    </script>

${headAssets()}
</head>

<body class="event-page">
${siteHeader()}

    <main class="container py-4">
        <nav aria-label="Ruta de navegación">
            <ol class="breadcrumb">
                <li class="breadcrumb-item"><a href="/">Inicio</a></li>
                <li class="breadcrumb-item">${provinceHub
        ? `<a href="${provinceHub.path}">${escapeHTML(provinceHub.name)}</a>`
        : escapeHTML(event.province || 'España')}</li>
                <li class="breadcrumb-item active" aria-current="page">${escapeHTML(event.summary)}</li>
            </ol>
        </nav>

        <article class="card event-detail shadow-sm">
            <div class="card-body p-4">
                <div class="d-flex flex-wrap gap-2 mb-2">
                    ${typeHub
        ? `<a class="badge text-bg-secondary text-decoration-none" href="${typeHub.path}" title="${escapeHTML(typeHub.heading)}">${escapeHTML(event.type)}</a>`
        : event.type ? `<span class="badge text-bg-secondary">${escapeHTML(event.type)}</span>` : ''}
                    ${status.label ? `<span class="badge text-bg-danger">${status.label}</span>` : ''}
                    ${past ? '<span class="badge text-bg-light border">Evento pasado</span>' : ''}
                </div>
                <h1 class="h2 fw-bold">${escapeHTML(event.summary)}</h1>
                ${past ? pastNotice(editions?.next) : ''}

                <dl class="row event-facts mt-3 mb-0">
                    <dt class="col-sm-3">Fecha</dt>
                    <dd class="col-sm-9"><time datetime="${timing.schemaStart}">${escapeHTML(timing.dateText)}</time></dd>
                    <dt class="col-sm-3">Hora</dt>
                    <dd class="col-sm-9">${escapeHTML(timing.timeText)}</dd>
                    ${event.address ? `<dt class="col-sm-3">Dirección</dt>
                    <dd class="col-sm-9">${escapeHTML(event.address)}</dd>` : ''}
                    <dt class="col-sm-3">Ciudad</dt>
                    <dd class="col-sm-9">${escapeHTML([event.city, event.community].filter(Boolean).join(', '))}</dd>
                    <dt class="col-sm-3">Provincia</dt>
                    <dd class="col-sm-9">${provinceHub
        ? `<a href="${provinceHub.path}">${escapeHTML(event.province)}</a>`
        : escapeHTML(event.province || '')}</dd>
                </dl>

                ${descriptionHTML ? `<section class="mt-4">
                    <h2 class="h5">Información</h2>
                    <div class="event-description">${descriptionHTML}</div>
                </section>` : ''}

                <div class="d-flex flex-wrap gap-2 mt-4">
                    ${past ? '' : `<a class="btn btn-primary" href="${escapeHTML(googleCalendarUrl(event, timing, pageUrl, plainDescription))}" target="_blank" rel="noopener noreferrer">Añadir a Google Calendar</a>
                    <a class="btn btn-outline-primary" href="${escapeHTML(icsHref)}" download="comicplan-evento-${event.id}.ics">Descargar .ics (Apple, Outlook)</a>`}
                    <a class="btn btn-outline-secondary" href="${escapeHTML(mapsUrl(event))}" target="_blank" rel="noopener noreferrer">Cómo llegar</a>
                    <button type="button" class="btn btn-outline-secondary" id="share-button" data-url="${pageUrl}" data-title="${escapeHTML(event.summary)}">Compartir</button>
                </div>
                ${updated ? `<p class="small text-muted mt-4 mb-0">Última actualización: ${escapeHTML(updated)}</p>` : ''}
            </div>
        </article>
        ${otherDatesList(editions?.others || [], today)}
        ${relatedList(related, relatedTitle, provinceHub
        ? { path: provinceHub.path, text: `Todos los eventos de cómic en ${provinceHub.name}` }
        : null)}

        <p class="mt-5"><a href="/" class="btn btn-primary">Ver todos los eventos de cómic</a></p>
    </main>

${siteFooter()}
</body>

</html>
`;
}

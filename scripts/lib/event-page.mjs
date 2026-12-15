// Plantilla de la página estática de un evento (/eventos/<slug>-<id>/).
// Todo texto que viene de la API pasa por escapeHTML() o sanitizeHTML().
import { DateUtils } from '../../js/modules/utils.js';
import { escapeHTML, sanitizeHTML, htmlToText } from '../../js/modules/sanitize.js';
import { eventPath } from '../../js/modules/slug.js';
import {
    eventTiming, googleCalendarUrl, icsContent, mapsUrl, isoDate, truncate
} from '../../js/modules/calendar-links.js';

export { eventTiming, googleCalendarUrl, icsContent, mapsUrl };

export const SITE_URL = 'https://comicplan.com';
const OG_IMAGE = `${SITE_URL}/images/og-image.png`;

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

/** Nombre del local (librería, biblioteca...): el primer tramo de la dirección si no parece una calle. */
export function venueName(address) {
    const first = String(address ?? '').split(',')[0].trim();
    if (!first || STREET_PREFIX.test(first) || /\d/.test(first) || first.length > 80) return null;
    return first;
}

/** Nombre del lugar para schema.org: el local, o la ciudad si no se conoce. */
export function placeName(address, city) {
    return venueName(address) || city || String(address ?? '').split(',')[0].trim() || 'Lugar del evento';
}

// Títulos de presentaciones y firmas que no empiezan por un nombre de autor
const NOT_A_PERSON = /^(presentaci[oó]n|firma|sesi[oó]n|club|charla|taller|exposici[oó]n|jornadas?|sal[oó]n|feria|encuentro|mesa|concurso|festival|semana|d[ií]a|muestra|libro|c[oó]mic|el|la|los|las)\b/i;
// Palabras que delatan una obra, una tienda o un evento en lugar de una persona
const NOT_A_PERSON_ANYWHERE = /c[oó]mic|editorial|librer[ií]a|llibreria/i;

/**
 * Autores de una presentación o firma, sacados del título ("Paco Roca en Madrid",
 * "Pepe Serrano y David Guirao en Zaragoza"). Vacío si no hay un autor claro.
 */
export function eventPerformers(event) {
    if (event.type !== 'Presentación' && event.type !== 'Firma') return [];
    const match = /^(.+?)\s+en\s+\S.*$/.exec(String(event.summary ?? '').trim());
    if (!match || NOT_A_PERSON.test(match[1]) || NOT_A_PERSON_ANYWHERE.test(match[1])) return [];
    return match[1]
        .split(/\s*(?:,|\s+y\s+|\s+e\s+|&)\s*/)
        .map((name) => name.trim())
        .filter((name) => name.length > 1 && name.length <= 60);
}

// Tipos en los que organiza el propio local (librería, biblioteca, tienda)
const HOSTED_BY_VENUE = new Set(['Presentación', 'Firma', 'Club de lectura', 'Taller']);

/** Organizador: el local en presentaciones, firmas, clubs de lectura y talleres; si no, desconocido. */
export function eventOrganizer(event) {
    if (!HOSTED_BY_VENUE.has(event.type)) return null;
    const name = venueName(event.address);
    return name ? { '@type': 'Organization', name } : null;
}

/* ------------------------------------------------------------------ */
/* Datos estructurados                                                 */
/* ------------------------------------------------------------------ */

export function eventStructuredData(event, { timing, pageUrl, plainDescription }) {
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
        image: [OG_IMAGE],
        url: pageUrl
    };
    if (plainDescription) event_.description = truncate(plainDescription, 500);

    // Solo datos que se conocen: los autores del título y el local que organiza.
    // No se añade "offers": la API no tiene precios y Google no permite inventarlos.
    const performers = eventPerformers(event);
    if (performers.length) {
        event_.performer = performers.map((name) => ({ '@type': 'Person', name }));
    }
    const organizer = eventOrganizer(event);
    if (organizer) event_.organizer = organizer;

    const breadcrumb = {
        '@type': 'BreadcrumbList',
        itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Inicio', item: `${SITE_URL}/` },
            { '@type': 'ListItem', position: 2, name: event.summary, item: pageUrl }
        ]
    };

    // "<" escapado para que el JSON no pueda cerrar la etiqueta <script>
    return JSON.stringify({ '@context': 'https://schema.org', '@graph': [event_, breadcrumb] }, null, 2)
        .replace(/</g, '\\u003c');
}

/* ------------------------------------------------------------------ */
/* Cabecera, pie y cookies (comunes a las páginas generadas)           */
/* ------------------------------------------------------------------ */

/** Cabecera con el mismo menú que la portada (los modales se abren en la portada con #...). */
export function siteHeader() {
    return `    <header class="site-header bg-primary shadow">
        <div class="container d-flex flex-wrap align-items-center justify-content-between gap-2 py-2">
            <a class="navbar-brand" href="/">
                <img src="/images/icons/logo1.png" alt="ComicPlan" width="180" height="40" style="height: 40px; width: auto;">
            </a>
            <nav class="site-nav" aria-label="Principal">
                <a href="/">Eventos</a>
                <a href="https://blog.comicplan.com/" target="_blank" rel="noopener">Blog</a>
                <a href="/#bot-telegram">Bot Telegram</a>
                <a href="/#graficas">Gráficas</a>
                <a href="/#contacto">Contacto</a>
            </nav>
        </div>
    </header>`;
}

/** Pie, banner de cookies y script común (cookies, Analytics con consentimiento y compartir). */
export function siteFooter() {
    return `    <footer class="bg-primary text-white text-center py-4 mt-5">
        <div class="container">
            <p class="mb-2">ComicPlan · Calendario de eventos de cómic en España</p>
            <p class="mb-2">
                <a href="https://www.instagram.com/comicplan" class="text-white" target="_blank" rel="noopener">Instagram</a> ·
                <a href="https://github.com/Raixs/ComicCalendarWeb" class="text-white" target="_blank" rel="noopener">Colabora en GitHub</a>
            </p>
            <p class="mb-0">
                <a href="/#politica-cookies" class="text-white">Política de cookies</a> ·
                <button type="button" class="btn btn-link text-white p-0 align-baseline" data-cookie-settings>Configurar cookies</button>
            </p>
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

function relatedList(related, title) {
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
            </ul>
        </section>`;
}

/**
 * @param {object} event Evento de la API (fechas ya normalizadas)
 * @param {{ today: string, related?: object[], relatedTitle?: string, DOMParserImpl?: typeof DOMParser }} options
 */
export function renderEventPage(event, { today, related = [], relatedTitle = '', DOMParserImpl } = {}) {
    const path = eventPath(event);
    const pageUrl = `${SITE_URL}${path}`;
    const timing = eventTiming(event);
    const status = eventStatus(event.summary);
    const past = isPast(event, today);
    const indexable = isIndexable(event, today);
    const performers = eventPerformers(event);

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
    <meta property="og:image" content="${OG_IMAGE}">
    <meta property="og:image:width" content="1200">
    <meta property="og:image:height" content="630">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${escapeHTML(title)}">
    <meta name="twitter:description" content="${escapeHTML(metaDescription)}">
    <meta name="twitter:image" content="${OG_IMAGE}">

    <script type="application/ld+json">
${eventStructuredData(event, { timing, pageUrl, plainDescription })}
    </script>

    <link rel="preconnect" href="https://cdn.jsdelivr.net">
    <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/css/bootstrap.min.css" rel="stylesheet">
    <link href="https://fonts.googleapis.com/css2?family=Roboto:wght@400;700&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="/styles.css">
    <meta name="theme-color" content="#111d33">
    <link rel="icon" href="/images/icons/favicon.ico" sizes="any">
    <link rel="icon" href="/images/icons/favicon.svg" type="image/svg+xml">
    <link rel="apple-touch-icon" href="/images/icons/apple-touch-icon.png">
    <link rel="manifest" href="/images/icons/site.webmanifest">
</head>

<body class="event-page">
${siteHeader()}

    <main class="container py-4">
        <nav aria-label="Ruta de navegación">
            <ol class="breadcrumb">
                <li class="breadcrumb-item"><a href="/">Inicio</a></li>
                <li class="breadcrumb-item">${escapeHTML(event.province || 'España')}</li>
                <li class="breadcrumb-item active" aria-current="page">${escapeHTML(event.summary)}</li>
            </ol>
        </nav>

        <article class="card event-detail shadow-sm">
            <div class="card-body p-4">
                <div class="d-flex flex-wrap gap-2 mb-2">
                    ${event.type ? `<span class="badge text-bg-secondary">${escapeHTML(event.type)}</span>` : ''}
                    ${status.label ? `<span class="badge text-bg-danger">${status.label}</span>` : ''}
                    ${past ? '<span class="badge text-bg-light border">Evento pasado</span>' : ''}
                </div>
                <h1 class="h2 fw-bold">${escapeHTML(event.summary)}</h1>
                ${past ? '<p class="past-notice">Este evento ya se ha celebrado. <a href="/">Mira los próximos eventos</a>.</p>' : ''}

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
                    <dd class="col-sm-9">${escapeHTML(event.province || '')}</dd>
                    ${performers.length ? `<dt class="col-sm-3">${performers.length > 1 ? 'Autores' : 'Autor'}</dt>
                    <dd class="col-sm-9">${escapeHTML(performers.join(', '))}</dd>` : ''}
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
        ${relatedList(related, relatedTitle)}

        <p class="mt-5"><a href="/" class="btn btn-primary">Ver todos los eventos de cómic</a></p>
    </main>

${siteFooter()}
</body>

</html>
`;
}

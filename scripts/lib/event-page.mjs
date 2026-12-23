// Plantilla de la página estática de un evento (/eventos/<slug>-<id>/).
// Todo texto que viene de la API pasa por escapeHTML() o sanitizeHTML().
import { CONFIG } from '../../js/config.js';
import { DateUtils } from '../../js/modules/utils.js';
import { escapeHTML, htmlToText } from '../../js/modules/sanitize.js';
import { eventPath } from '../../js/modules/slug.js';
import { eventStatus, isPast } from '../../js/modules/event-status.js';
import { eventTiming, googleCalendarUrl, icsContent, mapsUrl, truncate } from '../../js/modules/calendar-links.js';
import { SITE_URL, OG_IMAGE, OG_IMAGE_ALT, documentHTML, pageMeta, structuredDataHTML } from '../../js/modules/components/layout.js';
import { breadcrumbHTML, eventListHTML, eventRowHTML, pageHeaderHTML, sectionTitleHTML } from '../../js/modules/components/pieces.js';
import { eventHeaderHTML, eventSheetHTML } from '../../js/modules/components/event-sheet.js';
import { cleanTitle } from './editions.mjs';

export { SITE_URL, OG_IMAGE, OG_IMAGE_ALT, eventStatus, isPast, eventTiming, googleCalendarUrl, icsContent, mapsUrl };

// Meses de margen para seguir indexando un evento ya pasado
const INDEX_PAST_DAYS = 365;

/* ------------------------------------------------------------------ */
/* Reglas de contenido                                                 */
/* ------------------------------------------------------------------ */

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

    return structuredDataHTML([event_, breadcrumb]);
}

/* ------------------------------------------------------------------ */
/* Páginas                                                             */
/* ------------------------------------------------------------------ */

/**
 * Página 404 (la publica el generador; GitHub Pages la sirve en cualquier ruta que no exista).
 * js/not-found.js resuelve las URLs de evento sin página.
 */
export function renderNotFoundPage() {
    return documentHTML({
        head: `    <title>Página no encontrada | ComicPlan</title>
    <meta name="robots" content="noindex">
    <link rel="preconnect" href="${new URL(CONFIG.API_URL).origin}" crossorigin>`,
        mainId: 'not-found',
        main: `${pageHeaderHTML({
            caption: 'Error 404',
            heading: 'Página no encontrada',
            intro: 'La página que buscas no existe o ha cambiado de dirección.'
        })}
        <p><a class="btn btn-primary" href="/">Ver los próximos eventos de cómic</a></p>`,
        // Si la URL es de un evento, lo busca en la API (título cambiado o evento aún sin página)
        scripts: ['/js/not-found.js']
    });
}

function relatedSection(related, title, { today, moreLink = null }) {
    if (!related.length) return '';
    return `
        <section class="page-section" aria-labelledby="related-title">
            ${sectionTitleHTML(title, 'related-title')}
            ${eventListHTML(related.map((other) => eventRowHTML(other, { today, showProvince: true })))}${moreLink ? `
            <p class="more-links"><a href="${moreLink.path}">${escapeHTML(moreLink.text)}</a></p>` : ''}
        </section>`;
}

const MAX_OTHER_DATES = 8;

/** «Otras fechas de este evento» (ediciones de otros años), de la más reciente a la más antigua. */
function otherDatesSection(others, today) {
    if (!others.length) return '';
    const shown = [...others].reverse().slice(0, MAX_OTHER_DATES);
    const rows = shown.map((other) => eventRowHTML(other, {
        today,
        title: cleanTitle(other.summary),
        note: eventStatus(other.summary).label || (isPast(other, today) ? '' : 'Próximamente')
    }));
    const rest = others.length - shown.length;
    return `
        <section class="page-section" aria-labelledby="other-dates-title">
            ${sectionTitleHTML('Otras fechas de este evento', 'other-dates-title')}
            ${eventListHTML(rows)}${rest > 0 ? `
            <p class="more-links">Y ${rest === 1 ? 'una fecha anterior más' : `${rest} fechas anteriores más`}.</p>` : ''}
        </section>`;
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
    const imageUrl = image ? `${SITE_URL}${image.path}` : OG_IMAGE;
    const path = eventPath(event);
    const pageUrl = `${SITE_URL}${path}`;
    const timing = eventTiming(event);
    const plainDescription = htmlToText(event.description, { DOMParserImpl });
    const next = editions?.next || null;

    const where = [event.city, event.province].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(', ');
    const meta = pageMeta({
        title: `${event.summary}${timing.start ? ` (${timing.start.year})` : ''} | ComicPlan`,
        description: truncate(
            `${event.type ? `${event.type}: ` : ''}${event.summary}, ${timing.dateText}${where ? ` en ${where}` : ''}.${plainDescription ? ` ${plainDescription}` : ''}`,
            160
        ),
        path,
        indexable: isIndexable(event, today),
        image: imageUrl,
        imageAlt: image ? image.alt : OG_IMAGE_ALT
    });

    return documentHTML({
        head: `${meta}

${eventStructuredData(event, { timing, pageUrl, plainDescription, provinceHub, imageUrl })}`,
        main: `${breadcrumbHTML([
            { name: 'Inicio', path: '/' },
            provinceHub || { name: event.province || 'España' },
            { name: event.summary }
        ])}
${eventHeaderHTML(event, { today, typeHub: hubs.type || null })}
${eventSheetHTML(event, {
            today, pageUrl, provinceHub, DOMParserImpl,
            next: next && { path: eventPath(next), title: cleanTitle(next.summary), dateText: eventTiming(next).dateText }
        })}
        ${otherDatesSection(editions?.others || [], today)}
        ${relatedSection(related, relatedTitle, {
            today,
            moreLink: provinceHub ? { path: provinceHub.path, text: `Todos los eventos de cómic en ${provinceHub.name}` } : null
        })}

        <p class="page-section"><a href="/" class="btn btn-primary">Ver todos los eventos de cómic</a></p>`
    });
}

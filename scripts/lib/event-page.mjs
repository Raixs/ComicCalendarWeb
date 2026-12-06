// Plantilla de la página estática de un evento (/eventos/<slug>-<id>/).
// Todo texto que viene de la API pasa por escapeHTML() o sanitizeHTML().
import { DateUtils } from '../../js/modules/utils.js';
import { escapeHTML, sanitizeHTML, htmlToText } from '../../js/modules/sanitize.js';
import { eventPath } from '../../js/modules/slug.js';

export const SITE_URL = 'https://comicplan.com';
const OG_IMAGE = `${SITE_URL}/images/og-image.png`;
const TIMEZONE = 'Europe/Madrid';

// Meses de margen para seguir indexando un evento ya pasado
const INDEX_PAST_DAYS = 365;

/* ------------------------------------------------------------------ */
/* Fechas                                                              */
/* ------------------------------------------------------------------ */

const pad = (n) => String(n).padStart(2, '0');

/** Desfase de Madrid respecto a UTC (minutos) en esa hora local. */
function madridOffsetMinutes(p) {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: TIMEZONE, timeZoneName: 'longOffset' })
        .formatToParts(new Date(Date.UTC(p.year, p.month, p.day, p.hours, p.minutes)));
    const name = parts.find((part) => part.type === 'timeZoneName')?.value || 'GMT';
    const match = /GMT([+-])(\d{2}):(\d{2})/.exec(name);
    return match ? (match[1] === '+' ? 1 : -1) * (Number(match[2]) * 60 + Number(match[3])) : 0;
}

function offsetString(minutes) {
    const sign = minutes >= 0 ? '+' : '-';
    const abs = Math.abs(minutes);
    return `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

/** Fecha y hora UTC (Date) de una fecha "YYYY-MM-DD HH:MM:SS" en hora de Madrid. */
function madridToUTC(p) {
    return new Date(Date.UTC(p.year, p.month, p.day, p.hours, p.minutes, p.seconds) - madridOffsetMinutes(p) * 60000);
}

const isoDate = (p) => `${p.year}-${pad(p.month + 1)}-${pad(p.day)}`;
const compactDate = (p) => `${p.year}${pad(p.month + 1)}${pad(p.day)}`;
const compactUTC = (date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

function nextDay(p) {
    const d = new Date(Date.UTC(p.year, p.month, p.day + 1));
    return { year: d.getUTCFullYear(), month: d.getUTCMonth(), day: d.getUTCDate(), hours: 0, minutes: 0, seconds: 0 };
}

/** Información de fechas lista para pintar y para los datos estructurados. */
export function eventTiming(event) {
    const start = DateUtils.parseDateTime(event.start_date);
    const end = DateUtils.parseDateTime(event.end_date) || start;
    const startTime = DateUtils.formatTime(event.start_date);
    const endTime = DateUtils.formatTime(event.end_date || event.start_date);
    const allDay = DateUtils.isAllDayEvent(startTime, endTime);

    return {
        start,
        end,
        allDay,
        dateText: DateUtils.formatEventDate(event.start_date, event.end_date),
        timeText: allDay ? 'Todo el día' : `${startTime} a ${endTime}`,
        // schema.org: solo fecha si es de día completo; si no, fecha y hora con desfase de Madrid
        schemaStart: allDay ? isoDate(start)
            : `${isoDate(start)}T${pad(start.hours)}:${pad(start.minutes)}:00${offsetString(madridOffsetMinutes(start))}`,
        schemaEnd: allDay ? isoDate(end)
            : `${isoDate(end)}T${pad(end.hours)}:${pad(end.minutes)}:00${offsetString(madridOffsetMinutes(end))}`,
        endDay: isoDate(end)
    };
}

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

function truncate(text, max) {
    if (text.length <= max) return text;
    const cut = text.slice(0, max - 1);
    return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max - 20)).replace(/[\s,.;:]+$/, '')}…`;
}

/* ------------------------------------------------------------------ */
/* Enlaces de calendario y mapa                                        */
/* ------------------------------------------------------------------ */

function calendarRange(timing) {
    if (timing.allDay) {
        return { start: compactDate(timing.start), end: compactDate(nextDay(timing.end)) };
    }
    return { start: compactUTC(madridToUTC(timing.start)), end: compactUTC(madridToUTC(timing.end)) };
}

export function googleCalendarUrl(event, timing, pageUrl, plainDescription) {
    const range = calendarRange(timing);
    const params = new URLSearchParams({
        action: 'TEMPLATE',
        text: event.summary,
        dates: `${range.start}/${range.end}`,
        details: truncate(`${plainDescription}\n\n${pageUrl}`.trim(), 1500),
        location: event.address || event.city || ''
    });
    return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

const icsEscape = (text) => String(text ?? '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');

export function icsContent(event, timing, pageUrl, plainDescription) {
    const range = calendarRange(timing);
    const dateLines = timing.allDay
        ? [`DTSTART;VALUE=DATE:${range.start}`, `DTEND;VALUE=DATE:${range.end}`]
        : [`DTSTART:${range.start}`, `DTEND:${range.end}`];
    return [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//ComicPlan//Eventos de comic//ES',
        'BEGIN:VEVENT',
        `UID:evento-${event.id}@comicplan.com`,
        `DTSTAMP:${compactUTC(new Date())}`,
        ...dateLines,
        `SUMMARY:${icsEscape(event.summary)}`,
        `LOCATION:${icsEscape(event.address || event.city)}`,
        `DESCRIPTION:${icsEscape(truncate(`${plainDescription}\n\n${pageUrl}`.trim(), 1500))}`,
        `URL:${pageUrl}`,
        'END:VEVENT',
        'END:VCALENDAR'
    ].join('\r\n');
}

export function mapsUrl(event) {
    const query = [event.address, event.city].filter(Boolean).join(', ') || event.city || '';
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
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
    <nav class="navbar navbar-dark bg-primary shadow">
        <div class="container">
            <a class="navbar-brand" href="/">
                <img src="/images/icons/logo1.png" alt="ComicPlan" width="180" height="40" style="height: 40px; width: auto; margin: -10px 0;">
            </a>
            <a class="btn btn-light btn-sm" href="/">Todos los eventos</a>
        </div>
    </nav>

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
                ${past ? '<p class="alert alert-secondary py-2">Este evento ya se ha celebrado. <a href="/">Mira los próximos eventos</a>.</p>' : ''}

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

    <footer class="bg-primary text-white text-center py-4 mt-5">
        <div class="container">
            <p class="mb-1">ComicPlan · Calendario de eventos de cómic en España</p>
            <p class="mb-0"><a href="/" class="text-white">comicplan.com</a></p>
        </div>
    </footer>

    <script>
        (function () {
            var button = document.getElementById('share-button');
            if (!button) return;
            button.addEventListener('click', function () {
                var url = button.getAttribute('data-url');
                var title = button.getAttribute('data-title');
                if (navigator.share) {
                    navigator.share({ title: title, url: url }).catch(function () {});
                } else if (navigator.clipboard) {
                    navigator.clipboard.writeText(url).then(function () {
                        button.textContent = 'Enlace copiado';
                    });
                }
            });
        })();
    </script>
</body>

</html>
`;
}

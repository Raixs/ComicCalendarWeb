// Ficha de un evento: fechas, lugar, descripción y botones. Es la misma en la página del evento
// (scripts/lib/event-page.mjs), en la 404 que pinta los eventos aún sin página (js/not-found.js)
// y en el modal de detalles de la portada (js/modules/events.js).
import { DateUtils } from '../utils.js';
import { escapeHTML, sanitizeHTML, htmlToText } from '../sanitize.js';
import { eventTiming, googleCalendarUrl, icsContent, isoDate, mapsUrl } from '../calendar-links.js';
import { eventStatus, isPast } from '../event-status.js';
import { dateBlockHTML, pageHeaderHTML, statusTagHTML, typeInk, typeTagHTML } from './pieces.js';

/** Etiquetas de estado: cancelado o aplazado, y evento pasado. */
function statusTags(event, today) {
    return statusTagHTML(eventStatus(event.summary).label) + (isPast(event, today) ? statusTagHTML('Evento pasado', 'quiet') : '');
}

/** Cabecera de la página de un evento: el tipo en la cartela y el título. */
export function eventHeaderHTML(event, { today, typeHub = null }) {
    return pageHeaderHTML({
        caption: event.type || 'Evento',
        captionLink: typeHub ? { href: typeHub.path, title: typeHub.heading } : null,
        tags: statusTags(event, today),
        heading: event.summary
    });
}

/** Aviso de evento pasado; si ya hay otra fecha del mismo evento, enlaza a ella. */
function pastNotice(next) {
    if (!next) return '<p class="past-notice">Este evento ya se ha celebrado. <a href="/">Mira los próximos eventos</a>.</p>';
    return `<p class="past-notice">Este evento ya se ha celebrado. <strong>Ya hay nueva fecha:</strong> <a href="${next.path}">${escapeHTML(next.title)}, ${escapeHTML(next.dateText)}</a>.</p>`;
}

/**
 * @param {object} event Evento de la API (fechas ya normalizadas)
 * @param {{ today: string, pageUrl: string, provinceHub?: { name: string, path: string }|null,
 *   next?: { path: string, title: string, dateText: string }|null, showTags?: boolean,
 *   DOMParserImpl?: typeof DOMParser }} options
 *   next: próxima fecha del mismo evento, para avisar si este ya ha pasado
 *   showTags: con el tipo y el estado (en el modal, que no lleva la cabecera de página)
 */
export function eventSheetHTML(event, { today, pageUrl, provinceHub = null, next = null, showTags = false, DOMParserImpl }) {
    const timing = eventTiming(event);
    const past = isPast(event, today);
    const currentYear = Number(today.slice(0, 4));
    const multiDay = isoDate(timing.start) !== timing.endDay;
    const descriptionHTML = sanitizeHTML(event.description, { DOMParserImpl });
    const plainDescription = htmlToText(event.description, { DOMParserImpl });
    const icsHref = `data:text/calendar;charset=utf-8,${encodeURIComponent(icsContent(event, timing, pageUrl, plainDescription))}`;
    const updated = event.update_date && !event.update_date.startsWith('1970')
        ? DateUtils.formatEventDate(event.update_date, event.update_date) : '';

    const facts = [
        ['Dirección', escapeHTML(event.address || '')],
        ['Ciudad', escapeHTML([event.city, event.community].filter(Boolean).join(', '))],
        ['Provincia', provinceHub
            ? `<a href="${provinceHub.path}">${escapeHTML(event.province)}</a>`
            : escapeHTML(event.province || '')]
    ].filter(([, value]) => value);

    return `
        <article class="event-sheet ink-${typeInk(event.type)}${past ? ' is-past' : ''}">${showTags ? `
            <p class="event-sheet-tags">${typeTagHTML(event.type)}${statusTags(event, today)}</p>` : ''}
            <div class="event-sheet-when">
                <span class="event-sheet-dates">
                    ${dateBlockHTML(timing.start, { currentYear, large: true })}${multiDay ? `
                    <span class="event-sheet-dash" aria-hidden="true">–</span>
                    ${dateBlockHTML(timing.end, { currentYear, large: true })}` : ''}
                </span>
                <p class="event-sheet-time">
                    <time datetime="${timing.schemaStart}">${escapeHTML(timing.dateText)}</time>
                    <span>${escapeHTML(timing.timeText)}</span>
                </p>
            </div>
            ${past ? pastNotice(next) : ''}
            <dl class="event-facts">${facts.map(([name, value]) => `
                <div><dt>${name}</dt><dd>${value}</dd></div>`).join('')}
            </dl>${descriptionHTML ? `
            <section class="event-sheet-info">
                <h2 class="section-subtitle">Información</h2>
                <div class="event-description">${descriptionHTML}</div>
            </section>` : ''}
            <div class="event-sheet-actions">
                ${past ? '' : `<a class="btn btn-primary" href="${escapeHTML(googleCalendarUrl(event, timing, pageUrl, plainDescription))}" target="_blank" rel="noopener noreferrer">Añadir a Google Calendar</a>
                <a class="btn btn-outline-primary" href="${escapeHTML(icsHref)}" download="comicplan-evento-${event.id}.ics">Descargar .ics (Apple, Outlook)</a>`}
                <a class="btn btn-outline-secondary" href="${escapeHTML(mapsUrl(event))}" target="_blank" rel="noopener noreferrer">Cómo llegar</a>
                <button type="button" class="btn btn-outline-secondary" data-share-url="${escapeHTML(pageUrl)}" data-share-title="${escapeHTML(event.summary)}">Compartir</button>
            </div>${updated ? `
            <p class="event-sheet-updated">Última actualización: ${escapeHTML(updated)}</p>` : ''}
        </article>`;
}

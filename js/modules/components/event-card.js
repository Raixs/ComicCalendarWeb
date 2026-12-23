// Marcado de una tarjeta de evento. Lo usan la portada (EventsRenderer) y el
// generador, que pinta las primeras tarjetas en el HTML de la portada para que
// se vean antes de cargar el JavaScript y Google siga los enlaces.
//
// Diseño compacto, con el mismo lenguaje que la agenda: bloque de fecha, franja de
// color según el tipo, título, hora y lugar en dos líneas y la descripción recortada.
import { CONFIG } from '../../config.js';
import { DateUtils } from '../utils.js';
import { escapeHTML, sanitizeHTML } from '../sanitize.js';
import { eventPath } from '../slug.js';
import { dateBlockHTML, typeInk, typeTagHTML } from './pieces.js';

/**
 * HTML interior de una tarjeta (va dentro de un <div class="col">).
 * @param {object} event
 * @param {{ isAdmin?: boolean, DOMParserImpl?: typeof DOMParser, currentYear?: number }} [options]
 */
export function eventCardHTML(event, { isAdmin = false, DOMParserImpl, currentYear = new Date().getFullYear() } = {}) {
    const description = event.description || '';
    const safeDescription = sanitizeHTML(description, DOMParserImpl ? { DOMParserImpl } : undefined);

    const start = DateUtils.parseDateTime(event.start_date);
    const end = DateUtils.parseDateTime(event.end_date) || start;
    const startTime = DateUtils.formatTime(event.start_date);
    const endTime = DateUtils.formatTime(event.end_date);
    const allDay = DateUtils.isAllDayEvent(startTime, endTime);
    const multiDay = start && end && (start.year !== end.year || start.month !== end.month || start.day !== end.day);
    const dateText = DateUtils.formatEventDate(event.start_date, event.end_date);

    // Línea de "cuándo": la hora (la fecha ya está en el bloque) o el rango si dura varios días
    let when;
    if (multiDay) when = dateText;
    else if (allDay) when = 'Todo el día';
    else when = `${startTime} – ${endTime}`;

    const place = [event.city, event.province && event.province !== event.city ? event.province : '']
        .filter(Boolean).join(', ');

    return `
            <article class="${CONFIG.CSS_CLASSES.CARD} ink-${typeInk(event.type)}">
                <div class="event-card-main">
                    ${start ? dateBlockHTML(start, { currentYear }) : ''}
                    <div class="event-card-content">
                        ${typeTagHTML(event.type)}
                        <h3 class="card-title"><a href="${eventPath(event)}" class="event-title-link">${escapeHTML(event.summary)}</a></h3>
                        <p class="event-card-when">${multiDay ? '' : `<span class="visually-hidden">${escapeHTML(dateText)}, </span>`}${escapeHTML(when)}</p>
                        ${place ? `<p class="event-card-place"><i class="fas fa-map-marker-alt" aria-hidden="true"></i> ${escapeHTML(place)}</p>` : ''}
                    </div>
                </div>
                ${safeDescription ? `<p class="event-card-description">${safeDescription}</p>` : ''}
                <div class="event-card-actions">
                    <button type="button" class="btn btn-primary btn-sm view-details-btn">Ver detalles</button>
                    <button type="button" class="btn btn-outline-secondary btn-sm share-event-btn" aria-label="Compartir">
                        <i class="fas fa-share-alt" aria-hidden="true"></i>
                    </button>
                    ${isAdmin ? `
                    <span class="ms-auto d-flex gap-2">
                        <button type="button" class="btn btn-warning btn-sm edit-event-btn" aria-label="Editar evento">
                            <i class="fas fa-edit" aria-hidden="true"></i>
                        </button>
                        <button type="button" class="btn btn-danger btn-sm delete-event-btn" aria-label="Eliminar evento">
                            <i class="fas fa-trash-alt" aria-hidden="true"></i>
                        </button>
                    </span>` : ''}
                </div>
            </article>
        `;
}

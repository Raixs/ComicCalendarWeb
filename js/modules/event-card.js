// Marcado de una tarjeta de evento. Lo usan la portada (EventsRenderer) y el
// generador, que pinta las primeras tarjetas en el HTML de la portada para que
// se vean antes de cargar el JavaScript y Google siga los enlaces.
import { CONFIG } from '../config.js';
import { DateUtils } from './utils.js';
import { escapeHTML, sanitizeHTML } from './sanitize.js';
import { eventPath } from './slug.js';

/**
 * HTML interior de una tarjeta (va dentro de un <div class="col">).
 * @param {object} event
 * @param {{ isAdmin?: boolean, DOMParserImpl?: typeof DOMParser }} [options]
 */
export function eventCardHTML(event, { isAdmin = false, DOMParserImpl } = {}) {
    const description = event.description || '';
    const safeDescription = sanitizeHTML(description, DOMParserImpl ? { DOMParserImpl } : undefined);

    const startTime = DateUtils.formatTime(event.start_date);
    const endTime = DateUtils.formatTime(event.end_date);
    const allDay = DateUtils.isAllDayEvent(startTime, endTime);
    const dateText = DateUtils.formatEventDate(event.start_date, event.end_date);
    const timeText = allDay ? '' : ` (${startTime} a ${endTime})`;

    return `
            <div class="${CONFIG.CSS_CLASSES.CARD}">
                <div class="card-body d-flex flex-column">
                    <h5 class="card-title"><a href="${eventPath(event)}" class="event-title-link">${escapeHTML(event.summary)}</a></h5>
                    <p class="card-text"><i class="fas fa-calendar-alt" aria-hidden="true"></i> <strong>Fecha:</strong> ${escapeHTML(dateText)}${escapeHTML(timeText)}</p>
                    <p class="card-text"><i class="fas fa-map-marker-alt" aria-hidden="true"></i> <strong>Ciudad:</strong> ${escapeHTML(event.city)}, ${escapeHTML(event.community)}</p>
                    <p class="card-text"><i class="fas fa-map-marker-alt" aria-hidden="true"></i> <strong>Provincia:</strong> ${escapeHTML(event.province)}</p>
                    <p class="card-text"><i class="fas fa-tag" aria-hidden="true"></i> <strong>Tipo:</strong> ${escapeHTML(event.type)}</p>
                    <p class="card-text event-description"><i class="fas fa-info-circle" aria-hidden="true"></i> <strong>Información:</strong> ${safeDescription}</p>
                    ${description.length > 200 ? `<a href="${eventPath(event)}" class="show-more mt-auto">Mostrar más</a>` : ''}
                </div>
                <div class="card-footer d-flex justify-content-between align-items-center">
                    <div>
                        <button type="button" class="btn btn-primary btn-sm view-details-btn">
                            <i class="fas fa-info-circle" aria-hidden="true"></i> Ver detalles
                        </button>
                        <button type="button" class="btn btn-secondary btn-sm share-event-btn">
                            <i class="fas fa-share-alt" aria-hidden="true"></i> Compartir
                        </button>
                    </div>
                    ${isAdmin ? `
                        <div>
                            <button type="button" class="btn btn-warning btn-sm me-2 edit-event-btn" aria-label="Editar evento">
                                <i class="fas fa-edit" aria-hidden="true"></i>
                            </button>
                            <button type="button" class="btn btn-danger btn-sm delete-event-btn" aria-label="Eliminar evento">
                                <i class="fas fa-trash-alt" aria-hidden="true"></i>
                            </button>
                        </div>
                    ` : ''}
                </div>
            </div>
        `;
}

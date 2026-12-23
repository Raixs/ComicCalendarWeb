// Estado de un evento: cancelado o aplazado (según su título) y si ya ha pasado.
import { DateUtils } from './utils.js';
import { isoDate } from './calendar-links.js';

/** Estado del evento según su título ("[CANCELADO]", "Aplazado"...). */
export function eventStatus(summary) {
    const text = String(summary ?? '').toUpperCase();
    if (/CANCELAD|SUSPENDID/.test(text)) return { schema: 'https://schema.org/EventCancelled', label: 'Cancelado' };
    if (/APLAZAD|POSPUEST/.test(text)) return { schema: 'https://schema.org/EventPostponed', label: 'Aplazado' };
    return { schema: 'https://schema.org/EventScheduled', label: null };
}

/** ¿Terminó antes de hoy? ("YYYY-MM-DD", en Madrid) */
export function isPast(event, today) {
    const end = DateUtils.parseDateTime(event.end_date) || DateUtils.parseDateTime(event.start_date);
    return Boolean(end) && isoDate(end) < today;
}

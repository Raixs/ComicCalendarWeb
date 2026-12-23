// Agenda de la portada escrita en el HTML durante la publicación, para que Google y
// quien entre sin JavaScript vean los eventos de la semana y sus enlaces. Al cargar,
// js/modules/week-agenda.js la actualiza con la hora real (la web se publica ~1 vez al día).
import { agendaViews, agendaEvents, agendaParts, madridNow } from '../../js/modules/week-agenda.js';

// Elementos vacíos de index.html que se rellenan (deben existir tal cual)
const PLACEHOLDERS = {
    section: '<section id="week-agenda" class="agenda" aria-labelledby="agenda-title" hidden>',
    range: '<h2 id="agenda-title" class="headline agenda-range"></h2>',
    tabs: '<div class="agenda-tabs" role="group" aria-label="Periodo"></div>',
    filters: '<div class="agenda-filters" role="group" aria-label="Filtrar por provincia"></div>',
    daybar: '<div class="agenda-daybar" role="group" aria-label="Ir a un día"></div>',
    days: '<div class="agenda-days"></div>'
};

const fill = (emptyTag, content) => emptyTag.replace(/><\/(h2|div)>$/, `>${content}\n</$1>`);

/**
 * Escribe la agenda en el HTML de la portada.
 * @param {string} html index.html
 * @param {object[]} events catálogo completo (fechas ya normalizadas)
 * @param {string} [now] "YYYY-MM-DD HH:MM:SS" en hora de Madrid (por defecto, ahora)
 * @returns {{ html: string, count: number }}
 */
export function prerenderAgenda(html, events, now = madridNow()) {
    for (const [name, tag] of Object.entries(PLACEHOLDERS)) {
        if (!html.includes(tag)) throw new Error(`index.html: no se encuentra el hueco de la agenda "${name}"`);
    }

    const views = agendaViews(now);
    const inRange = agendaEvents(events, now);
    const parts = agendaParts({ views, current: views[0], events: inRange, now });

    // Si no hay eventos en el periodo, se deja la sección oculta como hasta ahora
    if (!inRange.length) return { html, count: 0 };

    const output = html
        .replace(PLACEHOLDERS.section, PLACEHOLDERS.section.replace(' hidden>', ' data-prerendered="1" data-loaded="1">'))
        .replace(PLACEHOLDERS.range, fill(PLACEHOLDERS.range, parts.range))
        .replace(PLACEHOLDERS.tabs, fill(PLACEHOLDERS.tabs, parts.tabs))
        .replace(PLACEHOLDERS.filters, fill(PLACEHOLDERS.filters, parts.filters))
        .replace(PLACEHOLDERS.daybar, fill(PLACEHOLDERS.daybar, parts.daybar))
        .replace(PLACEHOLDERS.days, fill(PLACEHOLDERS.days, parts.days));
    return { html: output, count: inRange.length };
}

// Piezas de contenido comunes a la portada y a las páginas generadas. Cada una se define solo
// aquí (marcado) y en la sección «Piezas» de styles.css (aspecto). Las usan el generador y el
// navegador: son funciones puras que devuelven HTML con los textos ya escapados.
import { escapeHTML } from '../sanitize.js';
import { eventPath } from '../slug.js';
import { eventTiming, isoDate } from '../calendar-links.js';
import { isPast } from '../event-status.js';

/* ------------------------------------------------------------------ */
/* Tipo de evento y fechas                                             */
/* ------------------------------------------------------------------ */

// Tintas de imprenta por tipo de evento (ver styles.css, .ink-*)
const TYPE_INK = {
    'Convención': 'magenta',
    'Feria': 'magenta',
    'Presentación': 'cyan',
    'Firma': 'cyan',
    'Exposición': 'yellow',
    'Taller': 'yellow',
    'Club de lectura': 'yellow'
};

export function typeInk(type) {
    return TYPE_INK[type] || 'black';
}

const DAYS_SHORT = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MONTHS_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/**
 * Bloque de fecha: día de la semana, número y mes (con el año si no es el actual).
 * Es decorativo (aria-hidden): quien lo usa pone también la fecha en texto.
 * @param {{ year: number, month: number, day: number }} date
 * @param {{ currentYear: number, large?: boolean }} options
 */
export function dateBlockHTML(date, { currentYear, large = false }) {
    const weekday = DAYS_SHORT[new Date(Date.UTC(date.year, date.month, date.day)).getUTCDay()];
    const year = date.year !== currentYear ? ` ${String(date.year).slice(2)}` : '';
    return `<span class="date-block${large ? ' date-block-lg' : ''}" aria-hidden="true">
                            <span class="date-block-weekday">${weekday}</span>
                            <span class="date-block-day">${date.day}</span>
                            <span class="date-block-month">${MONTHS_SHORT[date.month]}${year}</span>
                        </span>`;
}

/** Etiqueta del tipo de evento, con su color. */
export function typeTagHTML(type) {
    return type ? `<span class="type-tag ink-${typeInk(type)}">${escapeHTML(type)}</span>` : '';
}

/** Etiqueta de estado: "alert" (cancelado, aplazado) o "quiet" (evento pasado). */
export function statusTagHTML(label, kind = 'alert') {
    return label ? `<span class="status-tag status-tag-${kind}">${escapeHTML(label)}</span>` : '';
}

/* ------------------------------------------------------------------ */
/* Títulos y navegación                                                */
/* ------------------------------------------------------------------ */

/**
 * Cabecera de página: cartela amarilla, titular y entrada.
 * @param {{ caption?: string, captionLink?: { href: string, title?: string }|null, tags?: string,
 *   heading: string, intro?: string }} header tags e intro son HTML ya escapado
 */
export function pageHeaderHTML({ caption = '', captionLink = null, tags = '', heading, intro = '' }) {
    const text = escapeHTML(caption);
    const captionContent = captionLink
        ? `<a href="${captionLink.href}"${captionLink.title ? ` title="${escapeHTML(captionLink.title)}"` : ''}>${text}</a>`
        : text;
    return `
        <header class="page-header">
            ${caption || tags ? `<div class="page-header-top">${caption ? `<p class="caption-box">${captionContent}</p>` : ''}${tags}</div>` : ''}
            <h1 class="headline headline-page">${escapeHTML(heading)}</h1>${intro ? `
            <p class="page-intro">${intro}</p>` : ''}
        </header>`;
}

/** Título de sección (h2). */
export function sectionTitleHTML(text, id) {
    return `<h2 class="section-title" id="${id}">${escapeHTML(text)}</h2>`;
}

/** Ruta de navegación. Los tramos sin `path` y el último van sin enlace. */
export function breadcrumbHTML(trail) {
    return `
        <nav aria-label="Ruta de navegación">
            <ol class="breadcrumb">${trail.map(({ name, path }, i) => (i === trail.length - 1
        ? `
                <li class="breadcrumb-item active" aria-current="page">${escapeHTML(name)}</li>`
        : `
                <li class="breadcrumb-item">${path ? `<a href="${path}">${escapeHTML(name)}</a>` : escapeHTML(name)}</li>`)).join('')}
            </ol>
        </nav>`;
}

/** Número junto a un chip o a un título. */
export const countHTML = (n) => `<span class="chip-count">${n}</span>`;

/** Lista de enlaces en chips, con el número de eventos; sin eventos (n = 0), apagado. */
export function chipsHTML(items, label) {
    if (!items.length) return '';
    return `
                <ul class="chips" aria-label="${escapeHTML(label)}">${items.map(({ href, text, n }) => `
                    <li><a class="chip${n === 0 ? ' is-quiet' : ''}" href="${href}">${escapeHTML(text)}${n ? ` ${countHTML(n)}` : ''}</a></li>`).join('')}
                </ul>`;
}

/* ------------------------------------------------------------------ */
/* Lista de eventos                                                    */
/* ------------------------------------------------------------------ */

/**
 * Una fila de la lista: bloque de fecha, título enlazado y tipo · hora · lugar.
 * @param {object} event
 * @param {{ today: string, showProvince?: boolean, title?: string, note?: string }} options
 *   title: otro texto para el enlace; note: aviso al principio de la línea ("Próximamente"…)
 */
export function eventRowHTML(event, { today, showProvince = false, title = event.summary, note = '' }) {
    const timing = eventTiming(event);
    const startDay = isoDate(timing.start);
    const ongoing = startDay < today && timing.endDay >= today;
    const place = [event.city, showProvince && event.province !== event.city ? event.province : '']
        .filter(Boolean).join(', ');
    const meta = [
        note,
        ongoing ? 'En curso' : '',
        event.type || 'Evento',
        startDay !== timing.endDay ? timing.dateText : timing.timeText,
        place
    ].filter(Boolean).map(escapeHTML).join(' · ');

    return `
                <li class="event-row ink-${typeInk(event.type)}${isPast(event, today) ? ' is-past' : ''}">
                    ${dateBlockHTML(timing.start, { currentYear: Number(today.slice(0, 4)) })}
                    <span class="event-row-body">
                        <a class="event-row-title" href="${eventPath(event)}">${escapeHTML(title)}</a>
                        <span class="event-row-meta"><span class="visually-hidden">${escapeHTML(timing.dateText)} · </span>${meta}</span>
                    </span>
                </li>`;
}

/** Lista de eventos a partir de las filas de eventRowHTML(). */
export function eventListHTML(rows) {
    return `<ol class="event-list">${rows.join('')}
                </ol>`;
}

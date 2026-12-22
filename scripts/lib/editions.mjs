// Eventos que se repiten: las «ediciones» de un mismo evento son los eventos con el mismo
// nombre (sin año, número de edición ni estado) en la misma provincia y en fechas distintas.
// Lo usan las páginas de provincia (eventos que se repiten), las de evento (otras fechas y
// nueva fecha de un evento pasado) y la imagen para compartir (título sin estado).
import { slugify } from '../../js/modules/slug.js';

const STATUS_WORD = 'cancelad[oa]s?|suspendid[oa]s?|aplazad[oa]s?|pospuest[oa]s?';

/** Título sin la marca de estado: "[CANCELADO] José Luis Ágreda en Madrid" → "José Luis Ágreda en Madrid". */
export function cleanTitle(summary) {
    return String(summary ?? '')
        .replace(new RegExp(`\\s*[[(]\\s*(?:${STATUS_WORD})\\s*[\\])]\\s*`, 'gi'), ' ')
        .replace(new RegExp(`^\\s*(?:${STATUS_WORD})\\s*[:\\-–]\\s*`, 'i'), '')
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * Clave de edición: el título sin lo que cambia de un año a otro.
 * "XV Salón del Cómic de Zaragoza 2025" y "Salón del Cómic de Zaragoza (aplazado)" → "salon-del-comic-de-zaragoza".
 */
export function editionKey(summary) {
    const text = String(summary ?? '')
        .replace(/[[(][^\])]*[\])]/g, ' ')                                   // [CANCELADO], (2.ª edición)…
        .replace(/\b(?:19|20)\d{2}\b/g, ' ')                                  // años
        .replace(/(^|\s)\d+\s*(?:ª|º|\.ª|\.º)?\s*(?:edici[oó]n)?(?=\s|$)/gi, ' ') // «15ª edición», «2»
        // Ordinales romanos («XV Salón…») y la palabra «edición». Límites de palabra Unicode:
        // \b no reconoce las letras con tilde y borraría la C de «Cómic».
        .replace(/(?<![\p{L}\p{N}])[IVXLC]+(?![\p{L}\p{N}])/gu, ' ')
        .replace(/(?<![\p{L}\p{N}])edici[oó]n(?![\p{L}\p{N}])/giu, ' ');
    return slugify(text);
}

const startDay = (event) => event.start_date.slice(0, 10);
const endDay = (event) => (event.end_date || event.start_date).slice(0, 10);
const keyOf = (event) => `${editionKey(event.summary)}|${slugify(event.province)}`;

/**
 * Agrupa los eventos por edición. Cada grupo va por fecha y sin repetidos del mismo día
 * (la API a veces tiene el mismo evento dos veces).
 * @param {object[]} events
 */
export function buildEditionIndex(events) {
    const groups = new Map();
    for (const event of events) {
        if (!editionKey(event.summary)) continue;
        const key = keyOf(event);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(event);
    }
    for (const [key, list] of groups) {
        const byDay = new Map();
        for (const event of list.sort((a, b) => a.start_date.localeCompare(b.start_date) || a.id - b.id)) {
            if (!byDay.has(startDay(event))) byDay.set(startDay(event), event);
        }
        groups.set(key, [...byDay.values()]);
    }

    return {
        groups,
        /** Otras fechas del mismo evento (sin él ni sus repetidos), de la más antigua a la más reciente. */
        othersOf(event) {
            return (groups.get(keyOf(event)) || [])
                .filter((other) => other.id !== event.id && startDay(other) !== startDay(event));
        }
    };
}

/** Primera fecha que aún no ha terminado entre las otras del mismo evento (o null). */
export function nextEdition(others, today) {
    return others.find((other) => endDay(other) >= today) || null;
}

/**
 * Eventos que se repiten (en al menos dos años distintos), de más a menos fechas.
 * Cada uno enlaza a su próxima fecha o, si no la hay, a la última.
 * @returns {{ title: string, count: number, firstYear: number, lastYear: number, link: object, next: object|null }[]}
 */
export function recurringEvents(events, today, limit = 5) {
    return [...buildEditionIndex(events).groups.values()]
        .filter((list) => new Set(list.map((event) => startDay(event).slice(0, 4))).size >= 2)
        .map((list) => {
            const next = nextEdition(list, today);
            const link = next || list[list.length - 1];
            return {
                title: cleanTitle(link.summary),
                count: list.length,
                firstYear: Number(startDay(list[0]).slice(0, 4)),
                lastYear: Number(startDay(list[list.length - 1]).slice(0, 4)),
                link,
                next
            };
        })
        .sort((a, b) => b.count - a.count || b.link.start_date.localeCompare(a.link.start_date))
        .slice(0, limit);
}

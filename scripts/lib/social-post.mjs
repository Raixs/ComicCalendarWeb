// Posts de X (Twitter) para anunciar los eventos nuevos. Los publica scripts/post-to-x.mjs a
// través de Buffer.
//
// Formato: tipo y título, fecha, lugar, una frase de la descripción si cabe, el enlace a la
// página del evento (X enseña su tarjeta grande con la imagen para compartir) y dos hashtags.
// X cuenta los caracteres a su manera (enlaces 23, emojis 2) y una cuenta sin Premium tiene 280.
import { DateUtils } from '../../js/modules/utils.js';
import { eventPath, slugify } from '../../js/modules/slug.js';
import { htmlToText } from '../../js/modules/sanitize.js';
import { eventTiming, truncate } from '../../js/modules/calendar-links.js';
import { SITE_URL, eventStatus, placeName } from './event-page.mjs';
import { cleanTitle } from './event-image.mjs';
import { provinceOf, typeOf, dedupe } from './hub-pages.mjs';
import { addDays } from '../../js/modules/week-agenda.js';

export const X_MAX_LENGTH = 280;
const X_URL_LENGTH = 23;
const UTM = 'utm_source=x&utm_medium=social&utm_campaign=evento';

const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MONTHS = DateUtils.MONTH_NAMES;

// Emoji y etiqueta por tipo (slug de EVENT_TYPES). Sin etiqueta en "otros": no aporta nada.
const TYPE_LABELS = {
    convenciones: ['🎪', 'Convención'],
    ferias: ['🎪', 'Feria'],
    presentaciones: ['🎤', 'Presentación'],
    firmas: ['✍️', 'Firma'],
    exposiciones: ['🖼️', 'Exposición'],
    talleres: ['✏️', 'Taller'],
    'clubes-de-lectura': ['📚', 'Club de lectura'],
    otros: ['💥', '']
};

/* ------------------------------------------------------------------ */
/* Longitud según X                                                    */
/* ------------------------------------------------------------------ */

const URL_PATTERN = /https?:\/\/\S+/g;
// Pesan 1 los caracteres latinos y la puntuación habitual; el resto (emojis, CJK…) pesa 2
const LIGHT = [[0x0000, 0x10ff], [0x2000, 0x200d], [0x2010, 0x201f], [0x2032, 0x2037]];

/** Longitud de un texto tal como la cuenta X (twitter-text): enlaces 23, emojis 2. */
export function xLength(text) {
    let length = 0;
    const rest = String(text).replace(URL_PATTERN, () => {
        length += X_URL_LENGTH;
        return '';
    });
    for (const char of rest.replace(/[\ufe0f\u200d]/g, '')) {
        const code = char.codePointAt(0);
        length += LIGHT.some(([from, to]) => code >= from && code <= to) ? 1 : 2;
    }
    return length;
}

/* ------------------------------------------------------------------ */
/* Partes del post                                                     */
/* ------------------------------------------------------------------ */

const weekdayOf = (p) => WEEKDAYS[new Date(Date.UTC(p.year, p.month, p.day)).getUTCDay()];
const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * Cuándo, para leer de un vistazo:
 * «Sábado 16 de enero, 19:00» · «Sábado 23 y domingo 24 de enero» ·
 * «Del viernes 6 al domingo 8 de febrero» · «Del sábado 30 de enero al lunes 1 de febrero».
 * El año solo si el evento es dentro de más de 300 días (para que no se lea como de este año).
 */
export function whenText(event, today) {
    const timing = eventTiming(event);
    const s = timing.start;
    const e = timing.end;
    const startDay = `${s.year}-${String(s.month + 1).padStart(2, '0')}-${String(s.day).padStart(2, '0')}`;
    const farAhead = startDay > addDays(today, 300);
    const year = (p) => (farAhead ? ` de ${p.year}` : '');
    const date = (p) => `${weekdayOf(p)} ${p.day} de ${MONTHS[p.month]}${year(p)}`;

    if (timing.endDay === startDay) {
        return capitalize(`${date(s)}${timing.allDay ? '' : `, ${DateUtils.formatTime(event.start_date)}`}`);
    }
    const sameMonth = s.month === e.month && s.year === e.year;
    const from = sameMonth ? `${weekdayOf(s)} ${s.day}` : date(s);
    if (addDays(startDay, 1) === timing.endDay) return capitalize(`${from} y ${date(e)}`);
    return `Del ${from} al ${date(e)}`;
}

/** Dónde: «Omega Center Estrella, Madrid», o solo la ciudad si no hay nombre de lugar. */
export function whereText(event) {
    const city = event.city || event.province || '';
    const place = placeName(event.address, city);
    if (!city || slugify(place) === slugify(city)) return place;
    return `${place}, ${city}`;
}

/** Primera frase de la descripción, sin los enlaces («Detalles», «Web»…). Vacía si es muy corta («Sesión de firmas.»). */
export function detailText(event, { DOMParserImpl } = {}) {
    const withoutLinks = String(event.description ?? '').replace(/<a\b[^>]*>[\s\S]*?<\/a>/gi, ' ');
    const text = htmlToText(withoutLinks, { DOMParserImpl }).replace(/\s+/g, ' ').trim();
    const sentence = (/^.*?[.!?](?=\s|$)/.exec(text)?.[0] ?? text).trim();
    if (sentence.length < 20 || slugify(sentence) === slugify(event.summary)) return '';
    return truncate(sentence, 110);
}

/** Hashtag de una provincia: «Santa Cruz de Tenerife» → «#SantaCruzDeTenerife». */
export function provinceHashtag(event) {
    const province = provinceOf(event);
    if (!province) return '';
    const words = province.name.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    return `#${words.map(capitalize).join('')}`;
}

/** Enlace a la página del evento, con UTM para medir en Analytics las visitas que llegan desde X. */
export function eventUrl(event) {
    return `${SITE_URL}${eventPath(event)}?${UTM}`;
}

/**
 * Texto del post de un evento. Si no cabe en 280, quita la frase de la descripción y
 * después recorta el lugar y el título.
 */
export function eventPostText(event, { today, DOMParserImpl } = {}) {
    const type = typeOf(event);
    const [emoji, label] = TYPE_LABELS[type?.slug] || TYPE_LABELS.otros;
    let title = cleanTitle(event.summary) || event.summary;
    let where = whereText(event);
    let detail = detailText(event, { DOMParserImpl });
    const when = whenText(event, today);
    const tags = ['#cómic', provinceHashtag(event)].filter(Boolean).join(' ');

    const build = () => {
        const showLabel = label && !slugify(title).includes(slugify(label));
        const head = [`${emoji} ${showLabel ? `${label}: ` : ''}${title}`, `📅 ${when}`, where && `📍 ${where}`]
            .filter(Boolean).join('\n');
        return [head, detail, `👉 ${eventUrl(event)}`, tags].filter(Boolean).join('\n\n');
    };

    let text = build();
    if (xLength(text) > X_MAX_LENGTH) {
        detail = '';
        text = build();
    }
    if (xLength(text) > X_MAX_LENGTH) {
        where = truncate(where, 60);
        text = build();
    }
    while (xLength(text) > X_MAX_LENGTH && title.length > 20) {
        title = truncate(title, title.length - 10);
        text = build();
    }
    return text;
}

/* ------------------------------------------------------------------ */
/* Qué eventos se anuncian                                             */
/* ------------------------------------------------------------------ */

const EVENT_ID_IN_URL = /comicplan\.com\/eventos\/(?:[a-z0-9-]*-)?(\d+)\//g;

/** Ids de los eventos que ya tienen post (por el enlace a su página). */
export function postedEventIds(texts) {
    const ids = new Set();
    for (const text of texts) {
        for (const match of String(text ?? '').matchAll(EVENT_ID_IN_URL)) ids.add(Number(match[1]));
    }
    return ids;
}

/**
 * Hasta cuándo puede salir el post de un evento (fecha y hora de Madrid, «YYYY-MM-DD HH:MM:SS»):
 * los de todo el día, hasta las 10:00 de su primer día; los demás, `minLeadHours` antes de empezar.
 */
export function latestPostTime(event, { minLeadHours = 3 } = {}) {
    if (eventTiming(event).allDay) return `${event.start_date.slice(0, 10)} 10:00:00`;
    const ms = Date.parse(`${event.start_date.slice(0, 19).replace(' ', 'T')}Z`) - minLeadHours * 3600000;
    return new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
}

/**
 * Eventos por anunciar, los que empiezan antes primero:
 * - creados desde `since` (el día en que se empezó a publicar, para no soltar de golpe los ya
 *   existentes) y en los últimos `maxAgeDays` días;
 * - que no tienen post todavía, ni están cancelados o aplazados;
 * - que aún llegan a tiempo (ver latestPostTime).
 * Los repetidos del catálogo (mismo título, día y provincia) cuentan como uno.
 * `now` es la fecha y hora de Madrid, «YYYY-MM-DD HH:MM:SS».
 */
export function eventsToAnnounce(events, { postedIds = new Set(), now, since, maxAgeDays = 14, minLeadHours = 3 }) {
    const oldest = [since, addDays(now.slice(0, 10), -maxAgeDays)].filter(Boolean).sort().at(-1);

    return dedupe(events)
        .filter((event) => String(event.create_date ?? '').slice(0, 10) >= oldest)
        .filter((event) => !postedIds.has(event.id))
        .filter((event) => !eventStatus(event.summary).label)
        .filter((event) => now <= latestPostTime(event, { minLeadHours }))
        .sort((a, b) => a.start_date.localeCompare(b.start_date) || a.id - b.id);
}

/**
 * Reparte los eventos por anunciar (ordenados por fecha) entre la cola de Buffer y la
 * publicación inmediata: a la cola, los que más tiempo tienen, hasta llenar los `room` huecos
 * libres; los que no caben, que son los más próximos, se publican ya.
 */
export function splitPosts(pending, room) {
    const now = Math.max(0, pending.length - Math.max(0, room));
    return { publishNow: pending.slice(0, now), queue: pending.slice(now) };
}

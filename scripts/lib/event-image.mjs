// Imagen para compartir de cada evento futuro (1200 × 630, PNG): la que enseñan WhatsApp,
// Telegram, X… al compartir el enlace y la de sus datos estructurados. Los eventos pasados
// siguen con la imagen genérica (images/og-image.png), así cada publicación solo genera unas
// decenas de imágenes.
//
// Se genera con satori (maqueta con flexbox a SVG) y resvg (SVG a PNG), sin navegador.
// Diseño: fecha en un bloque blanco a la izquierda; tipo y logo arriba; título y lugar
// juntos y centrados debajo. En un chat la tarjeta se ve al ~27 %: lo imprescindible (título,
// día, mes, hora, ciudad y provincia) va a 44 px o más y nada baja de 32 px.
//
// Ojo con satori: suma el relleno al alto de las cajas (como content-box) y no admite grid;
// por eso las cajas grandes van con posición absoluta y sin relleno.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import { DateUtils } from '../../js/modules/utils.js';
import { eventPath, slugify } from '../../js/modules/slug.js';
import { typeInk } from '../../js/modules/event-card.js';
import { eventTiming } from '../../js/modules/calendar-links.js';
import { eventStatus } from './event-page.mjs';
import { provinceOf } from './hub-pages.mjs';

export const IMAGE_WIDTH = 1200;
export const IMAGE_HEIGHT = 630;

const FONTS_DIR = new URL('../fonts/', import.meta.url);
const LOGO_FILE = new URL('../../images/icons/logo1.png', import.meta.url); // 450 × 100, se muestra a 270

/* Colores. Todos los textos tienen contraste ≥ 4,5:1, salvo el blanco sobre magenta (4,2:1), que solo va en negrita grande. */
const C = {
    bg: '#111d33',            // fondo
    text: '#ffffff',          // 16,8:1
    brand: '#f6c847',         // barra, chincheta y provincia · 10,6:1
    panel: '#1d2a45',         // bloque del lugar
    onWhite: '#111d33',       // número, mes y hora sobre el bloque blanco · 16,8:1
    onWhiteMuted: '#5b6678',  // día de la semana y «al» sobre blanco · 5,8:1
    dimmed: '#8a94a6',        // fecha de un evento cancelado o aplazado
    status: '#c8102e'         // banda de cancelado / aplazado · blanco encima 6,2:1
};
// Tinta por tipo (franja, borde de la fecha y etiqueta): [color, texto encima].
// Un solo amarillo (el de marca) y la neutra en gris, porque el blanco no se vería sobre el bloque de fecha.
const INK = { cyan: ['#00a0dc', C.bg], magenta: ['#ea1289', '#fff'], yellow: [C.brand, C.bg], black: ['#aab6cb', C.bg] };

const DAYS = ['DOMINGO', 'LUNES', 'MARTES', 'MIÉRCOLES', 'JUEVES', 'VIERNES', 'SÁBADO'];
const DAYS_SHORT = ['DOM', 'LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB'];
const MONTHS = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];
const MONTHS_SHORT = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];

const PIN = `data:image/svg+xml;base64,${Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 32"><path d="M12 0C5.4 0 0 5.3 0 11.9 0 20.8 12 32 12 32s12-11.2 12-20.1C24 5.3 18.6 0 12 0z" fill="${C.brand}"/><circle cx="12" cy="12" r="4.6" fill="${C.bg}"/></svg>`
).toString('base64')}`;

/* ------------------------------------------------------------------ */
/* Reglas de contenido                                                 */
/* ------------------------------------------------------------------ */

/** ¿Lleva imagen propia? Solo los eventos que aún no han terminado. */
export function hasEventImage(event, today) {
    return eventTiming(event).endDay >= today;
}

const STATUS_WORD = 'cancelad[oa]s?|suspendid[oa]s?|aplazad[oa]s?|pospuest[oa]s?';

/** Título sin la marca de estado: "[CANCELADO] José Luis Ágreda en Madrid" → "José Luis Ágreda en Madrid". */
export function cleanTitle(summary) {
    return String(summary ?? '')
        .replace(new RegExp(`\\s*[[(]\\s*(?:${STATUS_WORD})\\s*[\\])]\\s*`, 'gi'), ' ')
        .replace(new RegExp(`^\\s*(?:${STATUS_WORD})\\s*[:\\-–]\\s*`, 'i'), '')
        .replace(/\s+/g, ' ')
        .trim();
}

/** Tamaño del título según su longitud: así el título y el lugar caben siempre (3 líneas; 4 a 60 px). */
export function titleSize(title) {
    if (title.length <= 20) return 104;
    if (title.length <= 42) return 84;
    if (title.length <= 66) return 70;
    return 60;
}

/** ¿Ciudad y provincia son el mismo nombre? (València/Valencia, Lleida/Lérida…): entonces no se repite. */
export function sameName(city, province) {
    if (!city || !province) return true;
    const a = provinceOf({ province: city });
    const b = provinceOf({ province });
    return slugify(city) === slugify(province) || Boolean(a && b && a.slug === b.slug);
}

/** Lugar en dos líneas: ciudad y, si se llama distinto, provincia. */
export function placeLines(event) {
    const city = event.city || event.province || '';
    return { city, province: sameName(event.city, event.province) ? '' : event.province };
}

const weekdayOf = (p) => new Date(Date.UTC(p.year, p.month, p.day)).getUTCDay();

/**
 * Qué se pinta en el bloque de fecha.
 * - Un día: «MARTES» / «22» / «DICIEMBRE» / «18:00» (sin hora si es de todo el día).
 * - Varios días del mismo mes: «VIE – DOM» / «26–28» / «FEBRERO».
 * - Cambia de mes: «VIE – DOM» / «30 ABR» / «al» / «2 MAY» (no «30–2», que parece una resta).
 */
export function dateLayout(event) {
    const timing = eventTiming(event);
    const s = timing.start;
    const e = timing.end;
    const multi = timing.endDay !== `${s.year}-${String(s.month + 1).padStart(2, '0')}-${String(s.day).padStart(2, '0')}`;
    if (!multi) {
        return {
            kind: 'day', weekday: DAYS[weekdayOf(s)], day: String(s.day), month: MONTHS[s.month],
            time: timing.allDay ? '' : DateUtils.formatTime(event.start_date), timing
        };
    }
    const weekday = `${DAYS_SHORT[weekdayOf(s)]} – ${DAYS_SHORT[weekdayOf(e)]}`;
    if (s.month === e.month && s.year === e.year) {
        return { kind: 'range', weekday, day: `${s.day}–${e.day}`, month: MONTHS[s.month], time: '', timing };
    }
    return {
        kind: 'span', weekday, from: [String(s.day), MONTHS_SHORT[s.month]], to: [String(e.day), MONTHS_SHORT[e.month]],
        time: '', timing
    };
}

/** Texto alternativo (og:image:alt): lo mismo que dice la imagen, escrito. */
export function imageAltText(event) {
    const d = dateLayout(event);
    const status = eventStatus(event.summary).label;
    const when = d.kind === 'day'
        ? `el ${d.weekday.toLowerCase()} ${d.timing.dateText}${d.time ? ` a las ${d.time}` : ''}`
        : `del ${d.timing.dateText}`;
    const { city, province } = placeLines(event);
    const where = province ? `${city} (${province})` : city;
    return `${status ? `${status}. ` : ''}${event.type ? `${event.type}: ` : ''}${cleanTitle(event.summary)}, ${when}${where ? `, en ${where}` : ''}.`;
}

/* ------------------------------------------------------------------ */
/* Marcado (árbol de satori)                                           */
/* ------------------------------------------------------------------ */

const h = (type, style, ...children) => ({
    type, props: { style, children: children.flat().filter((c) => c !== null && c !== false && c !== '') }
});
const img = (src, width, height, style = {}) => ({ type: 'img', props: { src, width, height, style: { width, height, ...style } } });

function dateBlock(event, ink, status) {
    const d = dateLayout(event);
    const color = status ? C.dimmed : C.onWhite;
    const column = (...children) => h('div', { display: 'flex', flexDirection: 'column', alignItems: 'center' }, ...children);
    const big = (text, size) => h('div', { display: 'flex', fontFamily: 'A62', fontSize: size, lineHeight: 0.85, color }, text);
    const label = (text, size, style = {}) => h('div', { display: 'flex', fontFamily: 'A62', fontSize: size, color, ...style }, text);
    const weekday = h('div', { display: 'flex', fontFamily: 'A75', fontWeight: 700, fontSize: 34, letterSpacing: 2, color: C.onWhiteMuted }, d.weekday);

    let body;
    if (d.kind === 'day') {
        body = column(weekday, h('div', { display: 'flex', marginTop: 10 }, big(d.day, 200)), label(d.month, 44, { marginTop: 10 }),
            d.time ? h('div', { width: 232, height: 4, backgroundColor: color, marginTop: 24 }) : null,
            d.time ? label(d.time, 64, { marginTop: 14 }) : null);
    } else if (d.kind === 'range') {
        body = column(weekday, h('div', { display: 'flex', marginTop: 14 }, big(d.day, d.day.length <= 3 ? 150 : 108)), label(d.month, 44, { marginTop: 12 }));
    } else {
        const row = ([day, month]) => h('div', { display: 'flex', alignItems: 'baseline' }, big(day, 104), label(month, 52, { marginLeft: 12 }));
        body = column(weekday, h('div', { display: 'flex', marginTop: 16 }, row(d.from)),
            h('div', { display: 'flex', fontFamily: 'A75', fontWeight: 700, fontSize: 32, letterSpacing: 2, color: C.onWhiteMuted, margin: '10px 0 8px' }, 'AL'),
            row(d.to));
    }

    const block = {
        position: 'absolute', left: 84, top: 60, width: 280, height: 494, display: 'flex', flexDirection: 'column',
        backgroundColor: '#fff', borderRadius: 14, overflow: 'hidden'
    };
    if (!status) return h('div', { ...block, alignItems: 'center', justifyContent: 'center', borderTop: `14px solid ${ink}` }, body);
    // Cancelado o aplazado: banda roja con el estado en lugar del borde de color, y la fecha en gris
    return h('div', block,
        h('div', {
            display: 'flex', alignItems: 'center', justifyContent: 'center', height: 66, backgroundColor: C.status, color: '#fff',
            fontFamily: 'A75', fontWeight: 800, fontSize: 36, letterSpacing: 2
        }, status.toUpperCase()),
        h('div', { display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', flex: 1 }, body));
}

/** Árbol de la tarjeta para satori. */
export function eventImageTree(event, { logo }) {
    const status = eventStatus(event.summary).label;
    const title = cleanTitle(event.summary) || event.summary;
    const [ink, onInk] = INK[typeInk(event.type)];
    const size = titleSize(title);
    const { city, province } = placeLines(event);
    const oneLine = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 590 };

    const header = h('div', { display: 'flex', justifyContent: 'space-between', alignItems: 'center', height: 64 },
        h('div', { display: 'flex' }, event.type ? h('div', {
            display: 'flex', padding: '7px 18px', borderRadius: 6, backgroundColor: ink, color: onInk,
            fontFamily: 'A75', fontWeight: 800, fontSize: 40, letterSpacing: 2, textTransform: 'uppercase'
        }, event.type) : null),
        img(logo, 270, 60));

    const place = city ? h('div', {
        display: 'flex', alignItems: 'center', alignSelf: 'flex-start', backgroundColor: C.panel, borderRadius: 16,
        padding: '16px 28px 16px 22px', marginTop: 30
    },
    img(PIN, 44, 59, { marginRight: 22 }),
    h('div', { display: 'flex', flexDirection: 'column' },
        h('div', { ...oneLine, fontFamily: 'A75', fontWeight: 800, fontSize: 56, lineHeight: 1.05, color: C.text }, city),
        province ? h('div', { ...oneLine, fontFamily: 'A75', fontWeight: 800, fontSize: 44, lineHeight: 1.1, color: C.brand }, province) : null)) : null;

    // Título y lugar juntos y centrados bajo la cabecera, para que no quede un hueco con títulos cortos
    const group = h('div', { display: 'flex', flexDirection: 'column', justifyContent: 'center', flex: 1, marginTop: 10 },
        h('div', {
            display: 'block', fontFamily: 'A62', fontSize: size, lineHeight: 0.95, color: C.text,
            paddingBottom: Math.round(size * 0.12),   // que no se corten g, j, p, q, y en la última línea
            lineClamp: size === 60 ? 4 : 3, textWrap: 'balance'
        }, title),
        place);

    return h('div', { display: 'flex', position: 'relative', width: IMAGE_WIDTH, height: IMAGE_HEIGHT, backgroundColor: C.bg },
        h('div', { position: 'absolute', left: 0, top: 0, width: 20, height: IMAGE_HEIGHT, backgroundColor: ink }),
        h('div', { position: 'absolute', left: 0, bottom: 0, width: IMAGE_WIDTH, height: 16, backgroundColor: C.brand }),
        dateBlock(event, ink, status),
        h('div', { position: 'absolute', left: 420, top: 60, width: 716, height: 494, display: 'flex', flexDirection: 'column' }, header, group));
}

/* ------------------------------------------------------------------ */
/* Generación                                                          */
/* ------------------------------------------------------------------ */

/**
 * Carga fuentes y logo una vez y devuelve la función que genera la imagen de un evento.
 * La ruta lleva un resumen del PNG: si cambian la fecha o el título, cambia la URL y las
 * redes no siguen enseñando la imagen antigua que tengan guardada.
 * @returns {Promise<(event: object) => Promise<{ png: Buffer, path: string, alt: string }>>}
 */
export async function createEventImageRenderer() {
    const font = (file) => readFile(new URL(file, FONTS_DIR));
    const fonts = [
        { name: 'A62', data: await font('Archivo-ExtraCondensed-ExtraBold.ttf'), weight: 800 },
        { name: 'A75', data: await font('Archivo-Condensed-Bold.ttf'), weight: 700 },
        { name: 'A75', data: await font('Archivo-Condensed-ExtraBold.ttf'), weight: 800 }
    ];
    const logo = `data:image/png;base64,${(await readFile(LOGO_FILE)).toString('base64')}`;

    return async function renderEventImage(event) {
        const svg = await satori(eventImageTree(event, { logo }), { width: IMAGE_WIDTH, height: IMAGE_HEIGHT, fonts });
        const png = new Resvg(svg, { fitTo: { mode: 'width', value: IMAGE_WIDTH } }).render().asPng();
        const hash = createHash('sha256').update(png).digest('hex').slice(0, 10);
        return { png, path: `${eventPath(event)}imagen-${hash}.png`, alt: imageAltText(event) };
    };
}

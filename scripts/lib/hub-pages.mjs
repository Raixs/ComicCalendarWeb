// Páginas por provincia (/provincias/<slug>/), por comunidad autónoma con varias provincias
// (/comunidades/<slug>/) y por tipo de evento (/tipos/<slug>/), sus índices (/provincias/ y
// /tipos/) y el bloque "Explora la agenda" de la portada.
// Las genera scripts/build-site.mjs con el catálogo completo.
//
// Cada página lista los próximos eventos (agrupados por mes) y los del último año, con un
// texto de entrada calculado con los datos. Las de provincia añaden su historial (eventos
// por año, meses y ciudades con más actividad y eventos que se repiten), que les da
// contenido propio aunque ahora no haya nada anunciado. Se indexa si tiene algún evento próximo o al
// menos MIN_RECENT_EVENTS en el último año; si no, se genera igual (las páginas de evento
// enlazan a ella) pero con noindex y fuera del sitemap.
import { DateUtils } from '../../js/modules/utils.js';
import { escapeHTML } from '../../js/modules/sanitize.js';
import { eventPath, slugify } from '../../js/modules/slug.js';
import { typeInk } from '../../js/modules/event-card.js';
import { provincesData } from '../../js/modules/provinces-data.js';
import { truncate } from '../../js/modules/calendar-links.js';
import { SITE_URL, OG_IMAGE, OG_IMAGE_ALT, eventTiming, isIndexable, headAssets, siteHeader, siteFooter } from './event-page.mjs';
import { recurringEvents } from './editions.mjs';

export const MIN_RECENT_EVENTS = 3;
const MAX_UPCOMING = 200;
const MAX_RECENT = 30;
const MAX_LIST_ITEMS_DATA = 50;

/* ------------------------------------------------------------------ */
/* Provincias y tipos                                                  */
/* ------------------------------------------------------------------ */

export const PROVINCES = provincesData
    .filter((province) => province.name !== 'Nacional')
    .map((province) => ({ ...province, slug: slugify(province.name), path: `/provincias/${slugify(province.name)}/` }));

const PROVINCE_BY_SLUG = new Map(PROVINCES.map((province) => [province.slug, province]));

// Otros nombres con los que llega una provincia en los datos (por slug)
const PROVINCE_ALIASES = {
    araba: 'alava',
    'araba-alava': 'alava',
    'alava-araba': 'alava',
    vizcaya: 'bizkaia',
    guipuzcoa: 'gipuzkoa',
    baleares: 'illes-balears',
    'islas-baleares': 'illes-balears',
    'la-coruna': 'a-coruna',
    gerona: 'girona',
    lerida: 'lleida',
    orense: 'ourense',
    castello: 'castellon',
    alacant: 'alicante',
    cartagena: 'murcia',
    tenerife: 'santa-cruz-de-tenerife'
};

/** Provincia (de PROVINCES) de un evento, o null si no es una provincia española conocida. */
export function provinceOf(event) {
    const slug = slugify(event?.province);
    return PROVINCE_BY_SLUG.get(PROVINCE_ALIASES[slug] || slug) || null;
}

/**
 * Comunidades autónomas con más de una provincia: tienen página propia. Las de una sola
 * (Madrid, Murcia, Asturias, Cantabria…) no, porque repetiría la de su provincia.
 * `members` son sus provincias (de PROVINCES).
 */
export const COMMUNITIES = [...new Set(PROVINCES.map((province) => province.community))]
    .map((name) => ({
        name,
        slug: slugify(name),
        path: `/comunidades/${slugify(name)}/`,
        members: PROVINCES.filter((province) => province.community === name)
    }))
    .filter((community) => community.members.length > 1);

const COMMUNITY_BY_NAME = new Map(COMMUNITIES.map((community) => [community.name, community]));

/** Comunidad (de COMMUNITIES) de un evento, o null si no tiene página (una sola provincia o sin provincia). */
export function communityOf(event) {
    const province = provinceOf(event);
    return (province && COMMUNITY_BY_NAME.get(province.community)) || null;
}

/**
 * Tipos de evento. `names` son los valores de la API que agrupa cada página.
 * `one`/`many` se usan en los textos ("1 presentación", "3 presentaciones").
 */
export const EVENT_TYPES = [
    {
        slug: 'convenciones', names: ['Convención'], label: 'Convenciones', one: 'convención', many: 'convenciones',
        heading: 'Convenciones de cómic', upcomingTitle: 'Próximas convenciones', recentTitle: 'Convenciones recientes',
        about: 'Salones, convenciones y festivales de cómic, manga y cultura popular, normalmente de varios días, con expositores, autores invitados, firmas y actividades.'
    },
    {
        slug: 'ferias', names: ['Feria'], label: 'Ferias', one: 'feria', many: 'ferias',
        heading: 'Ferias de cómic', upcomingTitle: 'Próximas ferias', recentTitle: 'Ferias recientes',
        about: 'Ferias y mercados del cómic y del libro con casetas de editoriales, librerías y tiendas especializadas.'
    },
    {
        slug: 'presentaciones', names: ['Presentación'], label: 'Presentaciones', one: 'presentación', many: 'presentaciones',
        heading: 'Presentaciones de cómic', upcomingTitle: 'Próximas presentaciones', recentTitle: 'Presentaciones recientes',
        about: 'Presentaciones de novedades en librerías, bibliotecas y centros culturales, normalmente con sus autores y autoras.'
    },
    {
        slug: 'firmas', names: ['Firma'], label: 'Firmas', one: 'firma', many: 'firmas',
        heading: 'Firmas de cómic', upcomingTitle: 'Próximas firmas', recentTitle: 'Firmas recientes',
        about: 'Sesiones de firmas y dedicatorias de autores y autoras de cómic en librerías, salones y otros eventos.'
    },
    {
        slug: 'exposiciones', names: ['Exposición'], label: 'Exposiciones', one: 'exposición', many: 'exposiciones',
        heading: 'Exposiciones de cómic', upcomingTitle: 'Próximas exposiciones', recentTitle: 'Exposiciones recientes',
        about: 'Exposiciones de páginas originales, ilustración e historia del cómic en museos, salas y centros culturales.'
    },
    {
        slug: 'talleres', names: ['Taller'], label: 'Talleres', one: 'taller', many: 'talleres',
        heading: 'Talleres de cómic', upcomingTitle: 'Próximos talleres', recentTitle: 'Talleres recientes',
        about: 'Talleres de dibujo, guion y creación de cómic.'
    },
    {
        slug: 'clubes-de-lectura', names: ['Club de lectura'], label: 'Clubes de lectura', one: 'club de lectura', many: 'clubes de lectura',
        heading: 'Clubes de lectura de cómic', upcomingTitle: 'Próximos clubes de lectura', recentTitle: 'Clubes de lectura recientes',
        about: 'Clubes de lectura dedicados al cómic y la novela gráfica en bibliotecas y librerías.'
    },
    {
        slug: 'otros', names: ['Otros', 'Otro', 'Evento'], label: 'Otros', one: 'evento de otro tipo', many: 'eventos de otros tipos',
        heading: 'Otros eventos de cómic', upcomingTitle: 'Próximos eventos', recentTitle: 'Eventos recientes',
        about: 'Charlas, mesas redondas, proyecciones, concursos y otras actividades relacionadas con el cómic.'
    }
].map((type) => ({ ...type, path: `/tipos/${type.slug}/` }));

const TYPE_BY_NAME = new Map(EVENT_TYPES.flatMap((type) => type.names.map((name) => [slugify(name), type])));

/** Tipo (de EVENT_TYPES) de un evento, o null. */
export function typeOf(event) {
    return TYPE_BY_NAME.get(slugify(event?.type)) || null;
}

/* ------------------------------------------------------------------ */
/* Datos de cada página                                                */
/* ------------------------------------------------------------------ */

const startDay = (event) => event.start_date.slice(0, 10);
const endDay = (event) => (event.end_date || event.start_date).slice(0, 10);
const byStart = (a, b) => a.start_date.localeCompare(b.start_date) || a.id - b.id;

/** Quita los repetidos (mismo título, día y provincia); se queda con el de id más bajo. */
export function dedupe(events) {
    const seen = new Map();
    for (const event of events) {
        const key = `${slugify(event.summary)}|${startDay(event)}|${slugify(event.province)}`;
        const current = seen.get(key);
        if (!current || event.id < current.id) seen.set(key, event);
    }
    return events.filter((event) => seen.get(`${slugify(event.summary)}|${startDay(event)}|${slugify(event.province)}`) === event);
}

function hubData(events, today) {
    const unique = dedupe(events);
    const upcoming = unique.filter((event) => endDay(event) >= today).sort(byStart);
    const recent = unique
        .filter((event) => endDay(event) < today && isIndexable(event, today))
        .sort((a, b) => byStart(b, a));
    return {
        upcoming,
        recent,
        indexable: upcoming.length > 0 || recent.length >= MIN_RECENT_EVENTS
    };
}

// Nombres de la misma ciudad (por slug): bilingües, con o sin artículo, abreviados…
const CITY_ALIASES = {
    bilbo: 'bilbao',
    'la-coruna': 'a-coruna',
    'palma-de-mallorca': 'palma',
    'la-laguna': 'san-cristobal-de-la-laguna',
    vitoria: 'vitoria-gasteiz',
    gasteiz: 'vitoria-gasteiz',
    'castellon-de-la-plana': 'castello-de-la-plana',
    castellon: 'castello-de-la-plana',
    gerona: 'girona',
    donostia: 'san-sebastian',
    'san-sebastian-donostia': 'san-sebastian',
    'donostia-san-sebastian': 'san-sebastian',
    orense: 'ourense',
    lerida: 'lleida',
    elche: 'elx'
};
const MIN_CITY_SHARE = 0.15;
const MIN_EVENTS_FOR_MONTHS = 10;

/**
 * Ciudades con más eventos de una provincia o comunidad (al menos un 15 %, como mucho tres).
 * Une las variantes del nombre y descarta las que se llaman como una provincia de fuera
 * (errores de datos, como un evento de Madrid con provincia Cáceres).
 * @param {object[]} events
 * @param {string|string[]} provinceSlugs provincia o provincias de la página
 */
export function topCities(events, provinceSlugs) {
    const allowed = new Set([provinceSlugs].flat());
    const groups = new Map();
    for (const event of events) {
        const slug = slugify(event.city);
        if (!slug) continue;
        const key = CITY_ALIASES[slug] || slug;
        if (!groups.has(key)) groups.set(key, { n: 0, names: new Map() });
        const group = groups.get(key);
        group.n += 1;
        group.names.set(event.city, (group.names.get(event.city) || 0) + 1);
    }
    return [...groups.values()]
        .map((group) => ({ name: [...group.names.entries()].sort((a, b) => b[1] - a[1])[0][0], n: group.n }))
        .filter((city) => {
            const other = provinceOf({ province: city.name });
            return city.n / events.length >= MIN_CITY_SHARE && !(other && !allowed.has(other.slug));
        })
        .sort((a, b) => b.n - a.n)
        .slice(0, 3);
}

/**
 * Historial de una provincia o comunidad con todo el catálogo: total y primer año, eventos
 * de los últimos cinco años, meses y ciudades con más actividad y eventos que se repiten.
 * @param {string|string[]} provinceSlugs provincia o provincias de la página
 */
export function hubHistory(events, today, provinceSlugs) {
    const unique = dedupe(events);
    if (!unique.length) return null;
    const year = Number(today.slice(0, 4));
    const byYear = new Map();
    const byMonth = new Map();
    for (const event of unique) {
        const p = DateUtils.parseDateTime(event.start_date);
        byYear.set(p.year, (byYear.get(p.year) || 0) + 1);
        byMonth.set(p.month, (byMonth.get(p.month) || 0) + 1);
    }
    const perYear = [];
    for (let y = year - 4; y <= year; y += 1) perYear.push({ year: y, n: byYear.get(y) || 0 });
    const topMonths = unique.length >= MIN_EVENTS_FOR_MONTHS
        ? [...byMonth.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 3).map(([month]) => DateUtils.MONTH_NAMES[month])
        : [];
    return {
        total: unique.length,
        firstYear: Math.min(...byYear.keys()),
        perYear,
        topMonths,
        cities: topCities(unique, provinceSlugs),
        recurring: recurringEvents(unique, today)
    };
}

/**
 * Descripción para buscadores de una página sin eventos próximos: con las ciudades y la frase
 * final si caben en 160 caracteres; si no, se quita primero la frase y luego las ciudades.
 */
function historyDescription(hub, history, where) {
    const lead = `Eventos de cómic en ${hub.name}: ${history.total} desde ${history.firstYear}`;
    const tail = ' Los que se repiten cada año y los más recientes.';
    const options = [
        `${lead}${where ? `, ${where}` : ''}.${tail}`,
        `${lead}${where ? `, ${where}` : ''}.`,
        `${lead}.${tail}`
    ];
    return options.find((text) => text.length <= MAX_DESCRIPTION) || `${lead}.`;
}

/** "la mayoría en Santander" / "sobre todo en Vigo y Pontevedra" (o '' si no hay datos). */
function citiesPhrase(history) {
    const { cities, total } = history;
    if (!cities.length) return '';
    if (cities[0].n / total >= 0.5) return `la mayoría en ${cities[0].name}`;
    return `sobre todo en ${joinList(cities.map((city) => city.name))}`;
}

/**
 * Agrupa el catálogo en páginas de provincia, de comunidad y de tipo.
 * Solo hay página para las que tienen algún evento.
 * @param {object[]} events catálogo (fechas ya normalizadas)
 * @param {string} today "YYYY-MM-DD" en Madrid
 */
export function buildHubs(events, today) {
    const byProvince = new Map();
    const byCommunity = new Map();
    const byType = new Map();
    for (const event of events) {
        const province = provinceOf(event);
        if (province) {
            if (!byProvince.has(province)) byProvince.set(province, []);
            byProvince.get(province).push(event);
        }
        const community = communityOf(event);
        if (community) {
            if (!byCommunity.has(community)) byCommunity.set(community, []);
            byCommunity.get(community).push(event);
        }
        const type = typeOf(event);
        if (type) {
            if (!byType.has(type)) byType.set(type, []);
            byType.get(type).push(event);
        }
    }

    const provinces = PROVINCES
        .filter((province) => byProvince.has(province))
        .map((province) => ({
            kind: 'province', ...province, ...hubData(byProvince.get(province), today),
            history: hubHistory(byProvince.get(province), today, province.slug)
        }));
    const communities = COMMUNITIES
        .filter((community) => byCommunity.has(community))
        .map((community) => ({
            kind: 'community', ...community, ...hubData(byCommunity.get(community), today),
            history: hubHistory(byCommunity.get(community), today, community.members.map((member) => member.slug))
        }));
    const types = EVENT_TYPES
        .filter((type) => byType.has(type))
        .map((type) => ({ kind: 'type', ...type, ...hubData(byType.get(type), today) }));

    const provinceHub = new Map(provinces.map((hub) => [hub.slug, hub]));
    const communityHub = new Map(communities.map((hub) => [hub.slug, hub]));
    const typeHub = new Map(types.map((hub) => [hub.slug, hub]));

    return {
        provinces,
        communities,
        types,
        /** Páginas de provincia, comunidad y tipo de un evento (para enlazarlas desde su página). */
        hubsOf(event) {
            const province = provinceOf(event);
            const community = communityOf(event);
            const type = typeOf(event);
            const p = province && provinceHub.get(province.slug);
            const c = community && communityHub.get(community.slug);
            const t = type && typeHub.get(type.slug);
            return {
                province: p ? { name: p.name, path: p.path } : null,
                community: c ? { name: c.name, path: c.path } : null,
                type: t ? { name: t.label, heading: t.heading, path: t.path } : null
            };
        }
    };
}

/* ------------------------------------------------------------------ */
/* Textos                                                              */
/* ------------------------------------------------------------------ */

const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/** "a", "a y b", "a, b y c" */
export function joinList(items) {
    if (items.length <= 1) return items.join('');
    return `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;
}

const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** "4 presentaciones, 3 firmas y 1 convención" (de más a menos). */
function typeBreakdown(events) {
    const counts = new Map();
    for (const event of events) {
        const type = typeOf(event);
        if (type) counts.set(type, (counts.get(type) || 0) + 1);
    }
    const parts = [...counts.entries()]
        .sort((a, b) => b[1] - a[1] || EVENT_TYPES.indexOf(a[0]) - EVENT_TYPES.indexOf(b[0]))
        .map(([type, n]) => count(n, type.one, type.many));
    return joinList(parts);
}

/** Recuento por provincia de una lista de eventos, de más a menos. */
function provinceCounts(events) {
    const counts = new Map();
    for (const event of events) {
        const province = provinceOf(event);
        if (province) counts.set(province, (counts.get(province) || 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].name.localeCompare(b[0].name, 'es'));
}

/** "2026" o "2026–2027" según los años de los próximos eventos. */
function yearsLabel(hub, today) {
    const first = Number(today.slice(0, 4));
    const last = hub.upcoming.reduce((max, event) => Math.max(max, Number(startDay(event).slice(0, 4))), first);
    return last > first ? `${first}–${last}` : String(first);
}

/** "La próxima cita es X, el 20 de diciembre de 2026 en Madrid." (o "Ya ha empezado X…" si está en curso) */
function nextEventSentence(event, today) {
    const timing = eventTiming(event);
    const range = startDay(event) !== endDay(event);
    const when = `${range ? 'del' : 'el'} ${escapeHTML(timing.dateText)}`;
    const place = event.city ? ` en ${escapeHTML(event.city)}` : '';
    const link = `<a href="${eventPath(event)}">${escapeHTML(event.summary)}</a>`;
    return startDay(event) < today
        ? `Ya ha empezado ${link}, ${when}${place}.`
        : `La próxima cita es ${link}, ${when}${place}.`;
}

const UPDATED = 'Fechas, horarios y direcciones, actualizados cada día.';
const MAX_DESCRIPTION = 160;

/** Añade la coletilla de actualización solo si cabe en la descripción para buscadores. */
const withUpdated = (text) => (text.length + 1 + UPDATED.length <= MAX_DESCRIPTION ? `${text} ${UPDATED}` : text);

/**
 * Párrafo de entrada (HTML) y descripción para buscadores (texto plano).
 * @param {object} hub
 * @param {string} today "YYYY-MM-DD"
 */
export function hubIntro(hub, today) {
    const n = hub.upcoming.length;
    if (hub.kind === 'province' || hub.kind === 'community') {
        if (n > 0) {
            const breakdown = typeBreakdown(hub.upcoming);
            const lead = `En la agenda hay ${count(n, 'evento', 'eventos')} de cómic en ${hub.name}${breakdown ? `: ${breakdown}` : ''}.`;
            return {
                html: `${escapeHTML(lead)} ${nextEventSentence(hub.upcoming[0], today)}`,
                text: withUpdated(`Agenda de eventos de cómic en ${hub.name}: ${count(n, 'evento próximo', 'eventos próximos')}${breakdown ? ` (${breakdown})` : ''}.`)
            };
        }
        const history = hub.history;
        if (history) {
            const where = citiesPhrase(history);
            const months = history.topMonths.length ? ` Los meses con más actividad suelen ser ${joinList(history.topMonths)}.` : '';
            const below = [history.recurring.length ? 'los que se repiten' : '', hub.recent.length ? 'los más recientes' : ''].filter(Boolean);
            return {
                html: escapeHTML(`Ahora mismo no hay eventos de cómic anunciados en ${hub.name}, pero nuestro calendario recoge ${count(history.total, 'evento', 'eventos')} desde ${history.firstYear}${where ? `, ${where}` : ''}.${months}${below.length ? ` Abajo tienes ${joinList(below)}.` : ''}`),
                text: withUpdated(historyDescription(hub, history, where))
            };
        }
        const recent = hub.recent.length
            ? ` En el último año ha habido ${count(hub.recent.length, 'evento', 'eventos')}; abajo tienes los más recientes.`
            : '';
        return {
            html: escapeHTML(`Ahora mismo no hay eventos de cómic anunciados en ${hub.name}.${recent}`),
            text: withUpdated(`Eventos de cómic en ${hub.name}: presentaciones, firmas, convenciones y más, con los celebrados en el último año.`)
        };
    }

    if (n > 0) {
        const provinces = provinceCounts(hub.upcoming);
        const where = provinces.length > 1 ? `${provinces.length} provincias`
            : provinces.length === 1 ? provinces[0][0].name : '';
        return {
            html: `${escapeHTML(`${hub.about} En la agenda hay ${count(n, hub.one, hub.many)}${where ? ` en ${where}` : ''}.`)} ${nextEventSentence(hub.upcoming[0], today)}`,
            text: withUpdated(`${hub.heading} en España: ${count(n, hub.one, hub.many)} en la agenda${where ? ` (${where})` : ''}.`)
        };
    }
    return {
        html: escapeHTML(`${hub.about} Ahora mismo no hay ${hub.many} en la agenda.`),
        text: `${hub.heading} en España: ${hub.about.charAt(0).toLowerCase()}${hub.about.slice(1)}`
    };
}

/* ------------------------------------------------------------------ */
/* Marcado                                                             */
/* ------------------------------------------------------------------ */

const DAYS_SHORT = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MONTHS_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** Una fila de la lista: bloque de fecha, título enlazado y tipo · hora · lugar. */
export function hubItemHTML(event, { today, showProvince = false } = {}) {
    const timing = eventTiming(event);
    const start = timing.start;
    const multiDay = startDay(event) !== endDay(event);
    const ongoing = startDay(event) < today && endDay(event) >= today;
    const weekday = DAYS_SHORT[new Date(Date.UTC(start.year, start.month, start.day)).getUTCDay()];
    const year = start.year !== Number(today.slice(0, 4)) ? ` ${String(start.year).slice(2)}` : '';
    const place = [event.city, showProvince && event.province && event.province !== event.city ? event.province : '']
        .filter(Boolean).join(', ');
    const when = multiDay ? timing.dateText : timing.timeText;
    const meta = [
        ongoing ? 'En curso' : '',
        event.type || 'Evento',
        when,
        place
    ].filter(Boolean).map(escapeHTML).join(' · ');

    return `
                <li class="hub-item ink-${typeInk(event.type)}">
                    <span class="hub-date" aria-hidden="true">
                        <span class="hub-date-weekday">${weekday}</span>
                        <span class="hub-date-day">${start.day}</span>
                        <span class="hub-date-month">${MONTHS_SHORT[start.month]}${year}</span>
                    </span>
                    <span class="hub-body">
                        <a class="hub-title" href="${eventPath(event)}">${escapeHTML(event.summary)}</a>
                        <span class="hub-meta"><span class="visually-hidden">${escapeHTML(timing.dateText)} · </span>${meta}</span>
                    </span>
                </li>`;
}

/** Próximos eventos agrupados por mes (los que están en curso, en el mes de hoy). */
function upcomingHTML(hub, today, showProvince) {
    const months = new Map();
    for (const event of hub.upcoming.slice(0, MAX_UPCOMING)) {
        const day = startDay(event) < today ? today : startDay(event);
        const key = day.slice(0, 7);
        if (!months.has(key)) months.set(key, []);
        months.get(key).push(event);
    }
    return [...months.entries()].map(([key, events]) => {
        const p = DateUtils.parseDateTime(`${key}-01`);
        return `
            <section class="hub-month" aria-labelledby="mes-${key}">
                <h3 class="hub-month-title" id="mes-${key}">${capitalize(DateUtils.MONTH_NAMES[p.month])} ${p.year}</h3>
                <ol class="hub-list">${events.map((event) => hubItemHTML(event, { today, showProvince })).join('')}
                </ol>
            </section>`;
    }).join('');
}

function chipsHTML(items, label) {
    if (!items.length) return '';
    return `
                <ul class="hub-chips" aria-label="${escapeHTML(label)}">${items.map(({ href, text, n }) => `
                    <li><a class="hub-chip${n === 0 ? ' is-quiet' : ''}" href="${href}">${escapeHTML(text)}${n ? ` <span class="hub-chip-count">${n}</span>` : ''}</a></li>`).join('')}
                </ul>`;
}

function breadcrumbHTML(trail) {
    return `
        <nav aria-label="Ruta de navegación">
            <ol class="breadcrumb">${trail.map(({ name, path }, i) => (i === trail.length - 1
        ? `
                <li class="breadcrumb-item active" aria-current="page">${escapeHTML(name)}</li>`
        : `
                <li class="breadcrumb-item"><a href="${path}">${escapeHTML(name)}</a></li>`)).join('')}
            </ol>
        </nav>`;
}

/** JSON-LD: CollectionPage con la lista de eventos y la ruta de navegación. */
function structuredData({ url, name, description, trail, events }) {
    const graph = [{
        '@type': 'CollectionPage',
        '@id': url,
        url,
        name,
        description,
        inLanguage: 'es-ES',
        isPartOf: { '@id': `${SITE_URL}/#website` },
        breadcrumb: { '@id': `${url}#breadcrumb` },
        ...(events.length ? {
            mainEntity: {
                '@type': 'ItemList',
                numberOfItems: events.length,
                itemListElement: events.slice(0, MAX_LIST_ITEMS_DATA).map((event, i) => ({
                    '@type': 'ListItem', position: i + 1, url: `${SITE_URL}${eventPath(event)}`, name: event.summary
                }))
            }
        } : {})
    }, {
        '@type': 'BreadcrumbList',
        '@id': `${url}#breadcrumb`,
        itemListElement: trail.map(({ name: itemName, path }, i) => ({
            '@type': 'ListItem', position: i + 1, name: itemName, item: `${SITE_URL}${path}`
        }))
    }];
    // "<" escapado para que el JSON no pueda cerrar la etiqueta <script>
    return JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }, null, 2).replace(/</g, '\\u003c');
}

/** Documento completo de una página de listado. */
function renderListingPage({ path, title, description, indexable, trail, events, heading, caption, intro, body }) {
    const url = `${SITE_URL}${path}`;
    return `<!DOCTYPE html>
<html lang="es">

<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${escapeHTML(title)}</title>
    <meta name="description" content="${escapeHTML(description)}">
    <link rel="canonical" href="${url}">
    ${indexable ? '' : '<meta name="robots" content="noindex, follow">'}

    <meta property="og:type" content="website">
    <meta property="og:site_name" content="ComicPlan">
    <meta property="og:locale" content="es_ES">
    <meta property="og:url" content="${url}">
    <meta property="og:title" content="${escapeHTML(title)}">
    <meta property="og:description" content="${escapeHTML(description)}">
    <meta property="og:image" content="${OG_IMAGE}">
    <meta property="og:image:type" content="image/png">
    <meta property="og:image:width" content="1200">
    <meta property="og:image:height" content="630">
    <meta property="og:image:alt" content="${OG_IMAGE_ALT}">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${escapeHTML(title)}">
    <meta name="twitter:description" content="${escapeHTML(description)}">
    <meta name="twitter:image" content="${OG_IMAGE}">
    <meta name="twitter:image:alt" content="${OG_IMAGE_ALT}">

    <script type="application/ld+json">
${structuredData({ url, name: heading, description, trail, events })}
    </script>

${headAssets({ display: true })}
</head>

<body class="event-page hub-page">
${siteHeader()}

    <main class="container py-4">${breadcrumbHTML(trail)}

        <header class="hub-header">
            <p class="hub-caption">${escapeHTML(caption)}</p>
            <h1 class="hub-heading">${escapeHTML(heading)}</h1>
            <p class="hub-intro">${intro}</p>
        </header>
${body}
    </main>

${siteFooter()}
</body>

</html>
`;
}

const HOME = { name: 'Inicio', path: '/' };
const PROVINCES_INDEX = { name: 'Provincias', path: '/provincias/' };
const TYPES_INDEX = { name: 'Tipos de evento', path: '/tipos/' };

function eventSections(hub, today, { showProvince, upcomingTitle, recentTitle, middle = '' }) {
    const upcoming = hub.upcoming.length ? `
        <section class="hub-section" aria-labelledby="proximos">
            <h2 class="hub-section-title" id="proximos">${escapeHTML(upcomingTitle)}</h2>${upcomingHTML(hub, today, showProvince)}
        </section>` : '';
    const recent = hub.recent.length ? `
        <section class="hub-section" aria-labelledby="recientes">
            <h2 class="hub-section-title" id="recientes">${escapeHTML(recentTitle)}</h2>
            <ol class="hub-list hub-list-past">${hub.recent.slice(0, MAX_RECENT).map((event) => hubItemHTML(event, { today, showProvince })).join('')}
            </ol>
        </section>` : '';
    return upcoming + middle + recent;
}

const EDITION_TYPES = new Set(['convenciones', 'ferias', 'exposiciones']);

/**
 * Sección «Historial en …» de una provincia. Sin eventos próximos, el resumen ya va en la
 * entrada de la página y aquí no se repite.
 */
function historyHTML(hub) {
    const history = hub.history;
    if (!history) return '';
    const withLead = hub.upcoming.length > 0;
    const where = citiesPhrase(history);
    const lead = `Nuestro calendario recoge ${count(history.total, 'evento', 'eventos')} de cómic en ${hub.name} desde ${history.firstYear}${where ? `, ${where}` : ''}.`
        + (history.topMonths.length ? ` Los meses con más actividad suelen ser ${joinList(history.topMonths)}.` : '');
    const max = Math.max(1, ...history.perYear.map((item) => item.n));
    const years = history.perYear.map(({ year, n }) => `
                <li class="hub-year">
                    <span class="hub-year-label">${year}</span>
                    <span class="hub-year-bar" aria-hidden="true"><span style="width: ${Math.round((n / max) * 100)}%"></span></span>
                    <span class="hub-year-n">${count(n, 'evento', 'eventos')}</span>
                </li>`).join('');
    const recurring = history.recurring.map((item) => {
        const type = typeOf(item.link);
        const times = count(item.count, ...(type && EDITION_TYPES.has(type.slug) ? ['edición', 'ediciones'] : ['vez', 'veces']));
        const span = item.firstYear === item.lastYear ? `${item.firstYear}` : `${item.firstYear}–${item.lastYear}`;
        const next = item.next ? ` · próxima: ${eventTiming(item.next).dateText}` : '';
        return `
                <li>
                    <a class="hub-title" href="${eventPath(item.link)}">${escapeHTML(item.title)}</a>
                    <span class="hub-meta">${escapeHTML(`${times} · ${span}${next}`)}</span>
                </li>`;
    }).join('');
    return `
        <section class="hub-section" aria-labelledby="historial">
            <h2 class="hub-section-title" id="historial">Historial en ${escapeHTML(hub.name)}</h2>
${withLead ? `            <p class="hub-history-lead">${escapeHTML(lead)}</p>
` : ''}            <h3 class="hub-more-title">Eventos por año</h3>
            <ol class="hub-years">${years}
            </ol>${recurring ? `
            <h3 class="hub-more-title">Eventos que se repiten</h3>
            <ul class="hub-recurring">${recurring}
            </ul>` : ''}
        </section>`;
}

/**
 * Página de una provincia.
 * @param {object} hub de buildHubs().provinces
 * @param {{ today: string, provinces: object[] }} context todas las provincias (para enlazar las vecinas)
 */
export function renderProvincePage(hub, { today, provinces, communities = [] }) {
    const intro = hubIntro(hub, today);
    const community = communities.find((other) => other.name === hub.community);
    const trail = [HOME, PROVINCES_INDEX, ...(community ? [{ name: community.name, path: community.path }] : []), { name: hub.name, path: hub.path }];
    const heading = `Eventos de cómic en ${hub.name}`;

    const siblings = provinces
        .filter((other) => other.community === hub.community && other !== hub)
        .map((other) => ({ href: other.path, text: other.name, n: other.upcoming.length }));
    const types = [...new Set(hub.upcoming.map(typeOf).filter(Boolean))]
        .map((type) => ({ href: type.path, text: type.label }));

    const more = `
        <section class="hub-section hub-more" aria-labelledby="mas">
            <h2 class="hub-section-title" id="mas">Más agenda</h2>${siblings.length ? `
            <h3 class="hub-more-title">Otras provincias de ${escapeHTML(hub.community)}</h3>${chipsHTML(siblings, `Provincias de ${hub.community}`)}` : ''}${types.length ? `
            <h3 class="hub-more-title">Estos tipos de evento en toda España</h3>${chipsHTML(types, 'Tipos de evento')}` : ''}
            <p class="hub-more-links">${community ? `<a href="${community.path}">Toda la agenda de ${escapeHTML(community.name)}</a> · ` : ''}<a href="/provincias/">Todas las provincias</a> · <a href="/tipos/">Todos los tipos de evento</a> · <a href="/">Agenda de esta semana</a></p>
        </section>`;

    return renderListingPage({
        path: hub.path,
        title: `Eventos de cómic en ${hub.name}: agenda ${yearsLabel(hub, today)} | ComicPlan`,
        description: truncate(intro.text, MAX_DESCRIPTION),
        indexable: hub.indexable,
        trail,
        events: hub.upcoming.length ? hub.upcoming : hub.recent.slice(0, MAX_RECENT),
        heading,
        caption: hub.community === hub.name ? 'Agenda' : `Agenda · ${hub.community}`,
        intro: intro.html,
        body: eventSections(hub, today, {
            showProvince: false,
            upcomingTitle: `Próximos eventos en ${hub.name}`,
            recentTitle: `Eventos recientes en ${hub.name}`,
            middle: historyHTML(hub)
        }) + more
    });
}

/**
 * Página de una comunidad autónoma con varias provincias: sus provincias, sus próximos
 * eventos (con la provincia de cada uno), su historial y los recientes.
 * @param {object} hub de buildHubs().communities
 * @param {{ today: string, provinces: object[], communities: object[] }} context
 */
export function renderCommunityPage(hub, { today, provinces, communities = [] }) {
    const intro = hubIntro(hub, today);
    const trail = [HOME, PROVINCES_INDEX, { name: hub.name, path: hub.path }];
    const pages = new Map(provinces.map((province) => [province.slug, province]));
    const members = hub.members.filter((member) => pages.has(member.slug)).map((member) => pages.get(member.slug));

    const memberSection = `
        <section class="hub-section" aria-labelledby="provincias">
            <h2 class="hub-section-title" id="provincias">Provincias de ${escapeHTML(hub.name)}</h2>${chipsHTML(members.map((member) => ({ href: member.path, text: member.name, n: member.upcoming.length })), `Provincias de ${hub.name}`)}
        </section>`;
    const others = communities.filter((other) => other !== hub)
        .map((other) => ({ href: other.path, text: other.name, n: other.upcoming.length }));
    const more = `
        <section class="hub-section hub-more" aria-labelledby="mas">
            <h2 class="hub-section-title" id="mas">Más agenda</h2>${others.length ? `
            <h3 class="hub-more-title">Otras comunidades</h3>${chipsHTML(others, 'Comunidades autónomas')}` : ''}
            <p class="hub-more-links"><a href="/provincias/">Todas las provincias</a> · <a href="/tipos/">Todos los tipos de evento</a> · <a href="/">Agenda de esta semana</a></p>
        </section>`;

    return renderListingPage({
        path: hub.path,
        title: `Eventos de cómic en ${hub.name}: agenda ${yearsLabel(hub, today)} | ComicPlan`,
        description: truncate(intro.text, MAX_DESCRIPTION),
        indexable: hub.indexable,
        trail,
        events: hub.upcoming.length ? hub.upcoming : hub.recent.slice(0, MAX_RECENT),
        heading: `Eventos de cómic en ${hub.name}`,
        caption: `Agenda · ${count(hub.members.length, 'provincia', 'provincias')}`,
        intro: intro.html,
        body: memberSection + eventSections(hub, today, {
            showProvince: true,
            upcomingTitle: `Próximos eventos en ${hub.name}`,
            recentTitle: `Eventos recientes en ${hub.name}`,
            middle: historyHTML(hub)
        }) + more
    });
}

/**
 * Página de un tipo de evento.
 * @param {object} hub de buildHubs().types
 * @param {{ today: string, provinces: object[], types: object[] }} context
 */
export function renderTypePage(hub, { today, provinces, types }) {
    const intro = hubIntro(hub, today);
    const trail = [HOME, TYPES_INDEX, { name: hub.label, path: hub.path }];
    const heading = `${hub.heading} en España`;
    const pages = new Set(provinces.map((province) => province.slug));

    const byProvince = provinceCounts(hub.upcoming)
        .filter(([province]) => pages.has(province.slug))
        .map(([province, n]) => ({ href: province.path, text: province.name, n }));
    const otherTypes = types.filter((other) => other !== hub)
        .map((other) => ({ href: other.path, text: other.label, n: other.upcoming.length }));

    const filters = byProvince.length ? `
        <section class="hub-section" aria-labelledby="por-provincia">
            <h2 class="hub-section-title" id="por-provincia">Por provincia</h2>${chipsHTML(byProvince, 'Provincias')}
        </section>` : '';
    const more = `
        <section class="hub-section hub-more" aria-labelledby="mas">
            <h2 class="hub-section-title" id="mas">Más agenda</h2>
            <h3 class="hub-more-title">Otros tipos de evento</h3>${chipsHTML(otherTypes, 'Tipos de evento')}
            <p class="hub-more-links"><a href="/tipos/">Todos los tipos de evento</a> · <a href="/provincias/">Todas las provincias</a> · <a href="/">Agenda de esta semana</a></p>
        </section>`;

    return renderListingPage({
        path: hub.path,
        title: `${hub.heading} en España: agenda ${yearsLabel(hub, today)} | ComicPlan`,
        description: truncate(intro.text, MAX_DESCRIPTION),
        indexable: hub.indexable,
        trail,
        events: hub.upcoming.length ? hub.upcoming : hub.recent.slice(0, MAX_RECENT),
        heading,
        caption: 'Agenda · Toda España',
        intro: intro.html,
        body: filters + eventSections(hub, today, {
            showProvince: true,
            upcomingTitle: hub.upcomingTitle,
            recentTitle: hub.recentTitle
        }) + more
    });
}

/** Índice de provincias, agrupadas por comunidad autónoma. */
export function renderProvincesIndex({ provinces, communities: communityHubs = [] }) {
    const communityPage = new Map(communityHubs.map((hub) => [hub.name, hub]));
    const communities = new Map();
    for (const hub of [...provinces].sort((a, b) => a.name.localeCompare(b.name, 'es'))) {
        if (!communities.has(hub.community)) communities.set(hub.community, []);
        communities.get(hub.community).push(hub);
    }
    const total = provinces.reduce((sum, hub) => sum + hub.upcoming.length, 0);
    const withEvents = provinces.filter((hub) => hub.upcoming.length).length;

    const groups = [...communities.entries()]
        .sort((a, b) => a[0].localeCompare(b[0], 'es'))
        .map(([community, hubs]) => `
            <section class="hub-community">
                <h2 class="hub-community-title">${communityPage.has(community)
        ? `<a href="${communityPage.get(community).path}">${escapeHTML(community)}</a>`
        : escapeHTML(community)}</h2>${chipsHTML(hubs.map((hub) => ({ href: hub.path, text: hub.name, n: hub.upcoming.length })), `Provincias de ${community}`)}
            </section>`).join('');

    // Último año: total y provincias con más actividad
    const lastYear = provinces.reduce((sum, hub) => sum + hub.recent.length, 0);
    const busiest = [...provinces].filter((hub) => hub.recent.length)
        .sort((a, b) => b.recent.length - a.recent.length || a.name.localeCompare(b.name, 'es')).slice(0, 5);
    const summary = lastYear ? `
        <p class="hub-history-lead">En el último año se han celebrado ${count(lastYear, 'evento', 'eventos')} de cómic en ${count(provinces.filter((hub) => hub.recent.length).length, 'provincia', 'provincias')}. Las que más actividad han tenido: ${joinList(busiest.map((hub) => `<a href="${hub.path}">${escapeHTML(hub.name)}</a> (${hub.recent.length})`))}.</p>` : '';

    const description = 'Eventos de cómic por provincia: convenciones, presentaciones, firmas, exposiciones y talleres en toda España, con fechas y direcciones.';
    return renderListingPage({
        path: PROVINCES_INDEX.path,
        title: 'Eventos de cómic por provincia | ComicPlan',
        description,
        indexable: true,
        trail: [HOME, PROVINCES_INDEX],
        events: [],
        heading: 'Eventos de cómic por provincia',
        caption: 'Agenda · Toda España',
        intro: total
            ? `En la agenda hay ${count(total, 'evento', 'eventos')} de cómic en ${count(withEvents, 'provincia', 'provincias')}. Elige la tuya para ver las fechas, los horarios y las direcciones; el número indica los próximos eventos.`
            : 'Elige una provincia para ver sus eventos de cómic, con fechas, horarios y direcciones.',
        body: `${summary}
        <div class="hub-communities">${groups}
        </div>
        <p class="hub-more-links mt-4"><a href="/tipos/">Ver por tipo de evento</a> · <a href="/">Agenda de esta semana</a></p>`
    });
}

/** Índice de tipos de evento. */
export function renderTypesIndex({ types }) {
    const items = types.map((hub) => `
            <li class="hub-type ink-${typeInk(hub.names[0])}">
                <h2 class="hub-type-title"><a href="${hub.path}">${escapeHTML(hub.heading)}</a>${hub.upcoming.length ? ` <span class="hub-chip-count">${hub.upcoming.length}</span>` : ''}</h2>
                <p class="hub-type-about">${escapeHTML(hub.about)}</p>
            </li>`).join('');
    const description = 'Tipos de eventos de cómic en España: convenciones, ferias, presentaciones, firmas, exposiciones, talleres y clubes de lectura.';
    return renderListingPage({
        path: TYPES_INDEX.path,
        title: 'Tipos de eventos de cómic | ComicPlan',
        description,
        indexable: true,
        trail: [HOME, TYPES_INDEX],
        events: [],
        heading: 'Tipos de eventos de cómic',
        caption: 'Agenda · Toda España',
        intro: 'Convenciones, ferias, presentaciones, firmas y mucho más. Elige un tipo de evento para ver los próximos en toda España; el número indica cuántos hay en la agenda.',
        body: `
        <ul class="hub-types">${items}
        </ul>
        <p class="hub-more-links mt-4"><a href="/provincias/">Ver por provincia</a> · <a href="/">Agenda de esta semana</a></p>`
    });
}

/* ------------------------------------------------------------------ */
/* Portada                                                             */
/* ------------------------------------------------------------------ */

// Hueco vacío de index.html que se rellena al publicar
export const EXPLORE_PLACEHOLDER = '<section id="explore" class="explore" aria-labelledby="explore-title" hidden></section>';

/**
 * Bloque "Explora la agenda" de la portada: provincias y tipos con próximos eventos.
 * @returns {string} index.html con el bloque relleno
 */
export function prerenderExplore(html, { provinces, types, communities = [] }) {
    if (!html.includes(EXPLORE_PLACEHOLDER)) throw new Error('index.html: no se encuentra el hueco de "Explora la agenda"');
    const byCount = (a, b) => b.upcoming.length - a.upcoming.length || a.name.localeCompare(b.name, 'es');
    const provinceChips = provinces.filter((hub) => hub.upcoming.length).sort(byCount)
        .map((hub) => ({ href: hub.path, text: hub.name, n: hub.upcoming.length }));
    const typeChips = types.filter((hub) => hub.upcoming.length)
        .map((hub) => ({ href: hub.path, text: hub.label, n: hub.upcoming.length }));
    const communityChips = communities.filter((hub) => hub.upcoming.length).sort(byCount)
        .map((hub) => ({ href: hub.path, text: hub.name, n: hub.upcoming.length }));

    const section = `<section id="explore" class="explore" aria-labelledby="explore-title">
        <div class="container">
            <h2 id="explore-title" class="explore-title">Explora la agenda</h2>
            <div class="explore-group">
                <h3 class="explore-subtitle">Por provincia</h3>${chipsHTML([...provinceChips, { href: '/provincias/', text: 'Todas las provincias' }], 'Provincias')}
            </div>${communityChips.length ? `
            <div class="explore-group">
                <h3 class="explore-subtitle">Por comunidad</h3>${chipsHTML(communityChips, 'Comunidades autónomas')}
            </div>` : ''}
            <div class="explore-group">
                <h3 class="explore-subtitle">Por tipo de evento</h3>${chipsHTML([...typeChips, { href: '/tipos/', text: 'Todos los tipos' }], 'Tipos de evento')}
            </div>
        </div>
    </section>`;
    return html.replace(EXPLORE_PLACEHOLDER, section);
}

/* ------------------------------------------------------------------ */
/* Sitemap                                                             */
/* ------------------------------------------------------------------ */

/** Fecha de la última modificación entre los eventos de una página ("YYYY-MM-DD" o null). */
export function hubLastModified(hub, lastModified) {
    let latest = null;
    for (const event of [...hub.upcoming, ...hub.recent]) {
        const day = lastModified(event);
        if (day && (!latest || day > latest)) latest = day;
    }
    return latest;
}

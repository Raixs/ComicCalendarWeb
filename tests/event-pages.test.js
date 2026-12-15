// Pruebas de las URLs de evento y de la plantilla de página estática.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DOMParser } from 'linkedom';
import { slugify, eventPath, eventIdFromPath } from '../js/modules/slug.js';
import {
    eventTiming, eventStatus, isIndexable, isPast, placeName, googleCalendarUrl, icsContent, renderEventPage,
    renderNotFoundPage, eventPerformers, eventOrganizer
} from '../scripts/lib/event-page.mjs';
import { eventCardHTML } from '../js/modules/event-card.js';

const baseEvent = {
    id: 11583,
    summary: 'Carlos Puerta en Madrid',
    start_date: '2026-12-11 18:00:00',
    end_date: '2026-12-11 19:00:00',
    create_date: '2026-12-03 19:00:28',
    update_date: '2026-12-03 19:00:28',
    province: 'Madrid',
    community: 'Comunidad de Madrid',
    city: 'Madrid',
    type: 'Presentación',
    address: 'La Embajada de los Tebeos, C. de Cáceres, 28, Arganzuela, 28045 Madrid, España',
    description: 'Presentación de Bruce J. Hawker. <a href="https://www.instagram.com/share/BATzSlRKH3">Detalles</a>'
};

describe('slug', () => {
    it('quita tildes, eñes y signos', () => {
        assert.equal(slugify('Salón del Manga de Alhaurín de la Torre'), 'salon-del-manga-de-alhaurin-de-la-torre');
        assert.equal(slugify('Manga & Còmic en Calonge'), 'manga-y-comic-en-calonge');
        assert.equal(slugify('Ñoños: ¿cómic?'), 'nonos-comic');
        assert.equal(slugify('Manga World Jerez [CANCELADO]'), 'manga-world-jerez-cancelado');
    });

    it('limita la longitud cortando por palabra', () => {
        const slug = slugify('Jornadas '.repeat(20));
        assert.ok(slug.length <= 80);
        assert.ok(!slug.endsWith('-'));
        assert.match(slug, /^jornadas(-jornadas)*$/);
    });

    it('ruta e id de vuelta', () => {
        assert.equal(eventPath(baseEvent), '/eventos/carlos-puerta-en-madrid-11583/');
        assert.equal(eventIdFromPath('/eventos/carlos-puerta-en-madrid-11583/'), 11583);
        assert.equal(eventIdFromPath('/eventos/otro-titulo-11583'), 11583);
        assert.equal(eventIdFromPath('/eventos/11583/'), 11583);
        assert.equal(eventIdFromPath('/otra/ruta/'), null);
    });

    it('título vacío', () => {
        assert.equal(eventPath({ id: 7, summary: '¡¿?!' }), '/eventos/evento-7/');
    });
});

describe('eventTiming', () => {
    it('evento con hora en invierno (+01:00)', () => {
        const timing = eventTiming(baseEvent);
        assert.equal(timing.schemaStart, '2026-12-11T18:00:00+01:00');
        assert.equal(timing.schemaEnd, '2026-12-11T19:00:00+01:00');
        assert.equal(timing.timeText, '18:00 a 19:00');
        assert.equal(timing.allDay, false);
    });

    it('evento con hora en verano (+02:00)', () => {
        const timing = eventTiming({ ...baseEvent, start_date: '2026-07-10 17:30:00', end_date: '2026-07-10 19:00:00' });
        assert.equal(timing.schemaStart, '2026-07-10T17:30:00+02:00');
    });

    it('evento de día completo usa solo fechas', () => {
        const timing = eventTiming({ ...baseEvent, start_date: '2027-01-30 00:00:00', end_date: '2027-01-31 23:59:59' });
        assert.equal(timing.schemaStart, '2027-01-30');
        assert.equal(timing.schemaEnd, '2027-01-31');
        assert.equal(timing.timeText, 'Todo el día');
        assert.equal(timing.dateText, '30 al 31 de enero de 2027');
    });
});

describe('reglas de contenido', () => {
    it('estado según el título', () => {
        assert.equal(eventStatus('Manga World Jerez [CANCELADO]').label, 'Cancelado');
        assert.equal(eventStatus('Salón SUSPENDIDO').schema, 'https://schema.org/EventCancelled');
        assert.equal(eventStatus('Feria (aplazada)').label, 'Aplazado');
        assert.equal(eventStatus('Comic Con').schema, 'https://schema.org/EventScheduled');
    });

    it('indexable: futuro y último año', () => {
        assert.equal(isIndexable(baseEvent, '2026-12-06'), true);
        assert.equal(isIndexable({ ...baseEvent, end_date: '2025-12-10 20:00:00' }, '2026-12-06'), true);
        assert.equal(isIndexable({ ...baseEvent, end_date: '2025-09-28 23:59:59' }, '2026-12-06'), false);
    });

    it('pasado', () => {
        assert.equal(isPast(baseEvent, '2026-12-06'), false);
        assert.equal(isPast(baseEvent, '2026-12-12'), true);
    });

    it('nombre del lugar', () => {
        assert.equal(placeName(baseEvent.address, 'Madrid'), 'La Embajada de los Tebeos');
        assert.equal(placeName('C/ Mayor, 3, Madrid', 'Madrid'), 'Madrid');
        assert.equal(placeName('Calle Divino Pastor, 17, Madrid', 'Madrid'), 'Madrid');
        assert.equal(placeName('', 'Segovia'), 'Segovia');
    });
});

describe('calendario', () => {
    it('Google Calendar con hora pasa a UTC', () => {
        const url = new URL(googleCalendarUrl(baseEvent, eventTiming(baseEvent), 'https://comicplan.com/x/', 'Desc'));
        assert.equal(url.searchParams.get('dates'), '20261211T170000Z/20261211T180000Z');
        assert.equal(url.searchParams.get('text'), 'Carlos Puerta en Madrid');
    });

    it('día completo: fin exclusivo al día siguiente', () => {
        const event = { ...baseEvent, start_date: '2026-12-30 00:00:00', end_date: '2026-12-31 23:59:59' };
        const url = new URL(googleCalendarUrl(event, eventTiming(event), 'https://comicplan.com/x/', ''));
        assert.equal(url.searchParams.get('dates'), '20261230/20270101');
        assert.match(icsContent(event, eventTiming(event), 'https://comicplan.com/x/', ''), /DTSTART;VALUE=DATE:20261230\r\nDTEND;VALUE=DATE:20270101/);
    });
});

describe('renderEventPage', () => {
    const render = (event, today = '2026-12-06') =>
        renderEventPage(event, { today, related: [], DOMParserImpl: DOMParser });

    it('incluye título, canonical y datos estructurados válidos', () => {
        const html = render(baseEvent);
        assert.match(html, /<title>Carlos Puerta en Madrid \(2026\) \| ComicPlan<\/title>/);
        assert.match(html, /<link rel="canonical" href="https:\/\/comicplan\.com\/eventos\/carlos-puerta-en-madrid-11583\/">/);
        assert.doesNotMatch(html, /noindex/);
        const json = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)[1];
        const data = JSON.parse(json);
        const event = data['@graph'].find((node) => node['@type'] === 'Event');
        assert.equal(event.startDate, '2026-12-11T18:00:00+01:00');
        assert.equal(event.location.name, 'La Embajada de los Tebeos');
    });

    it('evento antiguo: noindex y sin botones de calendario', () => {
        const html = render({ ...baseEvent, start_date: '2019-03-01 18:00:00', end_date: '2019-03-01 19:00:00' });
        assert.match(html, /<meta name="robots" content="noindex, follow">/);
        assert.match(html, /Este evento ya se ha celebrado/);
        assert.doesNotMatch(html, /Añadir a Google Calendar/);
    });

    it('escapa los textos de la API y limpia la descripción', () => {
        const hostile = {
            ...baseEvent,
            summary: 'Malo </script><img src=x onerror=alert(1)>',
            city: '<b>Madrid</b>',
            description: 'Hola <script>alert(1)</script><a href="javascript:alert(1)">clic</a>'
        };
        const html = render(hostile);
        assert.doesNotMatch(html, /<img src=x/);
        assert.doesNotMatch(html, /<script>alert/);
        assert.doesNotMatch(html, /javascript:alert/);
        assert.match(html, /Malo &lt;\/script&gt;&lt;img/);
        // Dentro del JSON-LD, "<" va escapado para no cerrar la etiqueta
        const json = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)[1];
        assert.doesNotMatch(json, /<\/script/);
        assert.equal(JSON.parse(json)['@graph'][0].name, hostile.summary);
    });
});

describe('integración con la portada', () => {
    it('la tarjeta enlaza a la página del evento y escapa los textos', () => {
        const html = eventCardHTML({ ...baseEvent, summary: '<b>Malo</b>' }, { DOMParserImpl: DOMParser });
        assert.match(html, /<a href="\/eventos\/b-malo-b-11583\/" class="event-title-link">&lt;b&gt;Malo&lt;\/b&gt;<\/a>/);
        assert.doesNotMatch(html, /edit-event-btn/);
        assert.match(eventCardHTML(baseEvent, { isAdmin: true, DOMParserImpl: DOMParser }), /edit-event-btn/);
    });

    it('tarjeta compacta: bloque de fecha, color por tipo y hora', () => {
        const html = eventCardHTML(baseEvent, { DOMParserImpl: DOMParser, currentYear: 2026 });
        assert.match(html, /class="card h-100 event-card ink-cyan"/);
        assert.match(html, /<span class="event-card-weekday">vie<\/span>/);
        assert.match(html, /<span class="event-card-day">11<\/span>/);
        assert.match(html, /<span class="event-card-month">dic<\/span>/);
        assert.match(html, /18:00 – 19:00/);
        assert.match(html, /Madrid<\/p>/);
        // Año abreviado si no es el actual
        assert.match(eventCardHTML(baseEvent, { DOMParserImpl: DOMParser, currentYear: 2027 }), /dic 26/);
    });

    it('tarjeta de varios días muestra el rango', () => {
        const html = eventCardHTML({ ...baseEvent, type: 'Convención', start_date: '2027-01-30 00:00:00', end_date: '2027-01-31 23:59:59' }, { DOMParserImpl: DOMParser });
        assert.match(html, /ink-magenta/);
        assert.match(html, /30 al 31 de enero de 2027/);
    });

    it('la página de evento lleva el menú, el banner de cookies y el script común', () => {
        const html = renderEventPage(baseEvent, { today: '2026-12-06', DOMParserImpl: DOMParser });
        assert.match(html, /<a href="\/#contacto">Contacto<\/a>/);
        assert.match(html, /id="cookie-banner"[^>]*hidden/);
        assert.match(html, /<script type="module" src="\/js\/event-page\.js"><\/script>/);
        // Sin scripts en línea aparte del JSON-LD
        const inline = html.match(/<script(?![^>]*src=)[^>]*>/g) || [];
        assert.deepEqual(inline, ['<script type="application/ld+json">']);
    });

    it('la 404 generada tiene noindex y el script que resuelve eventos', () => {
        const html = renderNotFoundPage();
        assert.match(html, /<meta name="robots" content="noindex">/);
        assert.match(html, /\/js\/not-found\.js/);
        assert.match(html, /id="cookie-banner"/);
    });
});

describe('datos estructurados: autores y organizador', () => {
    const presentation = (summary, extra = {}) => ({ ...baseEvent, summary, type: 'Presentación', ...extra });
    const jsonLd = (event) => {
        const html = renderEventPage(event, { today: '2026-12-06', DOMParserImpl: DOMParser });
        const data = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)[1]);
        return { html, event: data['@graph'].find((node) => node['@type'] === 'Event') };
    };

    it('autores sacados del título', () => {
        assert.deepEqual(eventPerformers(presentation('Paco Roca en Madrid')), ['Paco Roca']);
        assert.deepEqual(eventPerformers(presentation('Pepe Serrano y David Guirao en Zaragoza')), ['Pepe Serrano', 'David Guirao']);
        assert.deepEqual(eventPerformers(presentation('Salvador Larroca, Elena Merino y Ana en Valencia')), ['Salvador Larroca', 'Elena Merino', 'Ana']);
        assert.deepEqual(eventPerformers({ ...presentation('Laura Pérez en Bilbao'), type: 'Firma' }), ['Laura Pérez']);
    });

    it('sin autor si el título no empieza por un nombre o no es presentación/firma', () => {
        assert.deepEqual(eventPerformers(presentation('Presentación Lignit en Figueres')), []);
        assert.deepEqual(eventPerformers(presentation('Semana del Cómic en Fnac en Madrid')), []);
        assert.deepEqual(eventPerformers(presentation('Club de lectura en Sevilla')), []);
        assert.deepEqual(eventPerformers(presentation('Sesión de firmas en Bilbao')), []);
        assert.deepEqual(eventPerformers(presentation('Los Diálogos del Sr. Boliche en Gijón')), []);
        assert.deepEqual(eventPerformers(presentation('ComicMed en Granada')), []);
        assert.deepEqual(eventPerformers(presentation('Sin ciudad')), []);
        assert.deepEqual(eventPerformers({ ...baseEvent, type: 'Convención', summary: 'Japan Weekend en Madrid' }), []);
    });

    it('organiza el local en presentaciones, firmas, clubs y talleres', () => {
        assert.deepEqual(eventOrganizer(baseEvent), { '@type': 'Organization', name: 'La Embajada de los Tebeos' });
        assert.equal(eventOrganizer({ ...baseEvent, address: 'C/ Mayor, 3, Madrid' }), null);
        assert.equal(eventOrganizer({ ...baseEvent, type: 'Convención', address: 'IFEMA Madrid, Av. del Partenón, 5' }), null);
    });

    it('el JSON-LD lleva performer y organizer, y nunca offers', () => {
        const { html, event } = jsonLd(presentation('Pepe Serrano y David Guirao en Madrid'));
        assert.deepEqual(event.performer, [{ '@type': 'Person', name: 'Pepe Serrano' }, { '@type': 'Person', name: 'David Guirao' }]);
        assert.deepEqual(event.organizer, { '@type': 'Organization', name: 'La Embajada de los Tebeos' });
        assert.equal(event.offers, undefined);
        // Los autores también se ven en la página
        assert.match(html, /<dt class="col-sm-3">Autores<\/dt>\s*<dd class="col-sm-9">Pepe Serrano, David Guirao<\/dd>/);
    });

    it('convención sin autores ni organizador conocidos', () => {
        const { event } = jsonLd({ ...baseEvent, type: 'Convención', summary: 'Japan Weekend Madrid' });
        assert.equal(event.performer, undefined);
        assert.equal(event.organizer, undefined);
    });

    it('placeName sigue usando la ciudad si no hay local', () => {
        assert.equal(placeName('C/ Mayor, 3, Madrid', 'Madrid'), 'Madrid');
    });
});

// Pruebas de los eventos que se repiten (scripts/lib/editions.mjs), del historial de las
// provincias y de las otras fechas en las páginas de evento.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DOMParser } from 'linkedom';
import { cleanTitle, editionKey, buildEditionIndex, nextEdition, recurringEvents } from '../scripts/lib/editions.mjs';
import { buildHubs, hubIntro, hubHistory, topCities, renderProvincePage, renderProvincesIndex } from '../scripts/lib/hub-pages.mjs';
import { renderEventPage } from '../scripts/lib/event-page.mjs';

const TODAY = '2026-12-22';
let nextId = 1;
const event = (summary, start, extra = {}) => ({
    id: nextId++, summary, start_date: `${start} 00:00:00`, end_date: `${start} 23:59:59`,
    type: 'Convención', province: 'Zaragoza', community: 'Aragón', city: 'Zaragoza', ...extra
});

describe('ediciones', () => {
    it('la clave ignora año, número de edición, estado, tildes y mayúsculas', () => {
        const key = 'salon-del-comic-de-zaragoza';
        assert.equal(editionKey('Salón del Cómic de Zaragoza'), key);
        assert.equal(editionKey('XV Salón del Cómic de Zaragoza 2025'), key);
        assert.equal(editionKey('Salón del Cómic de Zaragoza (aplazado)'), key);
        assert.equal(editionKey('15ª edición Salón del Cómic de Zaragoza'), key);
        assert.equal(editionKey('[CANCELADO] Salón del cómic de Zaragoza'), key);
        // Un número que forma parte del nombre se queda
        assert.equal(editionKey('Salón 2D de Zaragoza'), 'salon-2d-de-zaragoza');
        assert.notEqual(editionKey('Japan Weekend Madrid'), editionKey('Japan Weekend Barcelona'));
    });

    it('limpia el título sin tocar el resto', () => {
        assert.equal(cleanTitle('[SUSPENDIDA] Pedro Cifuentes en Valencia'), 'Pedro Cifuentes en Valencia');
        assert.equal(cleanTitle('Salón del Cómic de Zaragoza'), 'Salón del Cómic de Zaragoza');
    });

    const z2024 = event('Salón del Cómic de Zaragoza', '2024-12-13');
    const z2025 = event('Salón del Cómic de Zaragoza', '2025-12-12');
    const z2025dup = event('Salón del Cómic de Zaragoza', '2025-12-12');          // repetido de la API
    const z2026 = event('Salón del Cómic de Zaragoza', '2026-12-28');
    const otherProvince = event('Salón del Cómic de Zaragoza', '2026-05-01', { province: 'Huesca' });
    const index = buildEditionIndex([z2025, z2024, z2026, z2025dup, otherProvince]);

    it('otras fechas: sin él, sin repetidos ni otras provincias, por fecha', () => {
        assert.deepEqual(index.othersOf(z2025).map((e) => e.start_date.slice(0, 10)), ['2024-12-13', '2026-12-28']);
        assert.deepEqual(index.othersOf(z2025dup).map((e) => e.id), [z2024.id, z2026.id]);
        assert.deepEqual(index.othersOf(otherProvince), []);
        assert.equal(nextEdition(index.othersOf(z2025), TODAY), z2026);
        assert.equal(nextEdition(index.othersOf(z2026), TODAY), null);
    });

    it('eventos que se repiten: al menos dos años y enlace a la próxima fecha', () => {
        const once = event('Algo que no se repite', '2026-03-01');
        const sameYear = [event('Club de lectura', '2026-02-01'), event('Club de lectura', '2026-03-01')];
        const list = recurringEvents([z2024, z2025, z2026, once, ...sameYear], TODAY);
        assert.equal(list.length, 1);
        assert.deepEqual(
            [list[0].title, list[0].count, list[0].firstYear, list[0].lastYear, list[0].link, list[0].next],
            ['Salón del Cómic de Zaragoza', 3, 2024, 2026, z2026, z2026]);
    });
});

describe('historial de una provincia', () => {
    it('ciudades: une variantes del nombre y descarta otras provincias y las de poco peso', () => {
        const events = [
            ...Array.from({ length: 5 }, (_, i) => event(`A${i}`, '2025-01-01', { province: 'Gipuzkoa', city: 'San Sebastián' })),
            ...Array.from({ length: 4 }, (_, i) => event(`B${i}`, '2025-01-01', { province: 'Gipuzkoa', city: 'Donostia' })),
            ...Array.from({ length: 3 }, (_, i) => event(`C${i}`, '2025-01-01', { province: 'Gipuzkoa', city: 'Irun' })),
            ...Array.from({ length: 2 }, (_, i) => event(`D${i}`, '2025-01-01', { province: 'Gipuzkoa', city: 'Madrid' })),
            event('E', '2025-01-01', { province: 'Gipuzkoa', city: 'Eibar' })
        ];
        assert.deepEqual(topCities(events, 'gipuzkoa'), [{ name: 'San Sebastián', n: 9 }, { name: 'Irun', n: 3 }]);
    });

    it('total, primer año, últimos cinco años, meses y eventos que se repiten', () => {
        const events = [
            ...['2022-11-05', '2023-11-04', '2024-10-12', '2025-11-08', '2026-10-10'].map((d) => event('Salón del Cómic de Zaragoza', d)),
            ...['2019-03-01', '2024-03-02', '2025-06-07', '2026-11-20', '2026-11-21'].map((d, i) => event(`${['Ana', 'Bea', 'Carla', 'Dora', 'Eva'][i]} en Zaragoza`, d, { type: 'Presentación' }))
        ];
        const history = hubHistory(events, TODAY, 'zaragoza');
        assert.equal(history.total, 10);
        assert.equal(history.firstYear, 2019);
        assert.deepEqual(history.perYear, [
            { year: 2022, n: 1 }, { year: 2023, n: 1 }, { year: 2024, n: 2 }, { year: 2025, n: 2 }, { year: 2026, n: 3 }
        ]);
        // Empates: primero el mes que va antes en el año
        assert.deepEqual(history.topMonths, ['noviembre', 'marzo', 'octubre']);
        assert.deepEqual(history.cities, [{ name: 'Zaragoza', n: 10 }]);
        assert.equal(history.recurring[0].title, 'Salón del Cómic de Zaragoza');
        assert.equal(history.recurring[0].count, 5);
    });

    const events = [
        ...['2022-11-05', '2023-11-04', '2024-11-09', '2025-11-08'].map((d) => event('Salón del Cómic de Zaragoza', d)),
        ...['2026-03-01', '2026-04-01', '2026-05-02', '2026-06-03', '2026-07-04', '2026-09-05'].map((d, i) => event(`Firma ${i}`, d, { type: 'Firma' })),
        event('Muy antiguo', '2012-02-02', { type: 'Firma' })
    ];
    const hubs = buildHubs(events, TODAY);
    const zaragoza = hubs.provinces.find((hub) => hub.slug === 'zaragoza');

    it('sin eventos próximos, la entrada resume el historial', () => {
        const intro = hubIntro(zaragoza, TODAY);
        assert.equal(intro.html,
            'Ahora mismo no hay eventos de cómic anunciados en Zaragoza, pero nuestro calendario recoge 11 eventos desde 2012, la mayoría en Zaragoza. Los meses con más actividad suelen ser noviembre, febrero y marzo. Abajo tienes los que se repiten y los más recientes.');
        assert.match(intro.text, /^Eventos de cómic en Zaragoza: 11 desde 2012, la mayoría en Zaragoza\./);
        assert.ok(intro.text.length <= 160);
    });

    it('la página lleva el historial con barras por año y los que se repiten', () => {
        const html = renderProvincePage(zaragoza, { today: TODAY, ...hubs });
        assert.match(html, /<h2 class="section-title" id="historial">Historial en Zaragoza<\/h2>/);
        assert.match(html, /<span class="hub-year-label">2025<\/span>/);
        assert.match(html, /<span style="width: 100%"><\/span>/);
        assert.match(html, /<span class="hub-year-n">6 eventos<\/span>/);
        assert.match(html, /Salón del Cómic de Zaragoza<\/a>\s*<span class="event-row-meta">4 ediciones · 2022–2025<\/span>/);
        // El resumen ya va en la entrada: no se repite en la sección
        assert.doesNotMatch(html, /<p class="page-lead">/);
    });

    it('el índice de provincias resume el último año', () => {
        const html = renderProvincesIndex(hubs);
        assert.match(html, /En el último año se han celebrado 6 eventos de cómic en 1 provincia\. Las que más actividad han tenido: <a href="\/provincias\/zaragoza\/">Zaragoza<\/a> \(6\)\./);
    });
});

describe('página de evento', () => {
    const z2024 = event('Salón del Cómic de Zaragoza', '2024-12-13');
    const z2025 = event('Salón del Cómic de Zaragoza', '2025-12-12');
    const z2026 = event('Salón del Cómic de Zaragoza', '2026-12-28');
    const { othersOf } = buildEditionIndex([z2024, z2025, z2026]);
    const render = (e) => {
        const others = othersOf(e);
        return renderEventPage(e, { today: TODAY, DOMParserImpl: DOMParser, editions: { others, next: nextEdition(others, TODAY) } });
    };

    it('evento pasado con nueva fecha: lo avisa y enlaza', () => {
        const html = render(z2025);
        assert.match(html, /Este evento ya se ha celebrado\. <strong>Ya hay nueva fecha:<\/strong> <a href="\/eventos\/salon-del-comic-de-zaragoza-\d+\/">Salón del Cómic de Zaragoza, 28 de diciembre de 2026<\/a>\./);
    });

    it('otras fechas, de la más reciente a la más antigua', () => {
        const html = render(z2025);
        assert.match(html, /<h2 class="section-title" id="other-dates-title">Otras fechas de este evento<\/h2>/);
        const dates = [...html.matchAll(/class="event-row-title" href="[^"]+">([^<]+)<\/a>\s*<span class="event-row-meta"><span class="visually-hidden">([^<]+) · <\/span>([^<]+)</g)].map((m) => `${m[2]} | ${m[1]} | ${m[3]}`);
        assert.deepEqual(dates, [
            '28 de diciembre de 2026 | Salón del Cómic de Zaragoza | Próximamente · Convención · Todo el día · Zaragoza',
            '13 de diciembre de 2024 | Salón del Cómic de Zaragoza | Convención · Todo el día · Zaragoza'
        ]);
    });

    it('sin otras fechas, ni aviso ni sección', () => {
        const html = renderEventPage(z2024, { today: TODAY, DOMParserImpl: DOMParser });
        assert.match(html, /Este evento ya se ha celebrado\. <a href="\/">Mira los próximos eventos<\/a>\./);
        assert.doesNotMatch(html, /Otras fechas de este evento/);
    });
});

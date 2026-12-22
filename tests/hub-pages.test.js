// Pruebas de las páginas por provincia y por tipo (scripts/lib/hub-pages.mjs).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DOMParser } from 'linkedom';
import {
    provinceOf, typeOf, dedupe, buildHubs, hubIntro, joinList, renderProvincePage, renderTypePage,
    renderProvincesIndex, renderTypesIndex, prerenderExplore, hubLastModified, MIN_RECENT_EVENTS
} from '../scripts/lib/hub-pages.mjs';
import { renderEventPage } from '../scripts/lib/event-page.mjs';

const indexHTML = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const TODAY = '2026-12-19';

let nextId = 1;
const event = (summary, start, end, extra = {}) => ({
    id: nextId++, summary, start_date: start, end_date: end,
    type: 'Presentación', province: 'Madrid', community: 'Comunidad de Madrid', city: 'Madrid', ...extra
});

const events = [
    event('Paco Roca en Madrid', '2026-12-20 18:00:00', '2026-12-20 19:00:00'),
    event('Firma en Móstoles', '2027-01-10 12:00:00', '2027-01-10 14:00:00', { type: 'Firma', city: 'Móstoles' }),
    event('Salón en curso', '2026-12-18 00:00:00', '2026-12-21 23:59:59', { type: 'Convención' }),
    event('Ya pasó en Madrid', '2026-11-26 19:00:00', '2026-11-26 20:00:00'),
    event('Hace dos años', '2024-11-26 19:00:00', '2024-11-26 20:00:00'),
    event('Salón del Cómic', '2027-04-02 00:00:00', '2027-04-05 23:59:59', { type: 'Convención', province: 'Barcelona', community: 'Cataluña', city: 'Barcelona' }),
    event('Pasado en Girona', '2026-10-01 18:00:00', '2026-10-01 19:00:00', { province: 'Girona', community: 'Cataluña', city: 'Girona' }),
    event('Pasado en Girona 2', '2026-09-01 18:00:00', '2026-09-01 19:00:00', { province: 'Girona', community: 'Cataluña', city: 'Girona' }),
    event('Charla en Vitoria', '2026-12-28 18:00:00', '2026-12-28 19:00:00', { type: 'Otro', province: 'Araba', community: 'País Vasco', city: 'Vitoria-Gasteiz' }),
    event('Online', '2026-12-28 18:00:00', '2026-12-28 19:00:00', { province: 'Online', community: 'Online', city: 'Online' })
];
const hubs = buildHubs(events, TODAY);
const madrid = hubs.provinces.find((hub) => hub.slug === 'madrid');
const girona = hubs.provinces.find((hub) => hub.slug === 'girona');
const convenciones = hubs.types.find((hub) => hub.slug === 'convenciones');
const ldJSON = (html) => JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)[1]);

describe('provincias y tipos', () => {
    it('reconoce provincias, también con otros nombres', () => {
        assert.equal(provinceOf({ province: 'Madrid' }).path, '/provincias/madrid/');
        assert.equal(provinceOf({ province: 'A Coruña' }).slug, 'a-coruna');
        assert.equal(provinceOf({ province: 'Araba' }).name, 'Álava');
        assert.equal(provinceOf({ province: 'santa cruz de tenerife' }).name, 'Santa Cruz de Tenerife');
        assert.equal(provinceOf({ province: 'Online' }), null);
        assert.equal(provinceOf({ province: 'Nacional' }), null);
        assert.equal(provinceOf({}), null);
    });

    it('agrupa "Otro", "Otros" y "Evento" en la misma página', () => {
        assert.equal(typeOf({ type: 'Convención' }).path, '/tipos/convenciones/');
        assert.equal(typeOf({ type: 'Club de lectura' }).slug, 'clubes-de-lectura');
        for (const type of ['Otros', 'Otro', 'Evento']) assert.equal(typeOf({ type }).slug, 'otros');
        assert.equal(typeOf({ type: 'Desconocido' }), null);
    });

    it('quita los repetidos (mismo título, día y provincia) y deja el de id más bajo', () => {
        const a = { id: 5, summary: 'Paco Roca en Madrid', start_date: '2026-12-20 18:00:00', province: 'Madrid' };
        const b = { ...a, id: 9, summary: 'Paco  Roca en Madrid ', start_date: '2026-12-20 19:00:00' };
        const c = { ...a, id: 7, province: 'Toledo' };
        assert.deepEqual(dedupe([b, a, c]).map((e) => e.id), [5, 7]);
    });

    it('une la lista con comas e "y"', () => {
        assert.equal(joinList(['a']), 'a');
        assert.equal(joinList(['a', 'b']), 'a y b');
        assert.equal(joinList(['a', 'b', 'c']), 'a, b y c');
    });
});

describe('buildHubs', () => {
    it('una página por provincia y por tipo con eventos', () => {
        assert.deepEqual(hubs.provinces.map((hub) => hub.slug), ['alava', 'barcelona', 'girona', 'madrid']);
        assert.deepEqual(hubs.types.map((hub) => hub.slug), ['convenciones', 'presentaciones', 'firmas', 'otros']);
    });

    it('próximos (también los que están en curso) y recientes del último año', () => {
        assert.deepEqual(madrid.upcoming.map((e) => e.summary), ['Salón en curso', 'Paco Roca en Madrid', 'Firma en Móstoles']);
        assert.deepEqual(madrid.recent.map((e) => e.summary), ['Ya pasó en Madrid']);
    });

    it('indexable con eventos próximos o con suficientes en el último año', () => {
        assert.equal(madrid.indexable, true);
        assert.equal(girona.upcoming.length, 0);
        assert.equal(girona.recent.length, 2);
        assert.equal(girona.indexable, 2 >= MIN_RECENT_EVENTS);
        assert.equal(girona.indexable, false);
    });

    it('páginas de provincia y de tipo de un evento', () => {
        // Madrid es una comunidad de una sola provincia: sin página de comunidad
        assert.deepEqual(hubs.hubsOf(events[0]), {
            province: { name: 'Madrid', path: '/provincias/madrid/' },
            community: null,
            type: { name: 'Presentaciones', heading: 'Presentaciones de cómic', path: '/tipos/presentaciones/' }
        });
        assert.equal(hubs.hubsOf(events[8]).province.name, 'Álava');
        assert.equal(hubs.hubsOf(events[8]).type.path, '/tipos/otros/');
        assert.deepEqual(hubs.hubsOf(events[9]).province, null);
    });

    it('fecha de modificación: la más reciente de sus eventos', () => {
        const lastmod = hubLastModified(madrid, (e) => (e.summary === 'Firma en Móstoles' ? '2026-12-15' : '2026-12-01'));
        assert.equal(lastmod, '2026-12-15');
        assert.equal(hubLastModified({ upcoming: [], recent: [] }, () => '2026-12-01'), null);
    });
});

describe('textos', () => {
    it('provincia con próximos: recuento por tipo y la próxima cita', () => {
        const intro = hubIntro(madrid, TODAY);
        assert.match(intro.html, /En la agenda hay 3 eventos de cómic en Madrid: 1 convención, 1 presentación y 1 firma\./);
        assert.match(intro.html, /Ya ha empezado <a href="\/eventos\/salon-en-curso-\d+\/">Salón en curso<\/a>, del 18 al 21 de diciembre de 2026 en Madrid\./);
        assert.ok(intro.text.length <= 160);
    });

    it('provincia sin próximos', () => {
        assert.equal(hubIntro(girona, TODAY).html,
            'Ahora mismo no hay eventos de cómic anunciados en Girona, pero nuestro calendario recoge 2 eventos desde 2026, la mayoría en Girona. Abajo tienes los más recientes.');
    });

    it('tipo: descripción, recuento y provincias', () => {
        const intro = hubIntro(convenciones, TODAY);
        assert.match(intro.html, /^Salones, convenciones y festivales/);
        assert.match(intro.html, /En la agenda hay 2 convenciones en 2 provincias\./);
        assert.match(intro.text, /^Convenciones de cómic en España: 2 convenciones en la agenda \(2 provincias\)\./);
    });
});

describe('renderProvincePage', () => {
    const html = renderProvincePage(madrid, { today: TODAY, ...hubs });

    it('título, canonical, indexable y datos estructurados', () => {
        assert.match(html, /<title>Eventos de cómic en Madrid: agenda 2026–2027 \| ComicPlan<\/title>/);
        assert.match(html, /<link rel="canonical" href="https:\/\/comicplan\.com\/provincias\/madrid\/">/);
        assert.doesNotMatch(html, /noindex/);
        assert.match(html, /<h1 class="hub-heading">Eventos de cómic en Madrid<\/h1>/);

        const graph = ldJSON(html)['@graph'];
        const page = graph.find((node) => node['@type'] === 'CollectionPage');
        assert.equal(page.mainEntity.numberOfItems, 3);
        assert.match(page.mainEntity.itemListElement[0].url, /^https:\/\/comicplan\.com\/eventos\/salon-en-curso-\d+\/$/);
        const crumbs = graph.find((node) => node['@type'] === 'BreadcrumbList').itemListElement;
        assert.deepEqual(crumbs.map((item) => item.item), [
            'https://comicplan.com/', 'https://comicplan.com/provincias/', 'https://comicplan.com/provincias/madrid/'
        ]);
    });

    it('agrupa por mes; lo que está en curso va en el mes de hoy', () => {
        assert.match(html, /<h3 class="hub-month-title" id="mes-2026-12">Diciembre 2026<\/h3>/);
        assert.match(html, /<h3 class="hub-month-title" id="mes-2027-01">Enero 2027<\/h3>/);
        assert.match(html, /En curso · Convención · 18 al 21 de diciembre de 2026 · Madrid/);
        assert.match(html, /<span class="hub-date-month">ene 27<\/span>/);
        assert.match(html, /Eventos recientes en Madrid/);
        assert.doesNotMatch(html, /Hace dos años/);
    });

    it('lleva el menú, el banner de cookies, el script común y la fuente de la agenda', () => {
        assert.match(html, /<a href="\/provincias\/">Provincias<\/a>/);
        assert.match(html, /id="cookie-banner"[^>]*hidden/);
        assert.match(html, /<script type="module" src="\/js\/event-page\.js"><\/script>/);
        assert.match(html, /family=Archivo/);
        const inline = html.match(/<script(?![^>]*src=)[^>]*>/g) || [];
        assert.deepEqual(inline, ['<script type="application/ld+json">']);
    });

    it('sin eventos suficientes: noindex', () => {
        assert.match(renderProvincePage(girona, { today: TODAY, ...hubs }), /<meta name="robots" content="noindex, follow">/);
    });

    it('enlaza las otras provincias de la comunidad', () => {
        const barcelona = hubs.provinces.find((hub) => hub.slug === 'barcelona');
        const page = renderProvincePage(barcelona, { today: TODAY, ...hubs });
        assert.match(page, /Otras provincias de Cataluña/);
        assert.match(page, /<a class="hub-chip is-quiet" href="\/provincias\/girona\/">Girona<\/a>/);
    });

    it('escapa los textos de la API', () => {
        const hostile = buildHubs([
            event('Malo </script><img src=x onerror=alert(1)>', '2026-12-20 18:00:00', '2026-12-20 19:00:00', { city: '<b>X</b>' })
        ], TODAY);
        const page = renderProvincePage(hostile.provinces[0], { today: TODAY, ...hostile });
        assert.doesNotMatch(page, /<img src=x/);
        assert.doesNotMatch(page, /<b>X<\/b>/);
        assert.match(page, /Malo &lt;\/script&gt;&lt;img/);
        assert.doesNotMatch(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(page)[1], /<\/script/);
    });
});

describe('renderTypePage e índices', () => {
    it('página de tipo con filtro por provincia', () => {
        const html = renderTypePage(convenciones, { today: TODAY, ...hubs });
        assert.match(html, /<title>Convenciones de cómic en España: agenda 2026–2027 \| ComicPlan<\/title>/);
        assert.match(html, /<a class="hub-chip" href="\/provincias\/barcelona\/">Barcelona <span class="hub-chip-count">1<\/span><\/a>/);
        assert.match(html, /Próximas convenciones/);
        // Muestra también la provincia (la lista es de toda España)
        assert.match(html, /Convención · 2 al 5 de abril de 2027 · Barcelona/);
        assert.match(html, /Otros tipos de evento/);
    });

    it('índice de provincias por comunidad e índice de tipos', () => {
        const provinces = renderProvincesIndex(hubs);
        assert.match(provinces, /<h2 class="hub-community-title"><a href="\/comunidades\/cataluna\/">Cataluña<\/a><\/h2>/);
        assert.match(provinces, /<h2 class="hub-community-title">Comunidad de Madrid<\/h2>/);
        assert.match(provinces, /En la agenda hay 5 eventos de cómic en 3 provincias/);
        assert.match(provinces, /<link rel="canonical" href="https:\/\/comicplan\.com\/provincias\/">/);
        const types = renderTypesIndex(hubs);
        assert.match(types, /<li class="hub-type ink-magenta">/);
        assert.match(types, /<a href="\/tipos\/otros\/">Otros eventos de cómic<\/a>/);
    });
});

describe('portada y páginas de evento', () => {
    it('rellena "Explora la agenda" en la portada', () => {
        const html = prerenderExplore(indexHTML, hubs);
        assert.doesNotMatch(html, /id="explore"[^>]*hidden/);
        assert.match(html, /<a class="hub-chip" href="\/provincias\/madrid\/">Madrid <span class="hub-chip-count">3<\/span><\/a>/);
        assert.match(html, /<a class="hub-chip" href="\/provincias\/">Todas las provincias<\/a>/);
        assert.match(html, /<a class="hub-chip" href="\/tipos\/convenciones\/">Convenciones <span class="hub-chip-count">2<\/span><\/a>/);
        // Las provincias sin próximos no salen en la portada
        assert.doesNotMatch(html, /\/provincias\/girona\//);
        assert.throws(() => prerenderExplore('<html></html>', hubs), /Explora la agenda/);
    });

    it('la página de evento enlaza su provincia y su tipo', () => {
        const html = renderEventPage(events[0], { today: TODAY, DOMParserImpl: DOMParser, hubs: hubs.hubsOf(events[0]), related: [events[1]], relatedTitle: 'Próximos eventos en Madrid' });
        assert.match(html, /<li class="breadcrumb-item"><a href="\/provincias\/madrid\/">Madrid<\/a><\/li>/);
        assert.match(html, /<a class="badge text-bg-secondary text-decoration-none" href="\/tipos\/presentaciones\/"/);
        assert.match(html, /<a href="\/provincias\/madrid\/" class="fw-bold">Todos los eventos de cómic en Madrid<\/a>/);
        const crumbs = ldJSON(html)['@graph'].find((node) => node['@type'] === 'BreadcrumbList').itemListElement;
        assert.deepEqual(crumbs.map((item) => item.position + ' ' + item.name), ['1 Inicio', '2 Madrid', '3 Paco Roca en Madrid']);
    });

    it('sin provincia conocida, la ruta de navegación sigue como antes', () => {
        const html = renderEventPage(events[9], { today: TODAY, DOMParserImpl: DOMParser, hubs: hubs.hubsOf(events[9]) });
        assert.match(html, /<li class="breadcrumb-item">Online<\/li>/);
        const crumbs = ldJSON(html)['@graph'].find((node) => node['@type'] === 'BreadcrumbList').itemListElement;
        assert.equal(crumbs.length, 2);
    });
});

// Pruebas de las piezas comunes (js/modules/components/): la portada, las páginas generadas y el
// modal deben usar las mismas, para que un cambio se vea en todas partes.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DOMParser } from 'linkedom';
import { siteHeader, siteFooter } from '../js/modules/components/layout.js';
import { chipsHTML, dateBlockHTML, eventRowHTML, pageHeaderHTML, statusTagHTML, typeTagHTML } from '../js/modules/components/pieces.js';
import { eventSheetHTML } from '../js/modules/components/event-sheet.js';
import { CONFIG, HOME_META } from '../js/config.js';
import { applyHomeLayout } from '../scripts/lib/home-layout.mjs';
import { renderEventPage, renderNotFoundPage } from '../scripts/lib/event-page.mjs';
import { buildHubs, renderProvincesIndex } from '../scripts/lib/hub-pages.mjs';

const TODAY = '2026-12-23';
const event = {
    id: 5, summary: 'Salón del Cómic', type: 'Convención', city: 'Getafe', province: 'Madrid', community: 'Comunidad de Madrid',
    address: 'C/ Mayor, 1', description: 'Hola', start_date: '2027-01-30 00:00:00', end_date: '2027-01-31 23:59:59',
    update_date: '2026-12-01 10:00:00'
};
const indexHTML = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const home = applyHomeLayout(indexHTML);
const eventPage = renderEventPage(event, { today: TODAY, DOMParserImpl: DOMParser });
const provinces = renderProvincesIndex(buildHubs([event], TODAY));
const notFound = renderNotFoundPage();

const parse = (html) => new DOMParser().parseFromString(html, 'text/html');
const links = (html, selector) => [...parse(html).querySelectorAll(`${selector} a`)].map((a) => `${a.textContent.trim()} ${a.getAttribute('href')}`);

describe('estructura común', () => {
    it('todas las páginas llevan el mismo menú', () => {
        const expected = links(eventPage, '.site-nav');
        assert.ok(expected.includes('Provincias /provincias/'));
        assert.deepEqual(links(provinces, '.site-nav'), expected);
        assert.deepEqual(links(notFound, '.site-nav'), expected);
        // La portada añade solo la opción de cerrar sesión, oculta
        assert.deepEqual(links(home, '.site-nav'), [...expected, 'Cerrar sesión #']);
    });

    it('todas las páginas llevan el mismo pie', () => {
        const expected = links(eventPage, '.site-footer');
        assert.deepEqual(links(provinces, '.site-footer'), expected);
        assert.deepEqual(links(notFound, '.site-footer'), expected);
        assert.deepEqual(links(home, '.site-footer'), [...expected, 'Acceso de colaboradores #']);
    });

    it('marca la sección actual del menú', () => {
        const current = (html) => [...parse(html).querySelectorAll('.site-nav [aria-current]')].map((a) => a.textContent);
        assert.deepEqual(current(home), ['Agenda']);
        assert.deepEqual(current(provinces), ['Provincias']);
        assert.deepEqual(current(eventPage), []);
    });

    it('cada enlace /#… del menú y el pie abre un modal que existe', () => {
        const hashes = [...`${siteHeader()}${siteFooter()}`.matchAll(/href="\/(#[\w-]+)"/g)].map((m) => m[1]);
        assert.ok(hashes.length > 0);
        for (const hash of hashes) {
            assert.ok(Object.values(CONFIG.MODAL_IDS).includes(CONFIG.MODAL_HASHES[hash]), hash);
        }
    });
});

describe('portada', () => {
    it('rellena todos los huecos de index.html', () => {
        assert.doesNotMatch(home, /<!-- pieza:/);
        assert.ok(home.includes(`<title>${HOME_META.title}</title>`));
        assert.match(home, /<link rel="canonical" href="https:\/\/comicplan\.com\/">/);
        assert.match(home, /<h1 class="headline headline-page">/);
        // Lo que buscan app.js y ui.js
        for (const id of ['login-item', 'logout-item', 'logout-link', 'upload-item', 'last-updated', 'events-heading', 'cookie-banner']) {
            assert.equal(home.split(`id="${id}"`).length, 2, id);
        }
    });

    it('avisa si falta un hueco o si hay uno desconocido', () => {
        assert.throws(() => applyHomeLayout(indexHTML.replace('<!-- pieza:pie -->', '')), /pieza:pie/);
        assert.throws(() => applyHomeLayout(`${indexHTML}<!-- pieza:otra -->`), /otra/);
    });
});

describe('piezas de contenido', () => {
    it('bloque de fecha: con el año solo si no es el actual', () => {
        const date = { year: 2027, month: 0, day: 30 };
        assert.match(dateBlockHTML(date, { currentYear: 2026 }), /sáb<[\s\S]*>30<[\s\S]*>ene 27</);
        assert.match(dateBlockHTML(date, { currentYear: 2027 }), />ene</);
    });

    it('fila de evento: color, rango, provincia y evento pasado', () => {
        const row = eventRowHTML(event, { today: TODAY, showProvince: true });
        assert.match(row, /class="event-row ink-magenta"/);
        assert.match(row, /Convención · 30 al 31 de enero de 2027 · Getafe, Madrid/);
        assert.match(eventRowHTML(event, { today: '2027-02-01' }), /class="event-row ink-magenta is-past"/);
    });

    it('escapan los textos', () => {
        const bad = '<img src=x>';
        const html = [
            pageHeaderHTML({ caption: bad, captionLink: { href: '/', title: bad }, heading: bad }),
            typeTagHTML(bad), statusTagHTML(bad), chipsHTML([{ href: '/', text: bad, n: 1 }], bad),
            eventRowHTML({ ...event, summary: bad, type: bad, city: bad, province: bad }, { today: TODAY, showProvince: true, note: bad })
        ].join('');
        assert.doesNotMatch(html, /<img/);
    });
});

describe('ficha de evento', () => {
    const sheet = (overrides = {}, options = {}) =>
        eventSheetHTML({ ...event, ...overrides }, { today: TODAY, pageUrl: 'https://comicplan.com/eventos/x-5/', DOMParserImpl: DOMParser, ...options });

    it('varios días: dos bloques de fecha; un día: uno', () => {
        assert.equal(sheet().split('date-block-lg').length - 1, 2);
        assert.equal(sheet({ end_date: '2027-01-30 23:59:59' }).split('date-block-lg').length - 1, 1);
    });

    it('la página usa la misma ficha que el modal; el modal añade tipo y estado', () => {
        const html = sheet({}, { pageUrl: 'https://comicplan.com/eventos/salon-del-comic-5/' });
        // DTSTAMP del .ics lleva la hora de generación
        const clean = (text) => text.replace(/DTSTAMP%3A\w+/g, '');
        assert.ok(clean(eventPage).includes(clean(html)));
        assert.match(sheet({}, { showTags: true }), /<span class="type-tag ink-magenta">Convención<\/span>/);
        assert.match(sheet({ summary: 'Salón [CANCELADO]' }, { showTags: true }), /Cancelado/);
    });

    it('evento pasado: aviso y sin botones de calendario', () => {
        const html = sheet({}, { today: '2027-02-10' });
        assert.match(html, /Este evento ya se ha celebrado/);
        assert.doesNotMatch(html, /Google Calendar/);
    });
});

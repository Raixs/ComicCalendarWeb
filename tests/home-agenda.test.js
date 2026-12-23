// Pruebas de la agenda escrita en el HTML de la portada durante la publicación.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { prerenderAgenda } from '../scripts/lib/home-agenda.mjs';
import { agendaParts, agendaViews, agendaEvents } from '../js/modules/week-agenda.js';

const indexHTML = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const event = (id, summary, start, end, extra = {}) => ({
    id, summary, start_date: start, end_date: end, type: 'Presentación', province: 'Madrid', city: 'Madrid', ...extra
});

// Lunes 14 de diciembre de 2026, 10:00 en Madrid
const MONDAY = '2026-12-14 10:00:00';
const events = [
    event(1, 'Ya terminado en Madrid', '2026-12-13 18:00:00', '2026-12-13 19:00:00'),
    event(2, 'Paco Roca en Madrid', '2026-12-15 18:00:00', '2026-12-15 19:00:00'),
    event(3, 'Salón del Cómic', '2026-12-18 00:00:00', '2026-12-20 23:59:59', { type: 'Convención', province: 'Barcelona', city: 'Barcelona' }),
    event(4, 'Muy lejos en Madrid', '2027-02-01 18:00:00', '2027-02-01 19:00:00')
];

describe('agendaEvents', () => {
    it('solo los no terminados dentro de las pestañas', () => {
        assert.deepEqual(agendaEvents(events, MONDAY).map((e) => e.id), [2, 3]);
    });
});

describe('agendaParts', () => {
    it('pinta pestañas, provincias, barra de días y días con enlaces', () => {
        const views = agendaViews(MONDAY);
        const parts = agendaParts({ views, current: views[0], events: agendaEvents(events, MONDAY), now: MONDAY });
        assert.equal(parts.range, '14–20 de diciembre');
        assert.match(parts.tabs, /class="agenda-tab active" data-view="week"/);
        assert.match(parts.filters, /Toda España <span class="chip-count">2<\/span>/);
        assert.match(parts.daybar, /data-day="2026-12-15"/);
        assert.match(parts.days, /<a href="\/eventos\/paco-roca-en-madrid-2\/" class="event-title-link agenda-title"/);
        assert.match(parts.days, /Hasta el 20/);
    });

    it('filtra por provincia', () => {
        const views = agendaViews(MONDAY);
        const parts = agendaParts({ views, current: views[0], events: agendaEvents(events, MONDAY), now: MONDAY, province: 'Barcelona' });
        assert.doesNotMatch(parts.days, /Paco Roca/);
        assert.match(parts.days, /Salón del Cómic/);
    });
});

describe('prerenderAgenda', () => {
    it('escribe la agenda en index.html y la deja visible', () => {
        const { html, count } = prerenderAgenda(indexHTML, events, MONDAY);
        assert.equal(count, 2);
        assert.match(html, /<section id="week-agenda" class="agenda" aria-labelledby="agenda-title" data-prerendered="1" data-loaded="1">/);
        assert.match(html, /<h2 id="agenda-title" class="headline agenda-range">14–20 de diciembre/);
        assert.match(html, /href="\/eventos\/paco-roca-en-madrid-2\/"/);
        assert.doesNotMatch(html, /Ya terminado/);
        assert.doesNotMatch(html, /Muy lejos/);
    });

    it('en viernes abre en "Este fin de semana"', () => {
        const { html } = prerenderAgenda(indexHTML, events, '2026-12-18 09:00:00');
        assert.match(html, /class="agenda-tab active" data-view="weekend"/);
        assert.match(html, /18–20 de diciembre/);
    });

    it('sin eventos en el periodo deja la sección como estaba (oculta)', () => {
        const { html, count } = prerenderAgenda(indexHTML, [events[3]], MONDAY);
        assert.equal(count, 0);
        assert.equal(html, indexHTML);
    });

    it('escapa los textos de la API', () => {
        const { html } = prerenderAgenda(indexHTML, [event(9, '<img src=x onerror=alert(1)> en Madrid', '2026-12-15 18:00:00', '2026-12-15 19:00:00')], MONDAY);
        assert.doesNotMatch(html, /<img src=x/);
        assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
    });
});

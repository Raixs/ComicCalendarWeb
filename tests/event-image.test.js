// Pruebas de la imagen para compartir de los eventos futuros (scripts/lib/event-image.mjs).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DOMParser } from 'linkedom';
import {
    hasEventImage, cleanTitle, titleSize, sameName, placeLines, dateLayout, imageAltText, createEventImageRenderer
} from '../scripts/lib/event-image.mjs';
import { renderEventPage } from '../scripts/lib/event-page.mjs';

const TODAY = '2026-12-19';
const event = {
    id: 11631,
    summary: 'Luis Davila en Vigo',
    type: 'Presentación',
    start_date: '2026-12-22 18:00:00',
    end_date: '2026-12-22 19:00:00',
    city: 'Vigo',
    province: 'Pontevedra',
    community: 'Galicia',
    address: 'Banda Deseñada, Rúa Portela, 3, 36205 Vigo, Pontevedra, España',
    description: 'Presentación y firmas de O bicheiro.'
};
const ldJSON = (html) => JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)[1]);
const meta = (html, name) => new RegExp(`<meta (?:property|name)="${name}" content="([^"]*)">`).exec(html)?.[1];

describe('reglas de la imagen', () => {
    it('solo los eventos que aún no han terminado llevan imagen', () => {
        assert.equal(hasEventImage(event, TODAY), true);
        assert.equal(hasEventImage({ ...event, start_date: '2026-12-18 00:00:00', end_date: '2026-12-20 23:59:59' }, TODAY), true);
        assert.equal(hasEventImage({ ...event, start_date: '2026-12-18 18:00:00', end_date: '2026-12-18 19:00:00' }, TODAY), false);
    });

    it('quita la marca de estado del título', () => {
        assert.equal(cleanTitle('[CANCELADO] José Luis Ágreda en Madrid'), 'José Luis Ágreda en Madrid');
        assert.equal(cleanTitle('Rafa Sandoval en Sevilla (aplazado)'), 'Rafa Sandoval en Sevilla');
        assert.equal(cleanTitle('Suspendida: Feria del Cómic'), 'Feria del Cómic');
        assert.equal(cleanTitle('Salón del Manga'), 'Salón del Manga');
    });

    it('el título encoge con la longitud', () => {
        assert.equal(titleSize('Luis Davila en Vigo'), 104);
        assert.equal(titleSize('Salón del Cómic y Manga de Castilla y León'), 84);
        assert.equal(titleSize('Damián Campanario, Miguelh y Esteban Hernández en Barcelona'), 70);
        assert.equal(titleSize('x'.repeat(84)), 60);
    });

    it('no repite la provincia si se llama como la ciudad (también en otro idioma)', () => {
        assert.equal(sameName('Madrid', 'Madrid'), true);
        assert.equal(sameName('València', 'Valencia'), true);
        assert.equal(sameName('Lérida', 'Lleida'), true);
        assert.equal(sameName('Vigo', 'Pontevedra'), false);
        assert.deepEqual(placeLines(event), { city: 'Vigo', province: 'Pontevedra' });
        assert.deepEqual(placeLines({ city: 'València', province: 'Valencia' }), { city: 'València', province: '' });
        assert.deepEqual(placeLines({ city: '', province: 'Online' }), { city: 'Online', province: '' });
    });

    it('bloque de fecha: un día, rango del mismo mes y cambio de mes', () => {
        const day = dateLayout(event);
        assert.deepEqual([day.kind, day.weekday, day.day, day.month, day.time], ['day', 'MARTES', '22', 'DICIEMBRE', '18:00']);
        assert.equal(dateLayout({ ...event, start_date: '2027-03-27 00:00:00', end_date: '2027-03-27 23:59:59' }).time, '');

        const range = dateLayout({ ...event, start_date: '2027-02-26 00:00:00', end_date: '2027-02-28 23:59:59' });
        assert.deepEqual([range.kind, range.weekday, range.day, range.month], ['range', 'VIE – DOM', '26–28', 'FEBRERO']);

        const span = dateLayout({ ...event, start_date: '2027-04-30 00:00:00', end_date: '2027-05-02 23:59:59' });
        assert.deepEqual([span.kind, span.weekday, span.from, span.to], ['span', 'VIE – DOM', ['30', 'ABR'], ['2', 'MAY']]);
    });

    it('texto alternativo con tipo, fecha, hora y lugar', () => {
        assert.equal(imageAltText(event),
            'Presentación: Luis Davila en Vigo, el martes 22 de diciembre de 2026 a las 18:00, en Vigo (Pontevedra).');
        assert.equal(imageAltText({ ...event, summary: '[CANCELADO] Luis Davila en Vigo' }),
            'Cancelado. Presentación: Luis Davila en Vigo, el martes 22 de diciembre de 2026 a las 18:00, en Vigo (Pontevedra).');
        assert.equal(imageAltText({ ...event, type: 'Feria', start_date: '2027-04-30 00:00:00', end_date: '2027-05-02 23:59:59', city: 'València', province: 'Valencia' }),
            'Feria: Luis Davila en Vigo, del 30 de abril al 2 de mayo de 2027, en València.');
    });
});

const render = await createEventImageRenderer();

describe('generación', () => {

    it('PNG de 1200 × 630 junto a la página del evento', async () => {
        const { png, path, alt } = await render(event);
        assert.deepEqual([...png.subarray(1, 4)].map((c) => String.fromCharCode(c)).join(''), 'PNG');
        assert.equal(png.readUInt32BE(16), 1200);
        assert.equal(png.readUInt32BE(20), 630);
        assert.ok(png.length < 300 * 1024, `pesa ${png.length} bytes`);
        assert.match(path, /^\/eventos\/luis-davila-en-vigo-11631\/imagen-[0-9a-f]{10}\.png$/);
        assert.match(alt, /^Presentación: Luis Davila en Vigo/);
    });

    it('la ruta cambia si cambia el evento y no si se repite', async () => {
        const a = await render(event);
        const b = await render(event);
        const c = await render({ ...event, start_date: '2026-12-23 18:00:00', end_date: '2026-12-23 19:00:00' });
        assert.equal(a.path, b.path);
        assert.notEqual(a.path, c.path);
    });

    it('genera también los casos límite (rangos, sin hora, cancelado, textos largos)', async () => {
        for (const variant of [
            { start_date: '2027-04-30 00:00:00', end_date: '2027-05-02 23:59:59', type: 'Feria' },
            { start_date: '2027-03-27 00:00:00', end_date: '2027-03-27 23:59:59', city: "L'Hospitalet de Llobregat", province: 'Barcelona' },
            { summary: '[CANCELADO] José Luis Ágreda en Madrid', type: 'Firma', city: 'Madrid', province: 'Madrid' },
            { summary: 'Aitana Gomis, Paula Kadira, Sergio Pérez, Judit Balbastre y Helena Moral en Valencia', type: 'Otros' },
            { type: '', city: '', province: '' }
        ]) {
            const { png } = await render({ ...event, ...variant });
            assert.equal(png.readUInt32BE(16), 1200);
        }
    });
});

describe('página de evento', () => {
    it('usa la imagen propia en og:image, twitter:image y los datos estructurados', () => {
        const image = { path: '/eventos/luis-davila-en-vigo-11631/imagen-0123456789.png', alt: 'Presentación: Luis Davila en Vigo, …' };
        const html = renderEventPage(event, { today: TODAY, DOMParserImpl: DOMParser, image });
        const url = 'https://comicplan.com/eventos/luis-davila-en-vigo-11631/imagen-0123456789.png';
        assert.equal(meta(html, 'og:image'), url);
        assert.equal(meta(html, 'twitter:image'), url);
        assert.equal(meta(html, 'og:image:type'), 'image/png');
        assert.equal(meta(html, 'og:image:alt'), 'Presentación: Luis Davila en Vigo, …');
        const data = ldJSON(html)['@graph'].find((node) => node['@type'] === 'Event');
        assert.deepEqual(data.image, [url]);
    });

    it('sin imagen propia (evento pasado), la genérica', () => {
        const html = renderEventPage(event, { today: TODAY, DOMParserImpl: DOMParser });
        assert.equal(meta(html, 'og:image'), 'https://comicplan.com/images/og-image.png');
        assert.equal(meta(html, 'og:image:alt'), 'ComicPlan: calendario de eventos de cómic en España');
        assert.deepEqual(ldJSON(html)['@graph'].find((node) => node['@type'] === 'Event').image, ['https://comicplan.com/images/og-image.png']);
    });
});

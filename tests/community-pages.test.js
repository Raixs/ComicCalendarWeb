// Pruebas de las páginas por comunidad autónoma (scripts/lib/hub-pages.mjs).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
    COMMUNITIES, communityOf, topCities, buildHubs, hubIntro, renderCommunityPage, renderProvincePage,
    renderProvincesIndex, prerenderExplore
} from '../scripts/lib/hub-pages.mjs';

const indexHTML = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const TODAY = '2026-12-22';
let nextId = 1;
const event = (summary, start, province, city, extra = {}) => ({
    id: nextId++, summary, start_date: `${start} 18:00:00`, end_date: `${start} 19:00:00`,
    type: 'Presentación', province, city, ...extra
});

describe('comunidades', () => {
    it('solo las de varias provincias tienen página', () => {
        assert.equal(COMMUNITIES.length, 10);
        const names = COMMUNITIES.map((community) => community.name);
        for (const name of ['Andalucía', 'Castilla y León', 'Cataluña', 'Galicia', 'País Vasco', 'Canarias']) assert.ok(names.includes(name), name);
        for (const name of ['Comunidad de Madrid', 'Región de Murcia', 'Cantabria', 'Ceuta', 'Nacional']) assert.ok(!names.includes(name), name);
        const castillaLeon = COMMUNITIES.find((community) => community.slug === 'castilla-y-leon');
        assert.equal(castillaLeon.path, '/comunidades/castilla-y-leon/');
        assert.equal(castillaLeon.members.length, 9);
    });

    it('comunidad de un evento por su provincia (también con otro nombre)', () => {
        assert.equal(communityOf({ province: 'Sevilla' }).name, 'Andalucía');
        assert.equal(communityOf({ province: 'Araba' }).name, 'País Vasco');
        assert.equal(communityOf({ province: 'Madrid' }), null);
        assert.equal(communityOf({ province: 'Online' }), null);
    });

    it('las ciudades admiten las capitales de la propia comunidad', () => {
        const events = [
            ...Array.from({ length: 4 }, (_, i) => event(`S${i}`, '2026-01-01', 'Sevilla', 'Sevilla')),
            ...Array.from({ length: 3 }, (_, i) => event(`G${i}`, '2026-01-01', 'Granada', 'Granada')),
            ...Array.from({ length: 2 }, (_, i) => event(`M${i}`, '2026-01-01', 'Málaga', 'Madrid'))
        ];
        const andalucia = COMMUNITIES.find((community) => community.slug === 'andalucia').members.map((member) => member.slug);
        assert.deepEqual(topCities(events, andalucia), [{ name: 'Sevilla', n: 4 }, { name: 'Granada', n: 3 }]);
        // Con una sola provincia, las otras capitales se siguen descartando
        assert.deepEqual(topCities(events, 'sevilla'), [{ name: 'Sevilla', n: 4 }]);
    });
});

describe('página de comunidad', () => {
    const events = [
        event('Paco Roca en León', '2027-01-15', 'León', 'León'),
        event('Salón del Cómic de Valladolid', '2027-03-06', 'Valladolid', 'Valladolid', { type: 'Convención', start_date: '2027-03-06 00:00:00', end_date: '2027-03-07 23:59:59' }),
        event('Firma en Burgos', '2026-06-01', 'Burgos', 'Burgos', { type: 'Firma' }),
        event('Firma en Soria', '2026-05-01', 'Soria', 'Soria', { type: 'Firma' }),
        event('Paco Roca en Madrid', '2027-01-10', 'Madrid', 'Madrid')
    ];
    const hubs = buildHubs(events, TODAY);
    const cyl = hubs.communities.find((hub) => hub.slug === 'castilla-y-leon');
    const html = renderCommunityPage(cyl, { today: TODAY, ...hubs });

    it('agrupa los eventos de todas sus provincias', () => {
        assert.deepEqual(hubs.communities.map((hub) => hub.slug), ['castilla-y-leon']);
        assert.deepEqual(cyl.upcoming.map((e) => e.summary), ['Paco Roca en León', 'Salón del Cómic de Valladolid']);
        assert.equal(cyl.recent.length, 2);
        assert.equal(cyl.indexable, true);
        assert.match(hubIntro(cyl, TODAY).html, /^En la agenda hay 2 eventos de cómic en Castilla y León: 1 convención y 1 presentación\./);
    });

    it('título, canonical, ruta y datos estructurados', () => {
        assert.match(html, /<title>Eventos de cómic en Castilla y León: agenda 2026–2027 \| ComicPlan<\/title>/);
        assert.match(html, /<link rel="canonical" href="https:\/\/comicplan\.com\/comunidades\/castilla-y-leon\/">/);
        assert.doesNotMatch(html, /noindex/);
        assert.match(html, /<p class="hub-caption">Agenda · 9 provincias<\/p>/);
        const data = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)[1]);
        const crumbs = data['@graph'].find((node) => node['@type'] === 'BreadcrumbList').itemListElement;
        assert.deepEqual(crumbs.map((item) => item.name), ['Inicio', 'Provincias', 'Castilla y León']);
    });

    it('enlaza sus provincias y enseña la provincia de cada evento', () => {
        assert.match(html, /<h2 class="hub-section-title" id="provincias">Provincias de Castilla y León<\/h2>/);
        assert.match(html, /<a class="hub-chip" href="\/provincias\/leon\/">León <span class="hub-chip-count">1<\/span><\/a>/);
        assert.match(html, /<a class="hub-chip is-quiet" href="\/provincias\/burgos\/">Burgos<\/a>/);
        assert.match(html, /Presentación · 18:00 a 19:00 · León/);
        assert.match(html, /Historial en Castilla y León/);
        assert.doesNotMatch(html, /Paco Roca en Madrid/);
    });

    it('la provincia lleva su comunidad en la ruta y un enlace a ella', () => {
        const leon = hubs.provinces.find((hub) => hub.slug === 'leon');
        const page = renderProvincePage(leon, { today: TODAY, ...hubs });
        const data = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(page)[1]);
        const crumbs = data['@graph'].find((node) => node['@type'] === 'BreadcrumbList').itemListElement;
        assert.deepEqual(crumbs.map((item) => item.item), [
            'https://comicplan.com/', 'https://comicplan.com/provincias/', 'https://comicplan.com/comunidades/castilla-y-leon/', 'https://comicplan.com/provincias/leon/'
        ]);
        assert.match(page, /<a href="\/comunidades\/castilla-y-leon\/">Toda la agenda de Castilla y León<\/a>/);
        // Madrid (una sola provincia) no tiene ese nivel
        const madrid = renderProvincePage(hubs.provinces.find((hub) => hub.slug === 'madrid'), { today: TODAY, ...hubs });
        assert.doesNotMatch(madrid, /\/comunidades\//);
    });

    it('índice de provincias y portada enlazan las comunidades', () => {
        assert.match(renderProvincesIndex(hubs), /<h2 class="hub-community-title"><a href="\/comunidades\/castilla-y-leon\/">Castilla y León<\/a><\/h2>/);
        const home = prerenderExplore(indexHTML, hubs);
        assert.match(home, /<h3 class="explore-subtitle">Por comunidad<\/h3>/);
        assert.match(home, /<a class="hub-chip" href="\/comunidades\/castilla-y-leon\/">Castilla y León <span class="hub-chip-count">2<\/span><\/a>/);
    });
});

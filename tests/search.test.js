// Pruebas de la construcción de consultas de búsqueda, con un formulario simulado.
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const fields = {};
globalThis.document = {
    getElementById: (id) => (id in fields ? fields[id] : null)
};

const { SearchManager, ProvinceManager } = await import('../js/modules/search.js');
const { APP_STATE } = await import('../js/config.js');

function setForm(values) {
    for (const key of Object.keys(fields)) delete fields[key];
    for (const [id, value] of Object.entries(values)) {
        fields[id] = typeof value === 'boolean' ? { checked: value } : { value };
    }
}

describe('SearchManager.buildQueryParams', () => {
    beforeEach((t) => {
        APP_STATE.offset = 0;
        t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 11, 6, 12, 0, 0) });
    });

    it('sin fechas busca desde hoy', () => {
        setForm({ province: 'Madrid' });
        const { query, filters, searchCriteria } = SearchManager.buildQueryParams();
        assert.equal(filters, 'start_date=2026-12-06&province=Madrid');
        assert.equal(query, '?limit=21&offset=0&start_date=2026-12-06&province=Madrid');
        assert.equal(searchCriteria.upcomingOnly, true);
    });

    it('"Incluir eventos pasados" quita el filtro de fecha', () => {
        setForm({ province: 'Madrid', 'include-past': true });
        const { filters, searchCriteria } = SearchManager.buildQueryParams();
        assert.equal(filters, 'province=Madrid');
        assert.equal(searchCriteria.upcomingOnly, false);
    });

    it('con un rango de fechas no se fuerza "desde hoy"', () => {
        setForm({ 'start-date': '2024-03-01', 'end-date': '2024-03-31' });
        const { filters, searchCriteria } = SearchManager.buildQueryParams();
        assert.equal(filters, 'start_date=2024-03-01&end_date=2024-03-31');
        assert.equal(searchCriteria.upcomingOnly, false);
    });

    it('un mes sin año es el próximo que llegue', () => {
        setForm({ month: '3' });
        assert.equal(SearchManager.buildQueryParams().filters, 'start_date=2027-03-01&end_date=2027-03-31');
    });

    it('tipo y comunidad de los desplegables, tal cual', () => {
        setForm({ 'adv-type': 'Club de lectura', 'adv-community': 'Castilla y León' });
        const params = new URLSearchParams(SearchManager.buildQueryParams().filters);
        assert.equal(params.get('type'), 'Club de lectura');
        assert.equal(params.get('community'), 'Castilla y León');
    });

    it('codifica y recorta los textos', () => {
        setForm({ 'event-name': '  Salón del Cómic  ', 'adv-city': 'A Coruña' });
        const params = new URLSearchParams(SearchManager.buildQueryParams().filters);
        assert.equal(params.get('summary'), 'Salón del Cómic');
        assert.equal(params.get('city'), 'A Coruña');
    });

    it('usa el offset indicado', () => {
        setForm({});
        assert.match(SearchManager.buildQueryParams(42).query, /^\?limit=21&offset=42&/);
    });
});

describe('SearchManager.buildPageQuery', () => {
    it('añade los filtros a la paginación', () => {
        assert.equal(SearchManager.buildPageQuery('province=Madrid', 21), '?limit=21&offset=21&province=Madrid');
    });

    it('sin filtros', () => {
        assert.equal(SearchManager.buildPageQuery('', 0), '?limit=21&offset=0');
    });
});

describe('SearchManager.describeSearch', () => {
    const base = {
        summary: 'Cualquier nombre', province: 'Cualquier provincia', community: 'Cualquier comunidad',
        city: 'Cualquier ciudad', type: 'Cualquier tipo', startDateQuery: '', endDateQuery: '', upcomingOnly: false
    };

    it('solo los filtros usados, en orden', () => {
        assert.equal(
            SearchManager.describeSearch({ ...base, summary: 'Salón', province: 'Madrid', type: 'Convención', startDateQuery: '2026-12-14', upcomingOnly: true }),
            '«Salón» · Madrid · Convención · desde hoy'
        );
    });

    it('rangos de fechas legibles', () => {
        assert.equal(SearchManager.describeSearch({ ...base, startDateQuery: '2025-03-01', endDateQuery: '2025-03-31' }), '1 al 31 de marzo de 2025');
        assert.equal(SearchManager.describeSearch({ ...base, startDateQuery: '2025-03-01' }), 'desde el 1 de marzo de 2025');
        assert.equal(SearchManager.describeSearch(base), 'cualquier fecha');
    });
});

describe('SearchManager.orderResults', () => {
    const events = [
        { start_date: '2026-12-20 12:00:00', summary: 'C' },
        { start_date: '2026-12-18 18:00:00', summary: 'A' },
        { start_date: '2026-12-19 10:00:00', summary: 'B' }
    ];

    it('futuros que caben en una página: cronológico', () => {
        const ordered = SearchManager.orderResults({ events, total: 3 }, { upcomingOnly: true });
        assert.deepEqual(ordered.map((e) => e.summary), ['A', 'B', 'C']);
    });

    it('si hay más páginas, se respeta el orden de la API', () => {
        const ordered = SearchManager.orderResults({ events, total: 40 }, { upcomingOnly: true });
        assert.deepEqual(ordered.map((e) => e.summary), ['C', 'A', 'B']);
    });

    it('búsquedas del pasado: orden de la API (lo más reciente primero)', () => {
        const ordered = SearchManager.orderResults({ events, total: 3 }, { upcomingOnly: false, startDateQuery: '2019-01-01' });
        assert.deepEqual(ordered.map((e) => e.summary), ['C', 'A', 'B']);
    });
});

describe('ProvinceManager.communityOptions', () => {
    it('comunidades sin repetir, por orden alfabético y «Nacional» al final', () => {
        const options = ProvinceManager.communityOptions();
        assert.equal(new Set(options).size, options.length);
        assert.equal(options[0], 'Andalucía');
        assert.equal(options.at(-1), 'Nacional');
        assert.ok(options.includes('Comunidad de Madrid'));
        assert.equal(options.length, 20);
    });
});

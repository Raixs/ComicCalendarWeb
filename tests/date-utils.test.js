// Pruebas de DateUtils. Ejecutar con `npm test` (y `npm run test:tz` para varias zonas horarias):
// las fechas de la API son hora de Madrid en texto y el resultado no debe depender de la zona del navegador.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DateUtils } from '../js/modules/utils.js';

describe('DateUtils.parseDateTime', () => {
    it('descompone fecha y hora sin convertir zonas horarias', () => {
        assert.deepEqual(DateUtils.parseDateTime('2026-12-12 00:00:00'), {
            year: 2026, month: 11, day: 12, hours: 0, minutes: 0, seconds: 0
        });
    });

    it('acepta solo fecha', () => {
        assert.deepEqual(DateUtils.parseDateTime('2025-03-15'), {
            year: 2025, month: 2, day: 15, hours: 0, minutes: 0, seconds: 0
        });
    });

    it('devuelve null con valores no válidos', () => {
        assert.equal(DateUtils.parseDateTime(''), null);
        assert.equal(DateUtils.parseDateTime(undefined), null);
        assert.equal(DateUtils.parseDateTime('12/03/2025'), null);
    });
});

describe('DateUtils.formatEventDate', () => {
    const cases = [
        ['un solo día', '2026-12-12 00:00:00', '2026-12-12 23:59:59', '12 de diciembre de 2026'],
        ['varios días del mismo mes', '2025-03-15 00:00:00', '2025-03-16 23:59:59', '15 al 16 de marzo de 2025'],
        ['entre dos meses', '2026-01-30 00:00:00', '2026-02-01 23:59:59', '30 de enero al 1 de febrero de 2026'],
        ['entre dos años', '2026-12-30 00:00:00', '2027-01-02 23:59:59', '30 de diciembre de 2026 al 2 de enero de 2027'],
        ['evento con hora', '2026-12-11 18:00:00', '2026-12-11 19:00:00', '11 de diciembre de 2026'],
        ['evento que empieza a medianoche', '2026-03-01 00:00:00', '2026-03-01 02:00:00', '1 de marzo de 2026'],
    ];

    for (const [name, start, end, expected] of cases) {
        it(name, () => {
            assert.equal(DateUtils.formatEventDate(start, end), expected);
        });
    }

    it('sin fecha de fin usa la de inicio', () => {
        assert.equal(DateUtils.formatEventDate('2026-05-08 10:00:00', ''), '8 de mayo de 2026');
    });
});

describe('DateUtils.normalizeEventDates', () => {
    it('corrige el patrón antiguo de invierno (01:00, fin exclusivo)', () => {
        const event = DateUtils.normalizeEventDates({ id: 1, start_date: '2027-03-19 01:00:00', end_date: '2027-03-22 01:00:00' });
        assert.equal(event.start_date, '2027-03-19 00:00:00');
        assert.equal(event.end_date, '2027-03-21 23:59:59');
        assert.equal(event.id, 1);
    });

    it('corrige el patrón antiguo de verano (02:00, fin exclusivo)', () => {
        const event = DateUtils.normalizeEventDates({ start_date: '2026-10-03 02:00:00', end_date: '2026-10-05 02:00:00' });
        assert.equal(event.start_date, '2026-10-03 00:00:00');
        assert.equal(event.end_date, '2026-10-04 23:59:59');
    });

    it('corrige un evento de un solo día', () => {
        const event = DateUtils.normalizeEventDates({ start_date: '2026-12-12 01:00:00', end_date: '2026-12-13 01:00:00' });
        assert.equal(event.start_date, '2026-12-12 00:00:00');
        assert.equal(event.end_date, '2026-12-12 23:59:59');
    });

    it('no toca la hora que no coincide con el desfase de Madrid ese día', () => {
        // En julio Madrid está en UTC+2: una medianoche UTC sería 02:00, no 01:00
        const original = { start_date: '2026-07-10 01:00:00', end_date: '2026-07-11 01:00:00' };
        assert.equal(DateUtils.normalizeEventDates(original), original);
    });

    it('no toca eventos con hora real', () => {
        const timed = { start_date: '2026-12-11 01:00:00', end_date: '2026-12-11 03:00:00' };
        assert.equal(DateUtils.normalizeEventDates(timed), timed);
        const sameDay = { start_date: '2026-12-11 01:00:00', end_date: '2026-12-11 01:00:00' };
        assert.equal(DateUtils.normalizeEventDates(sameDay), sameDay);
    });

    it('no toca eventos de día completo ya correctos', () => {
        const allDay = { start_date: '2026-12-12 00:00:00', end_date: '2026-12-12 23:59:59' };
        assert.equal(DateUtils.normalizeEventDates(allDay), allDay);
    });

    it('tolera eventos sin fechas', () => {
        assert.equal(DateUtils.normalizeEventDates(null), null);
        const partial = { id: 3 };
        assert.equal(DateUtils.normalizeEventDates(partial), partial);
    });
});

describe('DateUtils.isAllDayEvent', () => {
    it('reconoce 00:00 a 23:59 como día completo', () => {
        assert.equal(DateUtils.isAllDayEvent(
            DateUtils.formatTime('2026-12-12 00:00:00'),
            DateUtils.formatTime('2026-12-12 23:59:59')
        ), true);
    });

    it('un evento con hora no es de día completo', () => {
        assert.equal(DateUtils.isAllDayEvent('18:00', '19:00'), false);
    });
});

describe('DateUtils.constructDateQuery', () => {
    // 6 de diciembre de 2026, hora local
    const enableDecember = (t) => t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 11, 6, 12, 0, 0) });

    it('mes sin año ya pasado: el del año que viene', (t) => {
        enableDecember(t);
        assert.deepEqual(DateUtils.constructDateQuery('', '1', '', ''), {
            startDateQuery: '2027-01-01', endDateQuery: '2027-01-31'
        });
    });

    it('mes sin año igual al actual: el de este año', (t) => {
        enableDecember(t);
        assert.deepEqual(DateUtils.constructDateQuery('', '12', '', ''), {
            startDateQuery: '2026-12-01', endDateQuery: '2026-12-31'
        });
    });

    it('mes y año juntos filtran ese mes', () => {
        assert.deepEqual(DateUtils.constructDateQuery('2025', '3', '', ''), {
            startDateQuery: '2025-03-01', endDateQuery: '2025-03-31'
        });
    });

    it('febrero bisiesto', () => {
        assert.deepEqual(DateUtils.constructDateQuery('2028', '2', '', ''), {
            startDateQuery: '2028-02-01', endDateQuery: '2028-02-29'
        });
    });

    it('solo año: todo el año', () => {
        assert.deepEqual(DateUtils.constructDateQuery('2024', '', '', ''), {
            startDateQuery: '2024-01-01', endDateQuery: '2024-12-31'
        });
    });

    it('rango explícito se respeta', () => {
        assert.deepEqual(DateUtils.constructDateQuery('', '', '2026-05-01', '2026-05-10'), {
            startDateQuery: '2026-05-01', endDateQuery: '2026-05-10'
        });
    });

    it('todayISO usa la fecha local', (t) => {
        enableDecember(t);
        assert.equal(DateUtils.todayISO(), '2026-12-06');
    });
});

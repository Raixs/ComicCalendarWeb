// Pruebas de la agenda de la portada (esta semana / fin de semana / próxima semana).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { madridNow, agendaViews, rangeLabel, isNotFinished, groupByDay, timeLabel } from '../js/modules/week-agenda.js';

const event = (id, start, end, extra = {}) => ({ id, summary: `Evento ${id}`, start_date: start, end_date: end, ...extra });

describe('madridNow', () => {
    it('usa la hora de Madrid sea cual sea la zona del equipo', () => {
        // 14 dic 2026 09:30 UTC → 10:30 en Madrid (invierno)
        assert.equal(madridNow(new Date(Date.UTC(2026, 11, 14, 9, 30, 0))), '2026-12-14 10:30:00');
        // 1 jul 2026 22:30 UTC → ya es 2 de julio en Madrid (verano)
        assert.equal(madridNow(new Date(Date.UTC(2026, 6, 1, 22, 30, 0))), '2026-07-02 00:30:00');
    });
});

describe('agendaViews', () => {
    it('lunes: "Esta semana" (hoy a domingo) por defecto y "Fin de semana"', () => {
        const [week, weekend] = agendaViews('2026-12-14 10:00:00');
        assert.equal(week.key, 'week');
        assert.deepEqual(week.days, ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']);
        assert.equal(weekend.key, 'weekend');
        assert.deepEqual(weekend.days, ['2026-12-18', '2026-12-19', '2026-12-20']);
    });

    it('jueves: la semana empieza hoy', () => {
        const [week, weekend] = agendaViews('2026-12-17 20:00:00');
        assert.deepEqual(week.days, ['2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']);
        assert.deepEqual(weekend.days, ['2026-12-18', '2026-12-19', '2026-12-20']);
    });

    it('viernes: "Fin de semana" por defecto y "Próxima semana"', () => {
        const [weekend, next] = agendaViews('2026-12-18 09:00:00');
        assert.equal(weekend.key, 'weekend');
        assert.equal(weekend.caption, 'Este fin de semana');
        assert.deepEqual(weekend.days, ['2026-12-18', '2026-12-19', '2026-12-20']);
        assert.equal(next.key, 'next-week');
        assert.deepEqual(next.days[0], '2026-12-21');
        assert.deepEqual(next.days.at(-1), '2026-12-27');
    });

    it('domingo: solo queda hoy del fin de semana', () => {
        const [weekend, next] = agendaViews('2026-12-20 12:00:00');
        assert.deepEqual(weekend.days, ['2026-12-20']);
        assert.equal(next.days[0], '2026-12-21');
    });

    it('semana que cambia de mes y de año', () => {
        const [week] = agendaViews('2026-12-28 08:00:00');
        assert.equal(week.days[0], '2026-12-28');
        assert.equal(week.days.at(-1), '2027-01-03');
        assert.equal(rangeLabel(week.days), '28 de diciembre – 3 de enero');
    });
});

describe('rangeLabel', () => {
    it('mismo mes y un solo día', () => {
        assert.equal(rangeLabel(['2026-12-18', '2026-12-19', '2026-12-20']), '18–20 de diciembre');
        assert.equal(rangeLabel(['2026-12-20']), '20 de diciembre');
    });
});

describe('eventos terminados, en curso y futuros', () => {
    const now = '2026-12-18 18:30:00';
    const finished = event(1, '2026-12-18 17:00:00', '2026-12-18 18:00:00');
    const ongoing = event(2, '2026-12-18 18:00:00', '2026-12-18 19:00:00');
    const later = event(3, '2026-12-18 19:30:00', '2026-12-18 20:30:00');
    const convention = event(4, '2026-12-17 00:00:00', '2026-12-20 23:59:59');
    const tomorrow = event(5, '2026-12-19 12:00:00', '2026-12-19 13:00:00');
    const days = ['2026-12-18', '2026-12-19', '2026-12-20'];

    it('isNotFinished', () => {
        assert.equal(isNotFinished(finished, now), false);
        assert.equal(isNotFinished(ongoing, now), true);
        assert.equal(isNotFinished(later, now), true);
    });

    it('agrupa por día sin los terminados y repite los de varios días', () => {
        const groups = groupByDay([finished, ongoing, later, convention, tomorrow], days, now);
        assert.deepEqual(groups.map((g) => [g.day, g.items.map((e) => e.id)]), [
            ['2026-12-18', [4, 2, 3]],
            ['2026-12-19', [4, 5]],
            ['2026-12-20', [4]]
        ]);
    });

    it('omite los días sin eventos', () => {
        assert.deepEqual(groupByDay([tomorrow], days, now).map((g) => g.day), ['2026-12-19']);
    });

    it('etiquetas de hora', () => {
        assert.equal(timeLabel(ongoing, '2026-12-18', now), 'Ahora');
        assert.equal(timeLabel(later, '2026-12-18', now), '19:30');
        assert.equal(timeLabel(convention, '2026-12-18', now), 'Hasta el 20');
        assert.equal(timeLabel(convention, '2026-12-20', now), 'Último día');
        assert.equal(timeLabel(event(6, '2026-12-19 00:00:00', '2026-12-19 23:59:59'), '2026-12-19', now), 'Todo el día');
    });
});

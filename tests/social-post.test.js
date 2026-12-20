// Pruebas de los posts de X que anuncian los eventos nuevos (scripts/lib/social-post.mjs).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DOMParser } from 'linkedom';
import {
    xLength, whenText, whereText, detailText, provinceHashtag, eventUrl, eventPostText, postedEventIds, eventsToAnnounce,
    latestPostTime, splitPosts, X_MAX_LENGTH
} from '../scripts/lib/social-post.mjs';

const TODAY = '2026-12-20';
const larraz = {
    id: 11634,
    summary: 'Pepe Larraz en Madrid',
    start_date: '2027-01-16 19:00:00',
    end_date: '2027-01-16 20:00:00',
    create_date: '2026-12-20 16:00:45',
    province: 'Madrid',
    city: 'Madrid',
    type: 'Presentación',
    address: 'Omega Center Estrella, C. de la Estrella, 20, Centro, 28004 Madrid, España',
    description: 'Presentación y firma de Spiderman. <a href="https://www.instagram.com/share/Gg-SDCjAt">Detalles</a>'
};
const tenderete = {
    id: 11613,
    summary: 'Tenderete en Valencia',
    start_date: '2027-01-04 00:00:00',
    end_date: '2027-01-05 23:59:59',
    create_date: '2026-12-20 19:00:36',
    province: 'Valencia',
    city: 'València',
    type: 'Convención',
    address: 'Parque de La Rambleta, C. de Pius IX, Jesús, 46017 València, Valencia, España',
    description: '<a href="https://tenderetefestival.com/">Web</a>'
};

describe('longitud según X', () => {
    it('los enlaces cuentan 23 y los emojis 2', () => {
        assert.equal(xLength('hola'), 4);
        assert.equal(xLength('https://comicplan.com/eventos/un-titulo-muy-largo-de-verdad-123/?utm_source=x'), 23);
        assert.equal(xLength('📅'), 2);
        assert.equal(xLength('✍️'), 2);
        assert.equal(xLength('cómic ñ'), 7);
    });
});

describe('partes del post', () => {
    it('fecha de un día, con hora si no es de todo el día', () => {
        assert.equal(whenText(larraz, TODAY), 'Sábado 16 de enero, 19:00');
        assert.equal(whenText({ ...larraz, start_date: '2027-01-16 00:00:00', end_date: '2027-01-16 23:59:59' }, TODAY), 'Sábado 16 de enero');
    });

    it('dos días seguidos, varios días y cambio de mes', () => {
        assert.equal(whenText(tenderete, TODAY), 'Lunes 4 y martes 5 de enero');
        assert.equal(whenText({ ...tenderete, start_date: '2027-02-05 00:00:00', end_date: '2027-02-07 23:59:59' }, TODAY),
            'Del viernes 5 al domingo 7 de febrero');
        assert.equal(whenText({ ...tenderete, start_date: '2027-01-30 00:00:00', end_date: '2027-02-01 23:59:59' }, TODAY),
            'Del sábado 30 de enero al lunes 1 de febrero');
        assert.equal(whenText({ ...tenderete, start_date: '2027-01-31 00:00:00', end_date: '2027-02-01 23:59:59' }, TODAY),
            'Domingo 31 de enero y lunes 1 de febrero');
    });

    it('lleva el año si el evento es dentro de más de 300 días', () => {
        assert.equal(whenText({ ...larraz, start_date: '2027-12-04 19:00:00', end_date: '2027-12-04 20:00:00' }, TODAY),
            'Sábado 4 de diciembre de 2027, 19:00');
    });

    it('lugar con ciudad, o solo la ciudad si la dirección es una calle', () => {
        assert.equal(whereText(larraz), 'Omega Center Estrella, Madrid');
        assert.equal(whereText({ ...larraz, address: 'Calle Mayor, 5, Madrid' }), 'Madrid');
        assert.equal(whereText({ ...larraz, address: '', city: '' }), 'Madrid');
    });

    it('primera frase de la descripción, sin los enlaces', () => {
        assert.equal(detailText(larraz, { DOMParserImpl: DOMParser }), 'Presentación y firma de Spiderman.');
        assert.equal(detailText(tenderete, { DOMParserImpl: DOMParser }), '');
        assert.equal(detailText({ ...larraz, description: 'Sesión de firmas. Más texto' }, { DOMParserImpl: DOMParser }), '');
    });

    it('hashtag de la provincia, también con alias y nombres compuestos', () => {
        assert.equal(provinceHashtag(larraz), '#Madrid');
        assert.equal(provinceHashtag({ province: 'Santa Cruz de Tenerife' }), '#SantaCruzDeTenerife');
        assert.equal(provinceHashtag({ province: 'Araba' }), '#Álava');
        assert.equal(provinceHashtag({ province: 'Online' }), '');
    });

    it('enlace a la página con UTM', () => {
        assert.equal(eventUrl(larraz),
            'https://comicplan.com/eventos/pepe-larraz-en-madrid-11634/?utm_source=x&utm_medium=social&utm_campaign=evento');
    });
});

describe('texto del post', () => {
    it('tipo, título, fecha, lugar, descripción, enlace y hashtags', () => {
        assert.equal(eventPostText(larraz, { today: TODAY, DOMParserImpl: DOMParser }), [
            '🎤 Presentación: Pepe Larraz en Madrid',
            '📅 Sábado 16 de enero, 19:00',
            '📍 Omega Center Estrella, Madrid',
            '',
            'Presentación y firma de Spiderman.',
            '',
            '👉 https://comicplan.com/eventos/pepe-larraz-en-madrid-11634/?utm_source=x&utm_medium=social&utm_campaign=evento',
            '',
            '#cómic #Madrid'
        ].join('\n'));
    });

    it('sin descripción; tipo "Otros" sin etiqueta', () => {
        const text = eventPostText({ ...tenderete, type: 'Otros' }, { today: TODAY, DOMParserImpl: DOMParser });
        assert.match(text, /^💥 Tenderete en Valencia\n📅 Lunes 4 y martes 5 de enero\n📍 Parque de La Rambleta, València\n\n👉 /);
        assert.match(text, /\n\n#cómic #Valencia$/);
    });

    it('no repite el tipo si ya está en el título', () => {
        const text = eventPostText({ ...tenderete, summary: 'Convención de Cómic de Valencia' }, { today: TODAY });
        assert.match(text, /^🎪 Convención de Cómic de Valencia\n/);
    });

    it('quita la marca de cancelado del título', () => {
        assert.match(eventPostText({ ...larraz, summary: '[APLAZADO] Pepe Larraz en Madrid' }, { today: TODAY }),
            /^🎤 Presentación: Pepe Larraz en Madrid\n/);
    });

    it('si no cabe, quita la descripción y recorta lugar y título', () => {
        const long = {
            ...larraz,
            summary: 'Presentación del integral de una serie con un título larguísimo '.repeat(4).trim(),
            address: `${'Librería con un nombre también bastante largo '.repeat(3).trim()}, Calle 1, Madrid`,
            description: 'Una descripción con muchas cosas que contar sobre la presentación y los autores invitados.'
        };
        const text = eventPostText(long, { today: TODAY, DOMParserImpl: DOMParser });
        assert.ok(xLength(text) <= X_MAX_LENGTH, `${xLength(text)} > ${X_MAX_LENGTH}`);
        assert.doesNotMatch(text, /Una descripción/);
        assert.match(text, /👉 https:\/\/comicplan\.com\/eventos\//);
    });
});

describe('qué eventos se anuncian', () => {
    const NOW = '2026-12-20 20:00:00';
    const ev = (id, over = {}) => ({ ...larraz, id, summary: `Evento ${id} en Madrid`, ...over });

    it('saca los ids de los enlaces de los posts', () => {
        const ids = postedEventIds([
            '👉 https://comicplan.com/eventos/pepe-larraz-en-madrid-11634/?utm_source=x',
            'otro texto https://comicplan.com/eventos/tenderete-en-valencia-11613/',
            'sin enlace'
        ]);
        assert.deepEqual([...ids].sort(), [11613, 11634]);
    });

    it('solo los creados desde POST_SINCE y en los últimos 14 días, sin anunciar todavía', () => {
        const events = [
            ev(1, { create_date: '2026-12-19 19:00:00' }),   // antes de POST_SINCE
            ev(2, { create_date: '2026-12-20 19:00:00' }),
            ev(3, { create_date: '2026-12-20 19:00:00' }),   // ya anunciado
            ev(4, { create_date: '2026-12-21 10:00:00' })
        ];
        const ids = eventsToAnnounce(events, { postedIds: new Set([3]), now: NOW, since: '2026-12-20' }).map((e) => e.id);
        assert.deepEqual(ids, [2, 4]);
        const late = eventsToAnnounce(events, { now: '2027-01-10 10:00:00', since: '2026-12-20' }).map((e) => e.id);
        assert.deepEqual(late, [], 'pasados 14 días ya no se anuncian');
    });

    it('nada de cancelados ni de eventos que ya han empezado o empiezan en menos de 3 horas', () => {
        const events = [
            ev(1, { summary: '[CANCELADO] Evento en Madrid' }),
            ev(2, { start_date: '2026-12-20 22:00:00', end_date: '2026-12-20 23:00:00' }),   // en 2 horas
            ev(3, { start_date: '2026-12-20 23:30:00', end_date: '2026-12-21 00:30:00' }),   // en 3,5 horas
            ev(4, { start_date: '2026-12-20 00:00:00', end_date: '2026-12-21 23:59:59' }),   // de todo el día, ya empezado
            ev(5, { start_date: '2026-12-21 00:00:00', end_date: '2026-12-21 23:59:59' })    // de todo el día, mañana
        ];
        const ids = eventsToAnnounce(events, { now: NOW, since: '2026-12-20' }).map((e) => e.id);
        assert.deepEqual(ids, [3, 5]);
    });

    it('los que empiezan antes primero, y los repetidos del catálogo una sola vez', () => {
        const events = [
            ev(7, { start_date: '2027-02-01 18:00:00', end_date: '2027-02-01 19:00:00' }),
            ev(5, { start_date: '2027-01-10 18:00:00', end_date: '2027-01-10 19:00:00' }),
            ev(6, { summary: 'Evento 5 en Madrid', start_date: '2027-01-10 12:00:00', end_date: '2027-01-10 13:00:00' })
        ];
        const ids = eventsToAnnounce(events, { now: NOW, since: '2026-12-20' }).map((e) => e.id);
        assert.deepEqual(ids, [5, 7]);
    });

    it('un evento de todo el día aún se anuncia su primer día antes de las 10:00', () => {
        const allDay = ev(8, { start_date: '2026-12-21 00:00:00', end_date: '2026-12-21 23:59:59' });
        assert.deepEqual(eventsToAnnounce([allDay], { now: '2026-12-21 09:30:00', since: '2026-12-20' }).map((e) => e.id), [8]);
        assert.deepEqual(eventsToAnnounce([allDay], { now: '2026-12-21 10:30:00', since: '2026-12-20' }), []);
    });
});

describe('cola o al momento', () => {
    it('límite para publicar: 3 horas antes, o las 10:00 del primer día si es de todo el día', () => {
        assert.equal(latestPostTime(larraz), '2027-01-16 16:00:00');
        assert.equal(latestPostTime({ ...larraz, start_date: '2027-01-01 01:30:00', end_date: '2027-01-01 03:00:00' }), '2026-12-31 22:30:00');
        assert.equal(latestPostTime(tenderete), '2027-01-04 10:00:00');
    });

    it('a la cola los que más tiempo tienen; los que no caben, los más próximos, al momento', () => {
        const pending = [1, 2, 3, 4, 5].map((id) => ({ id }));
        const ids = ({ publishNow, queue }) => [publishNow.map((e) => e.id), queue.map((e) => e.id)];
        assert.deepEqual(ids(splitPosts(pending, 10)), [[], [1, 2, 3, 4, 5]]);
        assert.deepEqual(ids(splitPosts(pending, 3)), [[1, 2], [3, 4, 5]]);
        assert.deepEqual(ids(splitPosts(pending, 0)), [[1, 2, 3, 4, 5], []]);
        assert.deepEqual(ids(splitPosts(pending, -2)), [[1, 2, 3, 4, 5], []]);
    });
});

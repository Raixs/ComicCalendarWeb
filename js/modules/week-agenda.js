// Agenda semanal de la portada: "Esta semana" / "Fin de semana" (o "Próxima semana").
// - De lunes a jueves: "Esta semana" (de hoy al domingo) y "Fin de semana" (viernes a domingo).
// - De viernes a domingo: "Este fin de semana" (de hoy al domingo) y "Próxima semana".
// Nunca muestra eventos ya terminados, pero sí los que están en curso (hora de Madrid).
import { CONFIG } from '../config.js';
import { DateUtils } from './utils.js';
import { EventsAPI, EventsRenderer } from './events.js';
import { escapeHTML } from './sanitize.js';
import { eventPath } from './slug.js';
import { typeInk } from './event-card.js';

const DAY_NAMES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const PROVINCE_KEY = 'agendaProvince';
const ALL = '';
const ITEMS_PER_DAY = 4;

const pad = (n) => String(n).padStart(2, '0');

/** Fecha y hora actuales en Madrid como "YYYY-MM-DD HH:MM:SS" (el formato de la API). */
export function madridNow(date = new Date()) {
    return new Intl.DateTimeFormat('sv-SE', {
        timeZone: CONFIG.DATE_CONFIG.TIMEZONE,
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
    }).format(date).replace('T', ' ');
}

export function addDays(isoDay, days) {
    const p = DateUtils.parseDateTime(isoDay);
    const d = new Date(Date.UTC(p.year, p.month, p.day + days));
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

function weekday(isoDay) {
    const p = DateUtils.parseDateTime(isoDay);
    return new Date(Date.UTC(p.year, p.month, p.day)).getUTCDay(); // 0 domingo … 6 sábado
}

function daysBetween(first, last) {
    const days = [];
    for (let day = first; day <= last; day = addDays(day, 1)) days.push(day);
    return days;
}

/**
 * Pestañas de la agenda para el momento dado. La primera es la que se muestra por defecto.
 * @param {string} now "YYYY-MM-DD HH:MM:SS" en hora de Madrid
 */
export function agendaViews(now) {
    const today = now.slice(0, 10);
    const dow = weekday(today);
    const sunday = addDays(today, (7 - dow) % 7);

    if (dow === 5 || dow === 6 || dow === 0) {
        return [
            { key: 'weekend', tab: 'Fin de semana', caption: 'Este fin de semana', days: daysBetween(today, sunday) },
            { key: 'next-week', tab: 'Próxima semana', caption: 'Próxima semana', days: daysBetween(addDays(sunday, 1), addDays(sunday, 7)) }
        ];
    }
    return [
        { key: 'week', tab: 'Esta semana', caption: 'Esta semana', days: daysBetween(today, sunday) },
        { key: 'weekend', tab: 'Fin de semana', caption: 'Este fin de semana', days: daysBetween(addDays(today, 5 - dow), sunday) }
    ];
}

/** Texto del rango: "14–20 de diciembre", "29 de diciembre – 4 de enero", "20 de diciembre". */
export function rangeLabel(days) {
    const first = DateUtils.parseDateTime(days[0]);
    const last = DateUtils.parseDateTime(days[days.length - 1]);
    const month = (p) => DateUtils.MONTH_NAMES[p.month];
    if (days.length === 1) return `${first.day} de ${month(first)}`;
    if (first.month === last.month) return `${first.day}–${last.day} de ${month(first)}`;
    return `${first.day} de ${month(first)} – ${last.day} de ${month(last)}`;
}

const endOf = (event) => event.end_date || event.start_date;

/** ¿Sigue pendiente o en curso? (termina después de ahora) */
export function isNotFinished(event, now) {
    return endOf(event) >= now;
}

/**
 * Agrupa por día los eventos no terminados; los de varios días aparecen en cada día
 * que abarcan. Solo devuelve los días que tienen algún evento.
 */
export function groupByDay(events, days, now) {
    const today = now.slice(0, 10);
    return days
        .map((day) => {
            const items = events
                .filter((event) => {
                    const start = event.start_date.slice(0, 10);
                    const end = endOf(event).slice(0, 10);
                    if (!(start <= day && day <= end)) return false;
                    // Hoy: fuera lo que ya ha terminado. Días futuros: siempre.
                    return day > today || isNotFinished(event, now);
                })
                .sort((a, b) => {
                    const time = (e) => (e.start_date.slice(0, 10) < day ? '00:00' : DateUtils.formatTime(e.start_date));
                    return time(a).localeCompare(time(b)) || a.summary.localeCompare(b.summary);
                });
            return { day, items };
        })
        .filter((group) => group.items.length > 0);
}

/** Hora o estado para mostrar en la agenda. */
export function timeLabel(event, day, now) {
    const start = event.start_date.slice(0, 10);
    const end = endOf(event).slice(0, 10);
    const startTime = DateUtils.formatTime(event.start_date);
    const endTime = DateUtils.formatTime(event.end_date);
    const allDay = DateUtils.isAllDayEvent(startTime, endTime);

    if (start !== end) {
        if (day === end) return 'Último día';
        return `Hasta el ${DateUtils.parseDateTime(end).day}`;
    }
    if (allDay) return 'Todo el día';
    if (day === now.slice(0, 10) && event.start_date <= now) return 'Ahora';
    return startTime;
}

function itemHTML(event, day, now, hidden) {
    const ink = typeInk(event.type);
    const label = timeLabel(event, day, now);
    return `
        <li class="agenda-item ink-${ink}"${hidden ? ' hidden' : ''}>
            <span class="agenda-time${label === 'Ahora' ? ' is-now' : ''}">${escapeHTML(label)}</span>
            <span class="agenda-body">
                <a href="${eventPath(event)}" class="event-title-link agenda-title" data-event-id="${event.id}">${escapeHTML(event.summary)}</a>
                <span class="agenda-meta">${escapeHTML(event.type || 'Evento')} · ${escapeHTML(event.city || event.province || '')}</span>
            </span>
        </li>`;
}

function dayHTML({ day, items }, now) {
    const p = DateUtils.parseDateTime(day);
    const isToday = day === now.slice(0, 10);
    const name = isToday ? 'Hoy' : DAY_NAMES[weekday(day)];
    const extra = items.length - ITEMS_PER_DAY;
    return `
        <section class="agenda-day${isToday ? ' is-today' : ''}" data-day="${day}" aria-label="${DAY_NAMES[weekday(day)]} ${p.day}">
            <header class="agenda-day-header">
                <span class="agenda-day-number">${p.day}</span>
                <span class="agenda-day-name">${name}</span>
            </header>
            <ul class="agenda-list">${items.map((event, i) => itemHTML(event, day, now, i >= ITEMS_PER_DAY)).join('')}</ul>
            ${extra > 0 ? `<button type="button" class="agenda-more">Ver ${extra} más</button>` : ''}
        </section>`;
}

/** Eventos que caen en los días de una pestaña. */
export function eventsInView(events, view) {
    const first = view.days[0];
    const last = view.days[view.days.length - 1];
    return events.filter((event) => event.start_date.slice(0, 10) <= last && endOf(event).slice(0, 10) >= first);
}

/**
 * HTML de cada parte de la agenda. Es una función pura: la usa el navegador al pintar
 * y el generador (scripts/build-site.mjs) para dejar la agenda ya escrita en la portada.
 * @param {{ views: object[], current: object, events: object[], now: string, province?: string }} state
 * @returns {{ range: string, tabs: string, filters: string, daybar: string, days: string }}
 */
export function agendaParts({ views, current, events, now, province = ALL }) {
    const tabs = views.map((view) => `
            <button type="button" class="agenda-tab${view === current ? ' active' : ''}" data-view="${view.key}" aria-pressed="${view === current}">${escapeHTML(view.tab)}</button>`).join('');

    // Filtro por provincia: solo las que tienen eventos en la pestaña actual
    const inView = eventsInView(events, current);
    const counts = new Map();
    for (const event of inView) counts.set(event.province, (counts.get(event.province) || 0) + 1);
    const selected = province && counts.has(province) ? province : ALL;

    const chips = [[ALL, 'Toda España', inView.length],
        ...[...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name, n]) => [name, name, n])];
    const filters = inView.length ? chips.map(([value, label, n]) => `
            <button type="button" class="agenda-chip${value === selected ? ' active' : ''}" data-province="${escapeHTML(value)}" aria-pressed="${value === selected}">
                ${escapeHTML(label)} <span class="agenda-chip-count">${n}</span>
            </button>`).join('') : '';

    const visible = selected ? inView.filter((event) => event.province === selected) : inView;
    const groups = groupByDay(visible, current.days, now);

    // Barra de días (escritorio): un botón por día con su número de eventos
    const daybar = groups.map(({ day, items }) => {
        const p = DateUtils.parseDateTime(day);
        const isToday = day === now.slice(0, 10);
        const name = isToday ? 'Hoy' : DAY_NAMES[weekday(day)].slice(0, 3);
        return `<button type="button" class="agenda-daybtn" data-day="${day}" aria-label="${DAY_NAMES[weekday(day)]} ${p.day}: ${items.length} eventos">
                <span class="agenda-daybtn-name">${name}</span>
                <span class="agenda-daybtn-number">${p.day}</span>
                <span class="agenda-daybtn-count">${items.length}</span>
            </button>`;
    }).join('');

    const period = current.key === 'weekend' ? 'este fin de semana' : current.key === 'week' ? 'esta semana' : 'la próxima semana';
    const days = groups.length
        ? groups.map((group) => dayHTML(group, now)).join('')
        : `<p class="agenda-none">No hay más eventos de cómic ${period}${selected ? ` en ${escapeHTML(selected)}` : ''}. Mira los próximos más abajo.</p>`;

    return { range: escapeHTML(rangeLabel(current.days)), tabs, filters, daybar, days };
}

/**
 * Eventos que necesita la agenda en un momento dado (no terminados y dentro de los días
 * de sus pestañas). Lo usa el generador con el catálogo completo.
 */
export function agendaEvents(events, now) {
    const views = agendaViews(now);
    const allDays = views.flatMap((view) => view.days).sort();
    const range = { days: [allDays[0], allDays[allDays.length - 1]] };
    return eventsInView(events.filter((event) => isNotFinished(event, now)), range);
}

export class WeekAgenda {
    static events = [];
    static views = [];
    static current = null;
    static now = '';

    static getProvince() {
        try {
            return localStorage.getItem(PROVINCE_KEY) || ALL;
        } catch {
            return ALL;
        }
    }

    static setProvince(province) {
        try {
            localStorage.setItem(PROVINCE_KEY, province);
        } catch {
            // Sin almacenamiento: el filtro solo dura esta visita
        }
        this.render();
    }

    /** Pide los eventos de las dos pestañas en una sola petición y pinta la sección. */
    static async load() {
        const section = document.getElementById('week-agenda');
        if (!section) return;

        // La web generada trae la agenda ya escrita (para Google y para verla al instante).
        // Se deja visible mientras se actualiza con la hora real y los eventos del momento.
        const prerendered = section.dataset.prerendered === '1';
        if (prerendered) {
            this.attachListeners(section);
            this.updateCarousel();
        }

        const now = madridNow();
        const views = agendaViews(now);

        const allDays = views.flatMap((view) => view.days).sort();
        const query = `?limit=100&offset=0&start_date=${allDays[0]}&end_date=${allDays[allDays.length - 1]}`;
        try {
            const data = await EventsAPI.fetchEvents(query);
            this.events = (Array.isArray(data?.events) ? data.events : []).filter((event) => isNotFinished(event, now));
        } catch (error) {
            console.warn('No se pudo cargar la agenda de la semana:', error);
            return; // sin datos: se queda la agenda generada, o la sección oculta si no la hay
        }
        this.now = now;
        this.views = views;
        this.current = views[0];

        this.attachListeners(section);
        // Visible antes de pintar (el carrusel necesita medir los días), salvo que
        // ya se haya hecho una búsqueda mientras cargaba
        section.dataset.loaded = '1';
        section.hidden = section.dataset.suppressed === '1';
        this.render();
    }

    static render() {
        const section = document.getElementById('week-agenda');
        if (!section || !this.current) return;

        const parts = agendaParts({
            views: this.views, current: this.current, events: this.events, now: this.now, province: this.getProvince()
        });
        section.querySelector('.agenda-range').innerHTML = parts.range;
        section.querySelector('.agenda-tabs').innerHTML = parts.tabs;
        section.querySelector('.agenda-filters').innerHTML = parts.filters;
        section.querySelector('.agenda-daybar').innerHTML = parts.daybar;
        const track = section.querySelector('.agenda-days');
        track.scrollLeft = 0;
        track.innerHTML = parts.days;

        this.updateCarousel();
    }

    /**
     * Carrusel de escritorio: muestra las flechas y la barra de días solo si los días no
     * caben, resalta los días visibles y desactiva las flechas en los extremos.
     */
    static updateCarousel() {
        const section = document.getElementById('week-agenda');
        const track = section?.querySelector('.agenda-days');
        const nav = section?.querySelector('.agenda-nav');
        if (!track || !nav) return;

        const horizontal = getComputedStyle(track).display === 'flex';
        const overflows = horizontal && track.scrollWidth > track.clientWidth + 1;
        nav.hidden = !overflows;
        if (!overflows) return;

        const trackBox = track.getBoundingClientRect();
        const visibleDays = new Set();
        track.querySelectorAll('.agenda-day').forEach((day) => {
            const box = day.getBoundingClientRect();
            const shown = Math.min(box.right, trackBox.right) - Math.max(box.left, trackBox.left);
            if (shown > box.width * 0.6) visibleDays.add(day.dataset.day);
        });
        nav.querySelectorAll('.agenda-daybtn').forEach((button) => {
            const isVisible = visibleDays.has(button.dataset.day);
            button.classList.toggle('is-visible', isVisible);
            button.setAttribute('aria-current', isVisible ? 'true' : 'false');
        });
        const [prev, next] = nav.querySelectorAll('.agenda-arrow');
        prev.disabled = track.scrollLeft <= 5;
        next.disabled = track.scrollLeft + track.clientWidth >= track.scrollWidth - 5;
    }

    /** Desplaza el carrusel hasta un día (lo deja el primero a la vista). */
    static scrollToDay(day) {
        const track = document.querySelector('#week-agenda .agenda-days');
        const target = track?.querySelector(`.agenda-day[data-day="${day}"]`);
        if (!target) return;
        track.scrollTo({ left: target.offsetLeft - track.firstElementChild.offsetLeft, behavior: 'smooth' });
    }

    /** Desplaza el carrusel un día hacia delante o hacia atrás. */
    static scrollByDay(direction) {
        const track = document.querySelector('#week-agenda .agenda-days');
        const first = track?.querySelector('.agenda-day');
        if (!first) return;
        const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
        track.scrollBy({ left: direction * (first.getBoundingClientRect().width + gap), behavior: 'smooth' });
    }

    static attachListeners(section) {
        if (section.dataset.ready) return;
        section.dataset.ready = '1';

        // Estado del carrusel al desplazarse o cambiar el tamaño de la ventana
        const track = section.querySelector('.agenda-days');
        let frame = 0;
        const schedule = () => {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => this.updateCarousel());
        };
        track.addEventListener('scroll', schedule, { passive: true });
        // Cambios de tamaño, incluido volver a mostrarse tras quitar una búsqueda
        if (typeof ResizeObserver === 'function') {
            new ResizeObserver(schedule).observe(track);
        } else {
            window.addEventListener('resize', schedule);
        }

        section.addEventListener('click', (e) => {
            const arrow = e.target.closest('.agenda-arrow');
            if (arrow) {
                this.scrollByDay(Number(arrow.dataset.dir));
                return;
            }
            const dayButton = e.target.closest('.agenda-daybtn');
            if (dayButton) {
                this.scrollToDay(dayButton.dataset.day);
                return;
            }
            const tab = e.target.closest('.agenda-tab');
            if (tab && !this.current) return; // agenda generada aún sin actualizar
            if (tab) {
                this.current = this.views.find((view) => view.key === tab.dataset.view) || this.current;
                this.render();
                return;
            }
            const chip = e.target.closest('.agenda-chip');
            if (chip && !this.current) return;
            if (chip) {
                this.setProvince(chip.dataset.province);
                return;
            }
            const more = e.target.closest('.agenda-more');
            if (more) {
                more.closest('.agenda-day').querySelectorAll('.agenda-item[hidden]').forEach((item) => { item.hidden = false; });
                more.remove();
                this.updateCarousel();
                return;
            }
            // Título: clic normal abre el modal; Ctrl/Cmd o clic central, la página del evento
            const link = e.target.closest('.agenda-title');
            if (!link || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            const event = this.events.find((item) => String(item.id) === link.dataset.eventId);
            if (!event || !document.getElementById(CONFIG.MODAL_IDS.EVENT_DETAILS)) return;
            e.preventDefault();
            EventsRenderer.showEventDetails(event);
        });
    }
}

// Módulo de utilidades generales
import { CONFIG } from '../config.js';
import { eventPath } from './slug.js';

/**
 * Utilidades para manejo de fechas
 */
export class DateUtils {
    static getLastDayOfMonth(year, month) {
        return new Date(year, month, 0).getDate();
    }

    static getMonthStartEnd(year, month) {
        const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
        const endDate = `${year}-${String(month).padStart(2, '0')}-${this.getLastDayOfMonth(year, month)}`;
        return { startDate, endDate };
    }

    static todayISO() {
        const now = new Date();
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    }

    static constructDateQuery(year, month, startDate, endDate) {
        const now = new Date();
        let startDateQuery = startDate;
        let endDateQuery = endDate;

        if (month && year) {
            ({ startDate: startDateQuery, endDate: endDateQuery } = this.getMonthStartEnd(year, month));
        } else if (month && !year) {
            // Sin año: la próxima vez que llegue ese mes (si ya pasó este año, el que viene)
            const targetYear = Number(month) < now.getMonth() + 1 ? now.getFullYear() + 1 : now.getFullYear();
            ({ startDate: startDateQuery, endDate: endDateQuery } = this.getMonthStartEnd(targetYear, month));
        } else if (year && !month) {
            startDateQuery = `${year}-01-01`;
            endDateQuery = `${year}-12-31`;
        }

        return { startDateQuery, endDateQuery };
    }

    static formatDate(dateString) {
        const date = new Date(dateString);
        return date.toLocaleDateString(CONFIG.DATE_CONFIG.LOCALE, {
            day: 'numeric',
            month: 'long',
            year: 'numeric'
        });
    }

    static formatTime(dateString) {
        if (!dateString) return '';
        const parts = dateString.split(' ');
        if (parts.length < 2) return '';
        const time = parts[1];
        const [hours, minutes] = time.split(':');
        return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
    }

    static isAllDayEvent(startTime, endTime) {
        return (startTime === CONFIG.DATE_CONFIG.ALL_DAY_START && endTime === CONFIG.DATE_CONFIG.ALL_DAY_END);
    }

    static datePart(dateString) {
        return dateString ? dateString.split(' ')[0] : '';
    }

    static MONTH_NAMES = [
        'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
        'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'
    ];

    /**
     * Descompone "YYYY-MM-DD HH:MM:SS" (hora de Madrid) en sus partes, tal cual.
     * No usa `new Date(string)`: eso interpreta la cadena en la zona horaria del
     * navegador y desplazaba el día de los eventos que empiezan a las 00:00.
     */
    static parseDateTime(dateString) {
        const match = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(dateString || '');
        if (!match) return null;
        const [, year, month, day, hours = '00', minutes = '00', seconds = '00'] = match;
        return {
            year: Number(year),
            month: Number(month) - 1, // 0-11
            day: Number(day),
            hours: Number(hours),
            minutes: Number(minutes),
            seconds: Number(seconds)
        };
    }

    /**
     * Corrige eventos de día completo importados con el fallo antiguo de la API:
     * medianoche UTC pasada a hora de Madrid (01:00 / 02:00 en inicio y fin) y
     * fecha de fin exclusiva (un día de más). Devuelve el evento tal cual si no aplica.
     */
    static normalizeEventDates(event) {
        if (!event?.start_date || !event?.end_date) return event;

        const start = this.parseDateTime(event.start_date);
        const end = this.parseDateTime(event.end_date);
        if (!start || !end) return event;

        const sameTime = start.hours === end.hours && start.minutes === 0 && end.minutes === 0
            && start.seconds === 0 && end.seconds === 0;
        if (!sameTime || (start.hours !== 1 && start.hours !== 2)) return event;

        const startUTC = Date.UTC(start.year, start.month, start.day);
        const endUTC = Date.UTC(end.year, end.month, end.day);
        if (endUTC <= startUTC) return event;

        // Debe coincidir con el desfase de Madrid respecto a UTC ese día (+1 invierno, +2 verano)
        const madridHour = Number(new Intl.DateTimeFormat('en-GB', {
            timeZone: CONFIG.DATE_CONFIG.TIMEZONE, hour: '2-digit', hourCycle: 'h23'
        }).format(new Date(startUTC)));
        if (madridHour !== start.hours) return event;

        const lastDay = new Date(endUTC - 24 * 60 * 60 * 1000);
        const pad = (n) => String(n).padStart(2, '0');
        const isoDay = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;

        return {
            ...event,
            start_date: `${isoDay(start.year, start.month, start.day)} 00:00:00`,
            end_date: `${isoDay(lastDay.getUTCFullYear(), lastDay.getUTCMonth(), lastDay.getUTCDate())} 23:59:59`
        };
    }

    /** Fecha de hoy en Madrid como "YYYY-MM-DD". */
    static todayInMadrid(date = new Date()) {
        return new Intl.DateTimeFormat('en-CA', { timeZone: CONFIG.DATE_CONFIG.TIMEZONE }).format(date);
    }

    static formatEventDate(startDate, endDate) {
        const start = this.parseDateTime(startDate);
        const end = this.parseDateTime(endDate) || start;
        if (!start) return '';

        const startDay = start.day;
        const startMonth = this.MONTH_NAMES[start.month];
        const startYear = start.year;

        const endDay = end.day;
        const endMonth = this.MONTH_NAMES[end.month];
        const endYear = end.year;

        if (startYear === endYear) {
            if (start.month === end.month) {
                if (startDay === endDay) {
                    return `${startDay} de ${startMonth} de ${startYear}`;
                } else {
                    return `${startDay} al ${endDay} de ${startMonth} de ${startYear}`;
                }
            } else {
                return `${startDay} de ${startMonth} al ${endDay} de ${endMonth} de ${startYear}`;
            }
        } else {
            return `${startDay} de ${startMonth} de ${startYear} al ${endDay} de ${endMonth} de ${endYear}`;
        }
    }

    static formatToStandardDateTime(date, time) {
        return `${date} ${time}:00`;
    }

    static getCurrentCreateDate() {
        const now = new Date();
        const year = now.getFullYear();
        const month = String(now.getMonth() + 1).padStart(2, '0');
        const day = String(now.getDate()).padStart(2, '0');
        const hours = String(now.getHours()).padStart(2, '0');
        const minutes = String(now.getMinutes()).padStart(2, '0');
        const seconds = String(now.getSeconds()).padStart(2, '0');
        
        return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
    }

    static formatUpdateDate(dateString) {
        const date = new Date(dateString);
        return date.toLocaleDateString(CONFIG.DATE_CONFIG.LOCALE, {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    }
}

/**
 * Utilidades para manejo del DOM
 */
export class DOMUtils {
    static createElement(tag, className = '', innerHTML = '') {
        const element = document.createElement(tag);
        if (className) element.className = className;
        if (innerHTML) element.innerHTML = innerHTML;
        return element;
    }

    static show(selector) {
        const element = typeof selector === 'string' ? document.querySelector(selector) : selector;
        if (element) element.style.display = 'block';
    }

    static hide(selector) {
        const element = typeof selector === 'string' ? document.querySelector(selector) : selector;
        if (element) element.style.display = 'none';
    }

    static toggleClass(selector, className, condition = null) {
        const element = typeof selector === 'string' ? document.querySelector(selector) : selector;
        if (!element) return;
        
        if (condition === null) {
            element.classList.toggle(className);
        } else {
            element.classList.toggle(className, condition);
        }
    }

    static addClass(selector, className) {
        const element = typeof selector === 'string' ? document.querySelector(selector) : selector;
        if (element) element.classList.add(className);
    }

    static removeClass(selector, className) {
        const element = typeof selector === 'string' ? document.querySelector(selector) : selector;
        if (element) element.classList.remove(className);
    }
}

/**
 * Utilidades para clonado y manipulación de objetos
 */
export class ObjectUtils {
    static clone(obj) {
        return JSON.parse(JSON.stringify(obj));
    }

    static isEmpty(obj) {
        return Object.keys(obj).length === 0;
    }

    static pick(obj, keys) {
        const result = {};
        keys.forEach(key => {
            if (key in obj) result[key] = obj[key];
        });
        return result;
    }
}

/**
 * Utilidades para validación
 */
export class ValidationUtils {
    static isValidEmail(email) {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        return emailRegex.test(email);
    }

    static isValidDate(dateString) {
        const date = new Date(dateString);
        return date instanceof Date && !isNaN(date);
    }

    static isValidTime(timeString) {
        const timeRegex = /^([01]?[0-9]|2[0-3]):[0-5][0-9]$/;
        return timeRegex.test(timeString);
    }
}

/**
 * Utilidades para URLs y navegación
 */
export class URLUtils {
    static getQueryParam(param) {
        const urlParams = new URLSearchParams(window.location.search);
        return urlParams.get(param);
    }

    /**
     * ¿Es la web generada, con páginas /eventos/<slug>-<id>/? (scripts/build-site.mjs
     * añade esta meta a la portada). Sirviendo el repo tal cual no existen esas páginas.
     */
    static hasEventPages() {
        return Boolean(document.querySelector('meta[name="comicplan:event-pages"]'));
    }

    /** URL pública de un evento: su página, o ?id= si no hay páginas generadas. */
    static eventURL(event) {
        return this.hasEventPages()
            ? `${window.location.origin}${eventPath(event)}`
            : `${window.location.origin}/?id=${event.id}`;
    }

    /** ¿La URL actual es la de un evento (página o enlace antiguo ?id=)? */
    static isEventURL() {
        return window.location.pathname.startsWith('/eventos/')
            || new URLSearchParams(window.location.search).has('id');
    }

    /** Al abrir el modal de un evento, la URL pasa a ser la de su página. */
    static updateURL(event) {
        if (!this.isEventURL()) {
            this.urlBeforeModal = `${window.location.pathname}${window.location.search}`;
        }
        const target = this.hasEventPages() ? eventPath(event) : `/?id=${event.id}`;
        history.pushState({ eventModal: event.id }, '', target);
    }

    /** Al cerrar el modal se vuelve a la URL en la que se estaba. */
    static restoreURL() {
        if (!this.isEventURL()) return;
        history.replaceState(null, '', this.urlBeforeModal || '/');
    }

    static encodeForURL(text) {
        return encodeURIComponent(text);
    }
}
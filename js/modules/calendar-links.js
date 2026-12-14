// Fechas de evento en hora de Madrid y enlaces de calendario y mapa.
// Lo usan el modal de la portada (navegador) y las páginas estáticas (scripts/lib/event-page.mjs).
import { CONFIG } from '../config.js';
import { DateUtils } from './utils.js';

const TIMEZONE = CONFIG.DATE_CONFIG.TIMEZONE;

const pad = (n) => String(n).padStart(2, '0');

/** Desfase de Madrid respecto a UTC (minutos) en esa hora local. */
function madridOffsetMinutes(p) {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: TIMEZONE, timeZoneName: 'longOffset' })
        .formatToParts(new Date(Date.UTC(p.year, p.month, p.day, p.hours, p.minutes)));
    const name = parts.find((part) => part.type === 'timeZoneName')?.value || 'GMT';
    const match = /GMT([+-])(\d{2}):(\d{2})/.exec(name);
    return match ? (match[1] === '+' ? 1 : -1) * (Number(match[2]) * 60 + Number(match[3])) : 0;
}

function offsetString(minutes) {
    const sign = minutes >= 0 ? '+' : '-';
    const abs = Math.abs(minutes);
    return `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

/** Fecha y hora UTC (Date) de una fecha "YYYY-MM-DD HH:MM:SS" en hora de Madrid. */
function madridToUTC(p) {
    return new Date(Date.UTC(p.year, p.month, p.day, p.hours, p.minutes, p.seconds) - madridOffsetMinutes(p) * 60000);
}

export const isoDate = (p) => `${p.year}-${pad(p.month + 1)}-${pad(p.day)}`;
const compactDate = (p) => `${p.year}${pad(p.month + 1)}${pad(p.day)}`;
const compactUTC = (date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

function nextDay(p) {
    const d = new Date(Date.UTC(p.year, p.month, p.day + 1));
    return { year: d.getUTCFullYear(), month: d.getUTCMonth(), day: d.getUTCDate(), hours: 0, minutes: 0, seconds: 0 };
}

/** Información de fechas lista para pintar y para los datos estructurados. */
export function eventTiming(event) {
    const start = DateUtils.parseDateTime(event.start_date);
    const end = DateUtils.parseDateTime(event.end_date) || start;
    const startTime = DateUtils.formatTime(event.start_date);
    const endTime = DateUtils.formatTime(event.end_date || event.start_date);
    const allDay = DateUtils.isAllDayEvent(startTime, endTime);

    return {
        start,
        end,
        allDay,
        dateText: DateUtils.formatEventDate(event.start_date, event.end_date),
        timeText: allDay ? 'Todo el día' : `${startTime} a ${endTime}`,
        // schema.org: solo fecha si es de día completo; si no, fecha y hora con desfase de Madrid
        schemaStart: allDay ? isoDate(start)
            : `${isoDate(start)}T${pad(start.hours)}:${pad(start.minutes)}:00${offsetString(madridOffsetMinutes(start))}`,
        schemaEnd: allDay ? isoDate(end)
            : `${isoDate(end)}T${pad(end.hours)}:${pad(end.minutes)}:00${offsetString(madridOffsetMinutes(end))}`,
        endDay: isoDate(end)
    };
}

export function truncate(text, max) {
    if (text.length <= max) return text;
    const cut = text.slice(0, max - 1);
    return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max - 20)).replace(/[\s,.;:]+$/, '')}…`;
}

/* Enlaces de calendario y mapa */

function calendarRange(timing) {
    if (timing.allDay) {
        return { start: compactDate(timing.start), end: compactDate(nextDay(timing.end)) };
    }
    return { start: compactUTC(madridToUTC(timing.start)), end: compactUTC(madridToUTC(timing.end)) };
}

export function googleCalendarUrl(event, timing, pageUrl, plainDescription) {
    const range = calendarRange(timing);
    const params = new URLSearchParams({
        action: 'TEMPLATE',
        text: event.summary,
        dates: `${range.start}/${range.end}`,
        details: truncate(`${plainDescription}\n\n${pageUrl}`.trim(), 1500),
        location: event.address || event.city || ''
    });
    return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

const icsEscape = (text) => String(text ?? '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');

export function icsContent(event, timing, pageUrl, plainDescription) {
    const range = calendarRange(timing);
    const dateLines = timing.allDay
        ? [`DTSTART;VALUE=DATE:${range.start}`, `DTEND;VALUE=DATE:${range.end}`]
        : [`DTSTART:${range.start}`, `DTEND:${range.end}`];
    return [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//ComicPlan//Eventos de comic//ES',
        'BEGIN:VEVENT',
        `UID:evento-${event.id}@comicplan.com`,
        `DTSTAMP:${compactUTC(new Date())}`,
        ...dateLines,
        `SUMMARY:${icsEscape(event.summary)}`,
        `LOCATION:${icsEscape(event.address || event.city)}`,
        `DESCRIPTION:${icsEscape(truncate(`${plainDescription}\n\n${pageUrl}`.trim(), 1500))}`,
        `URL:${pageUrl}`,
        'END:VEVENT',
        'END:VCALENDAR'
    ].join('\r\n');
}

export function mapsUrl(event) {
    const query = [event.address, event.city].filter(Boolean).join(', ') || event.city || '';
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

// Script de 404.html. Las páginas de evento se generan cada 12 horas, así que una
// URL /eventos/<slug>-<id>/ puede no existir todavía o haber cambiado de slug:
// - si el evento existe y su URL es otra (título cambiado) → redirige a la buena
// - si la URL ya es la buena pero aún no hay página (evento nuevo) → lo pinta aquí
// - si no existe → se queda el mensaje de "página no encontrada"
import { CONFIG } from './config.js';
import { DateUtils } from './modules/utils.js';
import { escapeHTML, sanitizeHTML } from './modules/sanitize.js';
import { eventPath, eventIdFromPath } from './modules/slug.js';

const container = document.getElementById('not-found');

function renderEvent(event) {
    const startTime = DateUtils.formatTime(event.start_date);
    const endTime = DateUtils.formatTime(event.end_date);
    const timeText = DateUtils.isAllDayEvent(startTime, endTime) ? 'Todo el día' : `${startTime} a ${endTime}`;
    const mapsQuery = encodeURIComponent([event.address, event.city].filter(Boolean).join(', '));

    document.title = `${event.summary} | ComicPlan`;
    container.innerHTML = `
        <nav aria-label="Ruta de navegación">
            <ol class="breadcrumb">
                <li class="breadcrumb-item"><a href="/">Inicio</a></li>
                <li class="breadcrumb-item">${escapeHTML(event.province || 'España')}</li>
                <li class="breadcrumb-item active" aria-current="page">${escapeHTML(event.summary)}</li>
            </ol>
        </nav>
        <article class="card event-detail shadow-sm">
            <div class="card-body p-4">
                ${event.type ? `<span class="badge text-bg-secondary mb-2">${escapeHTML(event.type)}</span>` : ''}
                <h1 class="h2 fw-bold">${escapeHTML(event.summary)}</h1>
                <dl class="row event-facts mt-3 mb-0">
                    <dt class="col-sm-3">Fecha</dt>
                    <dd class="col-sm-9">${escapeHTML(DateUtils.formatEventDate(event.start_date, event.end_date))}</dd>
                    <dt class="col-sm-3">Hora</dt>
                    <dd class="col-sm-9">${escapeHTML(timeText)}</dd>
                    ${event.address ? `<dt class="col-sm-3">Dirección</dt><dd class="col-sm-9">${escapeHTML(event.address)}</dd>` : ''}
                    <dt class="col-sm-3">Ciudad</dt>
                    <dd class="col-sm-9">${escapeHTML([event.city, event.community].filter(Boolean).join(', '))}</dd>
                    <dt class="col-sm-3">Provincia</dt>
                    <dd class="col-sm-9">${escapeHTML(event.province || '')}</dd>
                </dl>
                ${event.description ? `<section class="mt-4"><h2 class="h5">Información</h2>
                    <div class="event-description">${sanitizeHTML(event.description)}</div></section>` : ''}
                <div class="d-flex flex-wrap gap-2 mt-4">
                    <a class="btn btn-outline-secondary" href="https://www.google.com/maps/search/?api=1&query=${mapsQuery}" target="_blank" rel="noopener noreferrer">Cómo llegar</a>
                    <a class="btn btn-primary" href="/">Ver todos los eventos</a>
                </div>
            </div>
        </article>`;
}

async function resolveEventURL() {
    const id = eventIdFromPath(window.location.pathname);
    if (!id) return;

    try {
        const response = await fetch(`${CONFIG.API_URL}/events/${id}`);
        if (!response.ok) return; // el evento no existe: se queda el 404
        const event = DateUtils.normalizeEventDates(await response.json());
        const target = eventPath(event);

        if (target !== window.location.pathname) {
            window.location.replace(target);
        } else {
            renderEvent(event);
        }
    } catch (error) {
        console.error('No se pudo comprobar el evento:', error);
    }
}

resolveEventURL();

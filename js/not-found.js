// Script de 404.html. Las páginas de evento se generan cada 12 horas, así que una
// URL /eventos/<slug>-<id>/ puede no existir todavía o haber cambiado de slug:
// - si el evento existe y su URL es otra (título cambiado) → redirige a la buena
// - si la URL ya es la buena pero aún no hay página (evento nuevo) → lo pinta aquí
// - si no existe → se queda el mensaje de "página no encontrada"
import { CONFIG } from './config.js';
import { DateUtils } from './modules/utils.js';
import { eventPath, eventIdFromPath } from './modules/slug.js';
import { breadcrumbHTML } from './modules/components/pieces.js';
import { eventHeaderHTML, eventSheetHTML } from './modules/components/event-sheet.js';

const container = document.getElementById('not-found');

/** Las mismas piezas que la página generada del evento (scripts/lib/event-page.mjs). */
function renderEvent(event) {
    const today = DateUtils.todayInMadrid();
    document.title = `${event.summary} | ComicPlan`;
    container.innerHTML = `
        ${breadcrumbHTML([{ name: 'Inicio', path: '/' }, { name: event.province || 'España' }, { name: event.summary }])}
        ${eventHeaderHTML(event, { today })}
        ${eventSheetHTML(event, { today, pageUrl: `${CONFIG.SITE_URL}${eventPath(event)}` })}
        <p class="page-section"><a class="btn btn-primary" href="/">Ver todos los eventos de cómic</a></p>`;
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

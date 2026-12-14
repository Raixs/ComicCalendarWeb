// Módulo de gestión de eventos
import { CONFIG, APP_STATE } from '../config.js';
import { AuthManager } from './auth.js';
import { AlertManager, LoadingManager, LastUpdatedManager, MetaManager } from './ui.js';
import { DateUtils, URLUtils } from './utils.js';
import { escapeHTML, sanitizeHTML, htmlToText } from './sanitize.js';
import { eventCardHTML } from './event-card.js';
import { eventTiming, googleCalendarUrl, icsContent, mapsUrl } from './calendar-links.js';
import { eventPath } from './slug.js';
import { logger } from './logger.js';

/**
 * Gestor de eventos - API calls
 */
export class EventsAPI {
    static async fetchEvents(query = '') {
        const url = query ? `${CONFIG.API_URL}/events/search/${query}` : `${CONFIG.API_URL}/events/?limit=${CONFIG.EVENTS_LIMIT}&offset=${APP_STATE.offset}`;

        try {
            const response = await fetch(url);

            // Si es 404, intentamos devolver el cuerpo de la respuesta porque puede contener "No events found"
            if (response.status === 404) {
                try {
                    return await response.json();
                } catch (e) {
                    // Si no se puede parsear JSON, lanzamos el error estándar
                    throw new Error(`HTTP error! status: ${response.status}`, { cause: e });
                }
            }

            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            const data = await response.json();
            if (Array.isArray(data?.events)) {
                data.events = data.events.map(event => DateUtils.normalizeEventDates(event));
            }
            return data;
        } catch (error) {
            console.error('Error fetching events:', error);
            throw error;
        }
    }

    static async fetchEventById(eventId) {
        try {
            const response = await fetch(`${CONFIG.API_URL}/events/${eventId}`);
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            return DateUtils.normalizeEventDates(await response.json());
        } catch (error) {
            console.error('Error fetching event by ID:', error);
            throw error;
        }
    }

    static async createEvent(eventData) {
        try {
            const response = await fetch(`${CONFIG.API_URL}/events/`, {
                method: 'POST',
                headers: AuthManager.getAuthHeaders(),
                body: JSON.stringify(eventData)
            });

            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.detail || 'Error al crear evento');
            }

            return await response.json();
        } catch (error) {
            console.error('Error creating event:', error);
            throw error;
        }
    }

    static async updateEvent(eventId, eventData) {
        try {
            const response = await fetch(`${CONFIG.API_URL}/events/${eventId}/`, {
                method: 'PUT',
                headers: AuthManager.getAuthHeaders(),
                body: JSON.stringify(eventData)
            });

            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.detail || 'Error al actualizar evento');
            }

            return await response.json();
        } catch (error) {
            console.error('Error updating event:', error);
            throw error;
        }
    }

    static async deleteEvent(eventId) {
        try {
            const response = await fetch(`${CONFIG.API_URL}/events/${eventId}`, {
                method: 'DELETE',
                headers: AuthManager.getAuthHeaders()
            });

            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.detail || 'Error al eliminar evento');
            }

            return true;
        } catch (error) {
            console.error('Error deleting event:', error);
            throw error;
        }
    }
}

/**
 * Gestor de eventos - Business Logic
 */
const EVENTS_CACHE_KEY = 'events_cache';

/**
 * Caché en localStorage de la última lista de eventos inicial
 */
export class EventsCache {
    static load() {
        try {
            const raw = localStorage.getItem(EVENTS_CACHE_KEY);
            if (!raw) return null;
            const data = JSON.parse(raw);
            return Array.isArray(data?.events) && data.events.length > 0 ? data : null;
        } catch (error) {
            return null;
        }
    }

    static save(data) {
        try {
            localStorage.setItem(EVENTS_CACHE_KEY, JSON.stringify({
                events: data.events,
                total: data.total,
                last_updated: data.last_updated,
                saved_at: Date.now()
            }));
        } catch (error) {
            // localStorage lleno o bloqueado: la caché es opcional
        }
    }
}

export class EventsManager {
    /**
     * Lanza la petición de la lista inicial de eventos sin esperar a nada más.
     * Devuelve la promesa para que loadEvents() la consuma cuando la app esté lista.
     */
    static prefetchEvents() {
        const request = EventsAPI.fetchEvents();
        // Evitar "unhandled rejection" si falla antes de que alguien la espere;
        // quien haga await de `request` seguirá recibiendo el error.
        request.catch(() => {});
        return request;
    }

    /**
     * Pinta al instante los últimos eventos guardados. Devuelve true si había caché.
     */
    static renderCachedEvents() {
        const cached = EventsCache.load();
        if (!cached) return false;

        logger.debug(`⚡ Mostrando ${cached.events.length} eventos desde caché`);
        APP_STATE.totalEvents = cached.total;
        LastUpdatedManager.update(cached.last_updated);
        EventsRenderer.displayEvents(cached.events.map(event => DateUtils.normalizeEventDates(event)));
        return true;
    }

    static async loadEvents({ request = null, showLoader = true } = {}) {
        logger.debug('📅 Cargando eventos...');

        // Prevenir múltiples cargas concurrentes
        if (APP_STATE.isEventsLoading) {
            logger.debug('⚠️ Ya se están cargando eventos, saltando llamada duplicada');
            return;
        }

        APP_STATE.isEventsLoading = true;

        // La lista inicial no es una búsqueda: sin paginación y desde el principio
        APP_STATE.isSearching = false;
        APP_STATE.offset = 0;
        EventsRenderer.setListHeading('Últimos eventos añadidos');  // también vuelve a mostrar la agenda

        try {
            if (showLoader) LoadingManager.show();

            const data = await (request ?? EventsAPI.fetchEvents());
            const events = data.events;
            APP_STATE.totalEvents = data.total;

            LastUpdatedManager.update(data.last_updated);

            EventsRenderer.displayEvents(events);
            LoadingManager.hide();

            // Guardar sólo la lista inicial (sin paginar) para el próximo arranque
            if (APP_STATE.offset === 0 && Array.isArray(events)) {
                EventsCache.save(data);
            }

            // Ocultar paginación en carga inicial
            document.querySelector(CONFIG.SELECTORS.PAGINATION_INFO).style.display = 'none';
            document.querySelector(CONFIG.SELECTORS.LOAD_MORE_BUTTON).style.display = 'none';

        } catch (error) {
            LoadingManager.hide();
            AlertManager.error('Error al cargar eventos: ' + error.message);
        } finally {
            APP_STATE.isEventsLoading = false;
        }
    }

    static async loadEventById(eventId) {
        try {
            const event = await EventsAPI.fetchEventById(eventId);
            EventsRenderer.showEventDetails(event);
            return event;
        } catch (error) {
            EventsRenderer.showInvalidEventMessage();
            return null;
        }
    }

    static async loadMoreEvents() {
        // Evitar dobles clics: dos peticiones con el mismo offset duplicarían tarjetas
        if (APP_STATE.isLoadingMore) return;
        APP_STATE.isLoadingMore = true;

        const loadMoreButton = document.querySelector(CONFIG.SELECTORS.LOAD_MORE_BUTTON);
        if (loadMoreButton) loadMoreButton.disabled = true;

        const nextOffset = APP_STATE.offset + CONFIG.EVENTS_LIMIT;

        try {
            LoadingManager.show();

            // Importación dinámica para evitar dependencias circulares
            const { SearchManager } = await import('./search.js');
            const filters = SearchManager.lastFilters ?? SearchManager.buildQueryParams().filters;
            const data = await EventsAPI.fetchEvents(SearchManager.buildPageQuery(filters, nextOffset));
            const events = data.events || [];

            // Solo avanzar el offset cuando la página ha llegado bien
            APP_STATE.offset = nextOffset;
            EventsRenderer.displayEvents(events, true);
        } catch (error) {
            AlertManager.error('Error al cargar más eventos: ' + error.message);
        } finally {
            LoadingManager.hide();
            if (loadMoreButton) loadMoreButton.disabled = false;
            APP_STATE.isLoadingMore = false;
            EventsRenderer.updatePaginationInfo();
            EventsRenderer.toggleLoadMoreButton();
        }
    }

    static async uploadEvent(eventData) {
        try {
            const result = await EventsAPI.createEvent(eventData);

            // Cerrar modal
            const uploadModal = bootstrap.Modal.getInstance(document.getElementById(CONFIG.MODAL_IDS.UPLOAD_EVENT));
            if (uploadModal) uploadModal.hide();

            AlertManager.success(['Evento creado exitosamente.', 'La página pública del evento se actualizará en la próxima publicación de la web (puede tardar unas horas).']);

            // Recargar eventos
            APP_STATE.offset = 0;
            this.loadEvents();

            return result;
        } catch (error) {
            AlertManager.error(error.message);
            throw error;
        }
    }

    static async updateEvent(eventId, eventData) {
        try {
            const result = await EventsAPI.updateEvent(eventId, eventData);

            // Cerrar modal
            const editModal = bootstrap.Modal.getInstance(document.getElementById(CONFIG.MODAL_IDS.EDIT_EVENT));
            if (editModal) editModal.hide();

            AlertManager.success(['Evento actualizado exitosamente.', 'La página pública del evento se actualizará en la próxima publicación de la web (puede tardar unas horas).']);

            // Recargar eventos
            this.loadEvents();

            return result;
        } catch (error) {
            AlertManager.error(error.message);
            throw error;
        }
    }

    static async deleteEvent(eventId) {
        try {
            await EventsAPI.deleteEvent(eventId);

            // Cerrar modal
            const deleteModal = bootstrap.Modal.getInstance(document.getElementById(CONFIG.MODAL_IDS.DELETE_EVENT));
            if (deleteModal) deleteModal.hide();

            AlertManager.success(['Evento eliminado exitosamente.', 'Su página pública desaparecerá en la próxima publicación de la web (puede tardar unas horas).']);

            // Recargar eventos
            this.loadEvents();

        } catch (error) {
            AlertManager.error(error.message);
            throw error;
        }
    }
}

/**
 * Renderizador de eventos
 */
export class EventsRenderer {
    /**
     * Cabecera de la lista de tarjetas: "Últimos eventos añadidos" o "Resultados de la
     * búsqueda" con un resumen de los filtros y el botón para quitar la búsqueda.
     * Mientras se muestran resultados de búsqueda, la agenda de la semana se oculta.
     */
    static setListHeading(text, { summary = '', searching = false } = {}) {
        const heading = document.getElementById('events-heading');
        if (heading) heading.textContent = text;

        const summaryElement = document.getElementById('events-summary');
        if (summaryElement) {
            summaryElement.textContent = summary;
            summaryElement.hidden = !summary;
        }
        const clearButton = document.getElementById('clear-search');
        if (clearButton) clearButton.hidden = !searching;

        this.setAgendaSuppressed(searching);
    }

    /**
     * Oculta la agenda de la semana mientras se ven resultados de búsqueda. Usa el atributo
     * hidden (no depende de styles.css) y una marca para que la agenda no se vuelva a
     * mostrar si termina de cargar después de buscar.
     */
    static setAgendaSuppressed(suppressed) {
        const agenda = document.getElementById('week-agenda');
        if (!agenda) return;
        agenda.dataset.suppressed = suppressed ? '1' : '';
        agenda.classList.toggle('is-suppressed', suppressed);
        if (suppressed) {
            agenda.hidden = true;
        } else if (agenda.dataset.loaded === '1') {
            agenda.hidden = false;
        }
    }

    static displayEvents(events, append = false) {
        const eventsContainer = document.querySelector(CONFIG.SELECTORS.EVENTS_CONTAINER);
        if (!eventsContainer) return;

        if (!append) {
            eventsContainer.innerHTML = '';
        }

        events.forEach(event => {
            const eventCard = this.createEventCard(event);
            eventsContainer.appendChild(eventCard);
        });
    }

    static createEventCard(event) {
        const eventCard = document.createElement('div');
        eventCard.className = 'col';
        eventCard.innerHTML = eventCardHTML(event, { isAdmin: AuthManager.isAuthenticated() });

        // Añadir event listeners
        this.attachEventCardListeners(eventCard, event);

        return eventCard;
    }

    static attachEventCardListeners(eventCard, event) {
        // Click en la tarjeta (o en su título) para abrir el modal de detalles.
        // El título es un enlace real a la página del evento: con Ctrl/Cmd/Mayús o
        // clic central se abre la página; los enlaces de la descripción se respetan.
        eventCard.addEventListener('click', (e) => {
            if (e.target.closest('button')) return;
            const link = e.target.closest('a');
            const isOwnLink = link && (link.classList.contains('event-title-link') || link.classList.contains('show-more'));
            if (link && !isOwnLink) return;
            if (isOwnLink && (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0)) return;
            e.preventDefault();
            this.showEventDetails(event);
        });

        // Botón ver detalles
        const viewDetailsBtn = eventCard.querySelector('.view-details-btn');
        viewDetailsBtn?.addEventListener('click', (e) => {
            e.stopPropagation();
            this.showEventDetails(event);
        });

        // Botón compartir
        const shareBtn = eventCard.querySelector('.share-event-btn');
        shareBtn?.addEventListener('click', (e) => {
            e.stopPropagation();
            window.shareEvent?.(event);
        });

        // Botones de administración
        if (AuthManager.isAuthenticated()) {
            const editBtn = eventCard.querySelector('.edit-event-btn');
            editBtn?.addEventListener('click', (e) => {
                e.stopPropagation();
                window.editEvent(event.id);
            });

            const deleteBtn = eventCard.querySelector('.delete-event-btn');
            deleteBtn?.addEventListener('click', (e) => {
                e.stopPropagation();
                window.confirmDeleteEvent(event.id);
            });
        }
    }

    static showEventDetails(event) {
        // Las tarjetas desde caché se pintan antes de inyectar los modales
        if (!document.getElementById(CONFIG.MODAL_IDS.EVENT_DETAILS)) return;

        // Preparar datos del evento
        const startTimeFormatted = DateUtils.formatTime(event.start_date);
        const endTimeFormatted = DateUtils.formatTime(event.end_date);
        const allDayEvent = DateUtils.isAllDayEvent(startTimeFormatted, endTimeFormatted);
        const dateDisplay = DateUtils.formatEventDate(event.start_date, event.end_date);
        const timeDisplay = allDayEvent ? 'Todo el día' : `${startTimeFormatted} a ${endTimeFormatted}`;

        // Actualizar modal
        document.getElementById('eventDetailsModalLabel').textContent = event.summary;
        document.getElementById('modalEventDate').textContent = dateDisplay;
        document.getElementById('modalEventTime').textContent = timeDisplay;
        document.getElementById('modalEventCity').textContent = `${event.city}, ${event.community}`;
        document.getElementById('modalEventProvince').textContent = event.province;
        document.getElementById('modalEventAddress').textContent = event.address;
        document.getElementById('modalEventType').textContent = event.type;
        document.getElementById('modalEventDescription').innerHTML = sanitizeHTML(event.description);

        // Fecha de actualización
        const modalEventUpdateDate = document.getElementById('modalEventUpdateDate');
        const modalEventUpdateDateText = document.getElementById('modalEventUpdateDateText');
        if (event.update_date && event.update_date !== "1970-01-01 00:00:00") {
            const updateDateFormatted = DateUtils.formatUpdateDate(event.update_date);
            modalEventUpdateDateText.textContent = updateDateFormatted;
            modalEventUpdateDate.style.display = 'block';
        } else {
            modalEventUpdateDate.style.display = 'none';
        }

        // Botones de administración
        const adminButtons = document.getElementById('adminButtons');
        if (AuthManager.isAuthenticated()) {
            adminButtons.classList.remove(CONFIG.CSS_CLASSES.HIDDEN);
        } else {
            adminButtons.classList.add(CONFIG.CSS_CLASSES.HIDDEN);
        }

        // Configurar botones del modal
        this.setupModalButtons(event);

        // Actualizar URL y meta tags
        URLUtils.updateURL(event);
        MetaManager.updateForEvent({
            ...event,
            formattedDate: dateDisplay
        });

        // Mostrar modal
        const modalElement = document.getElementById(CONFIG.MODAL_IDS.EVENT_DETAILS);

        // Verificar si ya existe una instancia del modal y dispose si es necesario
        const existingModal = bootstrap.Modal.getInstance(modalElement);
        if (existingModal) {
            logger.debug('🔄 Eliminando instancia existente del modal');
            existingModal.dispose();
        }

        // Crear nueva instancia del modal
        const eventDetailsModal = new bootstrap.Modal(modalElement, {
            backdrop: true,
            keyboard: true,
            focus: true
        });

        logger.debug('🎯 Mostrando modal de detalles del evento');
        eventDetailsModal.show();
    }

    static setupModalButtons(event) {
        // Añadir al calendario: enlaces a Google Calendar y fichero .ics (sin librerías externas)
        const timing = eventTiming(event);
        const pageUrl = URLUtils.eventURL(event);
        const plainDescription = htmlToText(event.description);
        const googleLink = document.getElementById('googleCalendarLink');
        const icsLink = document.getElementById('icsCalendarLink');
        if (googleLink) googleLink.href = googleCalendarUrl(event, timing, pageUrl, plainDescription);
        if (icsLink) {
            icsLink.href = `data:text/calendar;charset=utf-8,${encodeURIComponent(icsContent(event, timing, pageUrl, plainDescription))}`;
            icsLink.download = `comicplan-evento-${event.id}.ics`;
        }

        // Enlace a la página del evento (solo en la web generada, donde existe)
        const pageLink = document.getElementById('eventPageLink');
        if (pageLink) {
            pageLink.href = eventPath(event);
            pageLink.classList.toggle(CONFIG.CSS_CLASSES.HIDDEN, !URLUtils.hasEventPages());
        }

        // Botón de direcciones
        const directionsLink = document.getElementById('getDirectionsBtn');
        if (directionsLink) directionsLink.href = mapsUrl(event);

        // Botón de compartir
        document.getElementById('shareEventBtn').onclick = () => {
            window.shareEvent(event);
        };

        // Botones de administración en el modal
        if (AuthManager.isAuthenticated()) {
            const editEventBtn = document.getElementById('editEventBtn');
            const deleteEventBtn = document.getElementById('deleteEventBtn');

            if (editEventBtn) {
                editEventBtn.onclick = () => window.editEvent(event.id);
            }

            if (deleteEventBtn) {
                deleteEventBtn.onclick = () => window.confirmDeleteEvent(event.id);
            }
        }
    }

    static showInvalidEventMessage() {
        const eventsContainer = document.querySelector(CONFIG.SELECTORS.EVENTS_CONTAINER);
        if (!eventsContainer) return;

        eventsContainer.innerHTML = `
            <div class="alert alert-danger text-center" role="alert">
                El evento que buscas no existe o ha sido eliminado.
            </div>`;
    }

    static displayNoResults(message) {
        const eventsContainer = document.querySelector(CONFIG.SELECTORS.EVENTS_CONTAINER);
        if (!eventsContainer) return;

        eventsContainer.innerHTML = `<div class="col-12"><p class="text-center text-muted">${escapeHTML(message)}</p></div>`;
    }

    static updatePaginationInfo() {
        const paginationInfo = document.querySelector(CONFIG.SELECTORS.PAGINATION_INFO);
        if (!paginationInfo) return;

        if (APP_STATE.isSearching && APP_STATE.totalEvents > 0) {
            paginationInfo.textContent = `Mostrando ${Math.min(APP_STATE.offset + CONFIG.EVENTS_LIMIT, APP_STATE.totalEvents)} de ${APP_STATE.totalEvents} eventos`;
            paginationInfo.style.display = 'block';
        } else {
            paginationInfo.style.display = 'none';
        }
    }

    static toggleLoadMoreButton() {
        const loadMoreButton = document.querySelector(CONFIG.SELECTORS.LOAD_MORE_BUTTON);
        if (!loadMoreButton) return;

        if (APP_STATE.isSearching && APP_STATE.totalEvents > APP_STATE.offset + CONFIG.EVENTS_LIMIT) {
            loadMoreButton.style.display = 'block';
        } else {
            loadMoreButton.style.display = 'none';
        }
    }
}
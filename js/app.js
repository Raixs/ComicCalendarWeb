// Punto de entrada principal de la aplicación
import { CONFIG, APP_STATE } from './config.js';
import { AuthManager, AuthEventHandlers } from './modules/auth.js';
import { EventsManager, EventsRenderer } from './modules/events.js';
import { SearchEventHandlers, FilterUtils } from './modules/search.js';
import { ModalEventHandlers, GraphsManager, ModalManager } from './modules/modals.js';
import { ServicesInitializer } from './modules/analytics.js';
import { AlertManager, ShareUtils } from './modules/ui.js';
import { URLUtils } from './modules/utils.js';
import { logger } from './modules/logger.js';
import { eventPath } from './modules/slug.js';
import { WeekAgenda } from './modules/week-agenda.js';

/**
 * Clase principal de la aplicación
 */
class ComicCalendarApp {
    constructor() {
        this.isInitialized = false;
    }

    /**
     * Inicializar la aplicación
     */
    async initialize() {
        if (this.isInitialized) return;

        try {
            logger.debug('Inicializando Comic Calendar App...');

            // En la web generada, los enlaces antiguos ?id=N llevan a la página del evento
            if (await this.redirectLegacyEventURL()) return;

            // Lanzar la petición de eventos antes que nada: es la más lenta y no depende de nada
            const eventsRequest = EventsManager.prefetchEvents();

            // Agenda de la semana / fin de semana: en paralelo, se pinta en cuanto llega
            WeekAgenda.load();

            // La web generada ya trae las primeras tarjetas en el HTML; si no, se pintan
            // al instante los últimos eventos guardados (si los hay) mientras llega la respuesta
            const hasPrerenderedEvents = Boolean(document.querySelector(`${CONFIG.SELECTORS.EVENTS_CONTAINER} .event-card`));
            const hasCachedEvents = EventsManager.renderCachedEvents();

            // Modales y validación del token en paralelo con la petición de eventos
            await Promise.all([
                this.loadEssentialModals(),
                AuthManager.checkAuthentication()
            ]);

            // Inicializar servicios de terceros
            ServicesInitializer.initializeAll();

            // Configurar event listeners
            this.setupEventListeners();

            // Enlaces desde las páginas de evento a los modales de la portada (/#contacto, /#graficas...)
            this.openModalFromHash();
            window.addEventListener('hashchange', () => this.openModalFromHash());

            // Pintar los eventos frescos (ya con el estado de autenticación resuelto)
            await EventsManager.loadEvents({
                request: eventsRequest,
                showLoader: !(hasCachedEvents || hasPrerenderedEvents)
            });

            // Comprobar si hay un ID de evento en la URL
            await this.handleURLEventId();

            this.isInitialized = true;
            logger.debug('Comic Calendar App inicializada correctamente');

        } catch (error) {
            console.error('Error inicializando la aplicación:', error);
            AlertManager.error('Error al inicializar la aplicación');
        }
    }

    /**
     * Cargar modales esenciales
     */
    async loadEssentialModals() {
        // Lista de todos los modales que se cargan al inicio
        const modalsToLoad = [
            'login',
            'event-details',
            'edit-event',
            'upload-event',
            'delete-confirm',
            'contact',
            'telegram-bot',
            'cookies-policy',
            'graphs'
        ];

        // Descargar todas las plantillas en paralelo e insertarlas en orden
        const templates = await Promise.all(
            modalsToLoad.map(modalName => ModalManager.loadModalTemplate(modalName))
        );

        let container = document.getElementById('modal-container');
        if (!container) {
            container = document.createElement('div');
            container.id = 'modal-container';
            document.body.appendChild(container);
        }

        templates.forEach((template, i) => {
            if (template) {
                container.insertAdjacentHTML('beforeend', template);
                logger.debug(`✅ Modal ${modalsToLoad[i]} cargado correctamente`);
            } else {
                console.warn(`⚠️ No se pudo cargar el modal ${modalsToLoad[i]}`);
            }
        });
    }

    /**
     * Configurar todos los event listeners
     */
    setupEventListeners() {
        // Autenticación
        AuthEventHandlers.setupAuthEventListeners();

        // Búsqueda
        SearchEventHandlers.setupSearchEventListeners();

        // Modales
        ModalEventHandlers.setupModalEventListeners();

        // Filtros de provincias
        FilterUtils.setupProvinceListeners();

        // Gráficas
        GraphsManager.setupGraphsListeners();

        // Navegación y UI general
        this.setupNavigationListeners();

        // Funciones globales para compatibilidad con HTML inline (solo las necesarias para contenido dinámico)
        this.exposeGlobalFunctions();
    }

    /**
     * Configurar listeners de navegación
     */
    setupNavigationListeners() {
        // Logo y enlace de inicio
        const reloadElements = ['navbar-logo', 'nav-home'];
        reloadElements.forEach(id => {
            const element = document.getElementById(id);
            if (element) {
                element.addEventListener('click', (e) => {
                    e.preventDefault();
                    window.location.reload();
                });
            }
        });

        // Enlace de logout
        const logoutLink = document.getElementById('logout-link');
        if (logoutLink) {
            logoutLink.addEventListener('click', (e) => {
                e.preventDefault();
                AuthEventHandlers.handleLogout();
            });
        }
    }

    /**
     * Manejar ID de evento en la URL
     */
    /**
     * Abre el modal correspondiente a la almohadilla de la URL (#contacto, #graficas,
     * #bot-telegram, #politica-cookies). Las páginas de evento enlazan así a la portada.
     */
    openModalFromHash() {
        const modals = {
            '#contacto': CONFIG.MODAL_IDS.CONTACT,
            '#graficas': CONFIG.MODAL_IDS.GRAPHS,
            '#bot-telegram': CONFIG.MODAL_IDS.TELEGRAM_BOT,
            '#politica-cookies': CONFIG.MODAL_IDS.COOKIES_POLICY
        };
        const modalId = modals[window.location.hash];
        if (!modalId) return;
        history.replaceState(history.state, '', `${window.location.pathname}${window.location.search}`);
        ModalManager.show(modalId);
    }

    /**
     * Los enlaces compartidos antes de existir las páginas de evento (comicplan.com/?id=N)
     * redirigen a /eventos/<slug>-<id>/. Solo en la web generada (scripts/build-site.mjs
     * añade la meta "comicplan:event-pages"); sirviendo el repo tal cual se abre el modal.
     */
    async redirectLegacyEventURL() {
        if (!document.querySelector('meta[name="comicplan:event-pages"]')) return false;

        const eventId = URLUtils.getQueryParam('id');
        if (!/^\d+$/.test(eventId || '')) return false;

        try {
            const response = await fetch(`${CONFIG.API_URL}/events/${eventId}`);
            if (!response.ok) return false;
            window.location.replace(eventPath(await response.json()));
            return true;
        } catch (error) {
            console.warn('No se pudo redirigir el enlace antiguo del evento:', error);
            return false;
        }
    }

    async handleURLEventId() {
        const eventId = URLUtils.getQueryParam('id');
        if (eventId) {
            try {
                const event = await EventsManager.loadEventById(eventId);
                if (event) {
                    EventsRenderer.showEventDetails(event);
                }
            } catch (error) {
                console.error('Error loading event from URL:', error);
                EventsRenderer.showInvalidEventMessage();
            }
        }
    }

    /**
     * Exponer funciones globalmente para compatibilidad con HTML inline
     * NOTA: Se mantienen solo las necesarias para contenido generado dinámicamente (modales, tarjetas)
     */
    exposeGlobalFunctions() {
        // Funciones principales (usadas por search.js o para debugging)
        window.loadEvents = () => EventsManager.loadEvents();

        // Funciones de eventos (tarjetas generadas dinámicamente y onclick en templates/modals/delete-confirm.html)
        window.editEvent = (eventId) => ModalEventHandlers.handleEditEvent(eventId);
        window.confirmDeleteEvent = (eventId) => ModalEventHandlers.handleConfirmDeleteEvent(eventId);
        window.deleteEvent = () => ModalEventHandlers.handleDeleteEvent();

        // Funciones de utilidad (usadas en tarjetas)
        window.shareEvent = (event) => ShareUtils.shareEvent(event);

        // Funciones de gráficas (usadas con onclick en templates/modals/graphs.html)
        window.loadGraph = (type) => GraphsManager.loadGraph(type);

        // Estado de la aplicación accesible globalmente para debugging
        window.APP_STATE = APP_STATE;
        window.CONFIG = CONFIG;
    }

    /**
     * Método para recargar la aplicación (útil para desarrollo)
     */
    reload() {
        window.location.reload();
    }

    /**
     * Método para obtener información de estado
     */
    getAppInfo() {
        return {
            initialized: this.isInitialized,
            authenticated: AuthManager.isAuthenticated(),
            totalEvents: APP_STATE.totalEvents,
            isSearching: APP_STATE.isSearching,
            offset: APP_STATE.offset
        };
    }
}

/**
 * Función de inicialización cuando el DOM está listo
 */
function initializeApp() {
    // Prevenir múltiples inicializaciones
    if (window.ComicCalendarApp && window.ComicCalendarApp.isInitialized) {
        logger.debug('⚠️ App ya inicializada, saltando inicialización duplicada');
        return;
    }

    const app = new ComicCalendarApp();

    // Exponer instancia de la app globalmente para debugging
    window.ComicCalendarApp = app;

    // Inicializar cuando el DOM esté listo
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => app.initialize());
    } else {
        app.initialize();
    }
}

// Inicializar la aplicación solo si no se ha hecho antes
if (!window.ComicCalendarApp) {
    initializeApp();
}

// Exportar para uso en otros módulos si es necesario
export default ComicCalendarApp;
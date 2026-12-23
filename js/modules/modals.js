// Módulo de gestión de modales
import { CONFIG, APP_STATE } from '../config.js';
import { EventsManager } from './events.js';
import { AlertManager, MetaManager } from './ui.js';
import { DateUtils, URLUtils } from './utils.js';
import { logger } from './logger.js';

/**
 * Gestor de modales
 */
export class ModalManager {
    static async loadModalTemplate(modalName) {
        try {
            // En la web generada, la versión de la publicación evita mezclar plantillas antiguas en caché
            const version = document.querySelector('meta[name="comicplan:version"]')?.content;
            const response = await fetch(`${CONFIG.TEMPLATES_BASE_URL}${modalName}.html${version ? `?v=${version}` : ''}`);
            if (!response.ok) {
                throw new Error(`Failed to load template: ${modalName}`);
            }
            return await response.text();
        } catch (error) {
            console.error('Error loading modal template:', error);
            return null;
        }
    }

    static async injectModal(modalName, containerId = 'modal-container') {
        const template = await this.loadModalTemplate(modalName);
        if (!template) return false;

        let container = document.getElementById(containerId);
        if (!container) {
            container = document.createElement('div');
            container.id = containerId;
            document.body.appendChild(container);
        }

        container.insertAdjacentHTML('beforeend', template);
        return true;
    }

    // Plantilla de cada modal (templates/modals/<nombre>.html). Se descargan la primera vez
    // que se abren (salvo la de detalles del evento, que carga app.js al arrancar).
    static TEMPLATES = {
        [CONFIG.MODAL_IDS.LOGIN]: 'login',
        [CONFIG.MODAL_IDS.EVENT_DETAILS]: 'event-details',
        [CONFIG.MODAL_IDS.EDIT_EVENT]: 'edit-event',
        [CONFIG.MODAL_IDS.UPLOAD_EVENT]: 'upload-event',
        [CONFIG.MODAL_IDS.DELETE_EVENT]: 'delete-confirm',
        [CONFIG.MODAL_IDS.CONTACT]: 'contact',
        [CONFIG.MODAL_IDS.TELEGRAM_BOT]: 'telegram-bot',
        [CONFIG.MODAL_IDS.COOKIES_POLICY]: 'cookies-policy',
        [CONFIG.MODAL_IDS.GRAPHS]: 'graphs'
    };

    static loading = new Map();
    static setupCallbacks = new Map();

    /**
     * Ejecuta `callback(elemento)` cuando el modal esté en la página (ya, si lo está): para
     * enganchar formularios y listeners de modales que se cargan al abrirlos.
     */
    static whenLoaded(modalId, callback) {
        const element = document.getElementById(modalId);
        if (element) {
            callback(element);
            return;
        }
        if (!this.setupCallbacks.has(modalId)) this.setupCallbacks.set(modalId, []);
        this.setupCallbacks.get(modalId).push(callback);
    }

    /** Carga la plantilla del modal si aún no está en la página. Devuelve su elemento (o null). */
    static ensure(modalId) {
        const existing = document.getElementById(modalId);
        if (existing) return Promise.resolve(existing);
        if (!this.loading.has(modalId)) {
            this.loading.set(modalId, (async () => {
                const name = this.TEMPLATES[modalId];
                if (!name || !(await this.injectModal(name))) {
                    this.loading.delete(modalId);  // se puede reintentar
                    return null;
                }
                const element = document.getElementById(modalId);
                for (const callback of this.setupCallbacks.get(modalId) || []) callback(element);
                this.setupCallbacks.delete(modalId);
                return element;
            })());
        }
        return this.loading.get(modalId);
    }

    static async show(modalId) {
        const modalElement = await this.ensure(modalId);
        if (!modalElement) {
            AlertManager.error('No se pudo abrir la ventana. Inténtalo de nuevo.');
            return;
        }
        bootstrap.Modal.getOrCreateInstance(modalElement).show();
    }

    /**
     * Enlaces y botones con data-modal="<id>", y enlaces /#contacto, /#graficas… del menú y el
     * pie (CONFIG.MODAL_HASHES): cargan el modal si hace falta y lo abren sin recargar.
     * Si ya hay otro abierto, lo cierran antes (como hacía data-bs-toggle).
     */
    static setupTriggers() {
        document.addEventListener('click', (event) => {
            const trigger = event.target.closest('[data-modal], a[href^="/#"]');
            const modalId = trigger?.dataset.modal || CONFIG.MODAL_HASHES[trigger?.hash];
            // Con Ctrl/Cmd/Mayús, el enlace se abre en otra pestaña
            if (!modalId || event.ctrlKey || event.metaKey || event.shiftKey) return;
            event.preventDefault();
            const open = document.querySelector('.modal.show');
            if (open && open.id !== modalId) {
                ModalEventHandlers.transitionBetweenModals(open.id, modalId);
            } else {
                this.show(modalId);
            }
        });
    }

    static hide(modalId) {
        const modalElement = document.getElementById(modalId);
        if (modalElement) {
            const modal = bootstrap.Modal.getInstance(modalElement);
            if (modal) modal.hide();
        }
    }

    /**
     * Limpia el estado de todos los modales y backdrops
     */
    static cleanupModalState() {
        logger.debug('🧹 Limpiando estado global de modales...');
        
        // Limpiar clases y estilos del body
        document.body.classList.remove('modal-open');
        document.body.style.removeProperty('overflow');
        document.body.style.removeProperty('padding-right');
        
        // Eliminar todos los backdrops residuales
        const backdrops = document.querySelectorAll('.modal-backdrop');
        backdrops.forEach(backdrop => {
            logger.debug('🗑️ Eliminando backdrop residual');
            backdrop.remove();
        });
        
        // Asegurar que no hay modales con aria-hidden incorrectos
        const modals = document.querySelectorAll('.modal');
        modals.forEach(modal => {
            modal.setAttribute('aria-hidden', 'true');
            modal.style.display = 'none';
        });
        
        logger.debug('✅ Estado de modales limpiado');
    }
}

/**
 * Gestor de eventos de modales específicos
 */
export class ModalEventHandlers {

    /**
     * Helper para transiciones seguras entre modales
     */
    static openModalWithDelay(modalId, delay = 150) {
        setTimeout(() => {
            try {
                ModalManager.show(modalId);
            } catch (error) {
                console.error(`Error abriendo modal ${modalId}:`, error);
            }
        }, delay);
    }

    /**
     * Helper para cerrar un modal y abrir otro después
     */
    static transitionBetweenModals(fromModalId, toModalId, callback = null) {
        const fromModal = document.getElementById(fromModalId);
        const modalInstance = bootstrap.Modal.getInstance(fromModal);
        
        if (modalInstance) {
            fromModal.addEventListener('hidden.bs.modal', () => {
                if (callback) callback();
                this.openModalWithDelay(toModalId);
            }, { once: true });

            modalInstance.hide();
        } else {
            if (callback) callback();
            this.openModalWithDelay(toModalId);
        }
    }

    /** Carga el evento y el formulario de edición (si aún no lo estaba), lo rellena y lo abre. */
    static async openEditForm(eventId) {
        try {
            const response = await fetch(`${CONFIG.API_URL}/events/${eventId}`);
            if (!response.ok) {
                throw new Error('Error al cargar evento');
            }
            const event = await response.json();
            if (!(await ModalManager.ensure(CONFIG.MODAL_IDS.EDIT_EVENT))) {
                throw new Error('No se pudo cargar el formulario de edición');
            }

            document.getElementById('edit-summary').value = event.summary;
            document.getElementById('edit-start-date').value = event.start_date.split(' ')[0];
            document.getElementById('edit-start-time').value = event.start_date.split(' ')[1].slice(0, 5);
            document.getElementById('edit-end-date').value = event.end_date.split(' ')[0];
            document.getElementById('edit-end-time').value = event.end_date.split(' ')[1].slice(0, 5);
            document.getElementById('edit-province').value = event.province;
            document.getElementById('edit-community').value = event.community;
            document.getElementById('edit-city').value = event.city;
            document.getElementById('edit-type').value = event.type;
            document.getElementById('edit-address').value = event.address;
            document.getElementById('edit-description').value = event.description;

            ModalManager.show(CONFIG.MODAL_IDS.EDIT_EVENT);
        } catch (error) {
            console.error('Error al cargar los detalles del evento:', error);
            AlertManager.error('Error al cargar los detalles del evento');
        }
    }

    static async handleEditEvent(eventId) {
        APP_STATE.currentEventId = eventId;

        // Si está abierto el modal de detalles, primero se cierra del todo
        const detailsModal = document.getElementById(CONFIG.MODAL_IDS.EVENT_DETAILS);
        const modalInstance = detailsModal && bootstrap.Modal.getInstance(detailsModal);
        if (modalInstance) {
            detailsModal.addEventListener('hidden.bs.modal', () => {
                // Pequeño delay para asegurar que Bootstrap termine sus operaciones
                setTimeout(() => this.openEditForm(eventId), 150);
            }, { once: true });
            modalInstance.hide();
        } else {
            await this.openEditForm(eventId);
        }
    }

    static async handleUpdateEvent(event) {
        event.preventDefault();
        
        const updatedEvent = {
            summary: document.getElementById('edit-summary').value,
            start_date: DateUtils.formatToStandardDateTime(
                document.getElementById('edit-start-date').value, 
                document.getElementById('edit-start-time').value
            ),
            end_date: DateUtils.formatToStandardDateTime(
                document.getElementById('edit-end-date').value, 
                document.getElementById('edit-end-time').value
            ),
            province: document.getElementById('edit-province').value,
            community: document.getElementById('edit-community').value,
            city: document.getElementById('edit-city').value,
            type: document.getElementById('edit-type').value,
            address: document.getElementById('edit-address').value,
            description: document.getElementById('edit-description').value
        };

        try {
            await EventsManager.updateEvent(APP_STATE.currentEventId, updatedEvent);
        } catch (error) {
            console.error('Error updating event:', error);
        }
    }

    static async handleUploadEvent(event) {
        event.preventDefault();
        
        const newEvent = {
            summary: document.getElementById('upload-summary').value,
            start_date: DateUtils.formatToStandardDateTime(
                document.getElementById('upload-start-date').value, 
                document.getElementById('upload-start-time').value
            ),
            end_date: DateUtils.formatToStandardDateTime(
                document.getElementById('upload-end-date').value, 
                document.getElementById('upload-end-time').value
            ),
            create_date: DateUtils.getCurrentCreateDate(),
            province: document.getElementById('upload-province').value,
            community: document.getElementById('upload-community').value,
            city: document.getElementById('upload-city').value,
            type: document.getElementById('upload-type').value,
            address: document.getElementById('upload-address').value,
            description: document.getElementById('upload-description').value
        };

        try {
            await EventsManager.uploadEvent(newEvent);
        } catch (error) {
            console.error('Error uploading event:', error);
        }
    }

    static handleConfirmDeleteEvent(eventId) {
        APP_STATE.eventIdToDelete = eventId;

        // Cerrar modal de detalles y esperar a que se cierre completamente
        const detailsModal = document.getElementById(CONFIG.MODAL_IDS.EVENT_DETAILS);
        const modalInstance = bootstrap.Modal.getInstance(detailsModal);
        
        if (modalInstance) {
            // Escuchar cuando el modal se haya cerrado completamente
            detailsModal.addEventListener('hidden.bs.modal', () => {
                // Pequeño delay para asegurar que Bootstrap termine sus operaciones
                setTimeout(() => {
                    ModalManager.show(CONFIG.MODAL_IDS.DELETE_EVENT);
                }, 150);
            }, { once: true });

            // Cerrar el modal de detalles
            modalInstance.hide();
        } else {
            // Si no hay modal de detalles abierto, abrir directamente
            ModalManager.show(CONFIG.MODAL_IDS.DELETE_EVENT);
        }
    }

    static async handleDeleteEvent() {
        if (!APP_STATE.eventIdToDelete) return;

        try {
            await EventsManager.deleteEvent(APP_STATE.eventIdToDelete);
            APP_STATE.eventIdToDelete = null;
        } catch (error) {
            console.error('Error deleting event:', error);
        }
    }

    static setupModalEventListeners() {
        // Prevenir inicialización múltiple
        if (APP_STATE.modules.modalEventHandlers) return;

        // Enlaces y botones data-modal="…": cargan el modal al abrirlo
        ModalManager.setupTriggers();

        // Formularios de edición y subida (cuando se carga su modal)
        ModalManager.whenLoaded(CONFIG.MODAL_IDS.EDIT_EVENT, (modal) => {
            modal.querySelector('#edit-event-form')?.addEventListener('submit', this.handleUpdateEvent);
        });
        ModalManager.whenLoaded(CONFIG.MODAL_IDS.UPLOAD_EVENT, (modal) => {
            modal.querySelector('#upload-event-form')?.addEventListener('submit', this.handleUploadEvent);
        });

        // Modal de detalles del evento
        ModalManager.whenLoaded(CONFIG.MODAL_IDS.EVENT_DETAILS, (eventDetailsModal) => {
            // Listener para cuando se cierra el modal
            eventDetailsModal.addEventListener('hidden.bs.modal', function () {
                logger.debug('🔄 Modal cerrado - limpiando estado...');

                // Volver a la URL y al título de la portada
                URLUtils.restoreURL();
                MetaManager.resetMeta();

                // Usar el método de limpieza centralizado con pequeño delay
                setTimeout(() => {
                    ModalManager.cleanupModalState();
                }, 100);
            });

            // Botón "atrás" con el modal abierto: se cierra el modal.
            // "Adelante" hasta la URL de un evento: se recarga (en la web generada abre su página).
            window.addEventListener('popstate', () => {
                const isOpen = eventDetailsModal.classList.contains('show');
                if (!URLUtils.isEventURL() && isOpen) {
                    bootstrap.Modal.getInstance(eventDetailsModal)?.hide();
                } else if (URLUtils.isEventURL() && !isOpen) {
                    window.location.reload();
                }
            });
        });

        // Event listener global para ESC y clicks fuera del modal
        document.addEventListener('keydown', function(event) {
            if (event.key === 'Escape') {
                // Dar tiempo a Bootstrap para procesar el ESC, luego limpiar
                setTimeout(() => {
                    const openModals = document.querySelectorAll('.modal.show');
                    if (openModals.length === 0) {
                        ModalManager.cleanupModalState();
                    }
                }, 200);
            }
        });

        // Las funciones globales que usan las plantillas se exponen en app.js (exposeGlobalFunctions)
        APP_STATE.modules.modalEventHandlers = true;
    }
}

/**
 * Gestor de gráficas (funcionalidad específica del modal de gráficas)
 */
export class GraphsManager {

    static async loadGraph(type) {
        const frame = document.getElementById('graph-frame');
        const errorMessage = document.getElementById('error-message');
        let url = '';

        logger.debug(`🎯 loadGraph() llamado con tipo: ${type}`);

        if (type === 'year') {
            const year = document.getElementById('year-select')?.value;
            if (year) {
                url = `${CONFIG.GRAPHS_BASE_URL}/static/graphs/graficas_eventos_${year}.html`;
            }
        } else if (type === 'comunidad_totales') {
            url = `${CONFIG.GRAPHS_BASE_URL}/static/graphs/evolucion_eventos_totales_comunidad.html`;
        } else if (type === 'provincia_totales') {
            url = `${CONFIG.GRAPHS_BASE_URL}/static/graphs/evolucion_eventos_totales_provincia.html`;
        } else if (type === 'comunidad_tipos') {
            url = `${CONFIG.GRAPHS_BASE_URL}/static/graphs/evolucion_tipos_eventos_comunidad.html`;
        }

        logger.debug(`🔗 URL de gráfica generada: ${url}`);

        if (url) {
            fetch(url, { method: 'HEAD' })
                .then(response => {
                    logger.debug(`📊 Respuesta de gráfica: ${response.status} - ${response.ok ? 'OK' : 'ERROR'}`);
                    if (response.ok) {
                        frame.src = url;
                        frame.style.display = 'block';
                        errorMessage.style.display = 'none';
                    } else {
                        frame.src = '';
                        frame.style.display = 'none';
                        errorMessage.textContent = 'Lo sentimos, aún no hay disponibles gráficas para el año seleccionado.';
                        errorMessage.style.display = 'block';
                    }
                })
                .catch((error) => {
                    console.error(`❌ Error al cargar gráfica:`, error);
                    frame.src = '';
                    frame.style.display = 'none';
                    errorMessage.textContent = 'Lo sentimos, aún no hay disponibles gráficas para el año seleccionado.';
                    errorMessage.style.display = 'block';
                });
        } else {
            console.warn(`⚠️ No se pudo generar URL para el tipo: ${type}`);
            frame.src = '';
            frame.style.display = 'none';
            errorMessage.textContent = 'Lo sentimos, aún no hay disponibles gráficas para el año seleccionado.';
            errorMessage.style.display = 'block';
        }
    }

    static setupGraphsListeners() {
        // Prevenir inicialización múltiple
        if (APP_STATE.modules.graphsManager) return;
        
        // window.loadGraph se expone en app.js (lo usan las plantillas con onclick)
        APP_STATE.modules.graphsManager = true;
    }
}
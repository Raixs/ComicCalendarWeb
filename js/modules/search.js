// Módulo de gestión de búsqueda
import { CONFIG, APP_STATE } from '../config.js';
import { EventsAPI, EventsRenderer } from './events.js';
import { AlertManager, LoadingManager } from './ui.js';
import { DateUtils, URLUtils } from './utils.js';
import { provincesData } from './provinces-data.js';

/**
 * Gestor de búsqueda de eventos
 */
export class SearchManager {

    /**
     * Lee los filtros del formulario y construye la consulta.
     * Si no se indica ninguna fecha (ni mes, ni año, ni rango) y no se marca
     * "Incluir eventos pasados", se buscan solo eventos desde hoy.
     */
    static buildQueryParams(offset = APP_STATE.offset) {
        const eventName = document.getElementById('event-name')?.value.trim() || '';
        const month = document.getElementById('month')?.value || '';

        // Usar campos unificados - provincia siempre del campo básico
        const province = document.getElementById('province')?.value || '';

        // Campos específicos de búsqueda avanzada
        const community = document.getElementById('adv-community')?.value.trim() || '';
        const city = document.getElementById('adv-city')?.value.trim() || '';
        const type = document.getElementById('adv-type')?.value.trim() || '';

        const startDate = document.getElementById('start-date')?.value || '';
        const endDate = document.getElementById('end-date')?.value || '';
        const year = document.getElementById('year')?.value.trim() || '';
        const includePast = document.getElementById('include-past')?.checked || false;

        let { startDateQuery, endDateQuery } = DateUtils.constructDateQuery(year, month, startDate, endDate);

        const upcomingOnly = !startDateQuery && !endDateQuery && !includePast;
        if (upcomingOnly) {
            startDateQuery = DateUtils.todayISO();
        }

        const params = new URLSearchParams();
        if (eventName) params.set('summary', eventName);
        if (startDateQuery) params.set('start_date', startDateQuery);
        if (endDateQuery) params.set('end_date', endDateQuery);
        if (province) params.set('province', province);
        if (community) params.set('community', community);
        if (city) params.set('city', city);
        if (type) params.set('type', type);

        const filters = params.toString();

        return {
            filters,
            query: this.buildPageQuery(filters, offset),
            searchCriteria: {
                summary: eventName || 'Cualquier nombre',
                startDateQuery,
                endDateQuery,
                upcomingOnly,
                province: province || 'Cualquier provincia',
                community: community || 'Cualquier comunidad',
                city: city || 'Cualquier ciudad',
                type: type || 'Cualquier tipo'
            }
        };
    }

    static buildPageQuery(filters, offset) {
        return `?limit=${CONFIG.EVENTS_LIMIT}&offset=${offset}${filters ? `&${filters}` : ''}`;
    }

    static searchEvents() {
        // Prevenir múltiples búsquedas concurrentes
        if (APP_STATE.isSearchInFlight) {
            console.log('⚠️ Ya se está ejecutando una búsqueda, saltando búsqueda duplicada');
            return;
        }

        APP_STATE.offset = 0; // Reiniciar offset en nueva búsqueda
        APP_STATE.isSearchInFlight = true;

        const { filters, query, searchCriteria } = this.buildQueryParams();
        // "Mostrar más" debe paginar esta misma búsqueda aunque luego se toque el formulario
        this.lastFilters = filters;

        try {
            LoadingManager.show();

            EventsAPI.fetchEvents(query).then(data => {
                const dateString = searchCriteria.upcomingOnly
                    ? 'próximos eventos (desde hoy)'
                    : `${searchCriteria.startDateQuery || 'Cualquier fecha de inicio'} a ${searchCriteria.endDateQuery || 'Cualquier fecha de fin'}`;
                let searchCriteriaString = `
                    Fecha: ${dateString}, 
                    Provincia: ${searchCriteria.province}, 
                    Comunidad: ${searchCriteria.community}, 
                    Ciudad: ${searchCriteria.city}, 
                    Tipo: ${searchCriteria.type}
                `;

                // A partir de aquí se muestran resultados de búsqueda (afecta a "Mostrar más")
                APP_STATE.isSearching = true;

                if (data.detail) {
                    EventsRenderer.displayNoResults(data.detail);
                    APP_STATE.totalEvents = 0;
                    const pastHint = searchCriteria.upcomingOnly
                        ? '<br><br>Solo se han buscado eventos desde hoy. Para ver eventos pasados, marca «Incluir eventos pasados» en Opciones avanzadas o indica un año o unas fechas.'
                        : '';
                    AlertManager.warning(`No encontramos eventos para: \n\n${searchCriteriaString}${pastHint}`, 0);
                } else {
                    const events = data.events;
                    APP_STATE.totalEvents = data.total;

                    AlertManager.success(`¡Listo! Encontramos ${APP_STATE.totalEvents} evento(s) para: \n\n${searchCriteriaString}`, 7000);
                    EventsRenderer.displayEvents(events);
                }

                LoadingManager.hide();

                // Actualizar información de paginación y botón "Mostrar más"
                EventsRenderer.updatePaginationInfo();
                EventsRenderer.toggleLoadMoreButton();
            }).catch(error => {
                LoadingManager.hide();
                AlertManager.error(`Ocurrió un error al buscar eventos: ${error.message}`);
            }).finally(() => {
                APP_STATE.isSearchInFlight = false;
            });

        } catch (error) {
            LoadingManager.hide();
            AlertManager.error(`Ocurrió un error al buscar eventos: ${error.message}`);
            APP_STATE.isSearchInFlight = false;
        }
    }

    static resetSearch() {
        // Limpiar formularios
        document.getElementById('search-form-basic')?.reset();
        document.getElementById('search-form-advanced')?.reset();

        // Resetear estado
        APP_STATE.offset = 0;
        APP_STATE.isSearching = false;

        // Recargar eventos iniciales
        import('./events.js').then(({ EventsManager }) => {
            EventsManager.loadEvents();
        });
    }

    static toggleAdvancedSearch() {
        const basicSearch = document.querySelector('.basic-search');
        const advancedSearch = document.querySelector('.advanced-search');
        const toggleButton = document.getElementById('toggleAdvancedSearch');

        if (basicSearch && advancedSearch && toggleButton) {
            if (advancedSearch.style.display === 'none' || !advancedSearch.style.display) {
                basicSearch.style.display = 'none';
                advancedSearch.style.display = 'block';
                toggleButton.innerHTML = '<i class="fas fa-search-minus"></i> Búsqueda Simple';
            } else {
                basicSearch.style.display = 'block';
                advancedSearch.style.display = 'none';
                toggleButton.innerHTML = '<i class="fas fa-search-plus"></i> Búsqueda Avanzada';
            }
        }
    }
}

/**
 * Manejadores de eventos de búsqueda
 */
export class SearchEventHandlers {

    static handleSearchEvents(event) {
        if (event) event.preventDefault();
        SearchManager.searchEvents();
    }

    static handleLoadMoreEvents() {
        // Importación dinámica para evitar dependencias circulares
        import('./events.js').then(({ EventsManager }) => {
            EventsManager.loadMoreEvents();
        });
    }

    static handleToggleAdvancedSearch() {
        SearchManager.toggleAdvancedSearch();
    }

    static handleResetSearch() {
        SearchManager.resetSearch();
    }

    static setupSearchEventListeners() {
        // Prevenir inicialización múltiple
        if (APP_STATE.modules.searchEventHandlers) return;

        // Formularios de búsqueda
        const basicForm = document.getElementById('search-form-basic');
        const advancedForm = document.getElementById('search-form-advanced');

        if (basicForm) {
            basicForm.addEventListener('submit', this.handleSearchEvents);
        }

        if (advancedForm) {
            advancedForm.addEventListener('submit', this.handleSearchEvents);
        }

        // Botones de limpiar
        const clearButtons = document.querySelectorAll('.btn-outline-secondary');
        clearButtons.forEach(btn => {
            if (btn.textContent.includes('Limpiar')) {
                btn.addEventListener('click', () => {
                    this.handleResetSearch();
                    // Opcional: recargar si se desea comportamiento original de location.reload()
                    // Pero resetSearch() ya recarga eventos, así que es más SPA.
                    // Si queremos mantener el reload exacto: window.location.reload();
                    // Vamos a mantener el comportamiento SPA mejorado.
                });
            }
        });

        // Botón "Mostrar más"
        const loadMoreButton = document.querySelector(CONFIG.SELECTORS.LOAD_MORE_BUTTON);
        if (loadMoreButton) {
            loadMoreButton.addEventListener('click', this.handleLoadMoreEvents);
        }

        // Exponer funciones globalmente para compatibilidad con HTML inline
        window.searchEvents = this.handleSearchEvents;
        window.loadMoreEvents = this.handleLoadMoreEvents;
        window.toggleAdvancedSearch = this.handleToggleAdvancedSearch;

        APP_STATE.modules.searchEventHandlers = true;
    }
}

/**
 * Gestor unificado de provincias y comunidades
 */
export class ProvinceManager {

    /**
     * Poblar datalist de comunidades para búsqueda avanzada
     */
    static populateCommunityDatalist() {
        const communityList = document.getElementById('community-list');

        if (communityList) {
            // Limpiar opciones existentes
            communityList.innerHTML = '';

            // Obtener comunidades únicas
            const uniqueCommunities = [...new Set(provincesData.map(province => province.community))];

            // Añadir comunidades
            uniqueCommunities.forEach(community => {
                const option = document.createElement('option');
                option.value = community;
                communityList.appendChild(option);
            });
        }
    }

    /**
     * Poblar select de provincia en búsqueda básica
     */
    static populateBasicSearchSelect() {
        const provinceSelect = document.getElementById('province');
        if (provinceSelect) {
            // Limpiar opciones existentes (mantener la primera que suele ser placeholder)
            while (provinceSelect.children.length > 1) {
                provinceSelect.removeChild(provinceSelect.lastChild);
            }

            // Añadir provincias
            provincesData.forEach(province => {
                const option = document.createElement('option');
                option.value = province.name;
                option.textContent = province.name;
                provinceSelect.appendChild(option);
            });
        }
    }

    /**
     * Poblar selects de provincias en modales
     */
    static populateProvinceSelects() {
        const selectIds = ['upload-province', 'edit-province'];

        selectIds.forEach(selectId => {
            const select = document.getElementById(selectId);
            if (select) {
                // Limpiar opciones existentes (mantener la primera que suele ser placeholder)
                while (select.children.length > 1) {
                    select.removeChild(select.lastChild);
                }

                // Añadir provincias
                provincesData.forEach(province => {
                    const option = document.createElement('option');
                    option.value = province.name;
                    option.textContent = province.name;
                    select.appendChild(option);
                });
            }
        });
    }

    /**
     * Configurar auto-actualización de comunidad basada en provincia seleccionada
     */
    static setupCommunityAutoUpdate(provinceSelectId, communityInputId) {
        const provinceSelect = document.getElementById(provinceSelectId);
        const communityInput = document.getElementById(communityInputId);

        if (!provinceSelect || !communityInput) return;

        provinceSelect.addEventListener('change', function () {
            const selectedProvince = this.value;
            const province = provincesData.find(p => p.name === selectedProvince);
            communityInput.value = province ? province.community : '';
        });
    }

    /**
     * Inicializar todo el sistema de provincias
     */
    static initialize() {
        // Prevenir inicialización múltiple
        if (APP_STATE.modules.provinceManager) return;

        // Poblar select de búsqueda básica
        this.populateBasicSearchSelect();

        // Poblar datalist de comunidades para búsqueda avanzada
        this.populateCommunityDatalist();

        // Poblar selects de modales
        this.populateProvinceSelects();

        // Configurar auto-actualización de comunidades en modales
        this.setupCommunityAutoUpdate('upload-province', 'upload-community');
        this.setupCommunityAutoUpdate('edit-province', 'edit-community');

        APP_STATE.modules.provinceManager = true;
    }
}

/**
 * Mantener FilterUtils para compatibilidad con código existente
 */
export class FilterUtils {
    static setupProvinceListeners() {
        ProvinceManager.initialize();
    }
}
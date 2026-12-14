// Módulo de gestión de búsqueda
import { CONFIG, APP_STATE } from '../config.js';
import { EventsAPI, EventsRenderer } from './events.js';
import { AlertManager, LoadingManager } from './ui.js';
import { DateUtils } from './utils.js';
import { provincesData } from './provinces-data.js';
import { logger } from './logger.js';
import { madridNow, agendaViews, addDays } from './week-agenda.js';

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

        const dateRange = DateUtils.constructDateQuery(year, month, startDate, endDate);
        let startDateQuery = dateRange.startDateQuery;
        const endDateQuery = dateRange.endDateQuery;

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
            logger.debug('⚠️ Ya se está ejecutando una búsqueda, saltando búsqueda duplicada');
            return;
        }

        APP_STATE.offset = 0; // Reiniciar offset en nueva búsqueda
        APP_STATE.isSearchInFlight = true;

        const { filters, query, searchCriteria } = this.buildQueryParams();
        // "Mostrar más" debe paginar esta misma búsqueda aunque luego se toque el formulario
        this.lastFilters = filters;
        const filtersText = this.describeSearch(searchCriteria);

        // La agenda de la semana se oculta en cuanto se busca
        EventsRenderer.setAgendaSuppressed(true);

        try {
            LoadingManager.show();

            EventsAPI.fetchEvents(query).then(data => {
                // A partir de aquí se muestran resultados de búsqueda (afecta a "Mostrar más")
                APP_STATE.isSearching = true;

                if (data.detail) {
                    APP_STATE.totalEvents = 0;
                    EventsRenderer.setListHeading('Resultados de la búsqueda', {
                        summary: ['Sin resultados', filtersText].filter(Boolean).join(' · '),
                        searching: true
                    });
                    EventsRenderer.displayNoResults(searchCriteria.upcomingOnly
                        ? 'No hay eventos próximos que coincidan. Para buscar también eventos pasados, marca «Incluir eventos pasados» en Opciones avanzadas o indica un año o unas fechas.'
                        : 'No hay eventos que coincidan con la búsqueda.');
                } else {
                    APP_STATE.totalEvents = data.total;
                    const count = `${data.total} ${data.total === 1 ? 'evento' : 'eventos'}`;
                    EventsRenderer.setListHeading('Resultados de la búsqueda', {
                        summary: [count, filtersText].filter(Boolean).join(' · '),
                        searching: true
                    });
                    EventsRenderer.displayEvents(this.orderResults(data, searchCriteria));
                }

                // Ocultar el indicador de carga antes de desplazar (si no, la página salta después)
                LoadingManager.hide();

                // Llevar la vista a los resultados si quedan fuera de la pantalla
                const heading = document.querySelector('.events-heading-row') || document.getElementById('events-heading');
                if (heading && heading.getBoundingClientRect().top > window.innerHeight * 0.6) {
                    heading.scrollIntoView({ behavior: 'smooth', block: 'start' });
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

    /**
     * La API devuelve las búsquedas de la fecha más lejana a la más cercana. Si todos los
     * resultados caben en esta página y son eventos de hoy en adelante, se ordenan
     * cronológicamente (lo próximo primero), que es lo útil para "Hoy", "Este finde", etc.
     */
    static orderResults(data, criteria) {
        const events = Array.isArray(data.events) ? [...data.events] : [];
        const allInPage = events.length >= (data.total || 0);
        const future = criteria.upcomingOnly || (criteria.startDateQuery && criteria.startDateQuery >= DateUtils.todayISO());
        if (allInPage && future) {
            events.sort((a, b) => a.start_date.localeCompare(b.start_date) || a.summary.localeCompare(b.summary));
        }
        return events;
    }

    /** Resumen legible de los filtros usados: "Madrid · Presentación · desde hoy". */
    static describeSearch(criteria) {
        const parts = [];
        if (criteria.summary !== 'Cualquier nombre') parts.push(`«${criteria.summary}»`);
        for (const [value, empty] of [
            [criteria.province, 'Cualquier provincia'],
            [criteria.community, 'Cualquier comunidad'],
            [criteria.city, 'Cualquier ciudad'],
            [criteria.type, 'Cualquier tipo']
        ]) {
            if (value !== empty) parts.push(value);
        }
        const { startDateQuery: start, endDateQuery: end } = criteria;
        if (criteria.upcomingOnly) parts.push('desde hoy');
        else if (start && end) parts.push(DateUtils.formatEventDate(start, end));
        else if (start) parts.push(`desde el ${DateUtils.formatEventDate(start, start)}`);
        else if (end) parts.push(`hasta el ${DateUtils.formatEventDate(end, end)}`);
        else parts.push('cualquier fecha');
        return parts.join(' · ');
    }

    /** Atajo activo ("today", "weekend", "next30" o un tipo de evento), o null. */
    static activeQuick = null;

    /**
     * Atajos de búsqueda: Hoy, Este finde, Próximos 30 días o un tipo de evento.
     * Respetan la provincia elegida en el formulario y sustituyen el resto de filtros.
     */
    static quickSearch(key) {
        const provinceSelect = document.getElementById('province');
        const province = provinceSelect?.value || '';
        document.getElementById('search-form-basic')?.reset();
        document.getElementById('search-form-advanced')?.reset();
        if (provinceSelect) provinceSelect.value = province;

        const set = (id, value) => {
            const field = document.getElementById(id);
            if (field) field.value = value;
        };
        const now = madridNow();
        const today = now.slice(0, 10);
        if (key === 'today') {
            set('start-date', today);
            set('end-date', today);
        } else if (key === 'weekend') {
            const { days } = agendaViews(now).find((view) => view.key === 'weekend');
            set('start-date', days[0]);
            set('end-date', days[days.length - 1]);
        } else if (key === 'next30') {
            set('start-date', today);
            set('end-date', addDays(today, 30));
        } else {
            set('adv-type', key);
        }

        this.setActiveQuick(key);
        this.searchEvents();
    }

    static setActiveQuick(key) {
        this.activeQuick = key;
        document.querySelectorAll('.quick-filter').forEach((button) => {
            const active = button.dataset.quick === key;
            button.classList.toggle('active', active);
            button.setAttribute('aria-pressed', String(active));
        });
    }

    static resetSearch() {
        this.setActiveQuick(null);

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
        SearchManager.setActiveQuick(null);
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

        // "Quitar búsqueda" junto a los resultados
        document.getElementById('clear-search')?.addEventListener('click', () => this.handleResetSearch());

        // Atajos de búsqueda
        document.querySelectorAll('.quick-filter').forEach((button) => {
            button.setAttribute('aria-pressed', 'false');
            button.addEventListener('click', () => SearchManager.quickSearch(button.dataset.quick));
        });

        // Móvil: "Filtros" muestra el mes y las pestañas de opciones avanzadas
        const searchCard = document.querySelector('.search-card');
        document.querySelector('.more-filters-toggle')?.addEventListener('click', (e) => {
            const open = searchCard?.classList.toggle('filters-open') ?? false;
            e.currentTarget.setAttribute('aria-expanded', String(open));
        });

        // Botón "Mostrar más"
        const loadMoreButton = document.querySelector(CONFIG.SELECTORS.LOAD_MORE_BUTTON);
        if (loadMoreButton) {
            loadMoreButton.addEventListener('click', this.handleLoadMoreEvents);
        }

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
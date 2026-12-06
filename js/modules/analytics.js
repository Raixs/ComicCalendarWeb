// Módulo de Google Analytics y gestión de cookies
import { CONFIG, APP_STATE } from '../config.js';
import { logger } from './logger.js';

export class AnalyticsManager {
    static TRACKING_ID = 'G-WX8H3NJBFL';

    /**
     * Carga Google Analytics solo si el usuario ha aceptado las cookies analíticas.
     * Sin consentimiento no se descarga el script ni se envía nada a Google.
     */
    static async initialize() {
        if (APP_STATE.modules.analytics) return;
        if (CookieConsentManager.getConsent() !== 'all') return;

        APP_STATE.modules.analytics = true;
        try {
            await this.loadGoogleAnalytics();
            logger.debug('✅ Google Analytics inicializado correctamente');
        } catch (error) {
            APP_STATE.modules.analytics = false;
            console.error('❌ Error inicializando Google Analytics:', error);
        }
    }

    static async loadGoogleAnalytics() {
        return new Promise((resolve, reject) => {
            // Crear dataLayer si no existe
            window.dataLayer = window.dataLayer || [];

            // Crear función gtag si no existe
            window.gtag = window.gtag || function() {
                window.dataLayer.push(arguments);
            };

            // El consentimiento tiene que fijarse ANTES de 'js' y 'config':
            // gtag procesa los comandos en orden.
            window.gtag('consent', 'default', {
                analytics_storage: 'granted',
                ad_storage: 'denied',
                ad_user_data: 'denied',
                ad_personalization: 'denied'
            });
            window.gtag('js', new Date());
            window.gtag('config', this.TRACKING_ID);

            // Cargar script de Google Analytics
            const script = document.createElement('script');
            script.async = true;
            script.src = `https://www.googletagmanager.com/gtag/js?id=${this.TRACKING_ID}`;

            script.onload = () => resolve();
            script.onerror = () => reject(new Error('Error cargando Google Analytics'));

            document.head.appendChild(script);
        });
    }

    static enableAnalytics() {
        logger.debug("Cookies analíticas activadas.");
        this.initialize();
    }

    static trackEvent(eventName, parameters = {}) {
        if (typeof window.gtag !== 'undefined') {
            window.gtag('event', eventName, parameters);
        }
    }

    static trackPageView(pagePath) {
        if (typeof window.gtag !== 'undefined') {
            window.gtag('config', this.TRACKING_ID, {
                page_path: pagePath
            });
        }
    }
}

/**
 * Gestor de consentimiento de cookies
 */
export class CookieConsentManager {
    static getConsent() {
        try {
            return localStorage.getItem("cookieConsent");
        } catch (error) {
            return null;
        }
    }

    static initialize() {
        // Si aún no ha elegido, preguntar. Si ya eligió "all", AnalyticsManager.initialize() carga GA.
        if (!this.getConsent()) {
            this.showConsentModal();
        }
    }

    static showConsentModal() {
        try {
            if (!CONFIG || !CONFIG.MODAL_IDS || !CONFIG.MODAL_IDS.COOKIE_CONSENT) {
                console.error('CONFIG no está disponible para modal de cookies');
                return;
            }
            
            const modalElement = document.getElementById(CONFIG.MODAL_IDS.COOKIE_CONSENT);
            if (!modalElement) {
                console.error(`Modal de cookies no encontrado: ${CONFIG.MODAL_IDS.COOKIE_CONSENT}`);
                return;
            }
            
            const cookieModal = new bootstrap.Modal(modalElement);
            cookieModal.show();
        } catch (error) {
            console.error('Error mostrando modal de consentimiento:', error);
        }
    }

    static setCookieConsent(consentType) {
        localStorage.setItem("cookieConsent", consentType);
        this.hideConsentModal();
        
        if (consentType === "all") {
            AnalyticsManager.enableAnalytics();
        }
    }

    static hideConsentModal() {
        try {
            if (!CONFIG || !CONFIG.MODAL_IDS || !CONFIG.MODAL_IDS.COOKIE_CONSENT) {
                console.error('CONFIG no está disponible para ocultar modal de cookies');
                return;
            }
            
            const modalElement = document.getElementById(CONFIG.MODAL_IDS.COOKIE_CONSENT);
            if (!modalElement) {
                console.error(`Modal de cookies no encontrado: ${CONFIG.MODAL_IDS.COOKIE_CONSENT}`);
                return;
            }
            
            const cookieModal = bootstrap.Modal.getInstance(modalElement);
            if (cookieModal) {
                cookieModal.hide();
            }
        } catch (error) {
            console.error('Error al ocultar modal de consentimiento de cookies:', error);
        }
    }

    static setupEventListeners() {
        // Event listeners para los botones de consentimiento
        const acceptNecessaryBtn = document.querySelector(".btn-accept-necessary");
        const acceptAllBtn = document.querySelector(".btn-accept-all");

        if (acceptNecessaryBtn) {
            acceptNecessaryBtn.addEventListener("click", () => {
                this.setCookieConsent("necessary");
            });
        }

        if (acceptAllBtn) {
            acceptAllBtn.addEventListener("click", () => {
                this.setCookieConsent("all");
            });
        }
    }
}

/**
 * Gestor de funcionalidades adicionales web
 */
export class WebFeaturesManager {
    static setupCalendarIntegration() {
        // Cargar script de "Add to Calendar" si no está cargado
        if (typeof atcb_action === 'undefined') {
            this.loadCalendarScript();
        }
    }

    static loadCalendarScript() {
        const script = document.createElement('script');
        script.src = 'https://cdn.jsdelivr.net/npm/add-to-calendar-button@2';
        script.async = true;
        script.defer = true;
        document.head.appendChild(script);
    }

    static initializeThirdPartyServices() {
        this.setupCalendarIntegration();
        // Aquí se pueden añadir otras integraciones de terceros
    }
}

/**
 * Inicializador de servicios
 */
export class ServicesInitializer {
    static initializeAll() {
        AnalyticsManager.initialize();
        CookieConsentManager.initialize();
        CookieConsentManager.setupEventListeners();
        WebFeaturesManager.initializeThirdPartyServices();
    }
}
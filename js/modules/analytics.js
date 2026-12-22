// Módulo de Google Analytics y gestión de cookies
import { APP_STATE } from '../config.js';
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
 * Consentimiento de cookies: "necessary" o "all" (con analíticas). El aviso está en
 * js/modules/cookie-banner.js.
 */
export class CookieConsentManager {
    static getConsent() {
        try {
            return localStorage.getItem('cookieConsent');
        } catch (error) {
            return null;
        }
    }

    static setConsent(type) {
        try {
            localStorage.setItem('cookieConsent', type);
        } catch (error) {
            // Sin almacenamiento disponible: la elección solo dura esta visita
        }
    }
}

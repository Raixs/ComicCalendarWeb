// Aviso de cookies en una franja abajo (portada y páginas generadas), en vez de una ventana
// que tape la página. Google Analytics solo se carga si se aceptan las cookies analíticas;
// no hay cookies de marketing. La elección se guarda en localStorage (clave "cookieConsent"),
// la misma en toda la web, así que se pregunta una sola vez.
//
// Marcado esperado: #cookie-banner (con hidden) y botones [data-cookie-consent="necessary|all"];
// cualquier [data-cookie-settings] vuelve a mostrar la franja.
import { AnalyticsManager, CookieConsentManager } from './analytics.js';

export function setupCookieBanner(doc = document) {
    const banner = doc.getElementById('cookie-banner');

    const choose = (type) => {
        CookieConsentManager.setConsent(type);
        if (banner) banner.hidden = true;
        if (type === 'all') AnalyticsManager.initialize();
    };

    doc.querySelectorAll('[data-cookie-consent]').forEach((button) => {
        button.addEventListener('click', () => choose(button.dataset.cookieConsent));
    });
    doc.querySelectorAll('[data-cookie-settings]').forEach((button) => {
        button.addEventListener('click', () => {
            if (banner) banner.hidden = false;
        });
    });

    const consent = CookieConsentManager.getConsent();
    if (!consent && banner) banner.hidden = false;
    if (consent === 'all') AnalyticsManager.initialize();
}

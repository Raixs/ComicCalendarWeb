// Script común de las páginas generadas (páginas de evento y 404):
// banner de cookies, Google Analytics solo con consentimiento y botón de compartir.
// El consentimiento se guarda en la misma clave que la portada, así que se elige una sola vez.
import { AnalyticsManager, CookieConsentManager } from './modules/analytics.js';

const CONSENT_KEY = 'cookieConsent';
const banner = document.getElementById('cookie-banner');

function setConsent(type) {
    try {
        localStorage.setItem(CONSENT_KEY, type);
    } catch {
        // Sin almacenamiento disponible: la elección solo dura esta visita
    }
    if (banner) banner.hidden = true;
    if (type === 'all') AnalyticsManager.initialize();
}

document.querySelectorAll('[data-cookie-consent]').forEach((button) => {
    button.addEventListener('click', () => setConsent(button.dataset.cookieConsent));
});

document.querySelectorAll('[data-cookie-settings]').forEach((button) => {
    button.addEventListener('click', () => {
        if (banner) banner.hidden = false;
    });
});

const consent = CookieConsentManager.getConsent();
if (!consent && banner) banner.hidden = false;
if (consent === 'all') AnalyticsManager.initialize();

// Compartir
const shareButton = document.getElementById('share-button');
shareButton?.addEventListener('click', async () => {
    const url = shareButton.dataset.url;
    const title = shareButton.dataset.title;
    if (navigator.share) {
        try {
            await navigator.share({ title, url });
        } catch {
            // El usuario canceló
        }
    } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(url);
        shareButton.textContent = 'Enlace copiado';
    }
});

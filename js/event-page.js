// Script común de las páginas generadas (eventos, provincias, tipos y 404): menú en móvil,
// banner de cookies, Google Analytics solo con consentimiento y botón de compartir.
// El consentimiento se guarda en la misma clave que la portada, así que se elige una sola vez.
import { setupCookieBanner } from './modules/cookie-banner.js';
import { setupSiteMenu } from './modules/site-menu.js';

setupSiteMenu();
setupCookieBanner();

// Compartir (en el documento, porque la 404 pinta la ficha del evento después de cargar)
document.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-share-url]');
    if (!button) return;
    const { shareUrl: url, shareTitle: title } = button.dataset;
    if (navigator.share) {
        try {
            await navigator.share({ title, url });
        } catch {
            // El usuario canceló
        }
    } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(url);
        button.textContent = 'Enlace copiado';
    }
});

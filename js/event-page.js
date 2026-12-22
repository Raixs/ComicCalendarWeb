// Script común de las páginas generadas (páginas de evento y 404):
// banner de cookies, Google Analytics solo con consentimiento y botón de compartir.
// El consentimiento se guarda en la misma clave que la portada, así que se elige una sola vez.
import { setupCookieBanner } from './modules/cookie-banner.js';

setupCookieBanner();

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

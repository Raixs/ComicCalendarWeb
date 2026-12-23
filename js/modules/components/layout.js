// Estructura común de todas las páginas: <head>, cabecera, pie y aviso de cookies.
// Es el único sitio donde se definen: las páginas generadas usan documentHTML() y la portada
// (index.html) lleva huecos <!-- pieza:… --> que rellena scripts/lib/home-layout.mjs.
//
// Los enlaces /#contacto, /#graficas, /#bot-telegram y /#politica-cookies abren los modales de
// la portada: estando en ella, sin recargar (js/modules/modals.js); desde otra página, al llegar.
import { CONFIG } from '../../config.js';
import { escapeHTML } from '../sanitize.js';
import { ICONS } from './icons.js';

export const SITE_URL = CONFIG.SITE_URL;
export const OG_IMAGE = `${SITE_URL}/images/og-image.png`;
export const OG_IMAGE_ALT = 'ComicPlan: calendario de eventos de cómic en España';

const { EXTERNAL_URLS } = CONFIG;

// Menú principal. `key` marca la sección actual; `wideOnly`: solo en pantallas anchas.
const NAV_LINKS = [
    { key: 'agenda', href: '/', text: 'Agenda' },
    { key: 'provincias', href: '/provincias/', text: 'Provincias' },
    { key: 'tipos', href: '/tipos/', text: 'Tipos' },
    { href: EXTERNAL_URLS.BLOG, text: 'Blog', external: true },
    { href: '/#bot-telegram', text: 'Bot Telegram' },
    { href: '/#graficas', text: 'Gráficas', wideOnly: true },
    { href: '/#contacto', text: 'Contacto' }
];

const FOOTER_GROUPS = [
    {
        id: 'footer-agenda',
        title: 'Agenda',
        links: [
            { href: '/provincias/', text: 'Por provincia y comunidad' },
            { href: '/tipos/', text: 'Por tipo de evento' },
            { href: '/#graficas', text: 'Gráficas' },
            { href: EXTERNAL_URLS.BLOG, text: 'Blog', external: true }
        ]
    },
    {
        id: 'footer-follow',
        title: 'Síguenos',
        links: [
            { href: '/#bot-telegram', text: 'Bot de Telegram' },
            { href: EXTERNAL_URLS.X, text: 'X', external: true },
            { href: EXTERNAL_URLS.INSTAGRAM, text: 'Instagram', external: true }
        ]
    },
    {
        id: 'footer-comicplan',
        title: 'ComicPlan',
        links: [
            { href: '/#contacto', text: 'Contacto' },
            { href: EXTERNAL_URLS.GITHUB_REPO, text: 'Colabora en GitHub', external: true },
            { href: '/#politica-cookies', text: 'Política de cookies' }
        ]
    }
];

const EXTERNAL = ' target="_blank" rel="noopener"';

const linkHTML = ({ href, text, external }, attributes = '') =>
    `<a href="${href}"${external ? EXTERNAL : ''}${attributes}>${text}</a>`;

/* ------------------------------------------------------------------ */
/* <head>                                                              */
/* ------------------------------------------------------------------ */

/**
 * Título, descripción y etiquetas para buscadores y redes.
 * @param {{ title: string, description: string, path: string, indexable?: boolean,
 *   shareDescription?: string, image?: string, imageAlt?: string }} page
 */
export function pageMeta({
    title, description, path, indexable = true, shareDescription = description, image = OG_IMAGE, imageAlt = OG_IMAGE_ALT
}) {
    const url = `${SITE_URL}${path}`;
    const share = { title: escapeHTML(title), description: escapeHTML(shareDescription), image: escapeHTML(image), alt: escapeHTML(imageAlt) };
    return `    <title>${share.title}</title>
    <meta name="description" content="${escapeHTML(description)}">
    <link rel="canonical" href="${url}">${indexable ? '' : `
    <meta name="robots" content="noindex, follow">`}

    <meta property="og:type" content="website">
    <meta property="og:site_name" content="ComicPlan">
    <meta property="og:locale" content="es_ES">
    <meta property="og:url" content="${url}">
    <meta property="og:title" content="${share.title}">
    <meta property="og:description" content="${share.description}">
    <meta property="og:image" content="${share.image}">
    <meta property="og:image:type" content="image/png">
    <meta property="og:image:width" content="1200">
    <meta property="og:image:height" content="630">
    <meta property="og:image:alt" content="${share.alt}">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${share.title}">
    <meta name="twitter:description" content="${share.description}">
    <meta name="twitter:image" content="${share.image}">
    <meta name="twitter:image:alt" content="${share.alt}">`;
}

/** Datos estructurados, con "<" escapado para que el JSON no pueda cerrar la etiqueta <script>. */
export function structuredDataHTML(graph) {
    const json = JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }, null, 2).replace(/</g, '\\u003c');
    return `    <script type="application/ld+json">
${json}
    </script>`;
}

/**
 * Hojas de estilo, fuentes, iconos y manifest.
 * @param {{ app?: boolean }} [options] app: la portada, que además usa Font Awesome (buscador y modales)
 */
export function headAssets({ app = false } = {}) {
    return `    <link rel="preconnect" href="https://cdn.jsdelivr.net">
    <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/css/bootstrap.min.css" rel="stylesheet">
    <link href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..100,600..800&family=Roboto:wght@400;700&display=swap" rel="stylesheet">${app ? `
    <link href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css" rel="stylesheet">` : ''}
    <link rel="stylesheet" href="/styles.css">
    <noscript><style>.site-nav { display: block !important; } .site-menu-toggle { display: none !important; }</style></noscript>
    <meta name="theme-color" content="#111d33">
    <link rel="icon" href="/images/icons/favicon.ico" sizes="any">
    <link rel="icon" href="/images/icons/favicon.svg" type="image/svg+xml">
    <link rel="icon" href="/images/icons/web-app-manifest-192x192.png" sizes="192x192" type="image/png">
    <link rel="icon" href="/images/icons/web-app-manifest-512x512.png" sizes="512x512" type="image/png">
    <link rel="apple-touch-icon" href="/images/icons/apple-touch-icon.png">
    <link rel="manifest" href="/images/icons/site.webmanifest">`;
}

/* ------------------------------------------------------------------ */
/* Cabecera, pie y cookies                                             */
/* ------------------------------------------------------------------ */

/**
 * Cabecera con el menú y las redes. En móvil el menú se despliega con js/modules/site-menu.js.
 * @param {{ current?: string|null, app?: boolean }} [options]
 *   current: sección actual ("agenda", "provincias" o "tipos")
 *   app: la portada, con las opciones de los colaboradores (ocultas hasta iniciar sesión)
 */
export function siteHeader({ current = null, app = false } = {}) {
    const items = NAV_LINKS.map((link) => `
                    <li${link.wideOnly ? ' class="site-nav-wide"' : ''}>${linkHTML(link, link.key && link.key === current ? ' aria-current="true"' : '')}</li>`).join('');
    const appItems = app ? `
                    <li class="d-none" id="logout-item"><a href="#" id="logout-link">Cerrar sesión</a></li>
                    <li class="d-none" id="upload-item"><button type="button" class="btn btn-light btn-sm" data-modal="${CONFIG.MODAL_IDS.UPLOAD_EVENT}">Subir evento</button></li>` : '';
    return `    <header class="site-header">
        <div class="container site-header-bar">
            <a class="site-logo" href="/">
                <img src="/images/icons/logo1.png" alt="ComicPlan" height="40">
            </a>
            <nav class="site-nav" id="site-nav" aria-label="Principal">
                <ul>${items}${appItems}
                </ul>
            </nav>
            <div class="site-social">
                <a href="${EXTERNAL_URLS.X}"${EXTERNAL} aria-label="ComicPlan en X" title="X">${ICONS.x}</a>
                <a href="${EXTERNAL_URLS.INSTAGRAM}"${EXTERNAL} aria-label="ComicPlan en Instagram" title="Instagram">${ICONS.instagram}</a>
            </div>
            <button type="button" class="site-menu-toggle" aria-controls="site-nav" aria-expanded="false" aria-label="Menú">${ICONS.menu}</button>
        </div>
    </header>`;
}

/**
 * Pie y aviso de cookies.
 * @param {{ app?: boolean }} [options] app: la portada, con el acceso de colaboradores y la última actualización
 */
export function siteFooter({ app = false } = {}) {
    const groups = FOOTER_GROUPS.map(({ id, title, links }) => {
        const items = links.map((link) => `<li>${linkHTML(link)}</li>`);
        if (id === 'footer-comicplan') {
            items.push('<li><button type="button" class="site-footer-button" data-cookie-settings>Configurar cookies</button></li>');
            if (app) items.push(`<li id="login-item"><a href="#" data-modal="${CONFIG.MODAL_IDS.LOGIN}">Acceso de colaboradores</a></li>`);
        }
        return `
                <nav aria-labelledby="${id}">
                    <h2 class="site-footer-title" id="${id}">${title}</h2>
                    <ul>
                        ${items.join('\n                        ')}
                    </ul>
                </nav>`;
    }).join('');
    return `    <footer class="site-footer">
        <div class="container">
            <div class="site-footer-cols">
                <div class="site-footer-about">
                    <p class="site-footer-brand">ComicPlan</p>
                    <p>Calendario de eventos de cómic en España: convenciones, ferias, presentaciones, firmas y exposiciones.</p>
                </div>${groups}
            </div>${app ? `
            <p class="site-footer-updated">Última actualización: <span id="last-updated">Cargando...</span></p>` : ''}
        </div>
    </footer>

    <!-- Aviso de cookies (js/modules/cookie-banner.js) -->
    <div class="cookie-banner" id="cookie-banner" role="region" aria-label="Aviso de cookies" hidden>
        <div class="container d-flex flex-column flex-md-row align-items-md-center gap-3 py-3">
            <p class="mb-0 flex-grow-1">Usamos cookies analíticas (Google Analytics) para saber cómo se usa la web, solo si las aceptas. <a href="/#politica-cookies">Política de cookies</a></p>
            <div class="d-flex gap-2 flex-shrink-0">
                <button type="button" class="btn btn-outline-light btn-sm" data-cookie-consent="necessary">Aceptar solo necesarias</button>
                <button type="button" class="btn btn-light btn-sm" data-cookie-consent="all">Aceptar todas</button>
            </div>
        </div>
    </div>`;
}

/* ------------------------------------------------------------------ */
/* Documento                                                           */
/* ------------------------------------------------------------------ */

/**
 * Documento completo de una página generada.
 * @param {{ head: string, main: string, current?: string|null, mainId?: string, scripts?: string[] }} page
 *   head: pageMeta() y structuredDataHTML(); scripts: módulos además del común (js/event-page.js)
 */
export function documentHTML({ head, main, current = null, mainId = '', scripts = [] }) {
    return `<!DOCTYPE html>
<html lang="es">

<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
${head}

${headAssets()}
</head>

<body>
${siteHeader({ current })}

    <main class="container site-main"${mainId ? ` id="${mainId}"` : ''}>${main}
    </main>

${siteFooter()}

${['/js/event-page.js', ...scripts].map((src) => `    <script type="module" src="${src}"></script>`).join('\n')}
</body>

</html>
`;
}

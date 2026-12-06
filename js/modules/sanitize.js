// Limpieza de HTML y escapado de textos que vienen de la API.
//
// Las descripciones de los eventos llegan con HTML (sobre todo enlaces) importado
// de un calendario externo, así que no se pueden insertar tal cual con innerHTML.
// sanitizeHTML() las vuelve a construir dejando solo etiquetas y atributos seguros.

// Etiquetas que se conservan (sin atributos, salvo href en los enlaces)
const ALLOWED_TAGS = new Set(['a', 'br', 'p', 'strong', 'b', 'em', 'i', 'u', 'ul', 'ol', 'li']);

// Etiquetas que se eliminan junto con todo su contenido.
// El resto de etiquetas no permitidas se "desenvuelven": se quita la etiqueta y se conserva el texto.
const DROPPED_WITH_CONTENT = new Set([
    'script', 'style', 'iframe', 'frame', 'frameset', 'object', 'embed', 'applet', 'template',
    'noscript', 'svg', 'math', 'textarea', 'select', 'option', 'button', 'form', 'input',
    'link', 'meta', 'base', 'title', 'head', 'img', 'video', 'audio', 'source', 'picture', 'canvas'
]);

const SAFE_SCHEME = /^(https?:|mailto:|tel:)/i;
// Dominio sin esquema, p. ej. "www.entrecomics.com/?p=1" o "blog.example.es/ruta"
const BARE_DOMAIN = /^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}([/?#:]|$)/i;

const LINK_REL = 'noopener noreferrer nofollow';

/**
 * Devuelve una URL segura para un enlace, o null si no lo es.
 * Acepta http(s), mailto y tel; a los dominios sin esquema les añade https://.
 */
export function safeUrl(raw) {
    const value = String(raw ?? '').trim();
    if (!value) return null;

    let candidate = value;
    if (!SAFE_SCHEME.test(candidate)) {
        if (!BARE_DOMAIN.test(candidate)) return null;
        candidate = `https://${candidate}`;
    }

    if (/^https?:/i.test(candidate)) {
        try {
            const url = new URL(candidate);
            return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
        } catch {
            return null;
        }
    }
    return candidate;
}

/**
 * Escapa un texto para insertarlo dentro de HTML (contenido o atributo entre comillas).
 */
export function escapeHTML(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/**
 * Limpia un fragmento HTML dejando solo etiquetas permitidas.
 * Los enlaces se abren en otra pestaña con rel="noopener noreferrer nofollow".
 *
 * @param {string} html
 * @param {{ DOMParserImpl?: typeof DOMParser }} [options] DOMParser alternativo (p. ej. en Node)
 * @returns {string} HTML seguro para innerHTML
 */
export function sanitizeHTML(html, { DOMParserImpl = globalThis.DOMParser } = {}) {
    const source = String(html ?? '');
    if (!source.trim()) return '';
    if (!DOMParserImpl) return escapeHTML(source);

    // DOMParser crea un documento inerte: no ejecuta scripts ni carga imágenes
    const doc = new DOMParserImpl().parseFromString(
        `<!DOCTYPE html><html><head></head><body>${source}</body></html>`,
        'text/html'
    );
    const output = doc.createElement('div');
    copyClean(doc.body, output, doc, false);
    return output.innerHTML;
}

/**
 * Texto plano de un fragmento HTML (para meta descripciones, calendario, etc.).
 */
export function htmlToText(html, { DOMParserImpl = globalThis.DOMParser } = {}) {
    const source = String(html ?? '');
    if (!DOMParserImpl) return source.replace(/<[^>]*>/g, '');
    const doc = new DOMParserImpl().parseFromString(
        `<!DOCTYPE html><html><head></head><body>${sanitizeHTML(source, { DOMParserImpl })}</body></html>`,
        'text/html'
    );
    return (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
}

function copyClean(source, target, doc, insideLink) {
    for (const node of Array.from(source.childNodes)) {
        if (node.nodeType === 3) { // texto
            target.appendChild(doc.createTextNode(node.nodeValue));
            continue;
        }
        if (node.nodeType !== 1) continue; // comentarios, etc.

        const tag = node.tagName.toLowerCase();
        if (DROPPED_WITH_CONTENT.has(tag)) continue;

        if (!ALLOWED_TAGS.has(tag)) {
            copyClean(node, target, doc, insideLink);
            continue;
        }

        if (tag === 'a') {
            const href = insideLink ? null : safeUrl(node.getAttribute('href'));
            if (!href) {
                // Enlace sin destino válido (o anidado): se conserva solo el texto
                copyClean(node, target, doc, insideLink);
                continue;
            }
            const link = doc.createElement('a');
            link.setAttribute('href', href);
            link.setAttribute('target', '_blank');
            link.setAttribute('rel', LINK_REL);
            copyClean(node, link, doc, true);
            target.appendChild(link);
            continue;
        }

        const element = doc.createElement(tag);
        copyClean(node, element, doc, insideLink);
        target.appendChild(element);
    }
}

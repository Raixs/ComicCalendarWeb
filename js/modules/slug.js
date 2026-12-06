// URLs de las páginas de evento. Lo usan el generador de páginas estáticas
// (scripts/build-site.mjs) y la web, así que ambos calculan siempre la misma URL.

const MAX_SLUG_LENGTH = 80;

/**
 * "Salón del Manga de Alhaurín de la Torre" → "salon-del-manga-de-alhaurin-de-la-torre"
 */
export function slugify(text) {
    const slug = String(text ?? '')
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')   // tildes y diéresis
        .replace(/ñ/gi, 'n')
        .replace(/ç/gi, 'c')
        .toLowerCase()
        .replace(/&/g, ' y ')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');

    if (slug.length <= MAX_SLUG_LENGTH) return slug;
    // Cortar por la última palabra completa
    const cut = slug.slice(0, MAX_SLUG_LENGTH);
    const lastDash = cut.lastIndexOf('-');
    return (lastDash > 20 ? cut.slice(0, lastDash) : cut).replace(/-+$/g, '');
}

/**
 * Ruta de la página de un evento: /eventos/<slug>-<id>/
 * El id al final hace la URL estable aunque cambie el título.
 */
export function eventPath(event) {
    const slug = slugify(event?.summary) || 'evento';
    return `/eventos/${slug}-${event.id}/`;
}

/**
 * Id del evento a partir de una ruta /eventos/<slug>-<id>/ (o null).
 */
export function eventIdFromPath(pathname) {
    const match = /^\/eventos\/(?:[a-z0-9-]*-)?(\d+)\/?$/.exec(String(pathname ?? ''));
    return match ? Number(match[1]) : null;
}

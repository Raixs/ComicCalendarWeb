// Rellena los huecos <!-- pieza:… --> de index.html con las piezas comunes a toda la web
// (js/modules/components/): <head>, cabecera, pie y cabecera de página.
import { HOME_META } from '../../js/config.js';
import { headAssets, pageMeta, siteFooter, siteHeader } from '../../js/modules/components/layout.js';
import { pageHeaderHTML, sectionTitleHTML } from '../../js/modules/components/pieces.js';

const PIECES = {
    'meta': () => pageMeta({ ...HOME_META, path: '/' }),
    'estilos': () => headAssets({ app: true }),
    'cabecera': () => siteHeader({ current: 'agenda', app: true }),
    'titular': () => pageHeaderHTML({
        caption: 'Toda España',
        heading: 'Encuentra los mejores eventos de cómic en España',
        intro: 'Explora y descubre eventos cercanos a ti'
    }),
    'titulo-eventos': () => sectionTitleHTML('Últimos eventos añadidos', 'events-heading'),
    'pie': () => siteFooter({ app: true })
};

/** @returns {string} index.html con todas las piezas en su sitio */
export function applyHomeLayout(html) {
    let output = html;
    for (const [name, render] of Object.entries(PIECES)) {
        const slot = new RegExp(`[ \\t]*<!-- pieza:${name} -->`);
        if (!slot.test(output)) throw new Error(`index.html: no se encuentra el hueco "pieza:${name}"`);
        output = output.replace(slot, () => render());
    }
    const unknown = /<!-- pieza:([\w-]+) -->/.exec(output);
    if (unknown) throw new Error(`index.html: no existe la pieza "${unknown[1]}"`);
    return output;
}

// Versionado de los ficheros estáticos en cada publicación.
//
// GitHub Pages deja que el navegador guarde cada fichero 10 minutos. Tras publicar, un
// visitante podía recibir el HTML nuevo con el CSS o algún módulo JS antiguos (o al revés).
// Aquí se añade ?v=<hash del contenido> a styles.css y a los scripts de entrada, y un
// import map que hace lo mismo con todos los módulos que se importan entre sí.
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

async function listFiles(dir, base = dir) {
    const files = [];
    for (const entry of await readdir(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) files.push(...await listFiles(full, base));
        else files.push(path.relative(base, full).split(path.sep).join('/'));
    }
    return files.sort();
}

/**
 * Calcula la versión (hash de styles.css, js/ y templates/) y devuelve una función que
 * versiona las referencias de una página HTML.
 * @param {string} siteDir carpeta con la web ya copiada
 */
export async function createAssetVersioner(siteDir) {
    const hash = createHash('sha256');
    const versioned = ['styles.css', ...(await listFiles(path.join(siteDir, 'js'))).map((f) => `js/${f}`),
        ...(await listFiles(path.join(siteDir, 'templates'))).map((f) => `templates/${f}`)];
    for (const file of versioned) {
        hash.update(file);
        hash.update(await readFile(path.join(siteDir, file)));
    }
    const version = hash.digest('hex').slice(0, 10);

    const modules = versioned.filter((file) => file.startsWith('js/') && file.endsWith('.js'));
    const importMap = JSON.stringify({
        imports: Object.fromEntries(modules.map((file) => [`/${file}`, `/${file}?v=${version}`]))
    });
    const headTags = [
        `    <meta name="comicplan:version" content="${version}">`,
        `    <script type="importmap">${importMap}</script>`
    ].join('\n');

    /** Añade la versión a styles.css y a los scripts de módulo, y el import map en <head>. */
    function versionHTML(html) {
        return html
            .replace(/(href=")(\/?)(styles\.css)(")/g, `$1$2$3?v=${version}$4`)
            .replace(/(<script type="module" src=")(\/?)(js\/[^"?]+\.js)(")/g, `$1$2$3?v=${version}$4`)
            .replace('</head>', `${headTags}\n</head>`);
    }

    return { version, versionHTML };
}

// Pruebas del versionado de ficheros estáticos de la web generada.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createAssetVersioner } from '../scripts/lib/asset-version.mjs';

describe('createAssetVersioner', () => {
    let dir;

    before(async () => {
        dir = await mkdtemp(path.join(tmpdir(), 'comicplan-assets-'));
        await mkdir(path.join(dir, 'js', 'modules'), { recursive: true });
        await mkdir(path.join(dir, 'templates', 'modals'), { recursive: true });
        await writeFile(path.join(dir, 'styles.css'), 'body{}');
        await writeFile(path.join(dir, 'js', 'app.js'), "import './modules/a.js';");
        await writeFile(path.join(dir, 'js', 'modules', 'a.js'), 'export const a = 1;');
        await writeFile(path.join(dir, 'templates', 'modals', 'x.html'), '<div></div>');
    });

    after(async () => {
        await rm(dir, { recursive: true, force: true });
    });

    it('versiona CSS, scripts de módulo e importaciones', async () => {
        const { version, versionHTML } = await createAssetVersioner(dir);
        assert.match(version, /^[0-9a-f]{10}$/);

        const html = versionHTML(`<html><head>
    <link rel="stylesheet" href="styles.css">
    <link rel="stylesheet" href="/styles.css">
</head><body>
    <script type="module" src="js/app.js"></script>
    <script type="module" src="/js/event-page.js"></script>
</body></html>`);
        assert.match(html, new RegExp(`href="styles\\.css\\?v=${version}"`));
        assert.match(html, new RegExp(`href="/styles\\.css\\?v=${version}"`));
        assert.match(html, new RegExp(`src="js/app\\.js\\?v=${version}"`));
        assert.match(html, new RegExp(`src="/js/event-page\\.js\\?v=${version}"`));
        assert.match(html, new RegExp(`<meta name="comicplan:version" content="${version}">`));

        const map = JSON.parse(/<script type="importmap">(.*?)<\/script>/.exec(html)[1]);
        assert.equal(map.imports['/js/modules/a.js'], `/js/modules/a.js?v=${version}`);
        // El import map va en <head>, antes de cualquier script de módulo
        assert.ok(html.indexOf('importmap') < html.indexOf('type="module"'));
    });

    it('la versión cambia si cambia el contenido', async () => {
        const first = (await createAssetVersioner(dir)).version;
        await writeFile(path.join(dir, 'js', 'modules', 'a.js'), 'export const a = 2;');
        const second = (await createAssetVersioner(dir)).version;
        assert.notEqual(first, second);
    });
});

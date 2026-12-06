// Pruebas de la limpieza de HTML. En Node se usa el DOMParser de linkedom.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DOMParser } from 'linkedom';
import { sanitizeHTML, escapeHTML, safeUrl, htmlToText } from '../js/modules/sanitize.js';

// Forma canónica del HTML (atributos ordenados) para que las comparaciones no
// dependan del orden en que cada DOM serializa los atributos.
function canonical(html) {
    const doc = new DOMParser().parseFromString(`<!DOCTYPE html><html><body>${html}</body></html>`, 'text/html');
    const walk = (node) => Array.from(node.childNodes).map((child) => {
        if (child.nodeType === 3) return escapeHTML(child.nodeValue);
        if (child.nodeType !== 1) return '';
        const tag = child.tagName.toLowerCase();
        const attrs = Array.from(child.attributes)
            .map((a) => `${a.name}="${escapeHTML(a.value)}"`)
            .sort()
            .join(' ');
        const open = attrs ? `<${tag} ${attrs}>` : `<${tag}>`;
        return tag === 'br' ? open : `${open}${walk(child)}</${tag}>`;
    }).join('');
    return walk(doc.body);
}

const clean = (html) => canonical(sanitizeHTML(html, { DOMParserImpl: DOMParser }));
const same = (actual, expected) => assert.equal(actual, canonical(expected));
const LINK = 'target="_blank" rel="noopener noreferrer nofollow"';

describe('sanitizeHTML: contenido real de las descripciones', () => {
    it('conserva los enlaces y les añade target y rel', () => {
        same(
            clean('Presentación de Bruce J. Hawker. <a href="https://www.instagram.com/share/BATzSlRKH3">Detalles</a>'),
            `Presentación de Bruce J. Hawker. <a href="https://www.instagram.com/share/BATzSlRKH3" ${LINK}>Detalles</a>`
        );
    });

    it('quita atributos que no son href', () => {
        same(
            clean('<a href="http://example.com/" id="x" __is_owner="true" target="_self">Web</a>'),
            `<a href="http://example.com/" ${LINK}>Web</a>`
        );
    });

    it('añade https:// a los dominios sin esquema', () => {
        same(
            clean('<a href="www.entrecomics.com/?p=101936">Más info</a>'),
            `<a href="https://www.entrecomics.com/?p=101936" ${LINK}>Más info</a>`
        );
    });

    it('un enlace sin href válido se queda en texto', () => {
        same(clean('<a hrerf="https://example.com">Texto</a>'), 'Texto');
        same(clean('<a href="">Vacío</a>'), 'Vacío');
    });

    it('conserva saltos de línea y formato básico', () => {
        same(clean('Línea 1<br>Línea <strong>2</strong> y <i>3</i>'), 'Línea 1<br>Línea <strong>2</strong> y <i>3</i>');
    });

    it('desenvuelve etiquetas no permitidas conservando el texto', () => {
        same(
            clean('<h3>Título</h3><span class="x" style="color:red" data-testid="y">texto</span>'),
            'Títulotexto'
        );
    });

    it('mantiene las entidades', () => {
        same(clean('Tom &amp; Jerry &quot;cómic&quot;'), 'Tom &amp; Jerry "cómic"');
    });
});

describe('sanitizeHTML: ataques', () => {
    const attacks = [
        ['script', '<script>alert(1)</script>Hola', 'Hola'],
        ['img con onerror', '<img src=x onerror="alert(1)">Hola', 'Hola'],
        ['enlace javascript:', '<a href="javascript:alert(1)">clic</a>', 'clic'],
        ['javascript: con mayúsculas y espacios', '<a href="  JaVaScRiPt:alert(1)">clic</a>', 'clic'],
        ['enlace data:', '<a href="data:text/html,<script>alert(1)</script>">clic</a>', 'clic'],
        ['manejador onclick', '<a href="https://ok.com/" onclick="alert(1)">ok</a>', `<a href="https://ok.com/" ${LINK}>ok</a>`],
        ['iframe', '<iframe src="https://evil.com"></iframe>Texto', 'Texto'],
        ['svg con script', '<svg><script>alert(1)</script></svg>Texto', 'Texto'],
        ['style', '<style>body{display:none}</style>Texto', 'Texto'],
        ['comentario', 'A<!-- <script>alert(1)</script> -->B', 'AB'],
        ['formulario', '<form action="https://evil.com"><input name="p"></form>Texto', 'Texto'],
        ['atributo style en etiqueta permitida', '<strong style="position:fixed">X</strong>', '<strong>X</strong>'],
    ];

    for (const [name, input, expected] of attacks) {
        it(name, () => {
            same(clean(input), expected);
        });
    }

    it('no anida enlaces', () => {
        // Cada parser trata distinto los <a> anidados; lo importante es que en el resultado
        // no quede un enlace dentro de otro y se conserve el texto
        const out = clean('<a href="https://a.com/">uno <a href="https://b.com/">dos</a></a>');
        assert.doesNotMatch(out, /<a\b[^>]*>(?:(?!<\/a>)[\s\S])*<a\b/);
        assert.match(out, /uno/);
        assert.match(out, /dos/);
    });

    it('vacío o nulo devuelve cadena vacía', () => {
        same(clean(''), '');
        same(clean(null), '');
        same(clean(undefined), '');
    });

    it('sin DOMParser escapa todo', () => {
        assert.equal(sanitizeHTML('<b>x</b>', { DOMParserImpl: null }), '&lt;b&gt;x&lt;/b&gt;');
    });
});

describe('safeUrl', () => {
    it('acepta http, https, mailto y tel', () => {
        assert.equal(safeUrl('https://comicplan.com'), 'https://comicplan.com/');
        assert.equal(safeUrl('http://example.com/a?b=1'), 'http://example.com/a?b=1');
        assert.equal(safeUrl('mailto:contacto@comicplan.com'), 'mailto:contacto@comicplan.com');
        assert.equal(safeUrl('tel:+34900000000'), 'tel:+34900000000');
    });

    it('rechaza esquemas peligrosos y rutas relativas', () => {
        assert.equal(safeUrl('javascript:alert(1)'), null);
        assert.equal(safeUrl('vbscript:x'), null);
        assert.equal(safeUrl('data:text/html,x'), null);
        assert.equal(safeUrl('/ruta/relativa'), null);
        assert.equal(safeUrl('#ancla'), null);
        assert.equal(safeUrl('<'), null);
    });
});

describe('escapeHTML', () => {
    it('escapa los caracteres especiales', () => {
        assert.equal(escapeHTML(`<img src="x" onerror='a'> & más`), '&lt;img src=&quot;x&quot; onerror=&#39;a&#39;&gt; &amp; más');
    });

    it('nulos como cadena vacía', () => {
        assert.equal(escapeHTML(null), '');
        assert.equal(escapeHTML(undefined), '');
    });
});

describe('htmlToText', () => {
    it('devuelve solo el texto, sin scripts', () => {
        assert.equal(
            htmlToText('Presentación. <a href="https://x.com">Detalles</a><script>alert(1)</script>', { DOMParserImpl: DOMParser }),
            'Presentación. Detalles'
        );
    });
});

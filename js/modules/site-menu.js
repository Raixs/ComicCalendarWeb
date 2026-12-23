// Menú de la cabecera en móvil: el botón lo despliega; se cierra al elegir un enlace o con Escape.
export function setupSiteMenu(doc = document) {
    const toggle = doc.querySelector('.site-menu-toggle');
    const nav = doc.getElementById('site-nav');
    if (!toggle || !nav) return;

    const setOpen = (open) => {
        nav.classList.toggle('is-open', open);
        toggle.setAttribute('aria-expanded', String(open));
    };
    toggle.addEventListener('click', () => setOpen(!nav.classList.contains('is-open')));
    nav.addEventListener('click', (event) => {
        if (event.target.closest('a, button')) setOpen(false);
    });
    doc.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && nav.classList.contains('is-open')) {
            setOpen(false);
            toggle.focus();
        }
    });
}

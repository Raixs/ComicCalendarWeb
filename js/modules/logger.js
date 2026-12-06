// Trazas de depuración: solo se muestran en local (localhost) o con ?debug en la URL.
// Para errores y avisos reales, usar console.error / console.warn directamente.
const DEBUG_ENABLED = (() => {
    try {
        return ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)
            || new URLSearchParams(window.location.search).has('debug');
    } catch {
        return false;
    }
})();

export const logger = {
    debug(...args) {
        // eslint-disable-next-line no-console
        if (DEBUG_ENABLED) console.debug(...args);
    }
};

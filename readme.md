# Comic Calendar Web

**Comic Calendar Web** es el frontend de la aplicación **Comic Calendar**, una herramienta diseñada para listar y buscar eventos relacionados con el mundo del cómic en España. El proyecto se divide en dos partes principales:

- **Frontend**: Desarrollado con HTML, CSS, y JavaScript Vanilla. Este repositorio contiene todo el código relacionado con la interfaz de usuario.
- **Backend**: Desarrollado con FastAPI. La API gestiona y proporciona los datos de los eventos. Puedes encontrar el código del backend en el repositorio [ComicCalendar](https://github.com/malambra/comicCalendar).

### Frontend

- **Repositorio GitHub**: [ComicCalendarWeb](https://github.com/Raixs/ComicCalendarWeb)
- **URL en Producción**: [comicplan.com](https://comicplan.com)

### Backend

- **Repositorio GitHub**: [ComicCalendar](https://github.com/malambra/comicCalendar)
- **URL de la API**: [api.comicplan.com](https://api.comicplan.com)
- **Documentación de la API**: [api.comicplan.com/docs](https://api.comicplan.com/docs)

## Características

El frontend de **Comic Calendar** proporciona las siguientes funcionalidades:

- **Listado de Eventos**: Muestra los eventos de cómics más recientes en España.
- **Búsqueda por Fecha y Provincia**: Permite a los usuarios filtrar eventos según la fecha (mes y año) y la provincia.
- **Mostrar Más Eventos**: Carga más eventos utilizando paginación cuando se realiza una búsqueda.
- **Descripciones Expandibles**: Los textos largos en las descripciones de eventos se pueden expandir con la opción "Mostrar más".
- **Diseño Responsivo y Moderno**: La interfaz está diseñada para ser sencilla y accesible en dispositivos móviles y de escritorio.

## Tecnologías Utilizadas

- **HTML**: Estructura de la página.
- **CSS**: Estilos y diseño visual.
- **Bootstrap 5**: Framework CSS para un diseño responsivo.
- **JavaScript Vanilla** (módulos ES): Manejo de la lógica de la aplicación.

## Desarrollo

La web es estática: no necesita build. Para verla en local, sirve la carpeta con cualquier servidor, por ejemplo:

```bash
python3 -m http.server 8765
```

En `localhost` se muestran en la consola las trazas de depuración (`logger.debug`); en producción se pueden activar añadiendo `?debug` a la URL.

Lint y pruebas (Node 22):

```bash
npm ci
npm run lint
npm test          # pruebas con la zona horaria del equipo
npm run test:tz   # pruebas en Madrid, Canarias, México y Tokio (lo que ejecuta la CI)
```

La CI (`.github/workflows/ci.yml`) ejecuta ESLint y las pruebas en cada pull request.

### Páginas de evento (web generada)

`scripts/build-site.mjs` descarga el catálogo completo (`/v1/events/export`) y genera en `_site/` la web actual más una página estática por evento (`/eventos/<slug>-<id>/`, con datos estructurados `Event`) y un `sitemap.xml` con las indexables (eventos futuros y del último año; los más antiguos llevan `noindex`).

También genera una página por provincia (`/provincias/<slug>/`) y por tipo de evento (`/tipos/<slug>/`), más sus índices (`/provincias/` y `/tipos/`), con `scripts/lib/hub-pages.mjs`. Cada una lista los próximos eventos agrupados por mes y los del último año, con un texto de entrada calculado con los datos ("En la agenda hay 9 eventos de cómic en Madrid: …"). Los tipos "Otros", "Otro" y "Evento" comparten la página `/tipos/otros/`, y los nombres alternativos de provincia (p. ej. "Araba") van a la suya. Se indexan, y van al sitemap, si tienen algún evento próximo o al menos 3 en el último año; las demás llevan `noindex`. Las páginas de evento enlazan su provincia (también en la ruta de navegación) y su tipo, y la portada lleva el bloque "Explora la agenda" con las provincias y los tipos que tienen eventos próximos.

En la web generada, la portada sale ya con la agenda de la semana y las primeras tarjetas en el HTML (para Google y para que se vean al instante; al cargar, el JavaScript actualiza la agenda con la hora real, porque la web se publica más o menos una vez al día) y el título de cada tarjeta es un enlace a la página del evento. El clic normal abre el modal de detalles, que cambia la URL a la de la página (y la restaura al cerrarlo); con Ctrl/Cmd o clic central se abre la página. Las páginas de evento comparten el menú de la portada (los modales de contacto, gráficas, bot de Telegram y política de cookies se abren con `/#contacto`, `/#graficas`, `/#bot-telegram` y `/#politica-cookies`) y tienen su propio aviso de cookies con la misma regla: Google Analytics solo se carga si se aceptan las cookies analíticas.

Para probarla en local con Docker (no instala nada en tu equipo ni escribe en la carpeta del repo):

```bash
docker compose up
```

Abre http://localhost:8080 y, por ejemplo, http://localhost:8080/sitemap.xml para ver las URLs de evento. Para regenerar tras un cambio, con el servidor arrancado:

```bash
docker compose run --rm build
```

Con `LIMIT=300 docker compose run --rm build` se generan solo 300 eventos (más rápido al tocar la plantilla) y con `PORT=9000 docker compose up` cambias el puerto. Sin Docker: `npm ci && npm run build`.

### Publicación

`.github/workflows/deploy.yml` genera la web y la publica en GitHub Pages en cada push a `main` y **cada 12 horas** (para recoger los eventos nuevos). También se puede lanzar a mano desde la pestaña *Actions* → *Publicar web* → *Run workflow*. Si la API falla durante la generación, la publicación se cancela y se mantiene la versión anterior.

Requisito: en *Settings → Pages*, el origen (*Source*) debe ser **GitHub Actions**.

Las URLs que no existen sirven `404.html`. Si la URL es de un evento cuya página aún no se ha generado (creado entre dos publicaciones) o cuyo título ha cambiado, la página consulta la API y redirige a la URL correcta o muestra el evento. Los enlaces antiguos `comicplan.com/?id=N` redirigen a la página del evento.

## Uso

1. **Visualización Inicial**: Al abrir la página, se listan automáticamente los eventos más recientes.
2. **Búsqueda de Eventos**: Utiliza el formulario en la parte superior para buscar eventos por fecha (mes y año) y/o provincia.
3. **Paginación**: Si hay más eventos disponibles, se muestra un botón "Mostrar más" para cargar más resultados.
4. **Expansión de Descripciones**: Haz clic en "Mostrar más" dentro de una descripción para ver el contenido completo.

## Estructura del Proyecto

- **`index.html`**: La página principal que contiene la estructura de la aplicación.
- **`styles.css`**: Archivo de estilos para la página.
- **`js/app.js`**: Punto de entrada de la aplicación.
- **`js/modules/`**: Módulos de la aplicación (eventos, búsqueda, modales, autenticación, analítica, utilidades).
- **`templates/modals/`**: Plantillas HTML de los modales, que se cargan al arrancar.
- **`tests/`**: Pruebas con el ejecutor de pruebas de Node (`node:test`).
- **`README.md`**: Documentación del proyecto.

## Contribuciones

¡Las contribuciones son bienvenidas! Si deseas contribuir al proyecto:

1. Realiza un fork del proyecto.
2. Crea una nueva rama (`git checkout -b feature/nueva-funcionalidad`).
3. Realiza tus cambios y haz commit (`git commit -am 'Agrega nueva funcionalidad'`).
4. Haz push a la rama (`git push origin feature/nueva-funcionalidad`).
5. Abre un Pull Request en GitHub.

## Tareas Pendientes

- [ ]  **Detalles de Eventos**: Crear una página o modal para mostrar los detalles completos de un evento al hacer clic en él.
- [ ]  **Integración de Mapas**: Mostrar la ubicación de los eventos en un mapa (ej. Google Maps).
- [ ]  **Compartir en Redes Sociales**: Añadir botones para compartir eventos en redes sociales.
- [ ]  **Modo Claro/Oscuro**: Añadir un interruptor para cambiar entre modo claro y oscuro.

## Agradecimientos

- **Asociación de Autores de Cómic**: Agradecimientos especiales a la [Asociación de Autores de Cómic](https://www.autoresdecomic.com/) por proporcionar los datos utilizados en este proyecto.
- **Desarrolladores**: Proyecto desarrollado por [@raixs](https://github.com/Raixs) y [@malambra](https://github.com/malambra).

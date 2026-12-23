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
- **Búsqueda por fecha, provincia y tipo**: por mes o por rango de fechas, provincia, comunidad, ciudad y tipo de evento (los tipos y las comunidades, en desplegables).
- **Mostrar Más Eventos**: Carga más eventos utilizando paginación cuando se realiza una búsqueda.
- **Descripciones Expandibles**: Los textos largos en las descripciones de eventos se pueden expandir con la opción "Mostrar más".
- **Diseño Responsivo y Moderno**: La interfaz está diseñada para ser sencilla y accesible en dispositivos móviles y de escritorio.

## Tecnologías Utilizadas

- **HTML**: Estructura de la página.
- **CSS**: Estilos y diseño visual.
- **Bootstrap 5**: Framework CSS para un diseño responsivo.
- **JavaScript Vanilla** (módulos ES): Manejo de la lógica de la aplicación.

## Desarrollo

La web se genera: `index.html` es una plantilla sin cabecera ni pie, que se rellena con las piezas comunes. Para verla en local, completa y tal como se publica (no instala nada en tu equipo ni escribe en la carpeta del repo):

```bash
docker compose up
```

Abre http://localhost:8080. Para ver un cambio, vuelve a generarla con el servidor arrancado y recarga:

```bash
docker compose run --rm build
```

Con `PORT=9000 docker compose up` cambias el puerto. Sin Docker: `npm ci && npm run build` y sirve la carpeta `_site/`.

En `localhost` se muestran en la consola las trazas de depuración (`logger.debug`); en producción se pueden activar añadiendo `?debug` a la URL.

Lint y pruebas (Node 22):

```bash
npm ci
npm run lint
npm test          # pruebas con la zona horaria del equipo
npm run test:tz   # pruebas en Madrid, Canarias, México y Tokio (lo que ejecuta la CI)
```

La CI (`.github/workflows/ci.yml`) ejecuta ESLint y las pruebas en cada pull request.

### Piezas comunes

Todo lo que se repite en la web está definido una sola vez en `js/modules/components/` (el marcado) y en la sección «Piezas» de `styles.css` (el aspecto). Al cambiar una pieza, cambia en todas las páginas en la siguiente generación:

| Fichero | Piezas |
|---|---|
| `layout.js` | Metadatos y estilos del `<head>`, cabecera con el menú, pie y aviso de cookies |
| `pieces.js` | Cartela y titular de página, título de sección, ruta de navegación, bloque de fecha, etiquetas de tipo y estado, chips y lista de eventos |
| `event-card.js` | Tarjeta de evento de la portada |
| `event-sheet.js` | Ficha de evento: su página, el modal de detalles y la 404 |
| `icons.js` | Iconos de la cabecera |

Son funciones que devuelven HTML y las usan tanto el generador como el navegador. En `index.html`, los comentarios `<!-- pieza:… -->` marcan dónde va cada una (`scripts/lib/home-layout.mjs`). `tests/components.test.js` comprueba que todas las páginas llevan el mismo menú, pie y ficha.

### Páginas de evento (web generada)

`scripts/build-site.mjs` descarga el catálogo completo (`/v1/events/export`) y genera en `_site/` la web actual más una página estática por evento (`/eventos/<slug>-<id>/`, con datos estructurados `Event`) y un `sitemap.xml` con las indexables (eventos futuros y del último año; los más antiguos llevan `noindex`).

Los eventos que aún no han terminado llevan además su propia **imagen para compartir** (1200 × 630, PNG, unos 50 KB), la que enseñan WhatsApp, Telegram o X al pegar el enlace y la de sus datos estructurados: fecha en un bloque, tipo, título y lugar (ciudad y provincia), legibles a tamaño de móvil. Se genera con `scripts/lib/event-image.mjs` usando [satori](https://github.com/vercel/satori) y [resvg](https://github.com/yisibl/resvg-js), sin navegador, con las fuentes Archivo de `scripts/fonts/` (licencia OFL). Se guarda junto a la página (`/eventos/<slug>-<id>/imagen-<resumen>.png`); el nombre cambia si cambia la imagen, para que las redes no sigan enseñando la antigua. Los eventos cancelados o aplazados lo indican con una banda roja. Los eventos pasados usan la imagen genérica (`images/og-image.png`), así cada publicación solo genera unas decenas de imágenes (unos segundos).

También genera una página por provincia (`/provincias/<slug>/`) y por tipo de evento (`/tipos/<slug>/`), más sus índices (`/provincias/` y `/tipos/`), con `scripts/lib/hub-pages.mjs`. Cada una lista los próximos eventos agrupados por mes y los del último año, con un texto de entrada calculado con los datos ("En la agenda hay 9 eventos de cómic en Madrid: …"). Los tipos "Otros", "Otro" y "Evento" comparten la página `/tipos/otros/`, y los nombres alternativos de provincia (p. ej. "Araba") van a la suya. Se indexan, y van al sitemap, si tienen algún evento próximo o al menos 3 en el último año; las demás llevan `noindex`. Las 10 comunidades autónomas con varias provincias (Andalucía, Castilla y León, Cataluña, Galicia…) tienen también su página (`/comunidades/<slug>/`) con sus provincias, los eventos de todas ellas y su historial; reúne en una página con peso las provincias pequeñas, que por separado tienen pocos eventos. Las comunidades de una sola provincia (Madrid, Murcia, Asturias…) no la tienen, porque repetiría la de su provincia. Las páginas de provincia llevan su comunidad en la ruta de navegación y `/provincias/` y la portada las enlazan. Las de provincia incluyen además su historial con todo el catálogo (eventos por año, meses y ciudades con más actividad y eventos que se repiten), para que tengan contenido propio aunque no haya nada anunciado. Cada página de evento lista las otras fechas del mismo evento (mismo nombre en la misma provincia, `scripts/lib/editions.mjs`) y, si ya ha pasado y hay una fecha futura, la anuncia arriba. Las páginas de evento enlazan su provincia (también en la ruta de navegación) y su tipo, y la portada lleva el bloque "Explora la agenda" con las provincias y los tipos que tienen eventos próximos.

En la web generada, la portada sale ya con la agenda de la semana y las primeras tarjetas en el HTML (para Google y para que se vean al instante; al cargar, el JavaScript actualiza la agenda con la hora real, porque la web se publica más o menos una vez al día) y el título de cada tarjeta es un enlace a la página del evento. El clic normal abre el modal de detalles, que cambia la URL a la de la página (y la restaura al cerrarlo); con Ctrl/Cmd o clic central se abre la página. Todas las páginas comparten el menú (los modales de contacto, gráficas, bot de Telegram y política de cookies se abren con `/#contacto`, `/#graficas`, `/#bot-telegram` y `/#politica-cookies`) y el aviso de cookies, con la misma regla: Google Analytics solo se carga si se aceptan las cookies analíticas.

En local (`docker compose up`), http://localhost:8080/sitemap.xml lista las URLs de evento.

### Publicación

`.github/workflows/deploy.yml` genera la web y la publica en GitHub Pages:

- En cada push a `main` y al lanzarla a mano desde la pestaña *Actions* → *Publicar web* → *Run workflow* (o con la API, ver abajo).
- **Cada 30 minutos, solo si hay algo nuevo.** El generador deja en la web un `build-info.json` con el `ETag` del catálogo que usó y el día en Madrid. La comprobación programada pide la exportación con ese `ETag` en `If-None-Match`: si la API responde `304`, no hay cambios y no se publica (tarda unos segundos y no descarga el catálogo). Se publica si el catálogo ha cambiado o si ha empezado otro día en Madrid, porque la agenda de la portada y qué eventos han pasado dependen de la fecha.

GitHub retrasa las tareas programadas (a veces horas) y se salta algunas, sobre todo las de las horas en punto; por eso se comprueba a menudo y en los minutos 7 y 37. En un repositorio público, además, GitHub desactiva las tareas programadas tras 60 días sin actividad en el repositorio (avisa por correo y se reactivan desde *Actions*).

Si la API falla durante la generación, la publicación se cancela y se mantiene la versión anterior.

#### Publicar al terminar la importación (backend)

Para que los eventos nuevos salgan en un par de minutos, sin depender de la tarea programada, el importador del backend puede lanzar la publicación cuando termina bien. Hace falta un token *fine-grained* de GitHub limitado al repositorio `Raixs/ComicCalendarWeb` con el permiso **Actions: Read and write** (basta para lanzar el workflow y no da acceso al código), guardado en el servidor, por ejemplo como `GITHUB_DEPLOY_TOKEN`. En el cron:

```bash
python3 auto_update/new_events.py && curl -fsS -X POST \
  -H "Accept: application/vnd.github+json" \
  -H "Authorization: Bearer $GITHUB_DEPLOY_TOKEN" \
  -H "X-GitHub-Api-Version: 2022-11-28" \
  https://api.github.com/repos/Raixs/ComicCalendarWeb/actions/workflows/deploy.yml/dispatches \
  -d '{"ref":"main"}'
```

Cada llamada genera y publica la web (alrededor de un minuto).

Requisito: en *Settings → Pages*, el origen (*Source*) debe ser **GitHub Actions**.

Las URLs que no existen sirven `404.html`. Si la URL es de un evento cuya página aún no se ha generado (creado entre dos publicaciones) o cuyo título ha cambiado, la página consulta la API y redirige a la URL correcta o muestra el evento. Los enlaces antiguos `comicplan.com/?id=N` redirigen a la página del evento.

#### Anuncios en X (Twitter)

Después de cada publicación, el job *Anunciar eventos nuevos en X* (`scripts/post-to-x.mjs`) publica a través de [Buffer](https://buffer.com) un post por cada evento nuevo en la cuenta de ComicPlan en X. El texto lo arma `scripts/lib/social-post.mjs`: tipo y título, fecha, lugar, la primera frase de la descripción si aporta algo, el enlace a la página del evento (X enseña la tarjeta grande con su imagen para compartir; lleva `utm_source=x&utm_campaign=evento` para medir las visitas en Analytics) y `#cómic` con la provincia.

- Solo se anuncian los eventos creados desde `POST_SINCE` (en el workflow) y en los últimos 14 días, que no están cancelados ni aplazados y que aún llegan a tiempo: hasta 3 horas antes de empezar, o hasta las 10:00 de su primer día si son de todo el día.
- **Cola o al momento.** Los que más tiempo tienen van a la cola de Buffer, que los publica en los huecos de su horario (*Settings → Posting schedule*: 9:30, 13:30, 18:30, 21:30 y 22:30), hasta llenar sus 10 huecos. Los que no caben, que son los más próximos, se publican al momento. Si Buffer pone en cola un post para después del límite de su evento, se publica al momento.
- No guarda estado: los eventos ya anunciados se sacan del enlace de los posts del canal en Buffer (los enviados se conservan dos años). Si la página del evento aún no está publicada, se espera a la siguiente publicación.
- Cabe en el plan gratuito de Buffer: gasta 1 llamada para leer los posts, 1 por post y 1 más por cada post de la cola que haya que adelantar (unas 300 de las 1.000 al mes), y se para si quedan menos de 150 llamadas en 30 días o 50 en 24 horas.
- Necesita el secreto `BUFFER_API_KEY` del repositorio (clave de *Settings → API* en Buffer); sin él, el job no hace nada. La organización y el canal de Buffer van en el workflow.

Para ver qué publicaría sin crear nada: `DRY_RUN=1 POST_SINCE=2026-12-20 node scripts/post-to-x.mjs` (con `BUFFER_API_KEY`, `BUFFER_ORG_ID` y `BUFFER_CHANNEL_ID` descuenta además lo ya publicado).

## Uso

1. **Visualización Inicial**: Al abrir la página, se listan automáticamente los eventos más recientes.
2. **Búsqueda de Eventos**: Utiliza el formulario en la parte superior para buscar eventos por nombre, mes o fechas, provincia, comunidad, ciudad o tipo.
3. **Paginación**: Si hay más eventos disponibles, se muestra un botón "Mostrar más" para cargar más resultados.
4. **Expansión de Descripciones**: Haz clic en "Mostrar más" dentro de una descripción para ver el contenido completo.

## Estructura del Proyecto

- **`index.html`**: Plantilla de la portada; el generador le añade las piezas comunes.
- **`js/modules/components/`**: Piezas comunes a todas las páginas (cabecera, pie, ficha de evento…).
- **`scripts/`**: Generador de la web (`build-site.mjs`).
- **`styles.css`**: Archivo de estilos para la página.
- **`js/app.js`**: Punto de entrada de la aplicación.
- **`js/modules/`**: Módulos de la aplicación (eventos, búsqueda, modales, autenticación, analítica, utilidades).
- **`templates/modals/`**: Plantillas HTML de los modales. Se descargan la primera vez que se abren (la de detalles del evento, al arrancar); los enlaces que los abren llevan `data-modal="<id>"`.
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

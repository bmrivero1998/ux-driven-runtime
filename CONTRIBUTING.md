# Guía de contribución

## Preparar el entorno

Requiere Node 20 o superior.

```bash
npm install
npx playwright install chromium    # una sola vez: las pruebas corren en Chromium
npm run playground    # ejemplos y visor de eventos en http://localhost:4200
```

## Estructura del repositorio

| Carpeta | Qué es | Puede importar de |
|---|---|---|
| `projects/core` | Inyección, componentes, formularios y HTTP propios. No sabe nada del JSON. | Nada del repo. |
| `projects/engine` | El motor de render y formularios. | `core`, siempre vía `@uxdriven/core`. |
| `projects/runtime` | El custom element `<ux-driven-viewer>`: widget, carga de contenido, modal. | `core` y `engine`, por su nombre de paquete. |
| `projects/react` | `@uxdriven/react`: componentes de React como piezas. | Solo tipos de `engine`; usa el global `UXDriven`. |
| `projects/ui` | `@uxdriven/ui`: bloques listos, un archivo cada uno en `src/`; sus iconos (`icons/`) y su muestra (`showcase/`). | Nada: usa el global `UXDriven`. |
| `projects/playground` | Página host para desarrollar y probar. | `runtime`. |
| `projects/create` | `npm create @uxdriven`: copia una plantilla. La de la tienda es `app/`, que se añade al montar el paquete. | Nada. |
| `app` | Plantilla de una app con rutas. Es lo que levanta `npm start`. | Nada: usa el global `UXDriven`. |
| `examples` | Esquemas JSON y hosts de ejemplo. | — |
| `docs` | Documentación de uso. | — |
| `scripts` | Scripts de build. En `scripts/lib`, las herramientas para apps. | — |

La regla que mantiene esto ordenado: **las dependencias van en un solo sentido** (`core ← engine ← runtime ← playground`). Un proyecto nunca importa de otro por ruta relativa.

Dentro de `projects/core/src/lib`:

| Carpeta | Contenido |
|---|---|
| `di/` | `Injector`, `inject()`, `InjectionToken`. |
| `component/` | Ciclo de vida, entradas y salidas, y `createCustomElement`. |
| `forms/` | `FormControl`, `FormGroup`, `Validators`. Mismo comportamiento que Reactive Forms de Angular: ver el comentario de `AbstractControl` antes de renombrar algo que empiece por `_`. |
| `http/` | `HttpClient` sobre `XMLHttpRequest`. |
| `dom/` | `Renderer2`, `DomSanitizer`, `DOCUMENT`. |

Dentro de `projects/engine/src/lib`:

| Carpeta | Contenido |
|---|---|
| `viewer/` | `DynamicViewerComponent`, el orquestador. |
| `reactive/` | Datos observables: `store` y `watch`. No usa el DOM. |
| `http/`, `session/` | Cliente HTTP y sesión de las apps. No suponen nada del backend y funcionan sin DOM. Los tokens no salen del cierre de `createSession`; cada cliente recibe la única sesión que puede llevar. |
| `authoring/`, `extensions/` | Funciones para escribir pantallas en JavaScript, y registro de componentes, validadores y acciones propios. No usan el DOM. |
| `components/` | Convierte los `components` del JSON en HTML, mapeos y botones. |
| `forms/sync/` | Sincronización DOM ↔ `FormGroup`. |
| `forms/validation/` | Validadores síncronos y asíncronos. |
| `forms/conditional/` | `showIf` / `hideIf`. |
| `forms/controls/` | Controles especiales, archivos, máscaras. |
| `forms/buttons/` | Reglas `disableWhen`. |
| `dom/` | Listeners sobre el HTML inyectado, inyección de CSS, timers, limpieza. |
| `config/` | `DYNAMIC_CONFIG` y constantes. |
| `models/` | Interfaces del esquema JSON. |

Todo lo que deba ser público se exporta en `projects/engine/src/public-api.ts`.

## Comandos

```bash
npm run build:libs         # compila las librerías en dist/core, dist/engine, dist/react y dist/ui
npm run build:runtime      # compila el widget y genera dist/elements/ux-driven-viewer.js y ux-driven-viewer.dev.js
npm run build:app          # compila la app de app/ en dist/app
npm run preview            # sirve dist/app como en producción (puerto 4300)
npm run build:packages     # monta los paquetes de npm: dist/core, engine, runtime, react, ui y create
npm run build              # comprueba tipos y compila todo

npm run ui                 # la muestra de @uxdriven/ui: cada bloque con sus opciones
node scripts/icons.js <carpeta de lucide-static>   # pone al día sus iconos

npm run test:core          # pruebas del núcleo
npm run test:engine        # pruebas del motor
npm run test:runtime       # pruebas del runtime
npm run test:node          # los tipos publicados y las herramientas de prueba, en Node
npm run test:ci            # las tres suites y test:node
npm run test:e2e           # pruebas end-to-end con Playwright (requiere dist/ construido)
npm run mock-api           # API de demostración (puerto 3001); `npm start` y el playground la usan solos
```

### Cómo se empaqueta el widget

`scripts/build.js` lo empaqueta con esbuild en un solo script que se registra al cargarse. Las librerías (`dist/core`, `dist/engine`, `dist/react`, `dist/ui`) salen como módulos ES con sus tipos.

El widget no lleva RxJS, sino `projects/runtime/src/lib/rxjs/mini-rxjs.ts`, con solo lo que usa: `scripts/mini-rxjs.js` lo pone en su lugar al compilar. `core` y `engine` siguen dependiendo de `rxjs`. En el código se importa de `rxjs`, como siempre; si usas algo que el archivo no tiene, la compilación falla y dice qué falta. Añádelo ahí, con su caso en `mini-rxjs.spec.ts`, que compara los resultados con los de RxJS. `MINI_RXJS=1 npm test` ejecuta todas las pruebas con esa versión.

`scripts/packages.js` monta los seis paquetes de npm. Todos toman la versión del `package.json` de la raíz; en los suyos, `workspace:^` significa esa versión. Cómo se publican: [docs/publishing.md](docs/publishing.md).

### Los tipos y las herramientas de prueba

- `scripts/build-types.js` genera `dist/runtime/types/` a partir del código: no hay una copia escrita a mano. `projects/runtime/src/api.ts` es la lista de lo que publica `UXDriven`, y `types.ts` añade el global. Un atributo o evento nuevo del widget se declara también en `viewer-element.ts`; si falta, no compila.
- `projects/runtime/src/testing.ts` es `@uxdriven/runtime/testing` (`dist/runtime/testing.mjs`). No va en el widget.
- En `app/` no está instalado `@uxdriven/runtime`: ahí el editor no completa `UXDriven`, y sus pruebas se ejecutan con `npm run test:node`. En un proyecto creado con la plantilla funcionan las dos cosas.
- `e2e/types.test.js` compila los ejemplos de `e2e/types` (lo mal escrito lleva `@ts-expect-error`) y pregunta al servicio de TypeScript qué completaría el editor. `e2e/testing.test.js` ejecuta las pruebas de `e2e/testing`, la de la plantilla y las de `docs/testing.md`.

### Los textos que ve el usuario

Están todos en `projects/engine/src/lib/i18n/es.ts` y se leen con `text('clave')`. Uno nuevo se escribe ahí y en `en.ts`: si falta en uno, no compila. `en.ts` se publica aparte (`ux-driven-viewer.en.js`) y no debe importarse desde el motor ni el runtime. Los avisos de la consola se escriben directamente, en español.

### Las herramientas de una app

El servidor de desarrollo, la compilación y la vista previa están en `scripts/lib/` como funciones (`startDevServer`, `buildApp`, `startPreview`) que reciben la carpeta de la app, la de salida, el puerto y el archivo del widget. `cli.js` las convierte en `uxdriven dev`, `build` y `preview`. No saben nada de este repositorio, porque van tal cual en `@uxdriven/runtime`: `scripts/serve.js`, `build.js` y `preview.js` llaman a ese mismo `cli.js` y, en desarrollo, compilan el widget desde TypeScript. Su única dependencia es esbuild. Su uso está en [docs/tools.md](docs/tools.md).

`scripts/lib/dev-client.js` es lo que muestra los errores en la página. Lo añade el servidor de desarrollo; no va en el widget ni en lo publicado. Los errores que el usuario ya ve los reconoce por el [`code`](docs/errors.md#eventcode) del evento. Si cambias el texto de un aviso para quien programa, revisa sus expresiones.

### Cómo se ejecutan las pruebas

`scripts/test.js` empaqueta los `*.spec.ts` y los corre con Jasmine en Chromium (o en el de [`PW_BROWSER`](#pruebas-end-to-end)), los tres proyectos a la vez. Para algunas: `node scripts/test.js engine --filter "texto del nombre"`.

- `@uxdriven/core/testing` da `TestBed`, `HttpTestingController`, `fakeAsync` y `tick`.
- `zone.js` es dependencia **solo de las pruebas**: hace posible `fakeAsync`. El widget no la incluye.
- Si tu Chromium está en otra ruta, define `PW_CHROMIUM_PATH=/ruta/al/chromium`.

## Pruebas end-to-end

`e2e/` prueba el **bundle compilado** (`dist/elements/ux-driven-viewer.js`) en un navegador real (Chromium, si no dices otro): carga y `ready`, stepper, `static` vs `dynamic`, subida de archivos, autocompletado, páginas de error 404/503 y aislamiento de CSS. Las que comprueban un aviso para quien escribe la pantalla usan `ux-driven-viewer.dev.js`: el de producción no los lleva (ver `projects/engine/src/dev.d.ts`).

```bash
npm run build                                  # `test:e2e` NO construye: exige dist/ ya compilado
npx playwright install --with-deps chromium   # una sola vez (en CI lo hace el workflow)
npm run test:e2e
```

- Usa la librería `playwright` con el runner de Node (`node --test`), sin `@playwright/test` ni trazas. Los tests corren en serie.
- `e2e/app.e2e.test.js` prueba `createApp` con la app de `app/`, compilada en `dist/app`; `e2e/dialogs.e2e.test.js`, los avisos y ventanas.
- `e2e/updates.e2e.test.js` prueba que al cambiar un dato solo se toca lo que depende de él.
- `e2e/tools.e2e.test.js` prueba `npm start`, la compilación y `npm run preview` con copias de `app/` en una carpeta temporal. `e2e/npm.e2e.test.js`, las librerías de npm, con paquetes de mentira; `e2e/react.e2e.test.js`, `@uxdriven/react` con React de verdad; `e2e/ui.e2e.test.js`, los bloques de `@uxdriven/ui` y su muestra.
- `e2e/session.e2e.test.js` prueba `http`, `session` y las rutas privadas contra servidores locales, con un segundo origen.
- `e2e/apis.e2e.test.js` prueba varias APIs con logins distintos, y que ninguna recibe la credencial de otra.
- `e2e/i18n.e2e.test.js` prueba los idiomas: cambiar sin perder lo escrito, textos que se descargan y derecha a izquierda.
- `e2e/testing.e2e.test.js` prueba `renderScreen` con las pantallas de `app/`.
- `e2e/integration.e2e.test.js` prueba las piezas juntas: sesión, ventanas, avisos, pasos, archivos y panel de errores.
- `e2e/classes.e2e.test.js` prueba las clases en `store`, `data` y `actions`, las apps de una sola pantalla y las opciones mal escritas.
- `e2e/actions.e2e.test.js` prueba las acciones y los formularios: errores del servidor, vaciar, acciones en marcha, `signal`, `validate` y `onError`.
- `e2e/security.e2e.test.js` prueba que un JSON o unos datos hostiles no ejecutan código, no envían nada a otro origen ni leen la página.
- `e2e/packages.e2e.test.js` empaqueta `dist/core`, `engine`, `runtime`, `react`, `ui` y `create`, y con esos archivos crea un proyecto fuera del repositorio y lo usa. No necesita red.
- `e2e/server.js` sirve la página host (`e2e/host/index.html`), el bundle, `examples/schemas` y reutiliza `scripts/mock-api.js`; escucha en un puerto libre, no hay que arrancar nada aparte.
- `e2e/typing.js` escribe como una persona en cualquier navegador: `replaceText` (en Firefox, `fill` no borra lo que ya tenía un campo `email` o `number`) y `startIme` (un teclado que compone).
- Si tu Chromium está en otra ruta, define `PW_CHROMIUM_PATH=/ruta/al/chromium`.
- Para probar en otro navegador, `PW_BROWSER=firefox npm run test:e2e` (también vale con `npm test`). Se instala con `npx playwright install firefox`, o se usa uno que ya tengas con `PW_FIREFOX_PATH=/ruta/al/firefox`. Los tests lanzan el navegador con `launchBrowser()`, de `scripts/browser.js`.
- Si cambias el código del widget, reconstruye (`npm run build`) antes de volver a ejecutarlas: si no, prueban el bundle viejo.
- En CI es el job `e2e` de `.github/workflows/ci.yml`, que depende de `build-and-test`.

## Antes de abrir un pull request

- `npm run test:ci` y `npm run build` en verde (y `npm run test:e2e` si tocas el comportamiento visible del widget).
- Cada cambio de comportamiento lleva un test que lo cubre. El spec vive junto al archivo que prueba.
- Si cambias el formato del JSON, los eventos o los atributos del widget, actualiza `docs/` y `CHANGELOG.md`.
- Prueba el cambio en el playground con alguno de los esquemas de `examples/schemas`.

## Commits

En español, con prefijo de tipo (`feat:`, `fix:`, `refactor:`, `doc:`, `test:`), en imperativo, explicando el porqué cuando no sea obvio.

## Código nuevo

- Un servicio, una responsabilidad. Evita añadir lógica de DOM o de formularios directamente al componente.
- Nada de `any` nuevo en la API pública.
- El HTML que llega del JSON no ejecuta código. Cualquier interacción nueva se declara con atributos `data-*` y se resuelve en el motor.

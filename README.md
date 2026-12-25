# ux-driven-viewer

**Motor de UI dinámica (Backend-Driven UI), sin framework.** Recibe un JSON que describe secciones de pantalla (HTML, CSS, validación de formularios y acciones) y lo renderiza dentro de un **custom element**, embebible en cualquier página con una etiqueta `<script>`. Un solo script de 104 kB con gzip, sin Angular, React ni zone.js.

[![CI](https://github.com/bmrivero1998/ux-driven-runtime/actions/workflows/ci.yml/badge.svg)](https://github.com/bmrivero1998/ux-driven-runtime/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178c6?logo=typescript&logoColor=white)
[![Licencia: MIT](https://img.shields.io/badge/licencia-MIT-green.svg)](LICENSE)

## Crear una app

```bash
npm create @uxdriven@beta mi-app
cd mi-app
npm install
npm start
```

Requiere Node 20 o superior; en el navegador, Chrome y Edge 105, Firefox 115 o Safari 16.4 en adelante. Es una **beta**: funciona y está probada, pero algo puede cambiar antes de la 2.0.0. **Sigue con [Lo básico](docs/lo-basico.md): una página y ya puedes hacer una app.**

## Uso rápido en una página

```html
<link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css" rel="stylesheet" />

<ux-driven-viewer id="viewer"></ux-driven-viewer>

<script src="ux-driven-viewer.js"></script>
<script>
  const viewer = document.getElementById('viewer');

  viewer.localSchema = [
    {
      id_DocumentHTMLCSS: 'hola',
      renderType: 'static',
      htmlComponent:
        '<section class="saludo"><h1>Hola</h1>' +
        '<button type="button" class="btn btn-primary" @click="saludar">Saludar</button></section>',
      cssComponent: '.dynamic-hola .saludo { padding: 48px; text-align: center; }',
    },
  ];

  viewer.addEventListener('actionTriggered', (e) => console.log(e.detail.action)); // "saludar"
</script>
```

`ux-driven-viewer.js` está en el paquete `@uxdriven/runtime`: `https://cdn.jsdelivr.net/npm/@uxdriven/runtime@beta`, o compílalo con `npm run build:runtime`.

En lugar de `localSchema` puedes indicar `api-url="https://tu-api.com/pantalla"` y el widget pedirá el JSON por su cuenta. ¿Prefieres escribir la pantalla en un archivo `.js`, con plantilla y estilos? `<ux-driven-viewer screen="contacto.js">`: ver [Archivo de pantalla](docs/javascript.md#archivo-de-pantalla).

## Estilos: Bootstrap, Tailwind u otro

El widget **no trae ningún framework CSS** y no usa Shadow DOM: lo que cargue la página aplica dentro de él. Usa el que quieras.

**Bootstrap**, cargado por el widget (sin `<link>` en tu página):

```html
<ux-driven-viewer api-url="/api/pantalla"
  stylesheets="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css"></ux-driven-viewer>
```

**Tailwind** (el Play CDN sirve para probar; en producción carga tu CSS compilado con `stylesheets`). Con otro framework cambia también las clases de validación:

```html
<script src="https://cdn.tailwindcss.com"></script>
<ux-driven-viewer api-url="/api/pantalla"
  error-class="border-red-500 ring-2 ring-red-500"
  success-class="border-green-500"></ux-driven-viewer>
<!-- El JSON solo trae clases: <input class="w-full rounded-lg border px-3 py-2"> -->
```

**Desde el backend**: una sección puede pedir sus propias hojas con `cssLinks`. Solo se cargan relativas o de un origen de confianza (`allowed-origins`); cualquier otra se rechaza.

```json
{ "id_DocumentHTMLCSS": "tarjeta", "renderType": "static",
  "htmlComponent": "<div class=\"card\">…</div>",
  "cssLinks": ["https://cdn.miempresa.com/marca.css"] }
```
```html
<ux-driven-viewer api-url="/api/pantalla" allowed-origins="https://cdn.miempresa.com"></ux-driven-viewer>
```

Más detalle (Tailwind compilado, reglas de `cssLinks`, aislamiento): [Estilos](docs/styling.md). Ejemplo listo: [`examples/schemas/tailwind.json`](examples/schemas/tailwind.json).

Hay un host completo en [`examples/host-basico.html`](examples/host-basico.html) y esquemas listos para copiar en [`examples/schemas`](examples/schemas).

## Documentación

| Tema | Contenido |
|---|---|
| [**Lo básico**](docs/lo-basico.md) | **Empieza aquí.** Pantallas, listas, formularios, rutas y datos compartidos, en una página. |
| [Primeros pasos](docs/getting-started.md) | Crear un proyecto, instalación en un host, atributos del elemento, requisitos. |
| [Formato del JSON](docs/schema.md) | Secciones, convención de HTML, `buttonConfigs`, `dataBindings`, navegación, JSON Schema y `validateSchema`. |
| [Crear una app](docs/apps.md) | `index.js`, rutas, controladores y publicación. |
| [Herramientas](docs/tools.md) | `npm start`, errores en pantalla, librerías de npm, compilación, vista previa y `ux.config.mjs` (puerto, carpeta, API). |
| [Llamar a tu API](docs/http.md) | `http`: errores, reintentos y cómo adaptarlo a cualquier backend. |
| [Sesión y rutas privadas](docs/session.md) | `session`: entrar, salir y renovar con cookies, JWT, OAuth, API key o un SDK. |
| [Autocompletado y tipos](docs/types.md) | Que el editor complete `UXDriven`, los campos y las acciones, también en JavaScript. |
| [Probar tu app](docs/testing.md) | Pruebas de acciones, stores y pantallas con `node:test`, Vitest o Jest. |
| [Estado compartido](docs/state.md) | `store` y `watch`: datos que actualizan solos lo que los usa. |
| [Avisos y ventanas](docs/dialogs.md) | `toast`, `confirm` y `modal`, desde la lógica. |
| [Piezas](docs/piezas.md) | `piece`: tu propio código en un elemento. Un mapa, un vídeo de YouTube, un `<canvas>`, una librería. |
| [Componentes de React](docs/react.md) | `reactPiece`: una librería de React en una pantalla, con el paquete opcional `@uxdriven/react`. |
| [Idiomas](docs/i18n.md) | `i18n` y `t`: textos en varios idiomas, plurales, y los del framework en inglés o a tu gusto. |
| [Componentes](docs/components.md) | Pantallas sin escribir HTML: textos, campos, botones, radios, archivos, pasos, tablas y contenedores. |
| [Pantallas en JavaScript y extensiones](docs/javascript.md) | Plantillas con `html` y `css`; componentes, validadores y acciones propios. |
| [JSON Schema](schema/ux-driven-viewer.schema.json) | Contrato oficial del JSON (draft-07), para editores y backends. |
| [Actualizar el contenido](docs/updating-content.md) | `static` vs `dynamic`, `updateSections`, `refresh`, `contentUpdated`. |
| [Formularios de varios pasos](docs/steppers.md) | Componente `steps` o `data-dynamic-stepper`, validación por paso, indicador, `stepChanged`. |
| [Subida de archivos](docs/file-upload.md) | Subida con avance a cualquier servidor, resultado en el formulario, orígenes permitidos. |
| [Errores de carga](docs/errors.md) | Páginas de error, "Reintentar", `show-error-page`, `errorOccurred`. |
| [Validadores y controles](docs/validators.md) | `formMappings`, validadores, `keyFilter`, máscaras, archivos. |
| [Lógica condicional](docs/conditional-logic.md) | `showIf` / `hideIf`. |
| [Eventos](docs/events.md) | Qué emite el widget y con qué datos. |
| [Estilos](docs/styling.md) | Alcance del CSS, Bootstrap, Tailwind u otros frameworks (`stylesheets`, `cssLinks`), clases de validación. |
| [Seguridad](docs/security.md) | Qué se sanitiza y qué no. |

## Estructura del repositorio

```
projects/
├── core/         Lo que se necesita de un framework, en propio: inyección de
│                 dependencias, componentes, formularios reactivos y HTTP.
├── engine/       El motor (render, formularios, validación).
├── runtime/      El custom element <ux-driven-viewer>: motor + carga de contenido,
│                 modal. Produce ux-driven-viewer.js.
├── react/        `@uxdriven/react`: componentes de React como piezas.
├── create/       `npm create @uxdriven`.
└── playground/   Página host para desarrollar y probar.
app/              Plantilla de una app de varias pantallas: lo que levanta `npm start`.
examples/         Esquemas JSON y hosts de ejemplo.
docs/             Documentación de uso.
scripts/          Scripts de build y servidor de desarrollo.
```

Las dependencias van en un solo sentido: `core ← engine ← runtime ← playground`.

- ¿Quieres controlar tú la carga del contenido? Usa el motor como librería: ver [`projects/engine`](projects/engine/README.md).
- ¿Cualquier página, también dentro de Angular, React o Vue? Usa el custom element, como en el ejemplo de arriba.

## Desarrollo

Para contribuir, o para probar lo último. Requiere Node 20 o superior.

```bash
npm install
npm start              # tu app (carpeta app/) en http://localhost:4200
npm run playground     # ejemplos y visor de eventos, en el mismo puerto
npm run build:app      # dist/app, tu app lista para publicar
npm run preview        # sirve dist/app como en producción, en http://localhost:4300
npm run build          # todo: widget (dist/elements/ux-driven-viewer.js y su versión .dev), app y paquetes
npm run build:packages # los paquetes de npm: dist/core, engine, runtime, react y create
npm run test:ci        # las pruebas unitarias, de tipos y de las herramientas; las e2e, con test:e2e
npm run mock-api       # API de demostración (puerto 3001); `npm start` ya la incluye
```

El playground carga los esquemas de `examples/schemas` y muestra en vivo los eventos que emite el widget.

Más detalle en la [guía de contribución](CONTRIBUTING.md).

## Estado del proyecto

En estabilización. La estructura y el formato del JSON están definidos y los problemas detectados en la revisión inicial (formularios, lógica condicional, CSS, carga de contenido, acciones, subida de archivos) están corregidos. Funcionalidades incluidas: formularios con validación y máscaras, lógica condicional, formularios de varios pasos, subida de archivos, autocompletado, páginas de error y actualización parcial de contenido.

Ya no queda código sin uso: todo lo que hay en el repositorio se ejecuta o se puede describir en el JSON. Limitaciones reales que siguen vigentes:

- Ningún framework CSS viene incluido: Bootstrap, Tailwind u otro lo aporta la página (`<link>`) o se pide con `stylesheets` / `cssLinks`. Con otro framework, cambia las clases de validación con `error-class` / `success-class`.
- Los textos propios (validación, botones, errores) vienen en español e inglés; para otro idioma hay que traducirlos. Los avisos de la consola solo están en español. Ver [Idiomas](docs/i18n.md).

## Contribuir

Las contribuciones son bienvenidas: lee [CONTRIBUTING.md](CONTRIBUTING.md). Para problemas de seguridad, sigue [SECURITY.md](SECURITY.md).

## Licencia

[MIT](LICENSE)

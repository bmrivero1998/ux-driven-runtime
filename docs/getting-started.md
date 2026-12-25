# Primeros pasos

## Un proyecto nuevo

```bash
npm create @uxdriven@latest mi-app
cd mi-app
npm install
npm start
```

Se abre en http://localhost:4200 y se recarga al guardar. Requiere Node 20 o superior; también sirven `pnpm create`, `yarn create` y `bun create`.

> Los paquetes `@uxdriven/*` todavía no están publicados en npm. Hasta entonces, clona el [repositorio](https://github.com/bmrivero1998/ux-driven-runtime), ejecuta `npm install` y `npm start`, y edita su carpeta `app/`: es la misma plantilla. Cuando estén, clonarlo solo hace falta para [contribuir](../CONTRIBUTING.md).

```
mi-app/
├── app/             Tu app: rutas, pantallas, controladores y pruebas. Ver "Crear una app".
├── ux.config.mjs    Puerto, carpetas y tu API. Ver "Herramientas".
├── api-demo.mjs     Una API inventada, para empezar sin backend. Bórrala cuando tengas la tuya.
└── package.json     npm start, npm test, npm run build y npm run preview.
```

Abre la carpeta `mi-app` en tu editor. En VS Code, `UXDriven.` se completa solo después de `npm install`: ver [Autocompletado y tipos](types.md).

Trae una tienda con varias pantallas, para ver cómo se hace cada cosa. Para empezar con una sola pantalla:

```bash
npm create @uxdriven@latest mi-app -- --template minima
```

Sigue en [Crear una app](apps.md) y [Herramientas](tools.md). Si lo que quieres es poner contenido dinámico en una página que ya existe, sigue aquí.

## Instalación en un host

```html
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <!-- Bootstrap 5 recomendado (ver [Requisitos del host](#requisitos-y-recomendaciones-del-host)) -->
  <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/css/bootstrap.min.css" rel="stylesheet" />
</head>
<body>
  <ux-driven-viewer
    id="myApp"
    api-url="https://tu-api.com/viewer/{id}/main"
    scroll-offset="72">
  </ux-driven-viewer>

  <!-- Bootstrap JS: solo si tu contenido usa data-bs-* (navbar toggler, accordion, carousel) -->
  <script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/js/bootstrap.bundle.min.js"></script>

  <!-- El widget -->
  <script src="https://tu-cdn.com/ux-driven-viewer.js"></script>
</body>
</html>
```

El script está en el paquete `@uxdriven/runtime`. Cuando esté publicado, los CDN de npm lo sirven en `https://cdn.jsdelivr.net/npm/@uxdriven/runtime@2.0.0` y `https://unpkg.com/@uxdriven/runtime@2.0.0`. También lo puedes copiar a tu servidor: es un solo archivo.

## Atributos del elemento

| Atributo HTML | Tipo | Default | Descripción |
|---|---|---|---|
| `api-url` | string | — | URL de tu API que devuelve el arreglo JSON (ver [schema.md](schema.md)). Se ignora si `local-schema` está seteado por JS. |
| `local-schema` | *(solo por JS)* | — | El arreglo JSON directo, sin pegarle a ninguna API. Ver más abajo. Tiene prioridad sobre `api-url`. |
| `external-form` | *(solo por JS)* | — | Un `FormGroup` externo (de `@uxdriven/core` o de Reactive Forms de Angular), si quieres que el widget se integre a un form padre existente en vez de crear el suyo. |
| `initial-data` | *(solo por JS, objeto)* | — | `{campo: valor}` para precargar el form una vez construido. |
| `screen` | texto u objeto | — | Un [archivo de pantalla](javascript.md#archivo-de-pantalla) `.js` del mismo origen, o el módulo ya importado (por JS). Tiene prioridad sobre los dos anteriores. |
| `modal-schema` / `modal-endpoint` / `modal-context` | — | — | Igual que `local-schema`/`api-url` pero para abrir un modal. |
| `scroll-offset` | number | `0` | Píxeles de compensación para el scroll suave de anchors (`#id`). Úsalo si tienes un navbar `fixed-top`. |
| `grid-gap` | number | `0` | Gap en px entre secciones del grid estructural de 12 columnas. |
| `show-back-to-top` | boolean | `true` | Muestra/oculta el botón flotante "volver arriba". En una app de `createApp`, por defecto `false`. |
| `back-to-top-threshold` | number | `400` | Píxeles de scroll antes de que aparezca el botón "volver arriba". |
| `debug` | boolean | `false` | Si es `true`, loguea en consola cada evento interno (`controlChanged`, `formStateChanged`, `actionTriggered` crudo). Útil para debuggear en un host sin devtools cómodos. |
| `form-state-debounce` | number | `150` | Debounce en ms del evento `formStateChanged`. `0` = emite en cada tecla. |
| `allowed-origins` | texto | — | Orígenes, separados por coma, a los que el contenido puede enviar datos del usuario (subida de archivos, sugerencias de autocompletado) además del de la página y del de `api-url`. Ver [Seguridad](security.md#a-dónde-se-pueden-enviar-datos). |
| `stylesheets` | texto | — | Hojas de estilo que carga el widget (separadas por espacio o coma): Bootstrap, Tailwind compilado, la de tu marca. Ver [Estilos](styling.md#frameworks-css-bootstrap-tailwind-y-otros). |
| `error-class` / `success-class` | texto | `is-invalid` / `is-valid` | Clases (separadas por espacio) para un campo inválido / válido. Con Tailwind, por ejemplo `border-red-500`. Con un texto vacío, ninguna. |
| `show-error-page` | boolean | `true` | Si falla la primera carga por `api-url`, pinta una página de error. Con `"false"` solo se emite `errorOccurred`. Ver [Errores de carga](errors.md). |

## Métodos del elemento

Además de los atributos, el elemento expone dos métodos (disponibles una vez creado; si los llamas al cargar la página, espera al evento `ready`):

| Método | Qué hace |
|---|---|
| `viewer.updateSections([...])` | Actualiza solo las secciones que le mandas, por `id_DocumentHTMLCSS`. Devuelve `{ mode, changedIds, issues }`. |
| `viewer.refresh()` | Vuelve a pedir el JSON a `api-url` y actualiza lo que cambió. |

Ver [Actualizar el contenido](updating-content.md).

Los atributos numéricos y booleanos se convierten por ti: `show-back-to-top="false"` desactiva el botón y `scroll-offset="72"` es el número 72. Un atributo booleano presente sin valor (`debug`) es verdadero, y un número inválido cae al valor por defecto.

**Nota:** los atributos HTML solo aceptan strings. Para pasar `local-schema` (un arreglo) o `external-form` (un `FormGroup`), asígnalos como **propiedad JS**, no como atributo:

```js
const viewer = document.getElementById('myApp');
fetch('./mi-landing.json')
  .then(r => r.json())
  .then(data => { viewer.localSchema = data; });
```

## Requisitos y recomendaciones del host

- **Navegadores:** Chrome y Edge 105, Firefox 115 y Safari 16.4, o posteriores. Se prueba en Chromium; en Safari, todavía no.
- **Bootstrap JS** (`bootstrap.bundle.min.js`), no solo el CSS, si tu HTML usa `data-bs-toggle` (navbar collapse, accordion, carousel, tooltips). Esos widgets de Bootstrap funcionan nativos, sin JS de tu motor.
- **Navbar fijo → usa `fixed-top`, nunca `sticky-top`.** El widget envuelve cada sección en un `display: grid`; un navbar de ancho completo ocupa una fila del grid exactamente de su propio alto, así que `position: sticky` no tiene espacio para "pegarse" y se pierde al hacer scroll. `position: fixed` no tiene ese problema porque se ancla al viewport. Compensa con `padding-top` en la primera sección visible.
- **Cache-busting del bundle.** Si sirves el JS del widget con nombre de archivo fijo, versiona el nombre (`ux-driven-viewer.v1.3.js`) o manda `Cache-Control` corto — de lo contrario un fix puede tardar horas en llegar a producción por caché del navegador/CDN.
- **IDs únicos por página.** Si vas a renderizar dos `<ux-driven-viewer>` (o el mismo JSON dos veces) en la misma página, asegúrate de que los `id` generados no colisionen — son IDs de HTML globales.

---

[← Volver al índice de documentación](../README.md#documentación)

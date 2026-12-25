# Formato del JSON

Lo más sencillo es describir la pantalla, igual que en un [archivo](components.md#en-un-archivo-de-pantalla):

```json
{
  "title": "Hola",
  "data": { "nombre": "Ana" },
  "components": [{ "type": "text", "as": "h1", "text": "Hola, {{ nombre }}" }]
}
```

Vale en una [ruta con `from`](apps.md#pantallas-que-describe-tu-servidor), en `api-url` y en `localSchema`. Las acciones registradas reciben `data`, y al cambiarlo la pantalla se actualiza. En lugar de `components` puede llevar `template` o `sections`. Admite también [`styles`](apps.md#pantallas-que-describe-tu-servidor), con su CSS. Puedes crearla en otra ventana, como un `<iframe>`: vale igual. En el elemento, `title` no se usa.

Para varias partes independientes, con su HTML, su CSS y su formulario, está el formato de **secciones**, que es lo que explica el resto de esta página. Es un **arreglo** de "secciones". Cada objeto:

```json
{
  "id_DocumentHTMLCSS": "compiled-<timestamp>-<hash>",
  "htmlComponent": "<section id=\"...\">...</section>",
  "cssComponent": ".dynamic-compiled-<timestamp>-<hash> #elId { ... }",

  "formId": "form_ejemplo",
  "formMappings": [ /* ver validators.md */ ],
  "formInitialData": {},
  "buttonConfigs": [ /* ver más abajo */ ],
  "dataBindings": [ /* ver más abajo */ ],

  "renderType": "static | dynamic",
  "dynamicContentId": "content_<hash>",   // sin uso por ahora

  "otros": {
    "source": {},
    "warnings": [],
    "fixes": [],
    "accessibilityScore": 0.9
  }
}
```

En lugar de `htmlComponent` puedes usar `components` y dejar que el motor genere el HTML, los `formMappings` y los `buttonConfigs`: ver [Componentes](components.md).

Reglas clave:

- `id_DocumentHTMLCSS` identifica la sección: debe ser **único** en el arreglo. Es la clave con la que el widget compara y actualiza secciones.
- `renderType` es obligatorio y decide cómo se actualiza la sección, no dónde se pinta (el orden es el del arreglo): una `static` recarga toda la pantalla al cambiar; una `dynamic` solo se actualiza a sí misma. Ver [Actualizar el contenido](updating-content.md).
- `formId`, `formMappings`, `formInitialData` y `buttonConfigs` **solo van** si la sección trae un formulario real. Si no, se omiten del objeto (no se manda `null`).
- Con `components`, el `formId` es también el `id` del `<form>` que se genera.
- El `cssComponent` queda aislado a su sección automáticamente, sin importar si `renderType` es `"static"` o `"dynamic"`. No hace falta prefijar los selectores (si ya vienen con `.dynamic-` + `id_DocumentHTMLCSS`, se respetan). Ver [Estilos](styling.md).
- `cssLinks` (opcional) es una lista de hojas de estilo externas que necesita la sección (Bootstrap, Tailwind compilado...). Solo se cargan si son relativas o de un origen de confianza. Ver [Estilos](styling.md#frameworks-css-bootstrap-tailwind-y-otros).
- Puedes tener **múltiples forms independientes** en el mismo arreglo (cada uno con su propio `formId`) — todos se agregan al mismo `FormGroup` padre sin pisarse.
- En `tableBindings`, las celdas, `header` y `label` admiten HTML, que se sanitiza. Para mostrar datos que escriben los usuarios usa el componente [`table`](components.md#table), que los escapa.
- El HTML se sanitiza con `DOMPurify` antes de renderizarse — cualquier `<script>` u `onerror=`/`onclick=` inline se elimina. **No confíes en poder ejecutar JS arbitrario desde el HTML del JSON.**

## Convención de HTML esperada

Solo para el HTML escrito a mano: los [componentes](components.md) ya la cumplen.

- El elemento raíz del `<form>` inyectado debe llevar `data-dynamic-form="<formId>"`.
- Cada `<div class="invalid-feedback">` de error debe llevar `data-error-for="<idDelInput>"` y coincidir con `errorDisplaySelector` del mapping.
- Un botón, o cualquier otro elemento, con acción lleva [`@click="nombre_de_la_accion"`](javascript.md#click-input-y-change) — dispara `actionTriggered`/`actionClicked` con ese nombre. Lo que pongas entre paréntesis (`@click="elegir('VIP', 2)"`) llega en `args`. Con `@input` y `@change`, `value` es lo que vale el campo.

## `buttonConfigs` — habilitar/deshabilitar botones

```json
{ "selector": "#el_submit", "disableWhen": "formIsInvalid" }
```

> Mientras algo está pendiente (un archivo subiéndose, un validador asíncrono), `formIsInvalid` y `formIsInvalidOrPristine` **también deshabilitan** el botón: todavía no se puede enviar.

Sin `buttonConfigs`, en el propio botón: `<button type="submit" data-disable-when="formIsInvalid">`.

### Condiciones planas (`disableWhen` como string simple)

`formIsInvalid`, `formIsValid`, `formIsPristine`, `formIsDirty`, `formIsTouched`, `formIsUntouched`, `formIsPending`, `formIsInvalidOrPristine`, `formIsEmpty`, `formIsNotEmpty`, `alwaysDisable`, `neverDisable`.

### Condiciones por control (`tipo:control1,control2`)

`controlIsInvalid:email`, `controlIsValid:email`, `controlIsEmpty:nombre`, `controlIsNotEmpty:nombre`, `controlsDoNotMatch:password,confirmPassword`.

## `dataBindings` — texto estático inyectado post-render

```json
"dataBindings": [
  { "selector": "#footer_year", "value": "2026" }
]
```

Busca el elemento por selector y le setea `textContent` — útil para valores que cambian por sección sin tener que regenerar todo el `htmlComponent`.

## Convención de navegación / scroll (links `<a href="...">`)

| `href` | Comportamiento |
|---|---|
| `#idDeUnaSeccion` | Scroll suave automático a ese elemento (busca en **toda la página**, no solo dentro de la misma sección — funciona entre distintos bloques del JSON). Respeta `scroll-offset`, y va directo si el usuario pidió menos movimiento. El foco del teclado sigue desde ahí. |
| `#` (solo el gato, sin id) | Scroll suave al **top absoluto de la página** (`y=0`), ignorando `scroll-offset` a propósito. Úsalo para el logo/marca del navbar. |
| Una ruta de tu sitio (`/contacto`) | **No navega solo.** Se emite `actionTriggered` con `action: 'navigate'` y `payload.route` — el host decide qué hacer (router, `window.location`, etc.). |
| Otro sitio, `mailto:`, `tel:`, o cualquiera con `download` o `target="_blank"` | Lo abre el navegador, sin emitir nada. También un clic con Ctrl, Cmd, Mayús o el botón central. |

El clic llega siempre a los demás scripts de la página. Si uno lo anula con `preventDefault()`, el widget no hace nada.

En una app con `createApp`, de todos los enlaces se encarga su router: ver [Navegar](apps.md#navegar).

## Contrato y validación

El formato queda fijado por un JSON Schema (draft-07): [`schema/ux-driven-viewer.schema.json`](../schema/ux-driven-viewer.schema.json). Úsalo en tu editor (`"$schema"` no aplica a un arreglo en la raíz, pero VS Code lo toma en `json.schemas`) o en el backend que genera el JSON.

El engine trae además `validateSchema(json)`, sin dependencias, que comprueba lo mismo y **lo que un JSON Schema no puede**:

- `id_DocumentHTMLCSS` repetido entre secciones.
- `domSelector` y `errorDisplaySelector` que no encuentran ningún elemento en el `htmlComponent` de **su** sección (error); lo mismo con `buttonConfigs`, `dataBindings`, `tableBindings` y los selectores de `fileUploadConfig`, `rangeConfig`, `colorConfig` y `multiSelectConfig` (aviso).
- `matchControl` (y `disableWhen: "controlIsInvalid:x"`) hacia un control que no existe en el formulario.
- `controlName` repetido dentro de un mismo formulario.
- Tipos de validador y condiciones de botón desconocidos, `value` ausente o de tipo incorrecto, expresiones regulares inválidas.

```ts
import { validateSchema, formatSchemaIssue } from '@uxdriven/engine';

const issues = validateSchema(json);
issues.forEach((i) => console.log(i.severity, formatSchemaIssue(i)));
// error [2].formMappings[0].validatorConfig[1].type: Tipo de validador desconocido "telefono". ...
```

Cada `SchemaIssue` trae `path` (p. ej. `[2].formMappings[0].validatorConfig[1].type`), `message` en español, `severity` (`error` o `warning`; un campo desconocido es solo aviso) y `code` estable.

**En el widget** la validación es solo un aviso: al llegar contenido (`local-schema`, `api-url`, `updateSections`) se escribe un único `console.warn` con todos los problemas y se agregan, con el prefijo `Esquema`, al campo `issues` de `contentUpdated` (y por tanto a `errorOccurred`). Nunca impide pintar la pantalla. Lo que el widget ya informa por su cuenta (id ausente o repetido, `renderType` inválido) no se repite.

---

[← Volver al índice de documentación](../README.md#documentación)

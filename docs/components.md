# Componentes

Con ellos describes una pantalla sin escribir HTML. El motor genera el HTML, la validación, los mensajes de error y la accesibilidad (etiquetas, `aria-*`).

## En un archivo de pantalla

```js
export const data = { quien: 'Ana', pedidos: [] };

export const components = [
  { type: 'text', as: 'h1', text: 'Hola, {{ quien }}' },
  { type: 'table', columns: [{ key: 'total', label: 'Total' }], rows: '{{ pedidos }}' },
  { type: 'input', name: 'correo', label: 'Correo', inputType: 'email', required: true },
  { type: 'button', text: 'Enviar' },
];
```

- `{{ dato }}` vale en cualquier texto. Si es todo el valor (`rows: '{{ pedidos }}'`), llega el dato entero: una lista sigue siendo una lista. En la función no: ahí escribe el dato.
- Para mostrar unas llaves tal cual, `\{{`. En JSON y en JavaScript la barra se escribe doble: `"text": "\\{{ nombre }}"` muestra `{{ nombre }}`.
- Con listas y condiciones, una función: `({ pedidos }) => [ … ]`. Recibe lo mismo que [`template`](javascript.md#archivo-de-pantalla), y admite `condición && { … }`, `map` y los [`fields`](javascript.md#campos).
- Una pantalla lleva `components` **o** `template`. Para un trozo de HTML entre componentes está [`html`](#html).
- Lo demás es igual: `data`, `actions`, `validate`, `title`, `styles`… Ver [Archivo de pantalla](javascript.md#archivo-de-pantalla).

La misma descripción, en JSON, la puede mandar [tu servidor](apps.md#pantallas-que-describe-tu-servidor), o ir en `api-url` y `localSchema` de `<ux-driven-viewer>`: `{ "title", "data", "styles", "components" }`.

> ¿Tus propios componentes? Ver [Pantallas en JavaScript y extensiones](javascript.md#componentes).

## En una sección del JSON

```json
{
  "id_DocumentHTMLCSS": "contacto",
  "renderType": "dynamic",
  "components": [
    { "type": "text", "as": "h2", "text": "Contacto" },
    { "type": "input", "name": "correo", "label": "Correo", "inputType": "email", "required": true },
    { "type": "button", "text": "Enviar" }
  ]
}
```

Al enviar, el host recibe `{ "contacto": { "correo": "ana@ejemplo.com" } }` en `formSubmit`, igual que con un formulario escrito a mano.

- Una sección usa `components` **o** `htmlComponent`. En la misma pantalla puede haber secciones de los dos tipos.
- Si hay algún campo, los componentes van dentro de un `<form>`: no hace falta declararlo. `formId` y `formInitialData` funcionan igual que siempre, y el `formId` es además el `id` del `<form>`.
- También se admiten en los modales.

Ejemplos completos: [`componentes.json`](../examples/schemas/componentes.json) y, con pasos, archivos y una tabla, [`solicitud.json`](../examples/schemas/solicitud.json).

## Componentes disponibles

### `text`

| Opción | Qué hace |
|---|---|
| `text` | **Obligatorio.** Texto plano: el HTML que contenga se muestra tal cual, no se interpreta. |
| `as` | Etiqueta: `p` (por defecto), `h1`…`h6`, `span`, `small`, `strong`. |
| `id` | Para enlazarlo (`#id`) o cambiarlo con `dataBindings`. |
| `role` | Que un lector de pantalla lo lea al aparecer: `alert` para un error, `status` para un aviso normal. |

### `link`

```json
{ "type": "link", "text": "Ver los eventos", "href": "/eventos" }
```

| Opción | Qué hace |
|---|---|
| `href` | **Obligatorio.** A otra pantalla de tu app va sin recargar. |
| `text` | El texto. O, en su lugar, `children`: una imagen, por ejemplo. |
| `variant` | `primary` o `secondary`: con el aspecto de un botón. |
| `newTab` | `true` lo abre en otra pestaña. |

### `image`

```json
{ "type": "image", "src": "/foro.jpg", "alt": "El foro lleno", "width": 640, "height": 360, "lazy": true }
```

| Opción | Qué hace |
|---|---|
| `src` | **Obligatorio.** |
| `alt` | **Obligatorio.** Lo que se lee a quien no la ve. Vacío (`""`) si es de adorno. |
| `width`, `height` | En píxeles. Con los dos, la página no salta al cargarla. Nunca se sale de su sitio. |
| `lazy` | `true`: se descarga al acercarse a ella. |

### `input`

| Opción | Qué hace |
|---|---|
| `inputType` | `text` (por defecto), `email`, `password`, `number`, `tel`, `url`, `search`, `date`, `time`, `datetime-local`. Con `email` se valida el formato. |
| `multiline`, `rows` | Varias líneas (`<textarea>`). |
| `value`, `placeholder`, `autocomplete` | Valor inicial, texto de ejemplo y pista de autorrelleno. |
| `minLength`, `maxLength`, `pattern` | Validación del texto. |
| `min`, `max` | Validación del valor, solo con `inputType: "number"`. |
| `matches` | Nombre de otro campo que debe valer lo mismo (confirmar contraseña). |
| `keyFilter`, `inputMask`, `autoCompleteConfig` | Igual que en [`formMappings`](validators.md). |

### `select`

| Opción | Qué hace |
|---|---|
| `options` | **Obligatorio.** Textos (`["Rojo", "Verde"]`) u objetos `{ "value": "mx", "label": "México" }`. |
| `placeholder` | Texto de la primera opción, que está vacía. |
| `value` | Opción elegida al inicio. |

### `checkbox`

`value: true` lo marca al inicio. Con `required` hay que marcarlo para enviar.

### `radio`

```json
{ "type": "radio", "name": "envio", "label": "Envío", "required": true, "options": [{ "value": "casa", "label": "A domicilio" }, "Recoger"] }
```

| Opción | Qué hace |
|---|---|
| `options` | **Obligatorio.** Igual que en `select`. |
| `direction` | `column` (por defecto) o `row`. |
| `value` | Opción elegida al inicio. |

### `file`

```json
{ "type": "file", "name": "foto", "label": "Foto", "accept": "image/*", "maxSize": "5MB", "uploadUrl": "/api/archivos", "resultPath": "url" }
```

Muestra los archivos elegidos, el avance, los errores y un botón para quitarlos.

| Opción | Qué hace |
|---|---|
| `accept`, `multiple`, `maxCount` | Qué se puede elegir. |
| `maxSize` | Tamaño máximo por archivo: `"500KB"`, `"5MB"` o un número de bytes. |
| `uploadUrl` | A dónde se sube. Sin ella no se sube nada, y el valor del campo es el archivo (`File`), o una lista con `multiple`. |
| `method`, `fieldName`, `bodyType`, `headers`, `data`, `resultPath`, `errorPath`, `upload` | Para adaptarlo a tu servidor. Ver [Subida de archivos](file-upload.md#adaptarla-a-tu-servidor). |
| `value` | El archivo que ya estaba guardado: su URL, o un objeto con `name`. Se muestra su nombre ("Archivo guardado" si no lo tiene) y se puede quitar. |
| `clearText` | Texto del botón. Por defecto, "Quitar". |

### `button`

| Opción | Qué hace |
|---|---|
| `text` | **Obligatorio.** |
| `id` | El `id` del botón, para tus scripts o tu CSS. |
| `action` | Nombre de la acción que recibe el host en `actionTriggered`. Por defecto `submit_form`, que valida y envía. |
| `variant` | `primary` o `secondary`. Por defecto, `primary` si envía. |
| `params` | Datos para la acción: con `{ "id": 7 }`, la acción recibe `params.id`, un texto. En HTML se usan los [argumentos de `@click`](javascript.md#click-input-y-change). |
| `disabled` | `true` lo apaga. Con tus datos, en la función: `disabled: !token`. Con `disableWhen`, basta que se cumpla uno de los dos. |
| `disableWhen` | Condición de [`buttonConfigs`](schema.md#buttonconfigs--habilitardeshabilitar-botones), por ejemplo `"formIsInvalid"`. En un botón escrito en HTML, `data-disable-when="formIsInvalid"`. |

### `steps` y `step`

Un formulario por pasos, con su indicador y sus botones. Cada paso se valida antes de avanzar.

```json
{
  "type": "steps",
  "submitText": "Pagar",
  "children": [
    { "type": "step", "title": "Datos", "children": [{ "type": "input", "name": "nombre", "label": "Nombre", "required": true }] },
    { "type": "step", "title": "Pago", "children": [{ "type": "radio", "name": "pago", "label": "Pago", "options": ["Tarjeta", "Efectivo"] }] }
  ]
}
```

| Opción de `steps` | Qué hace |
|---|---|
| `children` | **Obligatorio.** Los `step`. Cualquier otro componente se ve en todos los pasos. |
| `previousText`, `nextText`, `submitText` | Textos de los botones: "Atrás", "Siguiente" y "Enviar". |
| `label` | Nombre del indicador para lectores de pantalla. Por defecto, "Pasos". |

De cada `step`, `title` y `children` son obligatorios. Su `id` es el que llega en [`stepChanged`](steppers.md#evento-stepchanged). Solo puede haber un `steps` por sección. Cómo se comporta: [Formularios de varios pasos](steppers.md#cómo-se-comporta).

### `table`

```json
{
  "type": "table",
  "caption": "Pedidos",
  "columns": [
    { "key": "cliente.nombre", "label": "Cliente" },
    { "key": "fecha", "label": "Fecha", "format": "date" },
    { "key": "total", "label": "Total", "format": "money", "currency": "MXN" }
  ],
  "rows": [{ "id": 7, "cliente": { "nombre": "Ana" }, "fecha": "2026-11-02", "total": 240 }],
  "actions": [{ "text": "Ver", "action": "ver_pedido" }]
}
```

| Opción | Qué hace |
|---|---|
| `columns` | **Obligatorio.** `label` y `key` (el dato de la fila; con puntos entra en objetos). Opcionales: `align` (`left`, `center`, `right`) y `format`. |
| `rows` | **Obligatorio.** Los datos, una lista de objetos. |
| `actions` | Botones de cada fila: `text`, `action`, `variant` y `params`. |
| `caption`, `empty`, `actionsLabel` | Título de la tabla, texto cuando no hay filas ("No hay datos.") y título de la columna de botones ("Acciones"). |
| `locale` | Idioma de los formatos, por ejemplo `es-MX`. Por defecto, el [idioma](i18n.md) de la app o, si no se configura, el `lang` de la página. |

- `format` puede ser `number`, `money` (con `currency`), `date` o `datetime`. Lo que no se pueda interpretar se muestra tal cual.
- Una acción recibe en `params` el `id` de la fila, siempre como texto: compáralo con `String(fila.id)`. Para enviar otros datos: `"params": { "codigo": "sku" }` manda el `sku` de la fila como `codigo`.
- La primera columna da nombre a la fila: un lector de pantalla lee "Ver Ana", no solo "Ver".
- En una pantalla estrecha se desplaza la tabla, no la página.

En JavaScript, una columna puede decidir su contenido con `cell`, y no necesita `key`:

```js
table({
  columns: [
    { key: 'nombre', label: 'Producto' },
    { label: 'Estado', cell: (fila) => html`<span class="badge">${fila.activo ? 'Activo' : 'Pausado'}</span>` },
  ],
  rows: data.productos,
});
```

La tabla no ordena ni pagina: muestra las filas que recibe, en su orden. Para eso, cambia los datos. En un [archivo de pantalla](javascript.md#archivo-de-pantalla):

```js
export const data = { productos: [], pagina: 0 };

export const template = ({ productos, pagina }) => html`
  ${table({ columns: [{ key: 'nombre', label: 'Producto' }], rows: productos.slice(pagina * 10, (pagina + 1) * 10) })}
  <button type="button" @click="siguiente">Siguiente</button>
`;

export const actions = {
  siguiente: ({ data }) => { data.pagina++; },
};
```

### `container`

Agrupa otros componentes en `children`; sin ellos, está vacío: `{ "type": "container" }`. Con `direction: "row"` los reparte en fila, y bajan de línea cuando no caben (en un móvil, por ejemplo). Admite `id` para enlazarlo.

`as` es su etiqueta: `div` (por defecto), `section`, `article`, `header`, `footer`, `nav`, `main`, `aside`, `ul`, `ol` o `li`. Una lista:

```js
{ type: 'container', as: 'ul', children: fechas.map((f) => ({ type: 'container', as: 'li', children: [{ type: 'text', text: f.lugar }] })) }
```

### `piece`

Una [pieza](piezas.md) tuya, registrada con `UXDriven.piece`:

```js
{ type: 'piece', name: 'mapa', options: { zoom: 12 }, props: { lugares }, action: 'elegir' }
```

| Opción | Qué hace |
|---|---|
| `name` | **Obligatorio.** Su nombre. |
| `options` | Sus `data-*`: `options.zoom` llega como texto. |
| `props` | Un objeto: llega en `options.props`, con sus listas y números. |
| `action` | La acción que ejecuta su `send`. Recibe en `value` lo que mandó. |

### `html`

`{ "type": "html", "html": "<hr>" }` inserta HTML a mano entre componentes, con el mismo saneado que `htmlComponent`. Sus campos se conectan con `formMappings`. No puede incluir un `<form>`. Con `children`, cada `<!--ux-slot-->` del HTML se sustituye por el siguiente componente de la lista.

## Opciones de todos los campos

| Opción | Qué hace |
|---|---|
| `name` | **Obligatorio.** Nombre en los datos enviados, único en el formulario. Sin puntos ni espacios, y no puede ser `__proto__`. |
| `id` | El `id` del `<input>`, `<select>`… (en `radio`, el del grupo), para tus scripts o tu CSS. La etiqueta, la ayuda y el error lo siguen. Por defecto, `<id de la sección>-<name>`: `contacto-correo`. |
| `label`, `help` | Etiqueta y texto de ayuda. |
| `required` | Obligatorio. Un campo oculto por una condición no bloquea el envío. |
| `messages` | Mensajes propios por regla: `required`, `email`, `minLength`, `maxLength`, `pattern`, `min`, `max`, `matches`. Las que falten usan el mensaje por defecto. |
| `showIf`, `hideIf` | [Lógica condicional](conditional-logic.md). |
| `validators` | [Validadores propios](javascript.md#validadores), por su nombre. |
| `alwaysDisabled`, `asyncValidator` | Igual que en `formMappings`. |
| `inputClass` | Clases del campo en sí. |

## Estilos

Los componentes traen un aspecto mínimo que **cualquier regla tuya sobrescribe**, sin `!important`. Además llevan las clases de Bootstrap (`form-control`, `btn btn-primary`…): si la página lo carga, se ven con Bootstrap.

Para personalizar:

- `class` agrega clases al elemento exterior, e `inputClass` al campo. Sirven las de Tailwind.
- En el `cssComponent` de la sección puedes usar `.ux-field`, `.ux-label`, `.ux-input`, `.ux-help`, `.ux-field-error`, `.ux-button`, `.ux-button-primary`, `.ux-link`, `.ux-image`, `.ux-container`, `.ux-row`, `.ux-options`, `.ux-files`, `.ux-progress`, `.ux-steps-nav`, `.ux-step` y `.ux-table`.

Una lista de componentes se separa 16 px. Una plantilla (un solo `html`, o el `template` de una [pantalla](javascript.md#archivo-de-pantalla)) se pinta como la escribiste: solo llevan separación los campos que estén sueltos en ella.

## Errores

Un componente desconocido o mal escrito no rompe la pantalla: se omite, y [`validateSchema`](schema.md#contrato-y-validación) lo informa con su ruta, por ejemplo `[0].components[2].type`.

---

[← Volver al índice de documentación](../README.md#documentación)

# Componentes

> ¿Prefieres escribirlo en JavaScript, con plantillas? Ver [Pantallas en JavaScript y extensiones](javascript.md). Ahí se explica también cómo crear tus propios componentes.

En vez de escribir el HTML de una sección, puedes declararla con `components`. El motor genera el HTML, la validación, los mensajes de error y la accesibilidad (etiquetas, `aria-*`).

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
- Si hay algún campo, los componentes van dentro de un `<form>`: no hace falta declararlo. `formId` y `formInitialData` funcionan igual que siempre.
- También se admiten en los modales.

Ejemplo completo: [`examples/schemas/componentes.json`](../examples/schemas/componentes.json).

## Componentes disponibles

### `text`

| Opción | Qué hace |
|---|---|
| `text` | **Obligatorio.** Texto plano: el HTML que contenga se muestra tal cual, no se interpreta. |
| `as` | Etiqueta: `p` (por defecto), `h1`…`h6`, `span`, `small`, `strong`. |
| `id` | Para enlazarlo (`#id`) o cambiarlo con `dataBindings`. |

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

### `button`

| Opción | Qué hace |
|---|---|
| `text` | **Obligatorio.** |
| `action` | Nombre de la acción que recibe el host en `actionTriggered`. Por defecto `submit_form`, que valida y envía. |
| `variant` | `primary` o `secondary`. Por defecto, `primary` si envía. |
| `params` | Datos para la acción: `{ "id": 7 }` se escribe como `data-id="7"`. |
| `disableWhen` | Condición de [`buttonConfigs`](schema.md#buttonconfigs--habilitardeshabilitar-botones), por ejemplo `"formIsInvalid"`. |

### `container`

Agrupa otros componentes en `children`. Con `direction: "row"` los reparte en fila, y bajan de línea cuando no caben (en un móvil, por ejemplo). Admite `id` para enlazarlo.

### `html`

`{ "type": "html", "html": "<hr>" }` inserta HTML a mano entre componentes, con el mismo saneado que `htmlComponent`. Sus campos se conectan con `formMappings`. No puede incluir un `<form>`. Con `children`, cada `<!--ux-slot-->` del HTML se sustituye por el siguiente componente de la lista.

## Opciones de todos los campos

| Opción | Qué hace |
|---|---|
| `name` | **Obligatorio.** Nombre en los datos enviados, único en el formulario. Sin puntos ni espacios. |
| `label`, `help` | Etiqueta y texto de ayuda. |
| `required` | Obligatorio. Un campo oculto por una condición no bloquea el envío. |
| `messages` | Mensajes propios por regla: `required`, `email`, `minLength`, `maxLength`, `pattern`, `min`, `max`, `matches`. Las que falten usan el mensaje por defecto. |
| `showIf`, `hideIf` | [Lógica condicional](conditional-logic.md). |
| `validators` | [Validadores propios](javascript.md#validadores), por su nombre. |
| `alwaysDisabled`, `asyncValidator` | Igual que en `formMappings`. |
| `inputClass` | Clases del campo en sí. |

La subida de archivos, los radios y los formularios de varios pasos todavía no tienen componente: usa `htmlComponent` o un componente `html`.

## Estilos

Los componentes traen un aspecto mínimo que **cualquier regla tuya sobrescribe**, sin `!important`. Además llevan las clases de Bootstrap (`form-control`, `btn btn-primary`…): si la página lo carga, se ven con Bootstrap.

Para personalizar:

- `class` agrega clases al elemento exterior, e `inputClass` al campo. Sirven las de Tailwind.
- En el `cssComponent` de la sección puedes usar `.ux-field`, `.ux-label`, `.ux-input`, `.ux-help`, `.ux-field-error`, `.ux-button`, `.ux-button-primary`, `.ux-container` y `.ux-row`.

El `id` de cada campo es `<id de la sección>-<name>`, por ejemplo `contacto-correo`.

## Errores

Un componente desconocido o mal escrito no rompe la pantalla: se omite, y [`validateSchema`](schema.md#contrato-y-validación) lo informa con su ruta, por ejemplo `[0].components[2].type`.

---

[← Volver al índice de documentación](../README.md#documentación)

# Pantallas en JavaScript y extensiones

En lugar de escribir el JSON a mano puedes armar la pantalla en un archivo `.js`, con plantillas, CSS, variables y funciones. El resultado **es el mismo JSON**, así que todo lo demás (validación, saneado, actualización parcial) funciona igual.

```html
<script src="ux-driven-viewer.js"></script>
<ux-driven-viewer id="viewer"></ux-driven-viewer>

<script type="module">
  import pantalla from './contacto.js';
  document.getElementById('viewer').localSchema = pantalla;
</script>
```

```js
// contacto.js
const { section, text, input, button, html, css } = UXDriven;

const ventajas = ['Rápido', 'Ligero'];

export default [
  section(
    'contacto',
    { css: css`.destacado { color: rebeccapurple; }` },
    text('Contacto', { as: 'h1' }),
    html`<ul class="destacado">${ventajas.map((v) => html`<li>${v}</li>`)}</ul>`,
    input('correo', { label: 'Correo', inputType: 'email', required: true }),
    button('Enviar'),
  ),
];
```

`UXDriven` es un objeto global que publica `ux-driven-viewer.js`. Ejemplo completo: [`examples/screens/tienda.js`](../examples/screens/tienda.js).

## Funciones

| Función | Qué devuelve |
|---|---|
| `section(id, opciones?, ...contenido)` | Una sección. Por defecto es `dynamic`. En `opciones`: `css`, `data` (valores iniciales) y cualquier otro campo de la [sección](schema.md). |
| `text(texto, opciones?)` | Un [componente](components.md) `text`. |
| `input(name, opciones?)`, `select(name, opciones)`, `checkbox(name, opciones?)` | Un campo. |
| `button(texto, opciones?)` | Un botón. |
| `row(opciones?, ...contenido)`, `column(opciones?, ...contenido)` | Un contenedor en fila o apilado. |
| `` html`...` `` | Una plantilla HTML. |
| `` css`...` `` | CSS. |

El contenido puede ser un componente, un texto o una lista. `null`, `undefined`, `true` y `false` se omiten, así que puedes escribir `esCliente && input('codigo')`.

### Plantillas `html`

- Los valores **se escapan**: un texto con etiquetas se muestra tal cual.
- Puedes insertar otras plantillas, listas y componentes: `` html`<div class="caja">${input('correo')}</div>` ``.
- Pon siempre comillas en los atributos: `` html`<a href="${url}">` ``.
- El resultado pasa además por el saneado del motor: no admite `<script>` ni atributos como `onclick`. Para reaccionar a un clic usa una [acción](#acciones).

### Reutilizar

Para reutilizar un trozo basta una función normal:

```js
const tarjeta = (titulo, ...contenido) => html`<article class="tarjeta"><h3>${titulo}</h3>${contenido}</article>`;
```

Regístralo como componente solo si quieres usarlo también desde un JSON, o que lleve su propio CSS.

### Desde un backend con Node

Estas funciones no usan el navegador. El servidor puede escribir la pantalla en JavaScript y responder el JSON:

```js
import { section, input, button } from '@ux-driven-viewer/engine/authoring';

app.get('/api/pantalla', (req, res) => res.json([section('alta', input('nombre'), button('Guardar'))]));
```

Los componentes, validadores y acciones propios se registran en la página, no en el servidor.

## Extensiones

Amplían lo que el JSON puede usar **por su nombre**. Regístralas antes de cargar la pantalla. El JSON nunca trae código: solo puede nombrar lo que tu página registró.

Los nombres de componentes y validadores van en minúsculas y con al menos un guion (`mi-tarjeta`), para que nunca choquen con los del motor.

### Componentes

```js
const { component, html, css } = UXDriven;

const tarjeta = component('mi-tarjeta', {
  props: { titulo: { type: 'string', required: true }, color: { type: 'string', default: 'gris' } },
  css: css`.tarjeta { padding: 16px; }`,
  template: ({ titulo, color, children }) => html`<article class="tarjeta ${color}"><h3>${titulo}</h3>${children}</article>`,
});
```

```js
tarjeta({ titulo: 'Hola' }, input('nombre'))
```

```json
{ "type": "mi-tarjeta", "titulo": "Hola", "children": [{ "type": "input", "name": "nombre" }] }
```

| Opción | Qué hace |
|---|---|
| `template(props)` | **Obligatorio.** Devuelve el contenido. Se puede ejecutar varias veces: no cambies nada fuera de ella. |
| `props` | Datos que acepta: `string`, `number`, `boolean`, `array`, `object` o `any`, con `required` y `default`. `validateSchema` avisa si el JSON no los cumple. |
| `css` | Se agrega una sola vez a cada sección que usa el componente, y solo afecta a esa sección. El `cssComponent` de la sección lo puede ajustar. |
| `field` | Lo convierte en un campo de formulario. |

#### Campos propios

Con `field: true` la plantilla pinta solo el control. El motor lo conecta y agrega etiqueta, ayuda, mensaje de error, `required`, `showIf` y las demás [opciones de los campos](components.md#opciones-de-todos-los-campos).

```js
component('campo-nivel', { field: true, template: ({ maximo = 10 }) => html`<input type="range" max="${maximo}">` });
```

```json
{ "type": "campo-nivel", "name": "nivel", "label": "Nivel", "maximo": 5 }
```

El control debe ser un `<input>`, `<select>` o `<textarea>`. Con varios `<input type="radio">` se conectan como un grupo.

### Validadores

```js
UXDriven.validator('codigo-postal', (valor, opcion, control) => /^\d{5}$/.test(valor) || 'Son 5 dígitos');
```

```json
{ "type": "input", "name": "cp", "validators": ["codigo-postal"] }
```

Devuelve `true` si es válido, y `false` o un texto con el motivo si no. No se llama con el campo vacío: de eso se encarga `required`. Con opciones: `{ "type": "codigo-postal", "value": "MX", "message": "..." }`; `value` llega como `opcion` y `message` sustituye al motivo. En un `formMapping` se usa igual, dentro de `validatorConfig`.

### Acciones

```js
UXDriven.action('agregar', async ({ data, values, viewer }) => {
  await fetch('/api/carrito', { method: 'POST', body: JSON.stringify({ id: data.id }) });
  viewer.refresh();
});
```

```json
{ "type": "button", "text": "Agregar", "action": "agregar", "data": { "id": 7 } }
```

| Recibe | Qué es |
|---|---|
| `data` | Los `data-*` del botón, siempre como texto. |
| `values`, `valid` | Valores del formulario de la sección, y si es válido. |
| `element`, `viewer` | El botón y el `<ux-driven-viewer>` ([`updateSections`, `refresh`](updating-content.md)). |

Funciona también en los modales. `actionTriggered` se sigue emitiendo. Si la función falla, se emite `errorOccurred`. El envío del formulario no es una acción: usa el evento [`formSubmit`](events.md#formsubmit).

---

[← Volver al índice de documentación](../README.md#documentación)

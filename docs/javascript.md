# Pantallas en JavaScript y extensiones

Hay dos formas de escribir una pantalla en un archivo `.js`:

- **[Archivo de pantalla](#archivo-de-pantalla)**: constantes con nombres fijos. Es la más sencilla, y la pantalla se actualiza sola.
  Para unir varias con rutas, ver [Crear una app](apps.md).
- **[Con funciones](#con-funciones)**: `section(...)`, `input(...)`… Para pantallas de varias secciones, o para generar el JSON en un backend.

## Archivo de pantalla

```html
<script src="ux-driven-viewer.js"></script>
<ux-driven-viewer screen="contacto.js"></ux-driven-viewer>
```

```js
// contacto.js
export const data = { titulo: 'Contacto', likes: 0 };

export const styles = `
  .caja { padding: 16px; }
`;

export const template = `
  <div class="caja">
    <h1>{{ titulo }}</h1>
    <button type="button" data-dynamic-action="like">Me gusta ({{ likes }})</button>
    <label>Correo <input name="correo" type="email" required></label>
    <button type="submit">Enviar</button>
  </div>
`;

export const actions = {
  like: ({ data }) => { data.likes++; },
  submit: ({ values }) => { console.log(values.correo); },
};
```

| Constante | Qué es |
|---|---|
| `template` | **Obligatoria.** El HTML, como texto o como [función](#listas-y-condiciones). |
| `data` | Los datos de la pantalla. En el HTML se escriben `{{ titulo }}` o `{{ cliente.nombre }}`, y se escapan. |
| `styles` | CSS que solo afecta a esta pantalla. |
| `fields` | [Campos](#campos) con etiqueta, ayuda y mensaje de error ya hechos, por su nombre. Se colocan con `{{ fields.correo }}`. Aceptan las opciones de los [componentes](components.md) `input`, `select`, `checkbox`, `radio` y `file`; `type` es `input` si no se indica. También puede ser una función que recibe los datos y `t`, para [traducir](i18n.md) las etiquetas. |
| `actions` | Qué hace cada botón, por el nombre de su `data-dynamic-action`. Reciben lo mismo que las [acciones registradas](#acciones). Tres se ejecutan solas: `load`, al abrir la pantalla; [`change`](#mientras-se-escribe), cuando el usuario cambia un campo, y `submit`, al enviar el formulario si es válido. Pueden ir en [su propio archivo](apps.md#dónde-va-la-lógica). |
| `validate` | Una regla que mira varios campos o los datos. Ver [Validar el formulario entero](#validar-el-formulario-entero). |
| `title` | Título de la pestaña, en una [app con rutas](apps.md). |
| `id` | Identifica el formulario en `formSubmit`. Por defecto, `screen`. Dale uno distinto a cada pantalla. |
| `formId` | El `id` del `<form>`, si un script tuyo o de un tercero lo busca. Es también su nombre en `formSubmit`. El de un campo se pone con `id`, en `fields`. |

**Cambia `data` y la pantalla se actualiza sola**, también desde un temporizador o a mitad de una acción `async`: puedes mostrar "Cargando…" mientras esperas. Se conserva lo escrito en el formulario, el foco, el [paso](steppers.md) en el que iba el usuario y los archivos que esté subiendo. Para datos de varias pantallas, ver [Estado compartido](state.md).

Un nombre mal escrito en `{{ }}` se informa con `errorOccurred`, y una constante con otro nombre, en la consola.

### Campos

Escríbelos como en cualquier página. Cada `<input>`, `<select>` o `<textarea>` con `name` está en `values`, y `<button type="submit">` o Enter ejecutan la acción `submit`:

```js
export const template = `
  <label>Nombre <input name="nombre" required></label>
  <label>Correo <input name="correo" type="email" required></label>
  <button type="submit">Enviar</button>`;

export const actions = {
  submit: ({ values }) => { console.log(values.nombre, values.correo); },
};
```

- **El navegador valida** (`required`, `type="email"`, `pattern`, `min`…) y muestra su mensaje. `submit` solo se ejecuta si todo está bien. También se ven ahí los errores de `validate` y de `setErrors`.
- Una casilla vale `true` o `false`; varias con el mismo `name`, la lista de las marcadas. Un número es un número, y `null` si está vacío. Los desactivados no cuentan.
- El `<form>` se agrega solo si hay acción `submit`. Si la plantilla trae el suyo, se usa ese.
- La plantilla recibe `values`, solo para leer: `` ${values.buscar} `` se actualiza al escribir. Un campo que aún no está vale `''`.
- Lo que el usuario escribió no se pierde al actualizar la pantalla. Si no lo ha tocado, sigue a los datos: `value="${nombre}"`.

Usa `fields` si quieres la etiqueta, la ayuda y el mensaje de error ya hechos. Puedes mezclar los dos, con nombres distintos:

```js
export const fields = { correo: { label: 'Correo', inputType: 'email', required: true, help: 'No lo compartimos.' } };
export const template = `{{ fields.correo }} <input name="nota"> <button type="submit">Enviar</button>`;
```

### Listas y condiciones

`{{ }}` solo admite el nombre de un dato. Para lo demás, escribe `template` como función, con [`html`](#plantillas-html):

```js
const { html } = UXDriven;

export const data = { productos: ['Café', 'Taza'] };

export const template = ({ productos, fields }) => html`
  <ul>${productos.map((p) => html`<li>${p}</li>`)}</ul>
  ${productos.length > 0 && fields.correo}
`;
```

En una lista que cambia, pon `data-key="${id}"` a cada elemento: así cada uno sigue siendo el mismo al insertar, quitar u ordenar. Ver [qué se conserva](updating-content.md#qué-se-conserva-y-qué-se-pierde).

### Mientras se escribe

Un buscador en vivo solo tiene que leer `values`:

```js
export const template = ({ productos, values }) => html`
  <input name="buscar" type="search" aria-label="Buscar">
  <ul>${productos.filter((p) => p.nombre.includes(values.buscar)).map((p) => html`<li>${p.nombre}</li>`)}</ul>`;
```

Para hacer algo más, como pedirlo a un servidor, la acción `change` se ejecuta cada vez que el usuario cambia un campo:

```js
async change({ data, values, signal }) {
  await new Promise((listo) => setTimeout(listo, 300));
  if (signal.aborted) return; // siguió escribiendo
  data.encontrados = await http.get('/productos', { params: { q: values.buscar }, signal });
}
```

- Recibe lo mismo que las demás acciones. `values` ya tiene el valor nuevo, y `element` es el campo.
- **Cada cambio cancela el `signal` del anterior.** Pásalo a la petición y una respuesta lenta no pisa a la última. La espera del ejemplo evita pedir en cada letra.
- No se ejecuta al abrir la pantalla, ni con `reset` o con un valor que pongas tú.

Para activar un botón según el formulario no hace falta una acción: `data-disable-when="formIsInvalid"` en el botón, o `disableWhen` en `button()`. Admite [estas condiciones](schema.md#buttonconfigs--habilitardeshabilitar-botones). Úsalo con cuidado: un botón apagado no dice qué falta, y uno normal muestra los errores al pulsarlo.

### Validar el formulario entero

Las reglas de un campo van en el propio campo. Las que dependen de otro campo o de los datos, en `validate`, que devuelve los errores por el nombre del campo:

```js
export const data = { presupuesto: 100 };

export const validate = ({ values, data }) => ({
  monto: values.monto > data.presupuesto && 'Supera tu presupuesto',
  fin: values.fin && values.fin < values.inicio && 'Va antes del inicio',
});
```

- Un valor vacío (`false`, `''`, `null`…) es que no hay error. Si no hay ninguno, el formulario se puede enviar.
- Se comprueba cada vez que cambia un campo, o un dato o [`store`](state.md) que lea. No cambies nada dentro, ni la hagas `async`: lo que decide el servidor va en [`setErrors`](apps.md#errores-de-un-formulario).
- Los errores se ven [como los de los demás validadores](validators.md#cuándo-se-muestran-los-errores): al tocar el campo o al intentar enviar. Los de un campo que tiene además un error propio esperan a que ese se corrija.
- Recibe `values`, `data`, `route`, `shared`, `t` y los `stores` de la app, por su nombre.
- Un error con un nombre que no es de un campo (`total: 'Elige algo'`) también impide enviar, y sale en un aviso al intentarlo.

### Pasar datos desde la página

El archivo de `screen="..."` debe estar en el mismo origen que la página. También puedes importarlo tú y cambiar sus datos:

```js
import * as contacto from './contacto.js';
viewer.screen = { ...contacto, data: { ...contacto.data, titulo: 'Escríbenos' } };
```

Ejemplo completo: [`examples/screens/contacto.js`](../examples/screens/contacto.js).

## Con funciones

Cada función devuelve un trozo de pantalla. El resultado **es el mismo JSON**, así que todo lo demás (validación, saneado, actualización parcial) funciona igual.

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
| `section(id, opciones?, ...contenido)` | Una sección. Por defecto es `dynamic`. En `opciones`: `css`, `values` (valores iniciales del formulario) y cualquier otro campo de la [sección](schema.md). |
| `text(texto, opciones?)` | Un [componente](components.md) `text`. |
| `input(name, opciones?)`, `select(name, opciones)`, `checkbox(name, opciones?)`, `radio(name, opciones)`, `file(name, opciones?)` | Un campo. |
| `button(texto, opciones?)` | Un botón. |
| `row(opciones?, ...contenido)`, `column(opciones?, ...contenido)` | Un contenedor en fila o apilado. |
| `steps(opciones?, ...pasos)`, `step(título, opciones?, ...contenido)` | Un [formulario por pasos](components.md#steps-y-step). |
| `table(opciones)` | Una [tabla](components.md#table). Sus columnas aceptan `cell: (fila) => contenido`. |
| `` html`...` `` | Una plantilla HTML. |
| `` css`...` `` | CSS. |

El contenido puede ser un componente, un texto o una lista. `null`, `undefined`, `true` y `false` se omiten, así que puedes escribir `esCliente && input('codigo')`.

### Plantillas `html`

- Los valores **se escapan**: un texto con etiquetas se muestra tal cual.
- Puedes insertar otras plantillas, listas y componentes: `` html`<div class="caja">${input('correo')}</div>` ``.
- Un objeto de tu API con forma de componente (`{ "type": "button", … }`) se muestra como texto: podría haberlo escrito un usuario. Si es tu servidor quien envía esos componentes, insértalos con `column`: `` html`<div>${column(data.bloques)}</div>` ``.
- Pon siempre comillas en los atributos: `` html`<a href="${url}">` ``.
- `aria-expanded="${abierto}"` escribe `true` o `false`, y lo mismo los demás `aria-*` de estado.
- El resultado pasa además por el saneado del motor: no admite `<script>` ni atributos como `onclick`, y avisa en la consola de lo que quita. Para reaccionar a un clic usa una [acción](#acciones).

### Reutilizar

Para reutilizar un trozo basta una función normal:

```js
const tarjeta = (titulo, ...contenido) => html`<article class="tarjeta"><h3>${titulo}</h3>${contenido}</article>`;
```

Regístralo como componente solo si quieres usarlo también desde un JSON, o que lleve su propio CSS.

### Desde un backend con Node

Estas funciones no usan el navegador. El servidor puede escribir la pantalla en JavaScript y responder el JSON:

```js
import { section, input, button } from '@uxdriven/engine/authoring';

app.get('/api/pantalla', (req, res) => res.json([section('alta', input('nombre'), button('Guardar'))]));
```

Los componentes, validadores y acciones propios se registran en la página, no en el servidor.

## Extensiones

Amplían lo que el JSON puede usar **por su nombre**. Regístralas antes de cargar la pantalla. El JSON nunca trae código: solo puede nombrar lo que tu página registró.

Los nombres de componentes, validadores y subidas van en minúsculas y con al menos un guion (`mi-tarjeta`), para que nunca choquen con los del motor.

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

### Subidas

`UXDriven.uploader('mi-nube', async (file, { onProgress, signal }) => ...)` registra una forma de subir archivos, para usarla desde un JSON con `"upload": "mi-nube"`. Ver [Subida de archivos](file-upload.md#con-tu-propia-función).

### Acciones

```js
UXDriven.action('agregar', async ({ params, values, viewer }) => {
  await fetch('/api/carrito', { method: 'POST', body: JSON.stringify({ id: params.id }) });
  viewer.refresh();
});
```

```json
{ "type": "button", "text": "Agregar", "action": "agregar", "params": { "id": 7 } }
```

| Recibe | Qué es |
|---|---|
| `params` | Los `data-*` del botón, siempre como texto. |
| `data` | Los datos del [archivo de pantalla](#archivo-de-pantalla), si se usa uno. |
| `route`, `shared`, `go` | La URL, los datos comunes y el cambio de pantalla, en una [app con rutas](apps.md). |
| `close` | Cierra la ventana y devuelve un resultado, si la pantalla se abrió con [`UXDriven.modal`](dialogs.md#modal). |
| `values`, `valid` | Valores del formulario de la sección, y si es válido. |
| `setErrors`, `reset` | Mostrar errores en los campos y vaciar el formulario. Ver [Errores de un formulario](apps.md#errores-de-un-formulario). |
| `signal` | Se cancela al salir de la pantalla y, en `change`, al siguiente cambio. Ver [Al salir de la pantalla](apps.md#al-salir-de-la-pantalla). |
| `updateSections` | Cambia o añade [secciones](updating-content.md) en esta pantalla. Si ya se salió de ella, no hace nada. |
| `element`, `viewer` | El botón (en `change`, el campo) y el `<ux-driven-viewer>` ([`updateSections`, `refresh`](updating-content.md)). |

Funciona también en los modales. `actionTriggered` se sigue emitiendo. Si la función falla, se emite `errorOccurred`; en una app, además, [se avisa al usuario](apps.md#cuando-algo-falla). Una acción `async` [no se repite mientras está en marcha](apps.md#acciones-que-tardan). El envío del formulario no es una acción: usa el evento [`formSubmit`](events.md#formsubmit).

---

[← Volver al índice de documentación](../README.md#documentación)

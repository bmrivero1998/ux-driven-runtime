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
const { html } = UXDriven;

export const data = { titulo: 'Contacto', likes: 0 };

export const styles = `
  .caja { padding: 16px; }
`;

export const template = ({ titulo, likes }) => html`
  <div class="caja">
    <h1>${titulo}</h1>
    <button type="button" @click="like">Me gusta (${likes})</button>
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
| `components` | Lo que se ve, descrito con [componentes](components.md#en-un-archivo-de-pantalla), sin escribir HTML. Una lista, o una función que recibe los datos. |
| `template` | Lo que se ve, con tu propio HTML. Hace falta una de las dos. Una función que recibe los datos y devuelve el HTML, escrito con [`html`](#plantillas-html). Sin datos, basta un texto. |
| `data` | Los datos de la pantalla. En el HTML se escriben `${titulo}` o `${cliente.nombre}`, y se escapan. |
| `styles` | CSS que solo afecta a esta pantalla. |
| `fields` | [Campos](#campos) con etiqueta, ayuda y mensaje de error ya hechos, por su nombre. Se colocan con `${fields.correo}`. `type` es `text` si no se indica, otro de los de un `<input>` (`email`, `number`, `password`, `tel`, `url`, `date`, `time`, `search`, `datetime-local`), `textarea`, `select`, `checkbox`, `radio` o `file`. Aceptan las opciones de los [componentes](components.md) `input`, `select`, `checkbox`, `radio` y `file`, y `pattern` puede ser una expresión regular: `/\d{5}/`. También puede ser una función que recibe los datos y `t`, para [traducir](i18n.md) las etiquetas. |
| `actions` | Qué hace cada botón, por el nombre que pone en [`@click`](#click-input-y-change). Reciben lo mismo que las [acciones registradas](#acciones). `load` se ejecuta al abrir la pantalla; `submit`, al enviar el formulario si es válido, y [`scroll`](#al-desplazar-la-página), al desplazar la página. Pueden ir en [su propio archivo](apps.md#dónde-va-la-lógica). |
| `validate` | Una regla que mira varios campos o los datos. Ver [Validar el formulario entero](#validar-el-formulario-entero). |
| `title` | Título de la pestaña, en una [app con rutas](apps.md). |
| `id` | Identifica el formulario en `formSubmit`. Por defecto, `screen`. Dale uno distinto a cada pantalla. |
| `formId` | El `id` del `<form>`, si un script tuyo o de un tercero lo busca. Es también su nombre en `formSubmit`. El de un campo se pone con `id`, en `fields`. |

**Cambia `data` y la pantalla se actualiza sola**, también desde un temporizador o a mitad de una acción `async`: puedes mostrar "Cargando…" mientras esperas. Se conserva lo escrito en el formulario, el foco, el [paso](steppers.md) en el que iba el usuario y los archivos que esté subiendo. Para datos de varias pantallas, ver [Estado compartido](state.md).

Una constante con otro nombre se avisa en la consola.

### Al desplazar la página

La acción `scroll` recibe la posición: los píxeles que se ha bajado. Aquí, una barra que se vuelve blanca y un botón para volver arriba:

```js
const { html } = UXDriven;

export const data = { bajando: false, lejos: false };

export const styles = `
  .barra { position: sticky; top: 0; }
  .barra.blanca { background: white; }
  .arriba { position: fixed; bottom: 1rem; right: 1rem; }
`;

export const template = ({ bajando, lejos }) => html`
  <header class="barra ${bajando && 'blanca'}">Mi tienda</header>
  <main style="height: 3000px">…</main>
  ${lejos && html`<button type="button" class="arriba" @click="subir">Volver arriba</button>`}
`;

export const actions = {
  scroll({ data }, y) {
    data.bajando = y > 50;
    data.lejos = y > 400;
  },
  subir: () => window.scrollTo({ top: 0, behavior: 'smooth' }),
};
```

- Se ejecuta también al abrir la pantalla, sin esperar a que termine `load`: al recargar a media página, la barra ya sale blanca.
- Va una vez por fotograma como mucho, y siempre llega la última posición. La pantalla solo se vuelve a pintar si cambia un dato: guarda `y > 50`, no `y`.
- No deja ningún botón ocupado ni espera a otras acciones. Si falla, el mismo error se informa una sola vez.
- Deja de ejecutarse al salir de la pantalla. En una [ventana](dialogs.md) no se ejecuta.
- Es la posición de la página, no la de un elemento con su propio desplazamiento.

### Campos

Escríbelos como en cualquier página. Cada `<input>`, `<select>` o `<textarea>` con `name` está en `values`, y `<button type="submit">` o Enter ejecutan la acción `submit`:

```js
const { html } = UXDriven;

export const template = () => html`
  <label>Nombre <input name="nombre" required></label>
  <label>Correo <input name="correo" type="email" required></label>
  <button type="submit">Enviar</button>`;

export const actions = {
  submit: ({ values }) => { console.log(values.nombre, values.correo); },
};
```

- **El navegador valida** (`required`, `type="email"`, `pattern`, `min`…) y muestra su mensaje. `submit` solo se ejecuta si todo está bien. También se ven ahí los errores de `validate` y de `setErrors`.
- Una casilla vale `true` o `false`; varias con el mismo `name`, la lista de las marcadas. Un número es un número, y `null` si está vacío. Los desactivados no cuentan.
- El `<form>` se agrega solo si hay acción `submit`. Si la plantilla trae el suyo, se usa ese. Para más de uno, [`@submit`](#varios-formularios-submit).
- La plantilla recibe `values`, solo para leer: `` ${values.buscar} `` se actualiza al escribir. Un campo que aún no está vale `''`.
- Lo que el usuario escribió no se pierde al actualizar la pantalla. Con `value="${nombre}"`, el campo toma el valor nuevo cuando cambia `nombre`, salvo que se esté escribiendo en él. Para rellenarlo desde una acción, [`setValues`](apps.md#dónde-va-la-lógica).
- Unos radios o un `<select>` recuerdan lo que eligió el usuario. Si cambian sus opciones y esa ya no está, vuelve a contar el `checked` o el `selected` de la plantilla.
- Un campo sin `name`, como un buscador, no es parte del formulario: ni está en `values`, ni lo vacía `reset`, ni lo envía con Enter.

Usa `fields` si quieres la etiqueta, la ayuda y el mensaje de error ya hechos. Puedes mezclar los dos, con nombres distintos:

```js
const { html } = UXDriven;

export const fields = { correo: { label: 'Correo', type: 'email', required: true, help: 'No lo compartimos.' } };
export const template = ({ fields }) => html`${fields.correo} <input name="nota"> <button type="submit">Enviar</button>`;
```

### Varios formularios: `@submit`

Con la acción `submit`, la pantalla entera es un formulario. Si necesitas varios, como en un panel, escribe cada `<form>` con su `@submit`:

```js
const { html } = UXDriven;

export const data = { discos: [{ id: 1, titulo: 'Uno' }, { id: 2, titulo: 'Dos' }], nuevo: false };

export const template = ({ discos, nuevo }) => html`
  ${discos.map((d) => html`
    <form data-key="${d.id}" @submit="guardar(${d.id})">
      <input name="titulo" aria-label="Título" value="${d.titulo}" required>
      <button>Guardar</button>
    </form>`)}
  <button type="button" @click="abrir">Nuevo</button>
  ${nuevo && html`<form @submit="crear"><input name="titulo" aria-label="Título nuevo" required> <button>Crear</button></form>`}`;

export const actions = {
  abrir({ data }) { data.nuevo = true; },
  async guardar({ values, setErrors }, id) {
    try { await UXDriven.http.put(`/discos/${id}`, values); } catch (error) { setErrors({ titulo: error.message }); }
  },
  async crear({ data, values, reset }) {
    data.discos.push(await UXDriven.http.post('/discos', values));
    reset();
  },
};
```

- Puede haber los que quieras, también en listas, condiciones y ventanas. En una lista, o si el mismo hueco sirve para editar una cosa y luego otra, pon `data-key` en el `<form>`: así cada uno empieza con lo suyo.
- Se envía con su botón o con Enter, y solo si sus campos están bien. Nunca cambia de página. Los demás formularios no cuentan, y `validate` no lo revisa: es de la pantalla.
- Con `<form @submit="guardar" novalidate>` no se valida: la acción se ejecuta siempre, con los valores como estén (también con un archivo a medio subir). `setErrors` funciona igual.
- La acción recibe en `values` solo sus campos, y `setErrors`, `setValues` y `reset` son de ese formulario. También en un `@click`, `@input` o `@change` que esté dentro. `element` es el `<form>`.
- Mientras una acción `async` no termina, su botón se ve ocupado y no se envía otra vez.
- Un campo de `fields` es del formulario donde lo coloques, con sus validadores. Colócalo una sola vez: en una lista, escribe los `<input>` a mano.
- Para que se abra con sus datos, `value="${d.titulo}"`. En `load`, `setValues` es del formulario de la pantalla.
- El `values` de la plantilla tampoco los incluye: solo lo que está fuera de ellos.
- Si además hay una acción `submit`, es la de los campos que quedan fuera. Si no queda ninguno, un aviso te dice que uses una cosa o la otra.
- `@submit` solo vale en un `<form>`. No pongas un `<form>` dentro de otro: el navegador lo quita.

### `@click`, `@input` y `@change`

`@click="borrar"` ejecuta la acción `borrar` al pulsar ese elemento. Lo que necesite va entre paréntesis, y le llega después del contexto:

```js
const { html } = UXDriven;

export const data = { productos: [{ id: 7, nombre: 'Café' }, { id: 8, nombre: 'Taza' }] };

export const template = ({ productos }) => html`
  ${productos.map((p) => html`<p>${p.nombre} <button type="button" @click="borrar(${p.id})">Borrar</button></p>`)}
`;

export const actions = {
  borrar: ({ data }, id) => { data.productos = data.productos.filter((p) => p.id !== id); },
};
```

- Los argumentos son textos, números, `true`, `false` o `null`, y conservan su tipo: `@click="mover(${p.id}, 'arriba', 1)"`. De un objeto, manda su id.
- No es código: es el nombre de una acción y unos valores. Un dato, traiga lo que traiga, no puede cambiar la llamada.
- Vale en cualquier elemento y en cualquier HTML: archivos de pantalla, `htmlComponent` y modales. Usa un `<button>` siempre que puedas: funciona también con el teclado.
- Si el nombre no está en `actions`, o escribes `onclick`, la consola y el [panel de `npm start`](tools.md) dicen qué poner.
- Tu acción gana a los [nombres integrados](events.md#acciones-integradas): si tienes una `cancelOrder`, solo se ejecuta ella. `submit` es la del envío: antes se valida el formulario.
- `data-dynamic-action="borrar"` es la forma antigua, y sigue funcionando.

`@input` ejecuta la acción con cada tecla y `@change`, al terminar de cambiar el campo. En las dos, `value` es lo que vale ahora: un texto (también en un campo de número) o, en una casilla, `true` o `false`.

```js
const { html } = UXDriven;

export const data = { texto: '', solo: false };

export const template = ({ texto, solo }) => html`
  <input type="search" aria-label="Buscar" value="${texto}" @input="buscar">
  <label><input type="checkbox" checked="${solo}" @change="filtrar"> Solo disponibles</label>
`;

export const actions = {
  buscar: ({ data, value }) => { data.texto = value; },
  filtrar: ({ data, value }) => { data.solo = value; },
};
```

- Escribe siempre el `value` o el `checked` con su dato: si cambia, manda la plantilla.
- Con `name`, el campo está además en [`values`](#campos).
- También valen en un elemento que contiene campos: `<div @input="calcular">${fields.precio}</div>`. `values` ya trae lo escrito. Una casilla, con `@change`.

#### Limpiar lo que se escribe

Para quitar lo que no vale, escribe también `element.value`. Si solo cambias el dato, al teclear una letra se queda igual que estaba, la pantalla no se actualiza y la letra sigue en el campo:

```js
const { html } = UXDriven;

export const data = { telefono: '' };

export const template = ({ telefono }) => html`<input type="tel" aria-label="Teléfono" value="${telefono}" @input="limpiar">`;

export const actions = {
  limpiar({ data, value, element }) {
    data.telefono = value.replace(/\D/g, '');
    element.value = data.telefono;
  },
};
```

#### Mientras se escribe

Un buscador en vivo solo tiene que leer `values`:

```js
const { html } = UXDriven;

export const data = { productos: [{ nombre: 'Café' }, { nombre: 'Taza' }] };

export const template = ({ productos, values }) => html`
  <input name="buscar" type="search" aria-label="Buscar">
  <ul>${productos.filter((p) => p.nombre.includes(values.buscar)).map((p) => html`<li>${p.nombre}</li>`)}</ul>`;
```

Para hacer algo más, como pedirlo a un servidor, usa `@input`. **Cada tecla cancela el `signal` de la anterior**. Pásalo a la petición y una respuesta lenta no pisa a la última. Para no pedir en cada letra, espera un poco antes:

```js
async buscar({ data, value, signal }) {
  await new Promise((listo) => setTimeout(listo, 300));
  if (signal.aborted) return; // siguió escribiendo
  data.encontrados = await http.get('/productos', { params: { q: value }, signal });
}
```

### Listas y condiciones

Son las de JavaScript: `.map()` para una lista, y `condición && …` o `condición ? … : …`.

```js
const { html } = UXDriven;

export const data = { productos: ['Café', 'Taza'] };

export const fields = { correo: { label: 'Correo', type: 'email' } };

export const template = ({ productos, fields }) => html`
  <ul>${productos.map((p) => html`<li>${p}</li>`)}</ul>
  ${productos.length > 0 && fields.correo}
`;
```

En una lista que cambia, pon `data-key="${id}"` a cada elemento: así cada uno sigue siendo el mismo al insertar, quitar u ordenar. Ver [qué se conserva](updating-content.md#qué-se-conserva-y-qué-se-pierde).

Para activar un botón según el formulario no hace falta una acción: `data-disable-when="formIsInvalid"` en el botón, o `disableWhen` en `button()`. Admite [estas condiciones](schema.md#buttonconfigs--habilitardeshabilitar-botones). Úsalo con cuidado: un botón apagado no dice qué falta, y uno normal muestra los errores al pulsarlo.

### `{{ dato }}` en un texto

Una plantilla corta también puede ser un texto normal, sin `html`. Ahí los datos se escriben `{{ titulo }}`, `{{ cliente.nombre }}` o `{{ fields.correo }}`, y se escapan igual:

```js
export const template = `<h1>{{ titulo }}</h1>`;
```

Es también la forma de `title`. Solo admite el nombre de un dato: sin listas ni condiciones. Uno mal escrito se informa con `errorOccurred`. Para mostrar unas llaves tal cual, `\\{{`. Dentro de `` html`...` `` no vale: ahí es `${titulo}`.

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
- Recibe `values`, `data`, `route`, `t` y los `stores` de la app, por su nombre.
- Un error con un nombre que no es de un campo (`total: 'Elige algo'`) también impide enviar, y sale en un aviso al intentarlo.

### Con clases

Donde va un objeto puedes poner una clase: `export const actions = new MisAcciones()`, con `this`, herencia y `super`. Ver [Con clases](state.md#con-clases).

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
- Un objeto de tu API con forma de componente (`{ "type": "button", … }`) se muestra como texto, también si la plantilla lo devuelve tal cual, en una lista o como contenido de un componente (`tarjeta(dato)`): podría haberlo escrito un usuario. Por eso los componentes se crean con sus funciones (`button('Enviar')`), no escribiendo el objeto. Si es tu servidor quien envía esos componentes, insértalos con `column`: `` html`<div>${column(data.bloques)}</div>` ``.
- En un atributo, el valor llega entero con comillas o sin ellas: `` html`<a href="${url}">` ``. Un booleano pone o quita los que son sí o no: `disabled="${cargando}"`, `checked`, `hidden`, `required`… En `aria-*` y `data-*` escribe `true` o `false`.
- Un atributo cuyo valor entero es `undefined` o `null` no se pone, sea cual sea: `pattern="${regla}"`, `src="${foto?.url}"`. Con más texto se queda: `class="tarjeta ${extra}"`. Una opción sin valor lo escribe vacío: `<option value="">`; sin `value`, vale su texto.
- El espacio al principio o al final de una plantilla cuenta: `` html`Hola${html` <em>Ana</em>`}` ``. Si lleva un salto de línea es sangría, y se quita: para separar dos palabras, pon el espacio fuera, `` ${…} ${…} ``.
- Suelto en una etiqueta (`` html`<b ${x}>` ``) solo vale el nombre de un atributo, como `${activo ? 'disabled' : ''}`, u otra plantilla `html`. Otra cosa no se escribe.
- Cada plantilla lleva `html` delante, también dentro de un `.map()`. Sin él es un texto: se verían sus etiquetas.
- El resultado pasa además por el saneado del motor: no admite `<script>` ni atributos como `onclick`, y durante el desarrollo avisa de lo que quita. Para reaccionar a un clic usa [`@click`](#click-input-y-change).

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
| `props` | Datos que acepta: `string`, `number`, `boolean`, `array`, `object` o `any`, con `required`, `default` y `values` (los únicos que valen). También `icon`, un [icono](ui.md#iconos), `content`, otra lista de componentes además de `children`, e `items`, una lista de objetos que pueden llevar su `icon` y sus `children`. `validateSchema` avisa si el JSON no los cumple. |
| `css` | Se agrega una sola vez a cada sección que usa el componente, y solo afecta a esa sección. El `cssComponent` de la sección lo puede ajustar. En una lista, lo que comparten varios componentes va una vez. |
| `field` | Lo convierte en un campo de formulario. |
| `json: false` | Solo se usa desde código, hasta que la página lo permita con `use`. |

Para una librería, `json: false` deja elegir a cada página: `UXDriven.use(tarjeta)` permite que un JSON la nombre. También recibe iconos. Es lo que hace [`@uxdriven/ui`](ui.md#desde-tu-servidor).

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
UXDriven.action('agregar', async ({ viewer }, id) => {
  await fetch('/api/carrito', { method: 'POST', body: JSON.stringify({ id }) });
  viewer.refresh();
});
```

```json
{ "htmlComponent": "<button type=\"button\" @click=\"agregar(7)\">Agregar</button>" }
```

Después del contexto llegan los argumentos de [`@click`](#click-input-y-change). El contexto trae:

| Recibe | Qué es |
|---|---|
| `value` | Con `@input` y `@change`, lo que vale el campo. |
| `params` | Los `data-*` del elemento, siempre como texto. Son también los `params` de un [`button`](components.md) del JSON. |
| `data` | Los datos del [archivo de pantalla](#archivo-de-pantalla), si se usa uno. |
| `route`, `go` | La URL y el cambio de pantalla, en una [app con rutas](apps.md). |
| `close` | Cierra la ventana y devuelve un resultado, si la pantalla se abrió con [`UXDriven.modal`](dialogs.md#modal). |
| `values`, `valid` | Valores del formulario de la sección, y si es válido. |
| `setErrors`, `setValues`, `reset` | Mostrar errores en los campos, escribir en algunos y vaciar el formulario. Ver [Errores de un formulario](apps.md#errores-de-un-formulario). |
| `signal` | Se cancela al salir de la pantalla y, con `@input`, al escribir otra vez. Ver [Al salir de la pantalla](apps.md#al-salir-de-la-pantalla). |
| `updateSections` | Cambia o añade [secciones](updating-content.md) en esta pantalla. Si ya se salió de ella, no hace nada. |
| `element`, `viewer` | El elemento que lleva el `@click`, `@input` o `@change`, y el `<ux-driven-viewer>` ([`updateSections`, `refresh`](updating-content.md)). |

Funciona también en los modales. `actionTriggered` se sigue emitiendo. Si la función falla, se emite `errorOccurred`; en una app, además, [se avisa al usuario](apps.md#cuando-algo-falla). Una acción `async` [no se repite mientras está en marcha](apps.md#acciones-que-tardan), y su botón se ve más claro. Para que no cambie, en `styles` o en tu CSS: `[aria-busy="true"] { opacity: 1; cursor: inherit; }`. El envío del formulario no es una acción: usa el evento [`formSubmit`](events.md#formsubmit).

---

[← Volver al índice de documentación](../README.md#documentación)

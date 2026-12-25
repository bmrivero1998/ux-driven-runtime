# Lo básico

Con esta página haces casi todo. Las demás guías son para cuando las necesites.

```bash
npm create @uxdriven@beta mi-app
cd mi-app
npm install
npm start
```

## 1. Describe tu pantalla

Una pantalla es un archivo. Dices qué lleva y él la pinta:

```js
// app/screens/inicio.js
export const data = { cuenta: 0 };              // los datos

export const components = [                     // lo que se ve
  { type: 'text', as: 'h1', text: 'Van {{ cuenta }}' },
  { type: 'button', text: 'Sumar', action: 'sumar' },
];

export const actions = {                        // lo que pasa
  sumar({ data }) { data.cuenta++; },
};
```

- `{{ cuenta }}` muestra un dato.
- `action` es el nombre de la acción que llama el botón.
- Cambia `data` y se actualiza solo lo que lo usa.
- Una acción recibe sus herramientas entre llaves: pide solo las que uses.

Hay textos, enlaces, imágenes, campos, botones, radios, archivos, pasos, tablas, contenedores y piezas: míralos en [Componentes](components.md).

## 2. Listas y condiciones

Si lo que se ve depende de los datos, `components` es una función que los recibe:

```js
export const data = { tareas: [{ id: 1, texto: 'Comprar pan' }, { id: 2, texto: 'Regar' }] };

export const components = ({ tareas, values }) => [
  { type: 'text', as: 'h1', text: `${tareas.length} pendientes` },
  { type: 'input', name: 'buscar', label: 'Buscar' },
  tareas.length === 0 && { type: 'text', text: 'No hay nada pendiente.' },
  {
    type: 'table',
    columns: [{ key: 'texto', label: 'Tarea' }],
    rows: tareas.filter((t) => t.texto.includes(values.buscar)),
    actions: [{ text: 'Borrar', action: 'borrar' }],
  },
];

export const actions = {
  borrar({ data, params }) { data.tareas = data.tareas.filter((t) => String(t.id) !== params.id); },
};
```

- Es JavaScript normal: `condición && { … }`, y `lista.map((x) => ({ … }))`. Aquí el dato se escribe `${ }`, no `{{ }}`.
- `values` es lo que hay escrito en los campos, por su `name`.
- `params` es lo que manda el botón, siempre como texto. En una tabla, el `id` de la fila; en un botón suelto, lo que pongas en `params: { id: 7 }`.

## 3. Formularios

Pon tus campos y un botón sin `action`. `submit` solo corre si todo está bien; los mensajes de error ya vienen:

```js
// app/screens/contacto.js
export const components = [
  { type: 'input', name: 'correo', label: 'Correo', inputType: 'email', required: true },
  { type: 'select', name: 'tema', label: 'Tema', options: ['Ventas', 'Soporte'] },
  { type: 'input', name: 'mensaje', label: 'Mensaje', multiline: true },
  { type: 'button', text: 'Enviar' },
];

export const actions = {
  async submit({ values, go }) {
    await UXDriven.http.post('/mensajes', values);
    go('/gracias');
  },
};
```

Para editar algo que ya existe, `setValues` lo escribe en los campos:

```js
export const data = { clientes: [{ id: 1, nombre: 'Ana' }, { id: 2, nombre: 'Luis' }] };

export const components = [
  { type: 'table', columns: [{ key: 'nombre', label: 'Cliente' }], rows: '{{ clientes }}', actions: [{ text: 'Editar', action: 'editar' }] },
  { type: 'input', name: 'nombre', label: 'Nombre' },
];

export const actions = {
  editar({ data, params, setValues }) {
    setValues({ nombre: data.clientes.find((c) => String(c.id) === params.id).nombre });
  },
};
```

`reset()` vacía el formulario. Si el error lo encuentra tu servidor: `setErrors({ correo: 'Ya existe' })`.

## 4. La pantalla desde tu servidor

Tu servidor puede mandar la misma descripción, en JSON:

```json
{
  "title": "{{ nombre }}",
  "data": { "nombre": "Café", "precio": 90 },
  "components": [
    { "type": "text", "as": "h1", "text": "{{ nombre }}" },
    { "type": "text", "text": "Cuesta {{ precio }} pesos" },
    { "type": "button", "text": "Comprar", "action": "comprar" }
  ]
}
```

En la app dices de dónde sale, y qué hacen sus botones:

```js
// app/index.js
UXDriven.createApp({
  http: { baseUrl: '/api' },                    // tu servidor
  routes: {
    '/': () => import('./screens/inicio.js'),
    '/producto/:id': {
      from: '/screens/producto/:id',            // pide /api/screens/producto/7
      actions: {
        async comprar({ route, go }) {
          await UXDriven.http.post('/compras', { id: route.params.id });
          go('/');
        },
      },
    },
  },
});
```

Cambias la pantalla en tu servidor y no publicas nada. Solo manda datos: el código es siempre tuyo. Más en [Pantallas que describe tu servidor](apps.md#pantallas-que-describe-tu-servidor).

## 5. Tu propio HTML

¿Quieres decidir tú cada etiqueta? Exporta `template` en lugar de `components`. Lo demás es igual:

```js
const { html } = UXDriven;

export const data = { tareas: [{ id: 1, texto: 'Comprar pan', hecha: false }] };

export const template = ({ tareas, values }) => html`
  <input name="buscar" placeholder="Buscar">
  ${tareas.length === 0 && html`<p>No hay nada pendiente.</p>`}
  <ul>
    ${tareas.filter((t) => t.texto.includes(values.buscar)).map((t) => html`
      <li data-key="${t.id}">
        <label><input type="checkbox" checked="${t.hecha}" @change="marcar(${t.id})"> ${t.texto}</label>
        <button type="button" @click="borrar(${t.id})">Borrar</button>
      </li>`)}
  </ul>`;

export const actions = {
  marcar({ data, value }, id) { data.tareas.find((t) => t.id === id).hecha = value; },
  borrar({ data }, id) { data.tareas = data.tareas.filter((t) => t.id !== id); },
};
```

- `${ }` es JavaScript normal: ahí muestras un dato o haces una cuenta. Todo pedazo de HTML lleva `html` adelante, también dentro de `.map`.
- `@click="borrar(7)"` llama a `borrar`, que recibe el 7 después de las herramientas. También hay `@input` (al escribir) y `@change` (al cambiar un campo). `value` es el campo que acaba de cambiar.
- `data-key` le dice a la página qué fila es cuál. Ponlo si la lista cambia de orden.
- Un formulario es igual: `<input name="correo" type="email" required>` y `<button type="submit">Enviar</button>`.

¿Quieres que te ponga la etiqueta y el mensaje de error? Usa `fields`:

```js
const { html } = UXDriven;

export const fields = {
  correo: { label: 'Correo', type: 'email', required: true },
  tema: { label: 'Tema', type: 'select', options: ['Ventas', 'Soporte'] },
  mensaje: { label: 'Mensaje', type: 'textarea' },
};

export const template = ({ fields }) => html`
  ${fields.correo} ${fields.tema} ${fields.mensaje}
  <button type="submit">Enviar</button>`;
```

¿Varios formularios en la misma pantalla? Escribe cada `<form>` con su `@submit`:

```js
const { html } = UXDriven;

export const data = { nombre: 'Ana', discos: [{ id: 1, titulo: 'Uno' }, { id: 2, titulo: 'Dos' }] };

export const template = ({ nombre, discos }) => html`
  <form @submit="guardarNombre">
    <input name="nombre" aria-label="Tu nombre" value="${nombre}" required> <button>Guardar nombre</button>
  </form>
  ${discos.map((d) => html`
    <form data-key="${d.id}" @submit="guardarDisco(${d.id})">
      <input name="titulo" aria-label="Disco ${d.id}" value="${d.titulo}" required> <button>Guardar ${d.titulo}</button>
    </form>`)}`;

export const actions = {
  guardarNombre({ data, values }) { data.nombre = values.nombre; },
  guardarDisco({ data, values }, id) { data.discos.find((d) => d.id === id).titulo = values.titulo; },
};
```

Cada uno valida y envía solo sus campos. Un buscador junto a un formulario va sin `name`, para no enviarse con él: `<input type="search" @input="buscar">` y `buscar({ data, value }) { data.texto = value; }`.

## 6. Varias pantallas

```js
// app/index.js
UXDriven.createApp({
  http: { baseUrl: '/api' },                    // tu servidor, si tienes
  routes: {
    '/': () => import('./screens/inicio.js'),
    '/cliente/:id': () => import('./screens/cliente.js'),
  },
});
```

Los enlaces son normales: `<a href="/cliente/7">`. La acción `load` corre al abrir la pantalla. Si falla, sale un aviso; para mostrarlo en la pantalla, `try { … } catch (error) { data.error = error.message; }` (ese mensaje ya es para el usuario):

```js
// app/screens/cliente.js
const { html } = UXDriven;

export const data = { cliente: null };

export const template = ({ cliente }) => html`
  <h1>${cliente ? cliente.nombre : 'Cargando…'}</h1>`;

export const actions = {
  async load({ data, route }) {
    data.cliente = await UXDriven.http.get(`/clientes/${route.params.id}`);
  },
};
```

## 7. Compartir datos y repetir pedazos

Un `store` guarda datos para varias pantallas. Impórtalo donde lo uses:

```js
// app/stores/carrito.js
export const carrito = UXDriven.store({
  items: [],
  get total() { return this.items.length; },
  agregar(item) { this.items.push(item); },
}, { save: 'carrito' });                        // sigue ahí al recargar
```

```js
// app/screens/tienda.js
import { carrito } from '../stores/carrito.js';
const { html } = UXDriven;
export const template = () => html`
  <p>Llevas ${carrito.total}</p>
  <button type="button" @click="agregar(7)">Agregar</button>`;
export const actions = {
  agregar(_, id) { carrito.agregar(id); },      // @click solo llama a nombres de actions
};
```

Un pedazo que se repite es una función. Para que avise, pásale el nombre de una acción de la pantalla:

```js
const { html } = UXDriven;

export const tarjeta = ({ id, titulo, alElegir }) => html`
  <button type="button" @click="${alElegir}(${id})">${titulo}</button>`;

// en la pantalla: ${tarjeta({ id: 7, titulo: 'Café', alElegir: 'abrir' })}
```

¿Te gustan las clases? Donde va un objeto (`store`, `data`, `actions`) puedes poner una, siempre con `new`: `UXDriven.store(new Carrito(), { save: 'carrito' })`.

¿Un mapa, un vídeo de YouTube o una librería que necesita su elemento? Eso es una [pieza](piezas.md).

## ¿Algo no funciona?

Con `npm start`, el error sale en la página, con el archivo y cómo arreglarlo. Sigue con [avisos y ventanas](dialogs.md), [sesión y rutas privadas](session.md) o [publicar](apps.md#publicar).

---

[← Volver al índice de documentación](../README.md#documentación)

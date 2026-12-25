# Lo básico

Con esta página haces casi todo. Las demás guías son para cuando las necesites.

```bash
npm create @uxdriven@beta mi-app
cd mi-app
npm install
npm start
```

## 1. Una pantalla es un archivo

```js
// app/screens/inicio.js
const { html } = UXDriven;

export const data = { cuenta: 0 };              // los datos

export const template = ({ cuenta }) => html`   // lo que se ve
  <h1>Van ${cuenta}</h1>
  <button type="button" @click="sumar(1)">Sumar</button>`;

export const actions = {                        // lo que pasa
  sumar({ data }, cantidad) { data.cuenta += cantidad; },
};
```

- `${ }` es JavaScript normal: ahí muestras un dato o haces una cuenta.
- `@click="sumar(1)"` llama a `sumar`. También hay `@input` (al escribir) y `@change` (al cambiar un campo).
- Cambia `data` y se actualiza solo lo que lo usa.
- Una acción recibe primero las herramientas, entre llaves (pide solo las que uses), y después lo que le mandaste.

## 2. Listas y condiciones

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

- Todo pedazo de HTML lleva `html` adelante, también dentro de `.map`.
- `values` es lo que hay escrito en los campos, por su `name`. `value`, el campo que acaba de cambiar.
- `data-key` le dice a la página qué fila es cuál. Ponlo si la lista cambia de orden.

## 3. Formularios

Escribe tus campos y un botón de enviar. `submit` solo corre si todo está bien:

```js
// app/screens/contacto.js
const { html } = UXDriven;

export const template = () => html`
  <input name="correo" type="email" placeholder="Tu correo" required>
  <button type="submit">Enviar</button>`;

export const actions = {
  async submit({ values, go }) {
    await UXDriven.http.post('/mensajes', values);
    go('/gracias');
  },
};
```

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

Para editar algo que ya existe, `setValues` lo escribe en los campos:

```js
const { html } = UXDriven;

export const data = { clientes: [{ id: 1, nombre: 'Ana' }, { id: 2, nombre: 'Luis' }] };
export const template = ({ clientes }) => html`
  ${clientes.map((c) => html`<button type="button" @click="editar(${c.id})">Editar ${c.nombre}</button>`)}
  <input name="nombre" placeholder="Nombre">`;
export const actions = {
  editar({ data, setValues }, id) { setValues({ nombre: data.clientes.find((c) => c.id === id).nombre }); },
};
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

Cada uno valida y envía solo sus campos.

- `reset()` vacía el formulario. Si el error lo encuentra tu servidor: `setErrors({ correo: 'Ya existe' })`.
- Un buscador junto a un formulario va sin `name`, para no enviarse con él: `<input type="search" @input="buscar">` y `buscar({ data, value }) { data.texto = value; }`.

## 4. Varias pantallas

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

## 5. Compartir datos y repetir pedazos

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

Con `npm start`, el error sale en la página, con el archivo y cómo arreglarlo. Sigue con [avisos y ventanas](dialogs.md), [sesión y rutas privadas](session.md) o [publicar](apps.md#publicar). ¿Tu servidor manda las pantallas? Ver [Formato del JSON](schema.md).

---

[← Volver al índice de documentación](../README.md#documentación)

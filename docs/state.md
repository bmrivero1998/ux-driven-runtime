# Estado compartido: `store` y `watch`

| Dónde guardar un dato | Cuándo |
|---|---|
| `data` de la [pantalla](javascript.md#archivo-de-pantalla) | Solo lo usa esa pantalla. Empieza de cero al abrirla. |
| `store` | Lo usan varias pantallas, pasa de una a otra, o tiene sus propias funciones. |

Los dos funcionan igual: **cambias el dato y se actualiza todo lo que lo usa**, lo cambies desde una acción, un temporizador o un WebSocket.

## `store`

Los datos y las funciones que los cambian, juntos en un archivo:

```js
// stores/carrito.js
export const carrito = UXDriven.store(
  {
    items: [],
    get total() { return this.items.length; },      // calculado
    agregar(producto) { this.items.push(producto); },
  },
  { save: 'carrito' },
);
```

Regístralo en `index.js`, para que las plantillas lo conozcan por su nombre:

```js
import { carrito } from './stores/carrito.js';
UXDriven.createApp({ routes: { /* ... */ }, stores: { carrito } });
```

Y úsalo:

```js
// screens/producto.js
const { html } = UXDriven;
export const template = ({ carrito }) => html`<p>Llevas ${carrito.total}</p>`;

// controllers/producto.js
import { carrito } from '../stores/carrito.js';
export function agregar({ data }) { carrito.agregar(data.producto); }
```

En `index.html`, fuera de la app (el menú), se usa el atributo `data-text`. Lo que hay dentro se ve hasta que la app arranca:

```html
<a href="/carrito">Carrito (<span data-text="carrito.total">0</span>)</a>
```

Sin `createApp`, ponlo en el `data` de la pantalla: `export const data = { carrito };`.

### Guardar en el navegador

Con `{ save: 'nombre' }` los datos siguen ahí al recargar y se comparten entre pestañas. Se guardan los datos, no las funciones ni los valores calculados. **No lo uses para contraseñas, tokens ni datos sensibles**: cualquier script de la página puede leerlos. Para la sesión del usuario está [`session`](session.md).

Para guardarlos en otro sitio, `{ save: { key: 'nombre', storage } }`:

| `storage` | Cuándo |
|---|---|
| `'local'` | Lo mismo que `save: 'nombre'`: un carrito, un filtro, una preferencia. |
| `'session'` | Solo en esta pestaña, hasta que se cierre: un trámite a medias que no debe mezclarse con el de otra pestaña. |
| `{ get, set, remove }` | Un sitio propio que guarda un texto, como el de [`session.storage`](session.md#opciones): cifrado, con caducidad, el de una app híbrida… |

```js
const caduca = {
  get: () => (Date.now() < Number(localStorage.getItem('filtros-hasta')) ? localStorage.getItem('filtros') : null),
  set: (texto) => { localStorage.setItem('filtros', texto); localStorage.setItem('filtros-hasta', String(Date.now() + 3600_000)); },
  remove: () => localStorage.removeItem('filtros'),
};
export const filtros = UXDriven.store({ texto: '' }, { save: { key: 'filtros', storage: caduca } });
```

El tuyo no se comparte entre pestañas, y responde **al momento**: si `get` devuelve una promesa, `store` falla. `remove` no lo llama el store; está para que valga el mismo objeto que en la sesión.

**Los datos de un servidor no van aquí.** Pídelos con [`http`](http.md) desde una acción, que puede esperar, mostrar que está cargando y tratar el error; luego asígnalos al store:

```js
// controllers/pedidos.js
import { pedidos } from '../stores/pedidos.js';
const { http } = UXDriven;

export async function load({ data }) {
  try {
    pedidos.items = await http.get('/pedidos');
  } catch (error) {
    data.error = error.message;
  }
}
```

## Con clases

No hacen falta, pero **donde va un objeto puedes poner una clase**: en `store`, en `data` y en `actions`. Con sus métodos, `get`, herencia y `super`:

```js
class Lista {
  items = [];
  get total() { return this.items.length; }
  agregar(item) { this.items.push(item); }
}
class Carrito extends Lista {
  agregar(item) { super.agregar({ ...item, cantidad: 1 }); }
}
export const carrito = UXDriven.store(new Carrito(), { save: 'carrito' });
```

- Se pasa la instancia, con `new`. En una pantalla: `export const actions = new MisAcciones();`.
- En `store` y en `data`, usa `_campo` en vez de `#campo`: los campos `#privados` no se pueden observar.
- Ahí escribe métodos normales, `agregar() { }`, y no `agregar = () => { }`: una función flecha cambia el objeto original y la pantalla no se entera. Durante el desarrollo, la consola lo avisa.

## `watch`

Para *hacer algo* cuando cambia un dato. Para mostrarlo no hace falta.

```js
const parar = UXDriven.watch(
  () => carrito.total,                          // qué observar
  (total, anterior) => console.log(total),      // qué hacer
);
parar(); // cuando ya no lo necesites
```

- Si observas un objeto o una lista, avisa también cuando cambia algo dentro.
- Varios cambios seguidos provocan un solo aviso.
- Los generales van en `index.js`. Uno creado en `load` sigue activo al salir de la pantalla: guarda la función que devuelve y llámala, o se acumularán.

Para conectar una fuente externa, incluido un `Observable` de RxJS, cambia el dato cuando llegue algo:

```js
precios$.subscribe((precio) => { tienda.precio = precio; });
```

## Detalles

- Se observan objetos, listas e instancias de tus clases, a cualquier profundidad. Con `Date`, `Map` o `Set`, asigna uno nuevo en vez de modificarlo.
- Al cambiar un dato se vuelve a ejecutar la plantilla que lo usa, pero en la página solo se toca lo que cambió: lo demás son los mismos elementos. En las listas, pon [`data-key`](updating-content.md#qué-se-conserva-y-qué-se-pierde) a cada fila. Con miles de elementos, pagina.
- Una plantilla no debe cambiar datos: ordena una copia, `[...items].sort()`.
- Un [componente propio](javascript.md#componentes) debe recibir los datos por sus props, no leer el `store` por su cuenta.

---

[← Volver al índice de documentación](../README.md#documentación)

# Crear una app

```bash
npm create @uxdriven@beta mi-app -- --template tienda
```

¿Es tu primera vez? Empieza por [Lo básico](lo-basico.md).

Crea un proyecto con una tienda de ejemplo ([detalles](getting-started.md#un-proyecto-nuevo)). `npm start` levanta la app de la carpeta `app/` en http://localhost:4200 y recarga la página al guardar. Edítala directamente.

```
app/
├── index.html      La página. Lo que va fuera de #app (menú, pie) se ve en todas las pantallas.
├── index.js        La configuración: rutas, stores, estilos.
├── styles.css      Estilos de toda la app.
├── screens/        Lo que se ve: plantilla, estilos, campos y datos iniciales.
├── controllers/    La lógica de cada pantalla.
├── stores/         Datos que usan varias pantallas.
├── services/       De dónde salen los datos (tu API).
├── datos/          Datos de ejemplo, mientras no tengas una API.
├── tests/          Pruebas de la lógica: `npm test`. Ver "Probar tu app". No se publican.
└── jsconfig.json   Hace que el editor complete `UXDriven`.
```

## `index.js`

```js
UXDriven.createApp({
  root: '#app',
  title: 'Mi tienda',
  routes: {
    '/': () => import('./screens/inicio.js'),
    '/producto/:id': () => import('./screens/producto.js'),
    '*': () => import('./screens/no-encontrada.js'),
  },
  stores: { carrito },
});
```

| Opción | Qué es |
|---|---|
| `routes` | Cada URL con su [archivo de pantalla](javascript.md#archivo-de-pantalla). `:id` es una parte variable y `*`, lo que no coincide con ninguna. Con `() => import(...)` cada pantalla se descarga al abrirla. Una ruta puede ser [privada](session.md#rutas-privadas): `{ screen: () => import(...), auth: true }`, o venir [de tu servidor](#pantallas-que-describe-tu-servidor): `{ from: '/screens/promo' }`. |
| `root` | Dónde se pinta. Por defecto, `#app`. |
| `title` | Nombre de la app. Se une al `title` de cada pantalla en la pestaña. |
| `stores` | Los [`store`](state.md) que usan las plantillas, por su nombre: `{ carrito }`. |
| `http` | Tu API: `{ baseUrl: '/api' }`. Ver [Llamar a tu API](http.md), también con [varias](http.md#varias-apis). |
| `session` | Cómo entra el usuario. Ver [Sesión y rutas privadas](session.md). |
| `i18n` | El idioma y los textos. Ver [Idiomas](i18n.md). |
| `onError` | Qué hacer si una acción falla. Por defecto, un aviso. Ver [Cuando algo falla](#cuando-algo-falla). |
| `viewer` | Ajustes del visor donde se pintan las pantallas: `{ showBackToTop: true, scrollOffset: 72, successClass: '' }`. Son sus [propiedades](getting-started.md#atributos-del-elemento): también `backToTopThreshold`, `gridGap`, `errorClass`, `allowedOrigins`, `debug` y `formStateDebounce`. En una app no salen, si no los pides, el botón "volver arriba" ni la marca de campo válido (`successClass: 'is-valid'`, que en Bootstrap es verde). |
| `stylesheets` | Hojas de estilo que se cargan al arrancar, por ejemplo la de Bootstrap. |
| `base` | Si la app no está en la raíz del sitio, su carpeta: `/mi-app`. No hace falta si la [compilas con `BASE`](tools.md#en-una-carpeta-del-sitio). |

### Una sola pantalla

Sin `routes`, escribe la pantalla ahí mismo:

```js
UXDriven.createApp({
  data: { n: 0 },
  components: [{ type: 'text', text: '{{ n }}' }, { type: 'button', text: 'Sumar', action: 'sumar' }],
  actions: { sumar({ data }) { data.n++; } },
});
```

O en su archivo: `createApp({ screen: () => import('./screens/inicio.js') })`. Las demás opciones son las mismas.

## Pantallas que describe tu servidor

Con `from`, la pantalla la manda tu servidor y tú pones lo que hacen sus botones:

```js
routes: {
  '/promo': { from: '/screens/promo' },
  '/producto/:id': {
    from: '/screens/producto/:id',
    actions: { comprar({ data, go }) { carrito.agregar(data.producto); go('/carrito'); } },
    auth: true,
  },
},
```

Responde lo mismo que escribirías en un archivo, en JSON:

```json
{
  "title": "{{ producto.nombre }}",
  "data": { "producto": { "id": 7, "nombre": "Café" } },
  "components": [
    { "type": "text", "as": "h1", "text": "{{ producto.nombre }}" },
    { "type": "button", "text": "Comprar", "action": "comprar" }
  ]
}
```

| Puede llevar | Qué es |
|---|---|
| `title`, `data` | Como en un archivo de pantalla. |
| `styles` | CSS que solo afecta a esta pantalla, y se va con ella: `"h1 { color: teal }"`, o una lista de textos. Tiene los mismos [límites](styling.md#alcance-del-csscomponent) que un `<style>` dentro de `html`. Con `sections` no se usa: cada una lleva su `cssComponent`. |
| `components` | Los [componentes](components.md). O, en su lugar, `template` (un texto con HTML y `{{ dato }}`) o `sections` (el [JSON de secciones](schema.md)). Una respuesta que es un arreglo son sus `sections`. |

- Se pide **en cada visita** con [`http`](http.md): con su `baseUrl`, su sesión y sus reintentos. Los `:id` se rellenan con los de la ruta. La búsqueda (`?pagina=2`) no se manda.
- Mientras llega se ve la pantalla anterior. Si falla, sale la página de error, con "Reintentar". Si responde 404, la pantalla `*`.
- Un botón llama a la acción de `actions` con ese nombre o, si no está, a una [registrada](javascript.md#acciones). También valen `load`, `submit` y `scroll`. Con varios formularios en `sections`, `submit` recibe el que se envió.
- **Solo manda datos.** No puede traer funciones, ni decidir `auth` o `actions`. Todo pasa por el [saneado](security.md). Sus `{{ }}` ven sus propios `data`, `route.params` y los textos `t`; no `values`, los stores ni la sesión.
- Tus [piezas](piezas.md) funcionan dentro, con el componente [`piece`](components.md#piece).
- No va [ya pintada](tools.md#pantallas-ya-pintadas) al compilar.

Para comprobar en tu servidor lo que mandas: [`validateSchema`](schema.md#contrato-y-validación).

## Dónde va la lógica

La pantalla dice **qué se ve** y el controlador **qué pasa**. Cada función que exporta el controlador es una acción:

```js
// controllers/producto.js
import { buscar } from '../services/productos.js';
import { carrito } from '../stores/carrito.js';

export async function load({ data, route }) {
  data.producto = await buscar(route.params.id);
}

export function agregar({ data }) {
  carrito.agregar(data.producto);
}
```

La pantalla lo conecta con una línea:

```js
// screens/producto.js
const { html } = UXDriven;

export const data = { producto: {} };
export const template = ({ producto }) => html`
  <h1>${producto.nombre}</h1>
  <button type="button" @click="agregar">Agregar</button>
`;
export * as actions from '../controllers/producto.js';
```

Tres nombres son especiales:

- **`load`** se ejecuta al abrir la pantalla. Es el sitio para pedir datos. Mientras tanto se ve la pantalla con su `data` inicial.
- **`submit`** se ejecuta al enviar el formulario, solo si es válido.
- **`scroll`** se ejecuta al desplazar la página, y una vez al abrir la pantalla: `scroll({ data }, y) { data.lejos = y > 400; }`. Ver [Al desplazar la página](javascript.md#al-desplazar-la-página).

El resto las llama el elemento que las nombra: `@click="agregar"` o, [mientras se escribe](javascript.md#mientras-se-escribe), `@input="buscar"`. Al cambiar `data` o un [`store`](state.md), la pantalla se actualiza sola.

| Recibe | Qué es |
|---|---|
| `data` | Los datos de la pantalla. Empiezan de cero cada vez que se abre. |
| `values`, `valid` | Lo escrito en el formulario, y si es válido. |
| `params` | Los `data-*` del botón pulsado, siempre como texto. |
| `route` | La URL actual: `route.params.id`, `route.query.pagina` (siempre texto), `route.path`. |
| `go(ruta)` | Cambia de pantalla. Con `{ replace: true }` no deja la actual en el historial. También sale a otro sitio, con su URL completa: si el destino viene de fuera (`?volver=`), comprueba antes que sea tuyo. |
| `setErrors({ campo: mensaje })` | Muestra en sus campos los [errores del servidor](#errores-de-un-formulario). |
| `setValues({ campo: valor })` | Escribe solo en esos campos y quita sus errores. Los demás siguen igual. Uno que no está en la pantalla se avisa en la consola. |
| `reset(valores?)` | Devuelve el formulario a sus valores iniciales, sin errores ni archivos, y al primer paso. Con `valores`, cambia los que indiques. |
| `signal` | Un `AbortSignal` que [se cancela al salir](#al-salir-de-la-pantalla) de la pantalla. |
| `updateSections([...])` | Cambia o añade [secciones](updating-content.md) en esta pantalla. Ya están pintadas en la línea siguiente. |
| `close(resultado)` | Cierra la ventana, si la pantalla se abrió con [`UXDriven.modal`](dialogs.md#modal). |

Para avisar, preguntar o abrir otra pantalla encima, usa `UXDriven.toast`, `confirm` y `modal`: ver [Avisos y ventanas](dialogs.md).

La sesión y los `stores` no llegan aquí: usa [`UXDriven.session`](session.md) y el `import` de cada store.

Deja las peticiones en `services/`: así dos controladores usan la misma y, si cambia tu API, se toca un solo archivo. Si una pantalla tiene poca lógica, puedes escribir `actions` en ella y ahorrarte el controlador.

## Editar algo que ya existe

Pon los datos en los campos, con `value`, y pídelos en `load`. Aquí con `fields`, como función para que reciba `data`:

```js
// screens/cliente.js
const { html, button } = UXDriven;

export const data = { cliente: null };
export const fields = ({ cliente }) => ({
  nombre: { label: 'Nombre', required: true, value: cliente?.nombre },
  correo: { label: 'Correo', type: 'email', value: cliente?.correo },
});
export const template = ({ cliente, fields }) => html`
  <h1>Editar cliente</h1>
  ${!cliente && html`<p role="status">Cargando…</p>`}
  ${cliente && [fields.nombre, fields.correo, button('Guardar')]}
`;
export * as actions from '../controllers/cliente.js';

// controllers/cliente.js
const { http } = UXDriven;

export async function load({ data, route, signal }) {
  data.cliente = await http.get(`/clientes/${route.params.id}`, { signal });
}
export async function submit({ values, route }) {
  await http.put(`/clientes/${route.params.id}`, values);
}
```

Un campo de `fields` que el usuario ya cambió conserva lo escrito aunque lleguen datos nuevos. Si prefieres no usar `value`, `setValues(datos)` en `load` rellena los campos con esos nombres.

## Errores de un formulario

Lo que se puede comprobar en la pantalla va en [el campo](javascript.md#campos) y en [`validate`](javascript.md#validar-el-formulario-entero). Lo que solo sabe el servidor, en `setErrors`:

```js
export async function submit({ values, setErrors, reset }) {
  try {
    await crearGasto(values);
    reset(); // listo para otro
  } catch (error) {
    if (error.status === 422) return setErrors({ monto: error.data?.detalle });
    throw error;
  }
}
```

- Cada mensaje sale en su campo (en uno escrito a mano, lo muestra el navegador), y el foco va al primero, aunque esté en otro [paso](steppers.md). Puede ser un texto o una lista de textos. Si tu servidor no mandó ninguno, se lee "Valor no válido.".
- Al editar un campo se quita su error. No impide volver a enviar: decide el servidor.
- Cada llamada sustituye a la anterior, y `setErrors({})` los quita todos. No toca los errores de tus validadores.
- El error de un campo que no está en la pantalla se muestra en un aviso, para que no se pierda, y se señala en la consola.

La forma de la respuesta es cosa de tu servidor: conviértela a `{ campo: mensaje }` y ya está.

## Acciones que tardan

Si una acción devuelve una promesa (`async`), **no se repite mientras está en marcha**: ni con doble clic ni con Enter. Su botón lo muestra (`aria-busy` y `aria-disabled`) y queda libre al terminar, también si falla.

- Con otros `params` es otra acción: se pueden borrar dos filas a la vez.
- Un formulario se envía de uno en uno.
- Una acción que no es `async` cuenta siempre: pulsar dos veces "Agregar" agrega dos.
- Mientras tiene abierta una [ventana](dialogs.md), su botón no se ve ocupado, y sigue sin repetirse. Si continúa al cerrarla, vuelve a verse ocupado.
- Para lanzar algo sin esperar a que termine, no devuelvas su promesa.

El botón ocupado se ve más claro. Para cambiarlo: `[aria-busy="true"] { opacity: 1; cursor: inherit; }`.

## Al salir de la pantalla

`signal` se cancela al salir de la pantalla o cerrar la ventana. Pásalo a lo que ya no haga falta entonces, sobre todo en `load`: peticiones y lo que escuches. Así no hay que limpiar nada a mano.

```js
const { http } = UXDriven;

export async function load({ data, signal }) {
  window.addEventListener('online', () => { data.conexion = true; }, { signal });
  data.pedidos = await http.get('/pedidos', { signal });
}
```

Para lo que no lo admite: `signal.addEventListener('abort', () => clearInterval(reloj))`.

No lo pases a las peticiones que cambian algo en el servidor: cancelar la espera no deshace lo que ya recibió.

## Un mapa, un vídeo, una librería

Lo que necesita su propio código sobre un elemento es una [pieza](piezas.md): `UXDriven.piece('mapa', (element, { options, send, signal }) => { … })`, y en la plantilla `<div data-piece="mapa">`. Se pone y se quita sola con la pantalla. Escríbela en `components/`, junto a la función que devuelve su HTML.

## Navegar

- Con un enlace normal: `<a href="/contacto">`. Funciona en las plantillas y en `index.html`. Los del menú que llevan a la pantalla abierta reciben `aria-current="page"`, para poder resaltarlos.
- Desde la lógica: `go('/gracias')`.

Los botones Atrás y Adelante funcionan, y recuperan la posición del scroll, también al recargar: se mantiene hasta que termina `load`, salvo que el usuario se mueva antes. Si el usuario cambia de pantalla antes de que termine una acción, su `go` ya no tiene efecto, ni `setErrors`, `setValues`, `reset` y `updateSections`. En cambio, `viewer.updateSections` actúa sobre el visor, que es el mismo para todas: si la respuesta llega tarde, pondría la sección en la pantalla siguiente.

- Un enlace a la pantalla que ya se ve no la vuelve a abrir: sube al principio y conserva lo escrito. `go` con su misma ruta sí la abre de nuevo.
- Lo demás lo hace el navegador, como en cualquier página: otro sitio, `mailto:`, `tel:`, `download`, `target="_blank"` y abrir en otra pestaña con Ctrl o el botón central.
- Los clics llegan a los demás scripts de la página, como los de analítica. Si uno llama a `preventDefault()`, la app no hace nada. También ven [los envíos de los formularios](events.md#el-evento-submit-del-navegador).

La plantilla también recibe `route`: `${route.params.id}`.

### Anclas

`<a href="#preguntas">` y `<a href="/ayuda#preguntas">` van al elemento con ese `id`, también desde otra pantalla, al abrir la página con esa URL y con `go('/ayuda#preguntas')`. Si el contenido llega más tarde, la página se coloca al llegar, salvo que el usuario ya se haya movido.

En la misma pantalla el enlace es uno normal del navegador: no la vuelve a abrir, queda en el historial y el foco del teclado sigue desde ahí, así que un `<a href="#contenido">Saltar al contenido</a>` funciona. Si el destino no admite el foco por sí mismo (una sección, un título), no se le dibuja la marca del foco. El aspecto se decide con CSS:

```css
html { scroll-padding-top: 72px; } /* lo que tapa un menú fijo */
@media (prefers-reduced-motion: no-preference) {
  html { scroll-behavior: smooth; }
}
```

## Cuando algo falla

Si una acción o un `load` lanza un error, el usuario ve un aviso: el mensaje de un [`HttpError`](http.md#errores), que se puede mostrar, o "Algo salió mal. Inténtalo de nuevo." para cualquier otro, cuyo detalle va a la consola. No se avisa de una petición cancelada, ni de que caducó la [sesión](session.md#cuando-caduca) de la app, que ya lleva a la pantalla de entrar. De la [sesión de otra API](session.md#otra-sesión-para-otra-api), sí. Para hacer otra cosa:

```js
UXDriven.createApp({
  onError: (error, { action, go }) => { /* tu aviso, o enviarlo a tu servicio de errores */ },
});
```

Recibe el error y lo mismo que la acción. Sustituye al aviso; con `onError: false` no hay ninguno. Si devuelve una función, como la que devuelve [`toast`](dialogs.md#toast), se llama cuando la misma acción se repite y termina bien. Los fallos se informan igualmente con [`errorOccurred`](errors.md).

Con `npm start`, los errores se ven en la propia página, con el archivo y la línea: un fallo de sintaxis, un `import` que no existe, una acción que no existe o una acción que falla. Al corregirlo y guardar, el aviso desaparece. Más detalle en [Herramientas](tools.md#errores-en-pantalla).

## Llamar a tu API

Con [`UXDriven.http`](http.md), desde `services/`. Se adapta a cualquier backend, con las rutas y el formato que tenga, y la app funciona también sin ninguno: `services/productos.js` lee un archivo de `datos/` hasta que tengas el tuyo.

Durante el desarrollo, a las peticiones a `/api/...` responde una **API de demostración** (`api-demo.mjs`), que permite probar la pantalla de entrar con `demo@ejemplo.com` / `demo`. Para usar la tuya, pon su dirección en [`proxy`](tools.md#proxy), en `ux.config.mjs`, y borra ese archivo. En producción, sirve tu API desde el mismo dominio o usa su URL completa.

## Publicar

```bash
npm run build      # genera dist/app
npm run preview    # lo abre como en producción: http://localhost:4300
```

`dist/app` son archivos estáticos que puedes subir a cualquier servidor. Como cada pantalla tiene su URL, el servidor debe responder `index.html` cuando la ruta no es un archivo; casi todos lo tienen como opción ("SPA" o "single-page app"). Sin eso, recargar en `/producto/1` da 404.

Las pantallas públicas van [ya pintadas](tools.md#pantallas-ya-pintadas) en su propio archivo, `contacto.html`, y se ven antes de que cargue el JavaScript. Casi todos los servidores lo usan para `/contacto`; con uno que responda siempre `index.html`, esa pantalla se ve al cargar el JavaScript.

Para publicarla en una carpeta del sitio: `npm run build -- --base /mi-app`. Qué hace la compilación y cómo configurar la caché: [Herramientas](tools.md#compilar).

---

[← Volver al índice de documentación](../README.md#documentación)

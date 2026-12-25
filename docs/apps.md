# Crear una app

```bash
npm create @uxdriven mi-app
```

Crea un proyecto con una tienda de ejemplo ([detalles](getting-started.md#un-proyecto-nuevo)). `npm start` levanta la app de la carpeta `app/` en http://localhost:4200 y recarga la página al guardar. Edítala directamente.

```
app/
├── index.html      La página. Lo que va fuera de #app (menú, pie) se ve en todas las pantallas.
├── index.js        La configuración: rutas, datos compartidos, estilos.
├── styles.css      Estilos de toda la app.
├── screens/        Lo que se ve: plantilla, estilos, campos y datos iniciales.
├── controllers/    La lógica de cada pantalla.
├── stores/         Datos que usan varias pantallas.
├── services/       De dónde salen los datos (tu API).
├── tests/          Pruebas de la lógica. Ver testing.md.
├── jsconfig.json   Para que el editor complete. Ver types.md.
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
  shared: { nombre: '' },
});
```

| Opción | Qué es |
|---|---|
| `routes` | **Obligatoria.** Cada URL con su [archivo de pantalla](javascript.md#archivo-de-pantalla). `:id` es una parte variable y `*`, lo que no coincide con ninguna. Con `() => import(...)` cada pantalla se descarga al abrirla. Una ruta puede ser [privada](session.md#rutas-privadas): `{ screen: () => import(...), auth: true }`. |
| `root` | Dónde se pinta. Por defecto, `#app`. |
| `title` | Nombre de la app. Se une al `title` de cada pantalla en la pestaña. |
| `stores` | Los [`store`](state.md) que usan las plantillas, por su nombre: `{ carrito }`. |
| `shared` | Datos sueltos comunes a todas las pantallas. Se pierden al recargar la página. |
| `http` | Tu API: `{ baseUrl: '/api' }`. Ver [Llamar a tu API](http.md), también con [varias](http.md#varias-apis). |
| `session` | Cómo entra el usuario. Ver [Sesión y rutas privadas](session.md). |
| `i18n` | El idioma y los textos. Ver [Idiomas](i18n.md). |
| `stylesheets` | Hojas de estilo que se cargan al arrancar, por ejemplo la de Bootstrap. |
| `base` | Si la app no está en la raíz del sitio, su carpeta: `/mi-app`. No hace falta si la [compilas con `BASE`](tools.md#en-una-carpeta-del-sitio). |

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
export const data = { producto: {} };
export const template = `... <button type="button" data-dynamic-action="agregar">Agregar</button>`;
export * as actions from '../controllers/producto.js';
```

Dos nombres son especiales:

- **`load`** se ejecuta al abrir la pantalla. Es el sitio para pedir datos. Mientras tanto se ve la pantalla con su `data` inicial.
- **`submit`** se ejecuta al enviar el formulario, solo si es válido.

El resto las llama el botón con ese `data-dynamic-action`. Al cambiar `data`, `shared` o un [`store`](state.md), la pantalla se actualiza sola.

| Recibe | Qué es |
|---|---|
| `data` | Los datos de la pantalla. Empiezan de cero cada vez que se abre. |
| `shared` | Los datos comunes a toda la app. |
| `values`, `valid` | Lo escrito en el formulario, y si es válido. |
| `params` | Los `data-*` del botón pulsado. |
| `route` | La URL actual: `route.params.id`, `route.query.pagina`, `route.path`. |
| `go(ruta)` | Cambia de pantalla. Con `{ replace: true }` no deja la actual en el historial. |
| `close(resultado)` | Cierra la ventana, si la pantalla se abrió con [`UXDriven.modal`](dialogs.md#modal). |

Para avisar, preguntar o abrir otra pantalla encima, usa `UXDriven.toast`, `confirm` y `modal`: ver [Avisos y ventanas](dialogs.md).

La sesión y los `stores` no llegan aquí: usa [`UXDriven.session`](session.md) y el `import` de cada store.

Deja las peticiones en `services/`: así dos controladores usan la misma y, si cambia tu API, se toca un solo archivo. Si una pantalla tiene poca lógica, puedes escribir `actions` en ella y ahorrarte el controlador.

## Navegar

- Con un enlace normal: `<a href="/contacto">`. Funciona en las plantillas y en `index.html`. Los del menú que llevan a la pantalla abierta reciben `aria-current="page"`, para poder resaltarlos.
- Desde la lógica: `go('/gracias')`.

Los botones Atrás y Adelante funcionan, y recuperan la posición del scroll. Si el usuario cambia de pantalla antes de que termine una acción, su `go` ya no tiene efecto.

En la plantilla puedes usar `{{ route.params.id }}` y `{{ shared.nombre }}`.

## Cuando algo falla

Con `npm start`, los errores se ven en la propia página, con el archivo y la línea: un fallo de sintaxis, un `import` que no existe, un `{{ dato }}` mal escrito o una acción que falla. Al corregirlo y guardar, el aviso desaparece. Más detalle en [Herramientas](tools.md#errores-en-pantalla).

## Llamar a tu API

Con [`UXDriven.http`](http.md), desde `services/`. Se adapta a cualquier backend, con las rutas y el formato que tenga, y la app funciona también sin ninguno: `services/productos.js` lee un archivo de `datos/` hasta que tengas el tuyo.

Durante el desarrollo, a las peticiones a `/api/...` responde una **API de demostración** (`api-demo.mjs`), que permite probar la pantalla de entrar con `demo@ejemplo.com` / `demo`. Para usar la tuya, pon su dirección en [`proxy`](tools.md#proxy), en `ux.config.mjs`, y borra ese archivo. En producción, sirve tu API desde el mismo dominio o usa su URL completa.

## Publicar

```bash
npm run build      # genera dist/app
npm run preview    # lo abre como en producción: http://localhost:4300
```

`dist/app` son archivos estáticos que puedes subir a cualquier servidor. Como cada pantalla tiene su URL, el servidor debe responder `index.html` cuando la ruta no es un archivo; casi todos lo tienen como opción ("SPA" o "single-page app"). Sin eso, recargar en `/contacto` da 404.

Para publicarla en una carpeta del sitio: `npm run build -- --base /mi-app`. Qué hace la compilación y cómo configurar la caché: [Herramientas](tools.md#compilar).

---

[← Volver al índice de documentación](../README.md#documentación)

# Herramientas

Lo que hay alrededor de una [app](apps.md): desarrollar, compilar y probar lo compilado.

| Comando | Qué hace |
|---|---|
| `npm start` | Sirve la app sin compilar en http://localhost:4200 y recarga la página al guardar. |
| `npm run build` | Genera `dist/app`, lista para publicar. |
| `npm run preview` | Sirve `dist/app` como en producción, en http://localhost:4300. |
| `npm test` | En un proyecto creado con `npm create @uxdriven`, [prueba tu app](testing.md) con Node. |

En ese proyecto, los tres primeros son `uxdriven dev`, `uxdriven build` y `uxdriven preview`, del paquete `@uxdriven/runtime`. En el repositorio del framework hacen lo mismo con su carpeta `app/`, pero `npm run build` lo compila todo; solo la app, `npm run build:app`.

## Configuración

Sin configurar nada, funciona. Para cambiar algo, crea `ux.config.mjs` junto a `package.json`:

```js
export default {
  port: 4200,
  base: '/mi-app',
  proxy: { '/api': 'https://api.ejemplo.com' },
};
```

| Opción | Por defecto | Qué es |
|---|---|---|
| `app` | `app` | Carpeta de la app, con su `index.html`. |
| `out` | `dist/app` | Dónde se genera la compilación. Se vacía cada vez. |
| `port` | `4200` | Puerto de `npm start`. |
| `host` | `127.0.0.1` | Quién puede entrar: solo este equipo. `0.0.0.0`, toda la red, con la IP. Para entrar con otro nombre que no sea `localhost`, ponlo aquí: los demás se rechazan. |
| `base` | — | [Carpeta del sitio](#en-una-carpeta-del-sitio) donde se publica. |
| `prerender` | `true` | Escribe en el HTML las [pantallas ya pintadas](#pantallas-ya-pintadas). |
| `sourcemap` | `false` | Genera los [mapas de código](#mapas-de-código). |
| `proxy` | `/api` a `http://localhost:3001` | A dónde van las peticiones a [tu API](#proxy). |

La plantilla trae este archivo con `/api` puesto en una API de demostración, `api-demo.mjs`. En el repositorio del framework, esa API responde si no hay nada en el puerto 3001.

Para un solo uso, están las opciones del comando, que tienen preferencia sobre todo lo demás. Los dos guiones de en medio son de npm:

```bash
npm start -- --port 5000 --host 0.0.0.0
npm run build -- --base /mi-app
npm run preview -- --port 5000
```

También valen las variables de entorno `PORT`, `HOST` y `BASE`. `npx uxdriven --help` lo resume.

### `proxy`

El navegador no deja llamar a otro dominio sin permiso de este (CORS). Con `proxy`, `npm start` y `npm run preview` reciben la petición y la reenvían. No depende de ninguna API concreta: tú dices qué rutas y a dónde.

```js
proxy: {
  // Se añade la ruta completa: /api/clientes -> https://api.ejemplo.com/api/clientes
  '/api': 'https://api.ejemplo.com',

  // Una función puede cambiar la petición y devolver la URL completa a la que enviarla...
  '/graphql': (req) => {
    req.headers['x-clave'] = process.env.CLAVE;
    return 'https://otro.ejemplo.com/v2/graphql';
  },

  // ...o responder ella, si todavía no tienes backend.
  '/usuarios': (req, res) => res.end(JSON.stringify([{ nombre: 'Ana' }])),
}
```

Lo que escribas sustituye al valor por defecto; con `proxy: {}` no se reenvía nada. Un WebSocket no necesita proxy: usa su URL completa.

`proxy` solo existe en desarrollo y en la vista previa. En producción, sirve la API desde el mismo dominio o usa su URL completa.

## Errores en pantalla

Con `npm start`, un panel en la parte de abajo de la página muestra lo que falla, con el archivo, la línea y el código:

- Errores de sintaxis, un `import` que no existe o no exporta lo que se pide, y una [librería](#librerías-de-npm) sin instalar. Se revisan al guardar, así que también se ven si la página queda en blanco. Salen además en la terminal.
- Una pantalla mal escrita: un `{{ dato }}` que no existe, una constante con otro nombre, una ruta sin pantalla en una app sin `*`, un [texto](i18n.md) que falta, un [`@click`](javascript.md#click-input-y-change) que nombra una acción que no existe, un `onclick` o un `*ngIf`, un componente escrito como etiqueta, un objeto en un atributo o una plantilla a la que le falta `html`.
- Una acción que falla, y cualquier error o promesa sin capturar.
- Un script o una hoja de estilos que no carga.

`npm start` sirve en `/ux-driven-viewer.js` una versión de desarrollo del script, que avisa de lo que está mal escrito en una plantilla y dice qué poner. La que se publica no lleva esos avisos, y ocupa menos. Lo demás es igual: la seguridad, los errores de las rutas y del JSON, y `errorOccurred`. Si cargas el script tú, usa `ux-driven-viewer.dev.js` mientras desarrollas: está junto al otro, en `dist/elements` y en el paquete `@uxdriven/runtime`.

Se cierra con Esc o con el botón, y desaparece solo al corregir el archivo y guardar. Un formulario con datos inválidos no es un error de programación y no lo abre. Tampoco una petición cancelada, que caduque la sesión de la app ni lo que tu código escriba en la consola. Un error de tu API que ninguna acción captura sí, aunque el usuario ya vea un [aviso](apps.md#cuando-algo-falla): quizá quieras resolverlo.

Solo existe en desarrollo: lo compilado no lo lleva.

## Librerías de npm

Instálala e impórtala por su nombre, en cualquier archivo de la app. No hay nada que configurar: funciona igual con `npm start`, al compilar y en la vista previa.

```bash
npm install swiper
```

```js
// app/screens/fotos.js
import Swiper from 'swiper';
import { Navigation } from 'swiper/modules';

UXDriven.piece('carrusel', (element) => {
  const swiper = new Swiper(element, {
    modules: [Navigation],
    navigation: { nextEl: element.querySelector('.swiper-button-next') },
  });
  return () => swiper.destroy();
});

export const template = `
  <div class="swiper" data-piece="carrusel">
    <div class="swiper-wrapper">
      <div class="swiper-slide">Uno</div>
      <div class="swiper-slide">Dos</div>
    </div>
    <div class="swiper-button-next"></div>
  </div>`;
```

Una librería que toca la página va en una [pieza](piezas.md): se crea y se limpia con la pantalla. Una que solo calcula, como `dayjs`, se usa donde quieras. Una de React, con [`@uxdriven/react`](react.md).

Su CSS va en un `.css` de la app, con `@import` al principio. Las fuentes e imágenes que use van incluidas:

```css
/* app/styles.css */
@import 'swiper/css';
@import 'swiper/css/navigation';
```

Una librería grande se puede descargar solo cuando haga falta:

```js
// app/screens/ventas.js
UXDriven.piece('ventas', async (element) => {
  const { default: Chart } = await import('chart.js/auto');
  const chart = new Chart(element, {
    type: 'bar',
    data: { labels: ['Enero', 'Febrero'], datasets: [{ label: 'Ventas', data: [12, 19] }] },
  });
  return () => chart.destroy();
});

export const template = '<canvas data-piece="ventas"></canvas>';
```

- Se publica solo lo que usas, y la librería de una sola pantalla no la descargan las demás.
- Una de CommonJS da los mismos nombres con `import` y con `await import()`. Solo si los pides con una variable, `import * as x from '…'` y `x[nombre]`, `npm start` puede no conocerlos: usa `await import()`.
- Si falta, la página y la compilación dicen cómo instalarla. Al instalarla o cambiar de versión, `npm start` recarga la página.
- Una librería hecha para Node (`fs`, `path`…) no funciona en el navegador, y el error lo dice.
- Lo que declares en un `<script type="importmap">` de `index.html`, con su URL o con un archivo tuyo, gana a lo instalado.
- El framework no se importa: ya está en la página, en `UXDriven`.
- Si la librería necesita el navegador al cargarse, su pantalla no se escribe [ya pintada](#pantallas-ya-pintadas). Con `await import(...)` dentro de una pieza, sí.
- En las [pruebas](testing.md) con Node, los `import` de una librería los resuelve Node.
- Un `<style>` del HTML y un worker tuyo se publican como están: ahí no se puede usar el nombre de una librería.

Un archivo suelto de un paquete (un worker, un `.wasm`, una imagen) no se puede importar. Cópialo a la app y usa su ruta. Con pdf.js:

```bash
npm install pdfjs-dist
cp node_modules/pdfjs-dist/build/pdf.worker.min.mjs app/vendor/
```

```js
import * as pdfjs from 'pdfjs-dist';

pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.mjs', import.meta.url).href;
```

Cópialo otra vez al actualizar el paquete: las dos versiones tienen que ser la misma.

## Compilar

`npm run build` lee los `.html` de la app y, a partir de ellos:

- Une y minifica el JavaScript, con lo que uses de tus [librerías de npm](#librerías-de-npm). **Cada pantalla con `() => import(...)` sigue en su archivo** y se descarga al abrirla; lo que comparten va aparte. `index.html` adelanta la descarga (`modulepreload`) de lo que `index.js` necesita siempre y, con un pequeño script, la de la pantalla de la URL abierta.
- Une y minifica las hojas de estilo, con sus `@import` y las imágenes y fuentes de sus `url()`.
- Pone en el nombre de cada uno un hash de su contenido, lo guarda en `immutable/` y cambia las rutas en el HTML.
- Copia lo demás con su nombre: imágenes, `robots.txt`, datos…
- Publica una sola vez las fuentes de los `url()`: en `immutable/`, y con su nombre solo si algo más las nombra.
- Muestra el tamaño de cada archivo.

Ese script reconoce las rutas escritas como `'/ruta': () => import('./pantalla.js')`; las demás se descargan al abrirlas. Si tu servidor envía una `Content-Security-Policy` que no permite scripts en línea, el navegador lo bloquea y todo funciona igual, sin ese adelanto. Si la política está en un `<meta>`, no se añade.

Las URL externas (un CDN), los comentarios y los scripts en línea sin `import` no se tocan. Un script o una hoja de estilos del HTML que no esté en la carpeta se deja igual, por si lo genera tu servidor, y se avisa. Los archivos ocultos no se publican, salvo `.well-known`, y un `.js` que nadie usa tampoco: se avisa.

Si falta un `<script type="module">`, un `import` o un archivo de un `url()`, o hay un error de sintaxis, la compilación falla, dice dónde y conserva la anterior.

### Pantallas ya pintadas

`npm run build` escribe cada pantalla pública en su HTML, con sus datos iniciales y su título: `/` en `index.html`, `/contacto` en `contacto.html`. Se ve antes de que llegue el JavaScript, y también sin él. Al arrancar, la app sigue con lo que ya está en la página: no parpadea, y se conserva lo escrito. Lo que cambie (un store guardado en el navegador, lo que traiga `load`) se actualiza entonces.

No hay que hacer nada. Hasta que arranca, los enlaces funcionan, un `@click` aún no responde y un formulario no se envía.

La compilación ejecuta tu código en Node, donde no hay `document`, `window` ni `localStorage`. Úsalos en las acciones, no al cargar un archivo ni en una plantilla. `load` no se ejecuta.

Estas pantallas no se escriben, y funcionan como siempre:

- Las que tienen parámetros (`/producto/:id`), `auth`, `roles` o `guard`, y las de `*` y `403`.
- Con un aviso que dice por qué: las que usan el navegador al pintarse, las que tienen pasos, `showIf` o `hideIf`, las que llevan algo que quita el [saneado](security.md) o una etiqueta sin cerrar, y las que se llamarían como un archivo tuyo, que gana.
- Ninguna, también con un aviso, si la app tiene varios idiomas, si la página lleva su `Content-Security-Policy` en un `<meta>` o si `root` no es un `#id`, una `.clase` o una etiqueta de `index.html`.

El CSS que nombre `ux-driven-viewer` también vale antes de arrancar. Un botón con `disableWhen` se desactiva al arrancar.

Para quitarlo: `prerender: false` en `ux.config.mjs`.

### Rutas dentro del JavaScript

Un `import` de un archivo tuyo necesita la ruta exacta, con su extensión, igual que en el navegador: `./stores/carrito.js`. Sin `./` ni `/`, es una [librería de npm](#librerías-de-npm).

Una ruta escrita en un texto, como `<img src="/img/logo.png">`, funciona si la app está en la raíz del sitio. Para que funcione en cualquier carpeta:

```js
export const data = { logo: new URL('../img/logo.png', import.meta.url).href };
export const template = ({ logo }) => html`<img src="${logo}" alt="Mi tienda">`;
```

### En una carpeta del sitio

```bash
npm run build -- --base /mi-app
```

Todas las rutas apuntan a `/mi-app/` y `createApp` lo sabe sin que lo repitas en su opción `base`. Sube el contenido de `dist/app` a esa carpeta. Los enlaces de tus pantallas se siguen escribiendo igual: `<a href="/contacto">`.

### Caché

El nombre de un archivo de `immutable/` cambia cuando cambia su contenido, así que se puede guardar para siempre. El resto, no:

| Archivos | `Cache-Control` |
|---|---|
| `immutable/*` | `public, max-age=31536000, immutable` |
| Los demás, sobre todo `index.html` | `no-cache` |

Es lo que hace `npm run preview`. Activa también la compresión del servidor, mejor con brotli que con gzip: el script del framework pasa de 95 a 82 kB. Al publicar una versión nueva, deja un tiempo los `immutable/` de la anterior: quien tenga la app abierta los pedirá al cambiar de pantalla.

### Mapas de código

Por defecto no se generan, para no publicar tu código con sus comentarios. Con `sourcemap: true` se crea un `.map` junto a cada archivo: el navegador muestra tu código original en las herramientas de desarrollo, y solo lo descarga entonces.

---

[← Volver al índice de documentación](../README.md#documentación)

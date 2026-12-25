# Piezas: tu propio código en un elemento

Para lo que una plantilla no puede hacer: un mapa, un vídeo de YouTube, un `<canvas>`, arrastrar, una librería ajena.

```js
// app/components/mapa.js
const { html, piece } = UXDriven;

piece('mapa', (element, { options, send, signal }) => {
  const mapa = L.map(element).setView([19.43, -99.13], Number(options.zoom));
  mapa.on('click', (event) => send(event.latlng));
  return () => mapa.remove();                   // opcional: al quitarlo
});

export const mapa = ({ zoom, alElegir }) => html`
  <div data-piece="mapa" data-zoom="${zoom}" @change="${alElegir}" style="height: 300px"></div>`;
```

```js
// app/screens/inicio.js
import { mapa } from '../components/mapa.js';
const { html } = UXDriven;

export const data = { zoom: 12, sitio: null };
export const template = ({ zoom, sitio }) => html`
  ${mapa({ zoom, alElegir: 'elegir' })}
  <button type="button" @click="acercar">Acercar</button>
  <p>${sitio ? `Elegiste ${sitio.lat}, ${sitio.lng}` : 'Pulsa en el mapa'}</p>`;
export const actions = {
  elegir({ data, value }) { data.sitio = value; },
  acercar({ data }) { data.zoom += 1; },
};
```

En una pantalla [descrita](components.md#piece) es `{ type: 'piece', name: 'mapa', options: { zoom }, action: 'elegir', class: 'mapa' }`.

`L` es [Leaflet](https://leafletjs.com/), cargado con un `<script>` en `index.html`.

La función recibe su elemento, ya en la página, y:

| | |
|---|---|
| `options` | Sus `data-*`, como texto: `data-zoom` es `options.zoom`. Un objeto va en [`data-props`](#datos-y-actualizaciones). |
| `send(valor)` | Ejecuta la acción de su `@change`, que recibe el valor en `value`. |
| `fail(error)` | Avisa de un error que ocurre más tarde, por ejemplo en un evento. |
| `signal` | Se cancela al quitarlo. Pásalo a `addEventListener` y a `fetch`, y no hay nada que limpiar. |

- **Cuándo se ejecuta**: al aparecer el elemento, en cualquier pantalla, sección o ventana. Si cambia uno de sus `data-*`, se quita y se vuelve a poner, vacío, salvo que tenga [`update`](#datos-y-actualizaciones).
- **Lo que hace se respeta**: lo que crea dentro, y las clases, estilos y atributos que añade, siguen ahí al actualizar la pantalla. Mover una fila con `data-key` no la reinicia.
- **El foco también**: si la pieza lo mueve al montarse, al actualizarse o al limpiarse, ahí se queda. Si no lo toca, sigue donde estaba.
- **Si la plantilla pone algo dentro**, eso es de la plantilla: se actualiza como siempre.
- **`@change` es solo para `send`**: los campos que haya dentro usan el suyo.
- **Si falla**, se avisa como con una acción y lo demás sigue. Puede ser `async`, por ejemplo para descargar una librería con `await import(…)`.
- **En las pruebas en Node y en la compilación** no se ejecuta: el elemento queda vacío.

## Datos y actualizaciones

Para pasar un objeto o una lista, `data-props`. Para no empezar de cero cuando cambian, devuelve `update`:

```js
piece('ventas', (element, { options }) => {
  const chart = new Chart(element, { type: 'bar', data: options.props });
  return {
    update({ props }) { chart.data = props; chart.update(); },
    destroy() { chart.destroy(); },
  };
});
// html`<canvas data-piece="ventas" data-props="${{ labels: data.meses, datasets: data.series }}"></canvas>`
```

- Los dos son opcionales. `update` recibe las `options` nuevas; `destroy` se ejecuta al quitarlo, como la función.
- `data-props` viaja como JSON: una fecha llega como texto, y una función no llega (usa `send`). Un objeto igual al anterior no actualiza nada. Solo ese atributo admite un objeto, y tiene que ser todo su valor.
- En una pieza `async`, lo que cambie antes de que termine le llega a `update` al terminar.

¿Es un componente de React? [`reactPiece`](react.md) lo hace por ti.

## YouTube, Spotify…

Un `<iframe>` escrito en la plantilla se quita [por seguridad](security.md#piezas). En una pieza lo pones tú, y compruebas de dónde viene:

```js
// app/components/video.js
const { html, piece } = UXDriven;
const PERMITIDOS = ['www.youtube-nocookie.com', 'open.spotify.com'];

piece('video', (element, { options }) => {
  const url = new URL(options.url);
  if (url.protocol !== 'https:' || !PERMITIDOS.includes(url.hostname)) throw new Error(`Vídeo no permitido: ${url.hostname}`);
  const marco = document.createElement('iframe');
  marco.src = url.href;
  marco.title = options.titulo;
  marco.allow = 'encrypted-media; fullscreen';
  element.append(marco);
});

export const video = (url, titulo) => html`<div data-piece="video" data-url="${url}" data-titulo="${titulo}"></div>`;
// ${video('https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ', 'Big Buck Bunny')}
// ${video('https://open.spotify.com/embed/track/…', 'La canción')}
```

## Dibujar una firma

```js
// app/components/firma.js
const { html, piece } = UXDriven;

piece('firma', (element, { send, signal }) => {
  const lienzo = document.createElement('canvas');
  const lapiz = lienzo.getContext('2d');
  element.append(lienzo);
  lienzo.style.touchAction = 'none';            // con el dedo dibuja, no mueve la página

  lienzo.addEventListener('pointerdown', (event) => {
    lienzo.setPointerCapture(event.pointerId);
    lapiz.beginPath();
    lapiz.moveTo(event.offsetX, event.offsetY);
  }, { signal });
  lienzo.addEventListener('pointermove', (event) => {
    if (!event.buttons) return;
    lapiz.lineTo(event.offsetX, event.offsetY);
    lapiz.stroke();
  }, { signal });
  lienzo.addEventListener('pointerup', () => send(lienzo.toDataURL()), { signal });
});

export const firma = (alFirmar) => html`<div data-piece="firma" @change="${alFirmar}"></div>`;
```

## Al pasar el ratón

Para cambiar el aspecto basta CSS (`:hover`). Para ejecutar una acción:

```js
// app/components/asomar.js
const { piece } = UXDriven;

piece('asomar', (element, { send, signal }) => {
  element.addEventListener('pointerenter', () => send(true), { signal });
  element.addEventListener('pointerleave', () => send(false), { signal });
});
// <li data-key="${disco.id}" data-piece="asomar" @change="asomar(${disco.id})">${disco.nombre}</li>
// asomar({ data, value }, id) { data.visto = value ? id : null; }
```

## Desde el JSON de un servidor

Puede usar `data-piece` con una pieza que tú registraste, nunca traer una suya. Sus `data-*` también vienen del servidor: compruébalos, sobre todo las URLs. Ver [Seguridad](security.md#piezas).

---

[← Volver al índice de documentación](../README.md#documentación)

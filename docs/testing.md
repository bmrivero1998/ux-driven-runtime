# Probar tu app

`@uxdriven/runtime/testing` sirve con cualquier ejecutor de pruebas: el de Node (`node:test`), Vitest, Jest…

| Qué pruebas | Dónde funciona |
|---|---|
| Acciones, stores y servicios | **Node**, sin navegador ni nada que instalar. |
| Una pantalla, con `renderScreen` | Un navegador, o **jsdom**. [happy-dom no](#qué-funciona-en-cada-entorno). |
| La app completa: rutas, menú, estilos | Un navegador, con [Playwright](https://playwright.dev/) o similar, sobre `npm run preview`. |

En un proyecto creado con `npm create @uxdriven`, `npm test` ejecuta con Node todos los `*.test.js`; la tienda trae un ejemplo en `app/tests/`. Los archivos `*.test.js` y `*.spec.js` no se publican con la app.

## La lógica, sin navegador

```js
// app/tests/tienda.test.js
import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createContext, mockDialogs, mockHttp, reset, waitFor } from '@uxdriven/runtime/testing'; // el primero
import * as carritoController from '../controllers/carrito.js';
import * as contactoController from '../controllers/contacto.js';
import * as entrarController from '../controllers/entrar.js';
import * as contacto from '../screens/contacto.js';
import { carrito } from '../stores/carrito.js';
import { visita } from '../stores/visita.js';

afterEach(reset);

test('comprar vacía el carrito, pero solo si se termina', async () => {
  carrito.agregar({ id: '1', nombre: 'Café', precio: 120 });

  mockDialogs({ modal: undefined }); // cierra la ventana sin terminar
  await carritoController.comprar();
  assert.equal(carrito.total, 1);

  const { toasts } = mockDialogs({ modal: { pago: 'Tarjeta' } });
  await carritoController.comprar();
  assert.equal(carrito.total, 0);
  assert.equal(toasts[0].type, 'success');
});

test('enviar el formulario de contacto lleva a "gracias"', async () => {
  const context = createContext({ data: contacto.data, values: { nombre: 'Ana' } });
  const envio = contactoController.submit(context);
  assert.equal(context.data.estado, 'Enviando…');
  await envio;
  assert.equal(visita.nombre, 'Ana');
  assert.deepEqual(context.visited, ['/gracias']);
});

test('un servicio, sin su servidor', async () => {
  const { requests } = mockHttp({
    'GET /productos/:id': ({ params }) => ({ id: params.id, nombre: 'Café' }),
    'POST /productos': () => Response.json({ message: 'Ya existe.' }, { status: 409 }),
  });
  const { http } = UXDriven;
  assert.deepEqual(await http.get('/productos/7'), { id: '7', nombre: 'Café' });
  await assert.rejects(http.post('/productos', { nombre: 'Café' }), { status: 409, message: 'Ya existe.' });
  assert.deepEqual(requests[1].body, { nombre: 'Café' });
});

test('entrar con una contraseña que no es: el error sale en su campo', async () => {
  mockHttp({ 'POST /login': () => Response.json({ message: 'No es correcta.' }, { status: 401 }) });
  UXDriven.session.configure({ login: '/login' });
  const context = createContext({ values: { correo: 'ana@ejemplo.com', clave: 'mal' } });
  await entrarController.submit(context);
  assert.deepEqual(context.fieldErrors, { clave: 'No es correcta.' });
});

test('esperar a un store que cambia después', async () => {
  setTimeout(() => carrito.agregar({ id: '1', nombre: 'Café', precio: 120 }), 20);
  await waitFor(() => carrito.total === 1);
});
```

Importa `@uxdriven/runtime/testing` **antes** que los archivos de tu app: crea el `UXDriven` que ellos usan. En Node, tu `package.json` necesita `"type": "module"`.

Si la app tiene [idiomas](i18n.md), configúralos al principio del archivo:

```js
import es from '../idiomas/es.js';
await UXDriven.i18n.configure({ locale: 'es', messages: { es } });
```

Un archivo que importa `/ux-driven-viewer.en.js` no se puede usar en Node: es una ruta del navegador. Deja en `idiomas/en.js` solo tus textos y añade los del framework en `index.js`:

```js
en: async () => ({
  ...(await import('./idiomas/en.js')).default,
  ux: (await import('/ux-driven-viewer.en.js')).default,
}),
```

## Una pantalla

`renderScreen` la abre en la página, como `createApp` pero sin rutas. Este ejemplo usa Vitest con jsdom y Testing Library (`npm install -D vitest jsdom @testing-library/dom`; se ejecuta con `npx vitest run app/tests/contacto.test.js`):

```js
// app/tests/contacto.test.js
// @vitest-environment jsdom
import { afterEach, expect, test } from 'vitest';
import { within } from '@testing-library/dom';
import '@uxdriven/runtime'; // el widget
import { mockDialogs, renderScreen, reset, waitFor } from '@uxdriven/runtime/testing';
import * as carritoScreen from '../screens/carrito.js';
import * as contacto from '../screens/contacto.js';
import { carrito } from '../stores/carrito.js';

afterEach(reset);

test('contacto: con errores no se envía', async () => {
  const { click, fill, element, errors, visited } = await renderScreen(contacto);
  await click('submit');
  expect(errors).toHaveLength(1);

  await fill({ nombre: 'Ana', correo: 'ana@ejemplo.com', mensaje: 'Hola' });
  await click('submit');
  expect(within(element).getByRole('status').textContent).toBe('Enviando…');
  await waitFor(() => visited.includes('/gracias'));
});

test('quitar un producto del carrito', async () => {
  carrito.agregar({ id: '1', nombre: 'Café', precio: 120 });
  carrito.agregar({ id: '2', nombre: 'Taza', precio: 90 });
  mockDialogs({ confirm: true });

  const { click, element } = await renderScreen(carritoScreen, { stores: { carrito } });
  await click('quitar', { id: '2' });
  await waitFor(() => !element.textContent.includes('Taza'));
  expect(element.textContent).toContain('Total: $120');
});
```

Para buscar por etiqueta, rol o texto usa Testing Library con `within(element)`, o `querySelector`: el widget no usa Shadow DOM.

## Funciones

| Función | Qué hace |
|---|---|
| `createContext({ data, values, params, route… })` | Lo que recibe una acción. Copia `data`. Lo que la acción pidió queda en `visited` (rutas de `go`), `closedWith` (lo que pasó a `close`), `fieldErrors` (su último `setErrors`), `fieldValues` (lo que escribió con `setValues`) y `resets` (los valores de cada `reset`). Para probar una cancelación, pasa tu `signal`. |
| `mockHttp(rutas, config?)` | Responde a `UXDriven.http` y a los clientes de `createHttp`. Cada respuesta es un dato (JSON), una `Response` o una función que recibe `{ method, url, params, query, body, headers }`. Si la función lanza un error, es como no tener conexión. Devuelve `requests`. Una petición sin respuesta falla y dice cuál es. |
| `mockDialogs({ confirm, modal })` | Responde por el usuario, con un valor o una función. Devuelve `toasts` y `confirms`. |
| `waitFor(fn, { timeout })` | Espera a que `fn` devuelva algo verdadero, 1 segundo por defecto. Con aserciones, termina con `return true`. |
| `renderScreen(pantalla, { data, route, stores })` | Abre la pantalla. Devuelve `element`, `fill`, `click`, `errors`, `visited` y `closedWith`. |
| `reset()` | Devuelve los stores a sus datos iniciales y el idioma al configurado, borra las sesiones y quita pantallas, ventanas, avisos, respuestas y configuración de `http`. |

- La acción [`scroll`](javascript.md#al-desplazar-la-página) recibe la posición después del contexto: `scroll(createContext({ data }), 500)`. Lo que cambió está en el `data` de ese contexto.
- `mockHttp` sustituye la configuración de `http`. Si tus servicios dependen de ella, pásala: `mockHttp({ ... }, { parse: 'data' })`. No interviene en un `fetch` directo.
- Las rutas de `mockHttp` van sin `baseUrl`, y `*` vale por cualquier texto: `'GET *productos.json'`. Para otro servidor, la dirección completa: `'GET https://otra.com/v1/precios'`.
- Las de un cliente de [`createHttp`](http.md#varias-apis) llevan su `baseUrl`: `'GET https://pagos.ejemplo.com/saldo'` o `'GET /api/rh/saldo'`. Usan su propia configuración, y a uno con su propio `fetch` le responde ese.
- En una prueba, la sesión de un cliente empieza cerrada y sin pedir nada, aunque tenga `refresh`, y `reset` la vuelve a dejar así. Entra con `await pagos.session.login(...)` o `await pagos.session.set({ access: 'x', user })`. Para probar que caduca, responde con `Response.json(null, { status: 401 })`.
- `click(acción)` pulsa el botón de esa acción. Entre varios iguales, elige con sus argumentos: `click('borrar', [2])` pulsa `@click="borrar(2)"`. Con un objeto, por sus `data-*`: `click('quitar', { id: 2 })`. `click('submit')` envía el formulario; con varios, di cuál por su `@submit`: `click('guardar', [2])`. Y `click('next_step')` pasa al paso siguiente.
- `fill` rellena en orden y espera a que aparezcan los campos con `showIf`. Con varios formularios, `fill({ titulo: 'Uno' }, 'guardar', [2])` rellena el de `@submit="guardar(2)"`. Un archivo se pasa como `new File(...)`, y un grupo de casillas, como la lista de las marcadas.
- `reset` no olvida los componentes, validadores y acciones registrados: cada archivo los registra una sola vez, al importarse.

## Qué funciona en cada entorno

Comprobado con Vitest 5, jsdom 31 y happy-dom 21:

- **jsdom**: pintar, formularios, validación, `showIf`, acciones, stores, sesión y avisos. No tiene `<dialog>`: usa `mockDialogs` para `confirm` y `modal`. Tampoco calcula tamaños ni posiciones.
- **jsdom con `node:test`**: evítalo. Los eventos de Node y los de jsdom se mezclan y el widget falla. Vitest prepara el entorno entero. Usa un solo ejecutor: con Vitest, cambia también `node:test` por `vitest` en `carrito.test.js`.
- **Jest**: con módulos (`NODE_OPTIONS=--experimental-vm-modules`) y, para las pantallas, el entorno `jest-fixed-jsdom`. Al suyo, `jest-environment-jsdom`, le faltan `Response` y `structuredClone`.
- **happy-dom**: no sirve por ahora. No deja cambiar el selector de una regla CSS, que es como se limitan los `styles` a su pantalla.
- **Navegador** (Playwright, o el modo navegador de Vitest): todo.

---

[← Volver al índice de documentación](../README.md#documentación)

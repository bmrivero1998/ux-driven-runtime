# Avisos y ventanas

Tres funciones para hablar con el usuario desde la lógica, por ejemplo desde un [controlador](apps.md#dónde-va-la-lógica). Funcionan en cualquier página que cargue `ux-driven-viewer.js`, con o sin `createApp`.

| Función | Para qué |
|---|---|
| [`UXDriven.toast`](#toast) | Informar sin interrumpir: "Guardado". |
| [`UXDriven.confirm`](#confirm) | Preguntar sí o no antes de seguir. |
| [`UXDriven.modal`](#modal) | Abrir una pantalla en una ventana: editar, elegir, ver un detalle. |

El texto siempre se muestra como texto, nunca como HTML.

## `toast`

```js
UXDriven.toast('Guardado', { type: 'success' });

UXDriven.toast('Mensaje archivado', {
  action: { text: 'Deshacer', run: () => recuperar(id) },
});
```

| Opción | Qué es |
|---|---|
| `type` | `info` (por defecto), `success` o `error`. |
| `duration` | Milisegundos en pantalla. Por defecto `5000`. Con `0` se queda hasta que lo cierren, que es lo normal en los errores y en los que llevan botón. |
| `action` | Un botón: su `text` y qué hace, `run`. |

Para un error de tu API, el `message` ya está escrito para el usuario:

```js
try {
  await pedidos.cancelar(id);
} catch (error) {
  UXDriven.toast(error.message, { type: 'error' });
}
```

`toast` devuelve una función que lo cierra antes de tiempo:

```js
const cerrar = UXDriven.toast('Sin conexión', { duration: 0 });
addEventListener('online', cerrar, { once: true });
```

El aviso que [muestra la app cuando una acción falla](apps.md#cuando-algo-falla) se cierra solo si la misma acción se repite y termina bien.

No quita el foco y los lectores de pantalla lo anuncian; no lo repitas en un `role="status"` de la pantalla. El tiempo se detiene con el ratón o el foco encima. Se ven tres como mucho, y uno repetido sustituye al anterior. Siguen ahí al cambiar de pantalla.

## `confirm`

```js
export async function borrar({ go }, id) {
  const seguro = await UXDriven.confirm('Se borrará la factura. No se puede deshacer.', {
    title: '¿Borrar la factura?',
    accept: 'Borrar',
    danger: true,
  });
  if (!seguro) return;
  await facturas.borrar(id);
  go('/facturas');
}
```

| Opción | Qué es |
|---|---|
| `title` | Título, si el texto necesita uno. |
| `accept`, `cancel` | Los botones. Por defecto, "Aceptar" y "Cancelar", en el [idioma](i18n.md) de la app. Con `cancel: false` solo queda el primero, para un mensaje que únicamente se acepta. |
| `danger` | Para lo que no se puede deshacer: el botón es rojo y el foco empieza en el de cancelar. |

Devuelve `true` si acepta. La tecla Esc o pulsar fuera es lo mismo que cancelar.

## `modal`

Abre un [archivo de pantalla](javascript.md#archivo-de-pantalla), con sus mismas constantes, en una ventana. Sus acciones reciben además `close`: lo que le pases es lo que recibe quien la abrió.

```js
// controllers/clientes.js
export async function editar({ data }) {
  const cambios = await UXDriven.modal(() => import('../screens/editar-cliente.js'), {
    data: { cliente: data.cliente },
  });
  if (cambios) Object.assign(data.cliente, cambios);
}
```

```js
// screens/editar-cliente.js
const { html } = UXDriven;

export const title = 'Editar a {{ cliente.nombre }}';
export const data = { cliente: {} };
export const fields = { nombre: { label: 'Nombre', required: true } };

export const template = ({ cliente, fields }) => html`
  ${{ ...fields.nombre, value: cliente.nombre }}
  <button type="submit">Guardar</button>
  <button type="button" @click="close">Cancelar</button>
`;

export const actions = {
  submit: ({ values, close }) => close(values),
};
```

- También sin archivo: `UXDriven.modal({ title: 'Tu nombre', components: [ … ], actions: { … } })`.
- Lo que pases en `data` se une al `data` de la pantalla.
- Un objeto que ya esté en el `data` de otra pantalla o en un `store` **se comparte**: si la ventana lo cambia, cambia en los dos sitios. Para poder cancelar, devuelve los cambios con `close`, como en el ejemplo, o pasa una copia: `{ ...data.cliente }`.
- `title` es el título de la ventana. Sin él, la nombra el primer encabezado de la plantilla.
- El foco empieza en el primer campo.
- Un botón con la acción `close` o `cancel` la cierra sin que escribas nada, salvo que exista una acción con ese nombre, de la pantalla o de `UXDriven.action`.
- Si se cancela (Esc, ×, pulsar fuera), devuelve `undefined`. Si el archivo no se puede cargar o su plantilla lanza un error, no se abre nada y la promesa se rechaza.
- Se descarga una a la vez: mientras tanto, pedir otra (un doble clic) devuelve `undefined`.
- `close` solo existe dentro de una ventana. Una pantalla que se use de las dos formas puede comprobarlo: `close ? close(values) : go('/clientes')`.

## Con la navegación

En una [app con rutas](apps.md), la ventana ve lo mismo que la pantalla de debajo: `stores`, `route` y [`session`](session.md). Cambiar de pantalla, con un enlace, con el botón Atrás o con el `go` de sus acciones, cierra las que haya abiertas como si se cancelaran. Si después quien la abrió llama a `go`, ya no tiene efecto: el usuario se queda donde quiso ir.

También las cierra salir de la sesión, o que caduque. Entrar, no: la pantalla de entrar puede ser una ventana (`await session.login(values); close(true)`), salvo sobre una ruta con `guard`, que se vuelve a abrir.

Al cerrar, el foco vuelve al botón que la abrió, aunque la pantalla haya cambiado. Se puede abrir una ventana desde otra.

## Aspecto

Traen un aspecto discreto que cualquier regla de tu CSS puede cambiar sin `!important`:

| Clase | Qué es |
|---|---|
| `.ux-dialog` | La ventana. `.ux-confirm` o `.ux-modal`, según la función; `.ux-dialog::backdrop` es el fondo. |
| `.ux-dialog-title`, `.ux-dialog-body`, `.ux-dialog-actions` | Título, contenido y botones de `confirm`. |
| `.ux-button-primary`, `.ux-button-danger` | El botón que acepta. |
| `.ux-toasts`, `.ux-toast`, `.ux-toast-error`, `.ux-toast-success` | La zona de los avisos y cada aviso. |

```css
.ux-dialog { border-radius: 0; }
.ux-button-primary { background: rebeccapurple; }
.ux-modal:has(.tabla-ancha) { width: 900px; }
```

Las ventanas son claras u oscuras según el `color-scheme` de la página. Si el CSS base de tu framework quita el fondo a todos los botones, como el de Tailwind 3, da uno a `.ux-button-primary` y `.ux-button-danger`.

## Los modales del JSON

`modal-schema` y `modal-endpoint` ([atributos](getting-started.md)) siguen igual: abren un modal descrito en JSON, con las clases de Bootstrap, y avisan con `modalResult`. El foco entra en el primer campo, no sale a la página con el tabulador y vuelve al botón al cerrar; Esc cierra. Si escribes la pantalla en JavaScript, usa `UXDriven.modal`.

---

[← Volver al índice de documentación](../README.md#documentación)

# Bloques listos

Botones, tarjetas, avisos, pestañas, menús, ventanas y más, ya diseñados: en claro y en oscuro, con teclado y lector de pantalla. Son un paquete opcional, y solo llega a tu página lo que importas.

```bash
npm install @uxdriven/ui@beta
```

```js
// app/pages/pago.js
import { Alert, Button, Card } from '@uxdriven/ui';
import { CartIcon } from '@uxdriven/ui/icons';

export const data = { error: '' };

export const components = ({ error }) => [
  Card({
    title: 'Tu pedido',
    children: [error && Alert({ kind: 'danger', text: error }), { type: 'input', name: 'correo', label: 'Correo', required: true }],
    footer: [Button({ text: 'Pagar', icon: CartIcon })],
  }),
];

export const actions = {
  async submit({ data, values }) {
    data.error = 'La tarjeta no tiene saldo.';
  },
};
```

También van dentro de tu HTML: `` html`<div>${Button({ text: 'Pagar', action: 'pay' })}</div>` ``.

En este repositorio, `npm run ui` abre una muestra: cambias las opciones de cada bloque, copias el código y ves un panel de pedidos hecho con ellos.

## Tema

Opcional. Una vez, en `app/index.js`:

```js
import { theme } from '@uxdriven/ui';

theme({ primary: '#7c3aed', radius: 12, dark: 'auto' });
```

| Opción | Qué cambia |
|---|---|
| `primary`, `neutral`, `success`, `warning`, `danger`, `info` | Cada color. El del texto se elige solo, para que se lea. |
| `radius` | Las esquinas: píxeles o una medida de CSS. |
| `font` | La letra. Sin ella, la del sistema. |
| `dark` | `true`, `false` o `'auto'`, lo que prefiera cada persona. Sin ella, el `color-scheme` de tu página. |

Solo afecta a estos bloques, no al resto de la página. Puedes llamarla otra vez para cambiarlo, por ejemplo con un botón de modo oscuro.

`theme` crea variables de CSS (`--ux-ui-primary`, `--ux-ui-radius`…). Para retocar un bloque concreto, ponle una clase tuya: `Button({ text: 'Pagar', class: 'mi-boton' })`.

## Iconos

Los de [Lucide](https://lucide.dev/icons), con `Icon` al final: `shopping-cart` es `ShoppingCartIcon`. Algunos tienen además un nombre más corto: `CartIcon`, `CloseIcon`, `EditIcon` y `DeleteIcon`.

Miden lo que la letra y toman su color. Uno tuyo es un objeto: `{ name: 'logo', body: '<path d="…"/>' }`, dibujado en un cuadro de 24 × 24.

## Desde tu servidor

En `app/index.js`, di qué bloques e iconos puede usar un JSON:

```js
import { Button, Card } from '@uxdriven/ui';
import { CartIcon } from '@uxdriven/ui/icons';

UXDriven.use(Card, Button, CartIcon);
```

```json
{ "type": "ui-card", "title": "Tu pedido", "footer": [
  { "type": "ui-button", "text": "Pagar", "icon": "cart", "action": "pay", "params": { "id": 7 } }
] }
```

Se llaman `ui-` y su nombre en minúsculas: `ui-button`, `ui-card`, `ui-tabs`, `ui-dialog`… También van dentro de los `items` de otro. Los iconos, como en Lucide, o por su nombre corto. Si falta permitir uno, un aviso en la consola dice cuál.

## Opciones

En todos: `class`, tus clases. Los colores son `primary`, `neutral`, `success`, `warning`, `danger` e `info`; los tamaños, `small`, `medium` y `large`; y las variantes, `solid`, `soft`, `outline` y `ghost`. Un valor que no existe se avisa en la consola, y se usa el de siempre.

### Button

| Opción | Qué hace |
|---|---|
| `text` | Lo que dice. |
| `action`, `params` | La acción que ejecuta y lo que recibe en `params`, como texto. Mientras corre una acción `async`, se ve ocupado. |
| `href` | A dónde lleva: entonces es un enlace. |
| `icon`, `iconPosition` | Un icono, `'start'` (delante) o `'end'`. |
| `label` | Su nombre para quien no lo ve. **Obligatorio** si solo lleva un icono. |
| `color`, `variant`, `size` | Por defecto `primary`, `solid` y `medium`. |
| `block` | Ocupa todo el ancho. |
| `disabled`, `loading` | Apagado, u ocupado con su indicador. |

Sin `action` ni `href`, valida y envía el formulario.

### Card

| Opción | Qué hace |
|---|---|
| `title`, `subtitle` | El encabezado. |
| `image` | `{ src, alt }`, arriba y de lado a lado. |
| `children` | Lo que lleva dentro: otros bloques, componentes o textos. |
| `footer` | Una lista, abajo: sus botones. |
| `padding` | `none`, `small`, `medium` (por defecto) o `large`. |

### Tag

| Opción | Qué hace |
|---|---|
| `text` | **Obligatorio.** |
| `color`, `variant`, `size` | Por defecto `neutral`, `soft` y `medium`. |
| `icon` | Un icono, delante. |

### Alert

| Opción | Qué hace |
|---|---|
| `kind` | `info` (por defecto), `success`, `warning` o `danger`. Los dos últimos se leen en voz alta enseguida. |
| `title`, `text`, `children` | Lo que dice. |
| `icon` | Otro en lugar del suyo; `false` lo quita. |
| `closable` | Con un botón que lo cierra. |
| `action` | Con `closable`, tu acción para cerrarlo. Sin ella, se oculta solo. |

Para un aviso que aparece un momento y se va, usa [`toast`](dialogs.md).

### Switch

Es un campo: su valor, `true` o `false`, llega en `values`.

| Opción | Qué hace |
|---|---|
| `name` | **Obligatorio.** Su nombre en `values`. |
| `label`, `help` | Lo que enciende, y una explicación debajo. |
| `value` | Encendido al empezar. |
| `disabled`, `size` | No se puede cambiar; su tamaño. |
| `required`, `messages`, `showIf`, `hideIf` | Como en [los demás campos](components.md#opciones-de-todos-los-campos). |

### Tabs

```js
Tabs({ label: 'Pedidos', items: [
  { title: 'Abiertos', badge: 4, children: [...] },
  { title: 'Entregados', children: [...] },
] })
```

| Opción | Qué hace |
|---|---|
| `items` | **Obligatorio.** Cada pestaña: `title`, `children` y, si quieres, `icon`, `badge` (un número o un texto corto), `disabled` e `id`. |
| `label` | De qué son, para quien no las ve. |
| `variant` | `line` (por defecto) o `soft`. |
| `value` | La abierta: su `id`, o su posición desde 0. Al cambiarla en tus datos, se abre esa. |
| `action` | Recibe en `value` la que se abre: su `id` o, si no tiene, su posición. |

La abierta sigue abierta al cambiar los datos. Si añades, quitas u ordenas pestañas, ponles `id`: así se sabe cuál es cuál.

Las cerradas siguen en la página: sus campos conservan lo escrito y se envían con los demás. Si uno está mal, se abre su pestaña.

### Accordion

| Opción | Qué hace |
|---|---|
| `items` | **Obligatorio.** Cada parte: `title`, `children` y, si quieres, `icon`, `open` (abierta al empezar), `disabled` e `id`. |
| `multiple` | Admite varias abiertas. Sin ella, abrir una cierra la otra. |

Lo que abre cada persona se conserva, y sus campos se comportan como en `Tabs`.

### Menu

```js
Menu({ text: 'Acciones', items: [
  { text: 'Editar', icon: EditIcon, action: 'edit', params: { id: 7 } },
  { divider: true },
  { text: 'Borrar', danger: true, action: 'remove', params: { id: 7 } },
] })
```

| Opción | Qué hace |
|---|---|
| `items` | **Obligatorio.** Cada opción: `text`, con `action` y `params` o con `href`, y si quieres `icon`, `danger` y `disabled`. También `{ divider: true }`, una línea, y `{ heading: 'Pedido' }`, un título. |
| `text`, `icon` | Lo que se ve en el botón. |
| `label` | Su nombre para quien no lo ve. **Obligatorio** si solo lleva un icono. |
| `color`, `variant`, `size` | Por defecto `neutral`, `outline` y `medium`. |
| `align` | Con qué lado del botón se alinea la lista: `start` (por defecto) o `end`. |

La lista nunca se sale de la pantalla ni la recorta lo que la rodea.

### Dialog

Una ventana que tus datos abren y cierran:

```js
export const data = { isEditing: false };

export const components = ({ isEditing }) => [
  Button({ text: 'Editar', action: 'edit' }),
  Dialog({ open: isEditing, title: 'Editar', closeAction: 'stopEditing' }, 'Lo que quieras dentro'),
];

export const actions = {
  edit({ data }) { data.isEditing = true; },
  stopEditing({ data }) { data.isEditing = false; },
};
```

| Opción | Qué hace |
|---|---|
| `open` | Si está abierta. Cerrada, lo de dentro no está en la página: al abrirla empieza de nuevo. |
| `title` | **Obligatorio.** |
| `children` | Lo que lleva dentro. |
| `footer` | Una lista, abajo y siempre a la vista: sus botones. |
| `size` | `small`, `medium` (por defecto) o `large`. En un teléfono sale desde abajo, a todo lo ancho. |
| `closeAction` | Lo que se ejecuta al cerrarla con la X, con Escape o pulsando fuera. La cierra tu acción, al cambiar el dato. |
| `closable` | Con `false`, solo la cierran tus botones. |

Si lleva campos, ponlos en su propio formulario, [`<form @submit="save">`](javascript.md#varios-formularios-submit), para que se validen aparte de los de la pantalla.

**¿`Dialog` o [`UXDriven.modal`](dialogs.md)?** `Dialog`, cuando lo de dentro es parte de la pantalla y usa sus datos. `UXDriven.modal`, cuando es otra pantalla en su archivo o tu acción espera la respuesta: `const pedido = await UXDriven.modal(…)`. Para preguntar sí o no, `UXDriven.confirm`. Se pueden abrir unas encima de otras.

### Progress

| Opción | Qué hace |
|---|---|
| `label` | **Obligatorio.** De qué es. |
| `value`, `max` | Cuánto va, y de cuánto (100). Sin `value`, se mueve: no se sabe cuánto falta. |
| `showValue` | Escribe también el porcentaje. |
| `color`, `size` | Por defecto `primary` y `medium`. |

### Avatar

| Opción | Qué hace |
|---|---|
| `name` | **Obligatorio.** De quién es. De aquí salen sus iniciales y su color, siempre el mismo. |
| `src` | Su foto. Si falta o no carga, se ven las iniciales. |
| `size`, `shape` | Por defecto `medium` y `circle`; también `square`. |
| `status` | `online`, `busy` u `offline`: un punto, que también se lee. |

### Spinner

| Opción | Qué hace |
|---|---|
| `label` | Lo que se lee a quien no lo ve. Por defecto, «Cargando». |
| `size`, `color` | Por defecto `medium` y `primary`. |

Los textos propios de los bloques («Cerrar», «Cargando», «En línea»…) salen en [el idioma de tu app](i18n.md).

## Navegadores

Los mismos que el framework: Chrome y Edge 105, Firefox 115 y Safari 16.4, o posteriores. En los que no tienen `light-dark()` (anteriores a Chrome 123, Firefox 120 y Safari 17.5), el modo oscuro solo llega con `dark` en el tema, no con el `color-scheme` de la página.

---

[← Volver al índice de documentación](../README.md#documentación)

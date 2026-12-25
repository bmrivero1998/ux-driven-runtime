# Bloques listos

Botón, tarjeta, etiqueta, aviso e interruptor, ya diseñados: en claro y en oscuro, con teclado y lector de pantalla. Son un paquete opcional, y solo llega a tu página lo que importas.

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

En este repositorio, `npm run ui` abre una muestra: cambias las opciones de cada bloque y copias el código.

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

Se llaman `ui-` y su nombre: `ui-button`, `ui-card`, `ui-tag`, `ui-alert` y `ui-switch`. Los iconos, como en Lucide, o por su nombre corto. Si falta permitir uno, un aviso en la consola dice cuál.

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

## Navegadores

Los mismos que el framework: Chrome y Edge 105, Firefox 115 y Safari 16.4, o posteriores. En los que no tienen `light-dark()` (anteriores a Chrome 123, Firefox 120 y Safari 17.5), el modo oscuro solo llega con `dark` en el tema, no con el `color-scheme` de la página.

---

[← Volver al índice de documentación](../README.md#documentación)

# Autocompletado y tipos

`@uxdriven/runtime` trae los tipos de `UXDriven` y de `<ux-driven-viewer>`. Tu editor completa y explica las funciones aunque escribas JavaScript.

En un proyecto creado con la plantilla ya está listo: lo activa `jsconfig.json`.

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ES2022",
    "moduleResolution": "bundler",
    "strict": false,
    "noImplicitThis": true,
    "types": ["@uxdriven/runtime"]
  }
}
```

`types` hace visible el `UXDriven` global, `strict: false` evita que un arreglo vacío (`pedidos: []`) quede sin tipo útil, y `noImplicitThis` completa `this` en los [stores](state.md). Si cargas el widget con una etiqueta `<script>`, instala el paquete solo para el editor: `npm install -D @uxdriven/runtime`.

## Extensión de VS Code

Con la extensión no hace falta ningún comentario: completa los datos, campos, stores y acciones de cada pantalla, y además el HTML, los atributos y los nombres de `@click="…"` dentro de `` html`...` ``.

Todavía no está en la tienda de VS Code. Se instala desde su archivo:

```bash
npm run build:vscode     # en este repositorio: crea dist/uxdriven-0.1.0.vsix
code --install-extension dist/uxdriven-0.1.0.vsix
```

También desde VS Code: **Extensiones → ··· → Instalar desde VSIX**. El proyecto necesita `npm install`, y la pantalla debe estar en `screens/` y sus acciones en la propia pantalla o en `controllers/`, con el mismo nombre.

Lo que sigue es para otros editores, o para que además se revisen los errores.

## En los archivos de pantalla

`UXDriven.` se completa solo. En lo que exporta una pantalla, un comentario le dice al editor qué es:

```js
// screens/contacto.js
export const data = { estado: '' };

/** @satisfies {UXDriven.Fields} */
export const fields = {
  correo: { label: 'Correo', type: 'email', required: true },
};

/** @type {UXDriven.Template<typeof data, typeof import('../stores/carrito.js'), typeof fields>} */
export const template = ({ estado, fields, carrito }) => UXDriven.html`...`;

export * as actions from '../controllers/contacto.js';
```

```js
// controllers/contacto.js
/** @param {UXDriven.ContextOf<typeof import('../screens/contacto.js')>} context */
export async function submit({ data, values, go }) {
  data.estado = 'Enviando…'; // completa `data.estado` y `values.correo`
}
```

Con la acción `scroll`, anota también la posición: `@param {number} y`. Dentro de `Actions` ya se sabe.

| Tipo | Para |
|---|---|
| `Fields` | `fields`. Con `@satisfies`, el editor recuerda además qué campos hay. |
| `FieldsFunction<typeof data>` | `fields` como función, para [traducir](i18n.md) las etiquetas. También con `@satisfies`. |
| `Template<typeof data, Stores, typeof fields>` | La función `template`. Todos son opcionales: escribe `{}` en el que no uses. `Stores` es lo que exporta el archivo de tus stores. |
| `Components<typeof data, Stores, typeof fields>` | La función `components`. Los mismos tipos que en `Template`. Una lista fija: `UIComponent[]`. |
| `ContextOf<typeof import('...')>` | Lo que recibe una acción, con los `data` y `fields` de esa pantalla. |
| `Actions<typeof data, typeof fields>` | `actions`, si las escribes en la propia pantalla. |
| `Validate<typeof data, Stores, typeof fields>` | La función [`validate`](javascript.md#validar-el-formulario-entero). Los mismos tipos que en `Template`. |
| `ActionContext<Data>` | Lo que recibe una acción que sirve a varias pantallas. |
| `AppConfig`, `HttpConfig`, `SessionConfig`, `I18nConfig` | La configuración, si la tienes en otro archivo. |
| `Messages` | Los textos de un idioma. |
| `Piece` | La función de una [pieza](piezas.md), si no la escribes dentro de `UXDriven.piece(…)`. |

También se pueden importar: `@type {import('@uxdriven/runtime').Fields}`. El paquete solo exporta tipos: las funciones están en el global `UXDriven`.

## Que además avise de los errores

El editor completa, pero no marca errores. Para que lo haga añade `"checkJs": true` a `jsconfig.json`, o `// @ts-check` al principio de un archivo. Entonces `fields` necesita su comentario.

## TypeScript

```ts
import type { ActionContext, Fields } from '@uxdriven/runtime';

interface Producto { id: string; nombre: string }
const productos = await UXDriven.http.get<Producto[]>('/productos');

const viewer = document.querySelector('ux-driven-viewer');
viewer?.addEventListener('formSubmit', ({ detail }) => console.log(detail));
```

`npm start` sirve los archivos tal cual: si escribes `.ts`, compílalos antes con tu herramienta.

---

[← Volver al índice de documentación](../README.md#documentación)

# Componentes de React

Para usar una librería de React en una pantalla, sin convertir tu app a React. Es un paquete aparte y opcional.

```bash
npm install @uxdriven/react@beta react react-dom react-day-picker
```

```js
// app/components/calendar.js
import { reactPiece } from '@uxdriven/react';
import { DayPicker } from 'react-day-picker';

reactPiece('calendar', DayPicker, ({ props, send }) => ({
  ...props,
  mode: 'single',
  selected: props.selected && new Date(props.selected),
  onSelect: send,
}));
```

```js
// app/screens/agenda.js
import '../components/calendar.js';
const { html } = UXDriven;

export const data = { day: undefined };
export const template = ({ day }) => html`
  <div data-piece="calendar" data-props="${{ selected: day, showOutsideDays: true }}" @change="chooseDay"></div>
  <p>${day ? day.toLocaleDateString() : 'Elige un día'}</p>`;
export const actions = {
  chooseDay({ data, value }) { data.day = value; },
};
```

`reactPiece(nombre, Componente, toProps)` registra una [pieza](piezas.md). La tercera función devuelve las props del componente y recibe:

| | |
|---|---|
| `props` | Lo que pusiste en `data-props="${{ … }}"`. |
| `options` | Todos sus `data-*`, como texto. |
| `send(valor)` | Ejecuta la acción de su `@change`, que recibe el valor en `value`. |

Sin ella, el componente recibe `{ ...props, onChange: send }`.

- **Al cambiar los datos** se actualiza, y conserva su estado. Al irse de la pantalla se desmonta.
- **`data-props` viaja como JSON**: una fecha llega como texto, y una función no llega. Pónselas en `toProps`, como `selected` y `onSelect`.
- **`send` pasa solo el primer argumento**, tal cual: un evento llega como evento. Para otra cosa, `onChange: (event, option) => send(option.id)`.
- **Si falla al pintar**, se avisa como con una acción y lo demás sigue. Vuelve a intentarlo cuando cambian sus datos.
- **Su CSS** va en un `.css` de la app: `@import 'react-day-picker/style.css';`. Ver [Librerías de npm](tools.md#librerías-de-npm).
- **En el HTML ya pintado y en las pruebas con Node** queda vacío.

## Límites

- **React pesa**: unos 70 kB con gzip, más la librería. Importa la pieza solo en las pantallas que la usan: las demás no lo descargan. Antes, mira si la librería tiene una versión sin React.
- **Cada pieza es un React aparte**: no comparten contexto. Un `Provider` (tema, idioma) va dentro del componente que registras.
- **Un campo de texto** cuyo `value` venga de `data-props` mueve el cursor al final al escribir en medio. Usa `defaultValue`, o un [campo de la plantilla](javascript.md).
- **No hay `.jsx`**: ni `npm start` ni la compilación lo aceptan. Escribe tus componentes con `createElement`:

```js
import { createElement as h } from 'react';
import { Line, LineChart, XAxis } from 'recharts';

const Sales = ({ rows }) => h(LineChart, { width: 400, height: 200, data: rows }, h(XAxis, { dataKey: 'month' }), h(Line, { dataKey: 'total' }));
reactPiece('sales', Sales);
// <div data-piece="sales" data-props="${{ rows: data.rows }}"></div>
```

O compílalos tú, con los `.jsx` fuera de `app/`, e importa el resultado (`app/react/Sales.js`):

```bash
npx esbuild jsx/*.jsx --outdir=app/react --jsx=automatic
```

Si la plantilla te la da un servidor, elige las props una a una en lugar de `...props`: ver [Seguridad](security.md#piezas).

## Angular

Un componente de Angular exportado con [Angular Elements](https://angular.dev/guide/elements) es una etiqueta propia, y se puede crear dentro de una [pieza](piezas.md):

```js
UXDriven.piece('chart', (element, { options, send }) => {
  const chart = document.createElement('my-chart');
  const update = ({ props }) => Object.assign(chart, props);
  update(options);
  chart.addEventListener('selected', (event) => send(event.detail));
  element.append(chart);
  return { update };
});
```

**No está probado** con Angular: es lo que debería funcionar, porque es un elemento normal.

---

[← Volver al índice de documentación](../README.md#documentación)

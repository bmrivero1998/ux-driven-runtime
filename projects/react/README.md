# @uxdriven/react

Usa un componente de React en una pantalla de [UXDriven](../../README.md), con una línea.

```bash
npm install @uxdriven/react@beta react react-dom
```

```js
import { reactPiece } from '@uxdriven/react';
import { DayPicker } from 'react-day-picker';

reactPiece('calendar', DayPicker, ({ props, send }) => ({ ...props, mode: 'single', onSelect: send }));
```

```html
<div data-piece="calendar" data-props="${{ showOutsideDays: true }}" @change="chooseDay"></div>
```

Ocupa menos de 1 kB; React es aparte. Usa la misma versión que `@uxdriven/runtime`.

Guía: [Componentes de React](../../docs/react.md).

## Licencia

MIT

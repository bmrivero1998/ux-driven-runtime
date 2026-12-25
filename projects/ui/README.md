# @uxdriven/ui

Bloques listos para [UXDriven](../../README.md): botones, tarjetas, avisos, pestañas, menús, ventanas y más, con iconos, tema y modo oscuro.

```bash
npm install @uxdriven/ui@beta
```

```js
import { Button, Card } from '@uxdriven/ui';
import { CartIcon } from '@uxdriven/ui/icons';

export const components = () => [
  Card({ title: 'Tu pedido', footer: [Button({ text: 'Pagar', icon: CartIcon, action: 'pay' })] }),
];
```

Solo llega a tu página lo que importas. Usa la misma versión que `@uxdriven/runtime`.

Guía: [Bloques listos](../../docs/ui.md).

## Licencia

MIT. Los iconos son de [Lucide](https://lucide.dev), con licencia ISC: ver `LICENCIAS-DE-TERCEROS.txt`.

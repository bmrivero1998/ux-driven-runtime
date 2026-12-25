# @uxdriven/create

Crea una app con [UXDriven](../../README.md). Requiere Node 20 o superior.

```bash
npm create @uxdriven@beta mi-app
cd mi-app
npm install
npm start
```

Sigue con [Lo básico](../../docs/lo-basico.md).

También con `pnpm create @uxdriven@beta mi-app`, `yarn create @uxdriven@beta mi-app`, `bun create @uxdriven@beta mi-app` o `npx @uxdriven/create@beta mi-app`. Con `.`, se crea en la carpeta actual, que debe estar vacía.

| Plantilla | Qué trae |
|---|---|
| `minima` | Una sola pantalla: una lista y un formulario. Es la de por defecto. |
| `tienda` | Varias pantallas, carrito, formularios, sesión y una API de demostración. |

```bash
npm create @uxdriven@beta mi-app -- --template tienda
```

Solo copia archivos: no instala nada, no usa la red ni envía datos.

## Licencia

MIT

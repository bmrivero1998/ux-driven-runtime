# @uxdriven/create

Crea una app con [UXDriven](../../README.md). Requiere Node 20 o superior.

```bash
npm create @uxdriven mi-app
cd mi-app
npm install
npm start
```

En PowerShell, entre comillas: `npm create "@uxdriven" mi-app`.

También con `pnpm create @uxdriven mi-app`, `yarn create @uxdriven mi-app`, `bun create @uxdriven mi-app` o `npx @uxdriven/create mi-app`. Con `.`, se crea en la carpeta actual, que debe estar vacía.

| Plantilla | Qué trae |
|---|---|
| `tienda` | Varias pantallas, carrito, formularios, sesión y una API de demostración. Es la de por defecto. |
| `minima` | Una sola pantalla. |

```bash
npm create @uxdriven mi-app -- --template minima
```

Solo copia archivos: no instala nada, no usa la red ni envía datos.

## Licencia

MIT

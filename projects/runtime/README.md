# @uxdriven/runtime

**UXDriven: tú describes la pantalla, él la pinta.**

```js
export const data = { nombre: 'Ana' };
export const components = [
  { type: 'text', as: 'h1', text: 'Hola, {{ nombre }}' },
  { type: 'input', name: 'correo', label: 'Tu correo', inputType: 'email', required: true },
  { type: 'button', text: 'Enviar' },
];
```

La describes tú en un archivo, o tu servidor en JSON. Con rutas, formularios, estado compartido, peticiones, sesión, idiomas y ventanas, en un solo script de 107 kB con gzip.

Este paquete trae:

| | |
|---|---|
| `ux-driven-viewer.js` | El script. |
| `ux-driven-viewer.dev.js` | El mismo, con avisos en la consola para quien escribe las pantallas. Es el que sirve `uxdriven dev`. |
| `uxdriven` | El comando que sirve tu app mientras desarrollas y la compila para publicarla. |
| Tipos | Para que el editor complete `UXDriven`, también en JavaScript. Ver [Autocompletado y tipos](../../docs/types.md). |
| `@uxdriven/runtime/testing` | Herramientas para probar tu app en Node o en un navegador. Ver [Probar tu app](../../docs/testing.md). |
| `@uxdriven/runtime/en` | Los textos del framework en inglés, también en `ux-driven-viewer.en.js`. Ver [Idiomas](../../docs/i18n.md). |

## Una app nueva

```bash
npm create @uxdriven@beta mi-app
```

## En una página que ya tienes

```html
<ux-driven-viewer id="viewer"></ux-driven-viewer>

<script src="https://cdn.jsdelivr.net/npm/@uxdriven/runtime@beta"></script>
<script>
  document.getElementById('viewer').localSchema = {
    components: [{ type: 'text', as: 'h1', text: 'Hola' }],
  };
</script>
```

También en `https://unpkg.com/@uxdriven/runtime@beta`. En producción escribe la versión completa. Con un empaquetador, `import '@uxdriven/runtime'` registra `<ux-driven-viewer>` y publica el global `UXDriven`.

## `uxdriven`

| Comando | Qué hace |
|---|---|
| `uxdriven dev` | Sirve `app/` en http://localhost:4200, recarga la página al guardar y muestra en ella los errores. |
| `uxdriven build` | Genera `dist/app`: archivos estáticos para cualquier servidor. |
| `uxdriven preview` | Sirve `dist/app` como en producción, en http://localhost:4300. |

Con `--port`, `--host` y `--base`, o con un archivo `ux.config.mjs`. Requiere Node 20 o superior. Ver [Herramientas](../../docs/tools.md).

## Documentación

- [Crear una app](../../docs/apps.md)
- [Componentes](../../docs/components.md)
- [Llamar a tu API](../../docs/http.md)
- [Todas las guías](../../README.md#documentación)

## Licencia

MIT. El script incluye DOMPurify, con licencia Apache 2.0: ver `LICENCIAS-DE-TERCEROS.txt`.

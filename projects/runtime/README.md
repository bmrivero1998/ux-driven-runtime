# @uxdriven/runtime

**UXDriven**, un framework de interfaz ligero: pantallas en JavaScript o en JSON, con rutas, formularios, estado compartido, peticiones, sesión, idiomas y ventanas. Un solo script de 100 kB con gzip, sin Angular, React ni Vue.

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
npm create @uxdriven@latest mi-app
```

## En una página que ya tienes

```html
<ux-driven-viewer id="viewer"></ux-driven-viewer>

<script src="https://cdn.jsdelivr.net/npm/@uxdriven/runtime@2"></script>
<script>
  document.getElementById('viewer').localSchema = [
    { id_DocumentHTMLCSS: 'hola', renderType: 'static', htmlComponent: '<h1>Hola</h1>' },
  ];
</script>
```

También en `https://unpkg.com/@uxdriven/runtime@2`. En producción escribe la versión completa. Con un empaquetador, `import '@uxdriven/runtime'` registra `<ux-driven-viewer>` y publica el global `UXDriven`.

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

MIT. El script incluye RxJS y DOMPurify, los dos con licencia Apache 2.0: ver `LICENCIAS-DE-TERCEROS.txt`.

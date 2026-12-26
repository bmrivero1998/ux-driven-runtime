# UXDriven para VS Code

Autocompletado para [UXDriven](https://github.com/bmrivero1998/ux-driven-runtime), sin comentarios de tipos ni configuración:

- **Los datos de tu pantalla**: en `template`, `components`, `validate` y las acciones completa tu `data`, tus `fields`, tus stores y `go`, `values`, `reset`…
- **Lo de dentro de `` html`...` ``**: etiquetas, atributos y `@click`, `@input`, `@change` y `@submit`.
- **Los nombres de tus acciones**: en `@click="…"` y en `action: '…'`, aunque estén en `controllers/`.
- **Colores** en `` html`...` `` y `` css`...` ``.
- **Plantillas**: escribe `ux-pantalla`, `ux-html`, `ux-store` o `ux-componente`.

Necesita `@uxdriven/runtime` instalado en el proyecto: ejecuta `npm install`.

En JavaScript y TypeScript activa las sugerencias también dentro de los textos, para que salgan al escribir en `` html`...` ``. Si no lo quieres, cambia `editor.quickSuggestions` en tus ajustes de cada lenguaje.

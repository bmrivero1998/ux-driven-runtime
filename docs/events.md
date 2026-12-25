# Eventos que emite (`CustomEvent`, `event.detail`)

```js
viewer.addEventListener('ready', (e) => { /* boolean: terminó de cargar */ });
viewer.addEventListener('formSubmit', (e) => { /* data del form al hacer submit válido */ });
viewer.addEventListener('actionTriggered', (e) => {
  // e.detail = { action, sourceId, clickedElement, originalEvent, context: { formValue, formValid } }
});
viewer.addEventListener('errorOccurred', (e) => { /* string con el error; e.code dice de qué tipo es */ });
viewer.addEventListener('modalResult', (e) => { /* data devuelta por un modal al cerrarse */ });
viewer.addEventListener('fileSelected', (e) => {
  // e.detail = { controlName, file, formId, isMultiple }
});
viewer.addEventListener('stepChanged', (e) => {
  // e.detail = { formId, stepId, index, total, direction, completed }
  // Cambio de paso en un formulario de varios pasos. Ver "Formularios de varios pasos".
});
viewer.addEventListener('fileUploadChanged', (e) => {
  // e.detail = { controlName, formId, status: 'uploading' | 'done' | 'error', progress, result?, error? }
  // Avance y resultado de la subida de un campo con fileUploadConfig.uploadUrl. Ver "Subida de archivos".
});
viewer.addEventListener('controlChanged', (e) => {
  // e.detail = { controlName, value, formId, valid, invalid, dirty, touched, pending, errors }
  // Se dispara por CADA campo, en CADA cambio de valor o de estado.
});
viewer.addEventListener('formStateChanged', (e) => {
  // e.detail = { value, valid, invalid, dirty, pristine, touched, pending }
  // Snapshot del FormGroup COMPLETO (todas las secciones combinadas), debounced.
});
viewer.addEventListener('contentUpdated', (e) => {
  // e.detail = { mode: 'initial' | 'patched' | 'reloaded', changedIds, issues }
  // Cambió el contenido, y ya está en la página. Ver "Actualizar el contenido".
});
```

`ready` se emite cuando la pantalla se pinta completa: en la primera carga y en cada recarga completa (cambió una sección `static`), no al actualizar una sección `dynamic`. Ver [Actualizar el contenido](updating-content.md).

## `formSubmit`

Se emite **una sola vez** por intento de envío válido, venga de donde venga:

- Enter dentro de un campo o un `<button type="submit">` sin acción.
- Un botón cuya acción (`@click`) incluya la palabra `submit` (por ejemplo `submit_form`; ver [Acciones integradas](#acciones-integradas)).

Un [`<form @submit="guardar">`](javascript.md#varios-formularios-submit) no emite `formSubmit`: si es válido, llega como `actionTriggered`, con `action: 'guardar'` y sus valores en `formData`.

Mientras la acción `submit` de la [pantalla](javascript.md#archivo-de-pantalla) sigue en marcha, no se vuelve a emitir.

Antes de emitir se validan **todos** los formularios de la página. Si alguno es inválido no se emite `formSubmit`: se marcan los campos con error y se emite `errorOccurred`.

`event.detail` tiene siempre la misma forma, un objeto por formulario indexado por su `formId`:

```json
{
  "form_contacto": { "nombre": "Ana", "email": "ana@correo.com" },
  "form_envio": { "ciudad": "CDMX" }
}
```

Los campos deshabilitados (por ejemplo, los ocultos por `showIf` / `hideIf`) no se incluyen.

> Para reaccionar a un botón concreto puedes registrar una [acción propia](javascript.md#acciones) en vez de filtrar `actionTriggered`.

## Si el envío no es válido

Se marcan todos los campos con error, cada uno con su mensaje enlazado para los lectores de pantalla (`aria-invalid`, `aria-describedby`), y el foco va al primero, aunque esté en otro [paso](steppers.md).

## El evento `submit` del navegador

Un script de analítica, o cualquiera que escuche `submit` en la página, ve lo mismo que con un formulario normal:

- **Solo los envíos que se hacen de verdad.** Si falta algo, si aún quedan pasos o si el envío anterior sigue en marcha, no lo ve.
- **Antes que tu código**: cuando se ejecutan `formSubmit` y la acción `submit`, los demás scripts ya leyeron el formulario, así que puedes vaciarlo con `reset`.
- Con el botón de enviar, sea un `<button type="submit">` o el de `button('Enviar')`, y con Enter. También antes que él, su `click`.

La página nunca se recarga, y que otro script llame a `preventDefault()` no detiene el envío: es lo que hacen los que mandan los datos por su cuenta. Un listener en captura en `window`, registrado antes de cargar el widget, sí vería todos los intentos.

Para que esos scripts encuentren el formulario, dale los `id` que esperan: [`formId`](javascript.md#archivo-de-pantalla) y el `id` de [cada campo](components.md#opciones-de-todos-los-campos) y de cada botón.

## Botones con `@click` dentro de un `<form>`

Si la acción incluye la palabra `submit`, el botón envía, como se describe arriba. Con cualquier otra solo produce su acción, que llega como `actionTriggered`: no envía el formulario, aunque sea de tipo `submit`.

## Acciones integradas

El nombre de una acción se separa en **palabras** (`close_modal`, `close-modal` y `closeModal` son lo mismo) y se comparan palabras completas, no texto suelto. Estas son las que el widget reconoce; todas las demás llegan al host como `actionTriggered`:

| Palabras del nombre | Ejemplos | Qué hace el widget | ¿Llega al host? |
|---|---|---|---|
| incluye `submit` | `submit`, `submit_order`, `submitForm` | Valida **todos** los formularios y emite `formSubmit` (o marca los errores). | No: recibes `formSubmit` o `errorOccurred`. |
| incluye `close`, `cancel` o `dismiss` | `close`, `close_modal`, `modal-cancel` | Cierra el modal abierto, también el de [`UXDriven.modal`](dialogs.md#modal). | Sí, como `actionTriggered`. |
| solo `reset`, `form` y `forms` (con `reset`) | `reset`, `reset_form`, `resetForm` | Vacía los formularios. | Sí, como `actionTriggered`. |
| exactamente `retry_load` | (botón "Reintentar" de la página de error) | Vuelve a pedir el contenido. | No. |

Lo que **no** se confunde (y llega al host sin efectos laterales): `open_modal`, `show_modal_help` o `modal_confirm` no cierran nada; `reset_password` no vacía el formulario; `resubmit_later` no envía nada.

Dentro de un modal, `close` y `cancel` lo cierran; `submit` y `save` exigen que el formulario del modal sea válido antes de reportarse; el resto se reporta tal cual y el modal sigue abierto.

En un [archivo de pantalla](javascript.md#archivo-de-pantalla), tu acción gana: si en `actions` hay una con ese nombre exacto (`submitOrder`, `cancel_order`), solo se ejecuta ella. La única que valida antes es `submit`.

Si la acción lleva argumentos, `actionTriggered` trae el nombre en `action` (`borrar`, no `borrar(5)`) y los valores en `args`. Con `@input` y `@change` trae además `value`.

## Registra los listeners antes de que cargue el widget

Los eventos de la primera carga (`ready`, `contentUpdated`, `errorOccurred`) se emiten en cuanto llega la respuesta y se pinta. Si el elemento ya tiene `api-url` en el HTML y tu servidor responde muy rápido, puede llegar antes de que tu script registre los listeners. Para no perderlos, regístralos **antes** del `<script>` del widget, o asigna `localSchema` / `api-url` después de `customElements.whenDefined('ux-driven-viewer')`:

```html
<ux-driven-viewer id="viewer" api-url="https://tu-api.com/pantalla"></ux-driven-viewer>
<script>
  document.getElementById('viewer').addEventListener('ready', () => { /* ... */ });
</script>
<script src="https://tu-cdn.com/ux-driven-viewer.js"></script>
```

---

[← Volver al índice de documentación](../README.md#documentación)

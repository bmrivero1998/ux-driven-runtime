# Subida de archivos

> Con [`components`](components.md#file) o una [pantalla en JavaScript](javascript.md) basta `{ "type": "file", "name": "contrato", "uploadUrl": "/api/archivos" }`: el HTML y los selectores los pone el motor. Las opciones son las de esta página.

Un campo `<input type="file">` se declara con `fileUploadConfig` en su `formMapping`. El motor valida lo que el usuario elige y, si indicas una `uploadUrl`, **lo sube por ti**, con avance, y deja el resultado en el formulario.

```json
{
  "controlName": "contrato",
  "domSelector": "#contrato",
  "errorDisplaySelector": "[data-error-for='contrato']",
  "validatorConfig": [{ "type": "required", "message": "Adjunta el contrato" }],
  "fileUploadConfig": {
    "accept": ".pdf,image/*",
    "maxSize": 2097152,
    "uploadUrl": "/api/archivos",
    "progressSelector": "#avance_contrato",
    "fileListSelector": "#lista_contrato"
  }
}
```

## Opciones

| Opción | Qué hace |
|---|---|
| `accept` | Tipos aceptados (`.pdf,.docx`, `image/*`). Se aplica al input y se valida al elegir. |
| `maxSize` | Tamaño máximo **por archivo**, en bytes. |
| `multiple` | Permite elegir varios archivos. |
| `maxCount` | Cantidad máxima de archivos (con `multiple`). |
| `uploadUrl` | Si se indica, los archivos válidos se **suben** a esta URL. Sin ella solo se valida y se avisa con `fileSelected`: la subida la haces tú. Ver [A dónde se puede subir](#a-dónde-se-puede-subir). |
| `method`, `fieldName`, `bodyType`, `headers`, `data`, `resultPath`, `errorPath`, `upload` | Ver [Adaptarla a tu servidor](#adaptarla-a-tu-servidor). |
| `progressSelector` | Elemento donde mostrar el avance: un `<progress>` (se le asigna `value`, con `max` 100) o cualquier otro (se escribe `45%`). |
| `fileListSelector` | Elemento donde listar los archivos elegidos con su tamaño: un `<ul>` / `<ol>` (un `<li>` por archivo) o cualquier otro (texto separado por comas). |
| `clearSelector` | Botón que quita lo elegido y cancela la subida. Solo se ve si hay algo que quitar, o un archivo rechazado cuyo error descartar. |

## Qué pasa al elegir un archivo

1. **Se valida** (tipo, tamaño, cantidad). Si algo no cumple, no se sube nada: el campo queda vacío y el motivo aparece en `errorDisplaySelector`.
2. Si es válido, el control toma el archivo, se lista en `fileListSelector` y se emite `fileSelected`.
3. Con `uploadUrl`, empieza la subida:
   - El campo queda **pendiente**: el formulario no es válido, no se puede enviar y los botones con `disableWhen: "formIsInvalid"` (o `formIsInvalidOrPristine`, `formIsPending`) se deshabilitan.
   - El avance se muestra en `progressSelector` y se emite `fileUploadChanged` (`status: "uploading"`).
4. **Al terminar bien**, el valor del campo pasa a ser **la respuesta del servidor** (el JSON ya interpretado; texto si no es JSON), o la parte que indique `resultPath`. Si la respuesta viene vacía, el valor es el nombre del archivo. Con `multiple`, es un arreglo en el mismo orden de los archivos. Se emite `fileUploadChanged` con `status: "done"` y `result`.
5. **Si falla**, el campo queda sin valor y con el error, el motivo se muestra en `errorDisplaySelector` (con el nombre del archivo) y el input se vacía para poder volver a elegir el mismo archivo. Se emite `fileUploadChanged` con `status: "error"`.

Elegir otros archivos mientras se sube **cancela** la subida anterior (se aborta la petición); vaciar el campo o destruir el formulario, también. En un [archivo de pantalla](javascript.md#archivo-de-pantalla), si cambian los datos y la pantalla se vuelve a pintar, la subida **continúa** y el archivo sigue elegido, también si el usuario estaba eligiéndolo en ese momento.

El valor final es lo que recibe `formSubmit`:

```json
{ "formulario": { "contrato": { "id": 42, "name": "contrato.pdf", "url": "/archivos/42" } } }
```

Si el usuario envía el formulario mientras algo sube, **no se envía** y se informa por `errorOccurred` ("Hay operaciones en curso…").

## Adaptarla a tu servidor

Por defecto se hace una petición `POST` `multipart/form-data` **por archivo**, en paralelo. Con varios archivos, el avance es la suma de todos y, si uno falla, falla toda la subida y se cancelan las demás.

| Opción | Qué hace |
|---|---|
| `method` | `POST` (por defecto), `PUT` o `PATCH`. |
| `fieldName` | Nombre del campo multipart que lleva el archivo. Por defecto, `file`. |
| `bodyType` | `multipart` (por defecto), o `binary` para enviar el archivo solo, como cuerpo de la petición. |
| `headers` | Cabeceras: `{ "X-Tienda": "7" }`. |
| `data` | Otros campos del multipart, que van antes del archivo: `{ "carpeta": "facturas" }`. |
| `resultPath` | Qué parte de la respuesta es el valor del campo: `data.url`, `archivos.0.id`. Si la respuesta no la trae, es un error. |
| `errorPath` | Dónde viene el motivo en una respuesta de error: `error.message`. Si no viene, se usan los [mensajes de abajo](#mensajes-de-error). |
| `upload` | Tu propia función, en lugar de la petición. |

En JavaScript, `headers` y `data` también pueden ser funciones, que reciben el archivo y pueden ser asíncronas. Lo que valga `null` o `undefined` no se envía:

```js
export const fields = {
  foto: {
    type: 'file',
    label: 'Foto',
    uploadUrl: '/api/archivos',
    headers: (file) => ({ 'X-Nombre': encodeURIComponent(file.name) }),
    resultPath: 'data.url',
  },
};
```

### Con tu propia función

Para cualquier otra cosa (una URL firmada, una subida por partes, el SDK de un proveedor), `upload` hace la subida entera. Lo que devuelve es el valor del campo:

```js
const upload = async (file, { onProgress, signal }) => {
  const { url, clave } = await (await fetch('/api/firma', { signal })).json();
  const respuesta = await fetch(url, { method: 'PUT', body: file, signal });
  if (!respuesta.ok) throw new Error('No se pudo guardar la foto.');
  return clave;
};

export const fields = { foto: { type: 'file', label: 'Foto', upload } };
```

- Se llama una vez por archivo. `onProgress(50)` mueve la barra; si no la llamas, se ve "en marcha".
- `signal` avisa de que el usuario quitó el archivo o cerró la pantalla: pásalo a `fetch`.
- El mensaje del `Error` que lances se muestra en el campo.
- La función es código tuyo: decide a dónde va el archivo, sin la restricción de [orígenes](#a-dónde-se-puede-subir).

Desde un JSON se usa por su nombre, registrándola antes de cargar la pantalla:

```js
UXDriven.uploader('mi-nube', upload);
```

```json
{ "type": "file", "name": "foto", "upload": "mi-nube" }
```

### Sin servidor

Sin `uploadUrl` ni `upload` no se sube nada: el valor del campo es el `File` (o una lista, con `multiple`), y lo recibes en `formSubmit`.

### Autenticar

Con una [sesión](session.md) configurada, la subida lleva su credencial si va a tu API; y siempre, las cabeceras y el CSRF de [`http`](http.md#configuración). No hay que repetirlos en el campo. Las `headers` del campo ganan a todo lo anterior. Usando el motor como librería, también puedes proveer `HTTP_INTERCEPTORS` (ver [su README](../projects/engine/README.md)).

### Mensajes de error

| Situación | Mensaje |
|---|---|
| Sin conexión | `No se pudo subir "a.pdf": sin conexión con el servidor.` |
| 413 | `El servidor rechazó "a.pdf": el archivo es demasiado grande.` |
| 415 | `El servidor rechazó "a.pdf": tipo de archivo no admitido.` |
| 401 / 403 | `No tienes permiso para subir "a.pdf".` |
| Otro código | `No se pudo subir "a.pdf" (HTTP 500).` |

## A dónde se puede subir

La `uploadUrl` viene en el JSON, así que **no se confía en ella** para mandar los archivos del usuario a cualquier sitio:

- Una URL **relativa** se resuelve contra `DYNAMIC_CONFIG.apiUrl` (motor como librería) o contra la página.
- Una URL **absoluta** solo se acepta si su origen es: el de la página, el de `api-url` del widget, los de [`http`](http.md#configuración) (`baseUrl` y `origins`), el de `DYNAMIC_CONFIG.apiUrl`, o uno que declares explícitamente. Cualquier otro (`https://otro.com/...`, `//otro.com/...`, `javascript:`, `data:`) falla sin hacer ninguna petición, con el mensaje "La URL de subida apunta a un origen no permitido".

Para permitir otros orígenes (la misma regla vale para el autocompletado):

```html
<!-- widget -->
<ux-driven-viewer api-url="https://api.mi-sitio.com/pantalla"
                  allowed-origins="https://files.mi-sitio.com, https://cdn.mi-sitio.com"></ux-driven-viewer>
```

```ts
// motor como librería
{ provide: DYNAMIC_CONFIG, useValue: { apiUrl: 'https://api.mi-sitio.com', allowedOrigins: ['https://files.mi-sitio.com'] } }
```

## Eventos

```js
viewer.addEventListener('fileSelected', (e) => {
  // e.detail = { controlName, file, formId, isMultiple }   (también sin uploadUrl)
});

viewer.addEventListener('fileUploadChanged', (e) => {
  // e.detail = { controlName, formId, status: 'uploading' | 'done' | 'error', progress, result?, error? }
  // progress va de 0 a 100; solo se emite cuando cambia.
});
```

## Probarlo en el playground

```bash
npm run playground # elige "Subida de archivos"; incluye la API de demostración
```

El servidor de prueba lee despacio para que el avance se vea. Un archivo con "fallo" en el nombre devuelve 500, con "grande" un 413 y con "vacio" una respuesta sin cuerpo.

---

[← Volver al índice de documentación](../README.md#documentación)

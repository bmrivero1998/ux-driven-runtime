# Seguridad

Todo `htmlComponent` pasa por DOMPurify antes de renderizarse. Aun así, trata cualquier fuente de JSON como no confiable por default — el sanitizado es una capa de defensa, no una licencia para aceptar HTML de fuentes no verificadas sin revisión.

## Qué se sanitiza

- **HTML.** Se eliminan `<script>`, manejadores inline (`onclick=`, `onerror=`…) y URLs `javascript:`. Por eso el HTML del JSON no puede ejecutar código: la interacción se declara con `@click="accion"`, que solo admite un nombre y valores, y la decide el host. Lo mismo vale para las tablas de `tableBindings`, un campo con `valueProperty: "innerHTML"` y el valor de un editor Quill.
- **`target`.** Solo se admite `_blank`, y siempre con `rel="noopener"`: la página que se abre no puede manejar la tuya. Con otro nombre, un enlace cambiaría un marco o una ventana de tu página.
- **`id` y `name`.** Se quitan los que taparían algo de la página o del formulario: `<input name="submit">` dejaría inservible `form.submit()`. Los normales en un campo (`name`, `title`, `id`, `role`, `action`, `length`…) y los de lo que no es un campo (`<section id="links">`) se conservan.
- **`<label for>`, `popovertarget` y `commandfor`.** Solo pueden apuntar a un `id` que esté en el HTML de su misma sección; si no, se quitan. Así una sección no pulsa, abre ni cierra nada del resto de tu página.
- **`valueProperty`.** En un elemento del navegador solo escribe propiedades de valor (`value`, `checked`, `textContent`…). Otra, como `srcdoc` u `onclick`, se ignora y se informa con `errorOccurred`.
- **Datos en una pantalla JavaScript.** Se escapan en `{{ }}` y en `` html`...` ``. Un objeto con forma de componente que venga de tu API también se muestra como texto, esté donde esté: ver [plantillas `html`](javascript.md#plantillas-html). `column(dato)` lo inserta: úsalo solo con lo que escribe tu servidor, nunca con lo que escribió un usuario.
- **Una pantalla que describe tu servidor** ([`from`](apps.md#pantallas-que-describe-tu-servidor), `api-url`). Solo trae datos: no puede traer funciones ni decidir `auth` o `actions`, y sus botones solo llaman por su nombre a las acciones que ya existen. Sus `{{ }}` no ven lo que escribe el usuario, los stores, la sesión ni la búsqueda de la URL: puestos en la dirección de una imagen, saldrían de la página.
- **Expresiones `showIf` / `hideIf`.** No se ejecutan como JavaScript: las analiza y evalúa un intérprete propio con un lenguaje reducido (sin asignaciones, llamadas arbitrarias ni acceso a `constructor`/`prototype`), así que no requieren `unsafe-eval` en tu Content Security Policy. Ver [conditional-logic.md](conditional-logic.md).
- **CSS.** El `cssComponent`, los `styles` de una descripción y los `<style>` del `htmlComponent` quedan aislados a su sección y se les elimina `@import` (ver [Estilos](styling.md)), de modo que no puede estilizar la página host, comprobar lo que hay en ella ni cargar hojas externas. Su contenido, en cambio, no se filtra: una regla puede seguir usando `url(...)` para pedir imágenes o fuentes de otro origen.

**Las [pantallas ya pintadas](tools.md#pantallas-ya-pintadas)** de la compilación salen de tu código, no de datos de nadie, y las que llevan algo que el saneado quitaría no se escriben. Al arrancar, todo pasa por él como siempre. Con una `Content-Security-Policy` del servidor sin scripts en línea se ven igual, pero si alguien envía un formulario antes de que arranque la app, sus datos van en la URL: quita esa posibilidad con `prerender: false`.

**Si una sección está mal escrita** y no se puede preparar (un selector o un validador que no son válidos), se ve, pero no envía nada ni responde, y se informa con `errorOccurred`. Las demás siguen igual.

Durante el desarrollo, de lo que se quita se avisa **una vez en la consola** (`[UXDriven] Por seguridad se quitó del HTML: <iframe>…`), porque no da ningún otro error. Un `<iframe>`, un `contenteditable` o la etiqueta de otra librería se ponen desde tu código, con una pieza (`UXDriven.piece`).

## Lo que depende de ti

- **Un dato dentro de `style`.** `` html`<p style="color:${dato}">` `` deja que el dato escriba también otras propiedades: mover o tapar cosas de la página, o pedir una imagen a otro sitio con `url(...)` (sin enviar datos). Con un dato que no es tuyo, elige una clase (`class="${urgente ? 'rojo' : ''}"`) o comprueba antes el valor: `/^#[0-9a-f]{6}$/i.test(color)`.
- **Los `<input type="radio">` fuera de un `<form>`.** El navegador agrupa por `name` todos los de la página que no están en un formulario: uno marcado en una sección desmarca el tuyo si se llama igual. Pon los de tu página dentro de un `<form>`.

## Piezas

Lo que hace una [pieza](piezas.md) es código tuyo y **no se sanea**: con `element.innerHTML = dato` puede entrar cualquier cosa. Usa `textContent`.

Un servidor no puede registrar piezas, pero su JSON sí puede poner `data-piece` con una de las tuyas y elegir sus `data-*`. En `options` llega lo que escribió él: si es una URL para un `<iframe>`, un `<script>` o un `fetch`, comprueba su protocolo y su dominio, como en el [ejemplo del vídeo](piezas.md#youtube-spotify). En un [componente de React](react.md), `dangerouslySetInnerHTML` se quita de `data-props`; el resto de `...props` lo elige el servidor.

## A dónde se pueden enviar datos

El JSON puede pedir que se manden a una URL suya:

- los **archivos** de un campo: `fileUploadConfig.uploadUrl`, o el `uploadUrl` de un componente `file`;
- lo que el usuario **escribe** en un campo: `autoCompleteConfig.sourceUrl` y `asyncValidator.endpoint`, que se comprueba también con el valor inicial;
- un **formulario** escrito a mano sin `formMappings`: el `action` de su `<form>`. Con `formMappings`, o sin `action`, lo envía el motor con `formSubmit`.

No se confía en esa URL para mandar datos del usuario a cualquier sitio:

- Una URL **relativa** se resuelve contra `DYNAMIC_CONFIG.apiUrl` (motor como librería) o contra la página.
- Una URL **absoluta** solo se acepta si su origen es el de la página, el de `api-url` del widget, los de [`http`](http.md#configuración), el de `DYNAMIC_CONFIG.apiUrl` o uno declarado en `allowed-origins` / `DYNAMIC_CONFIG.allowedOrigins`.
- Cualquier otra (`https://otro.com/...`, `//otro.com/...`, `javascript:`, `data:`, `ftp:`) falla **sin hacer ninguna petición** y se informa con `errorOccurred` (el autocompletado, en la consola).

```html
<ux-driven-viewer api-url="https://api.mi-sitio.com/pantalla"
                  allowed-origins="https://files.mi-sitio.com, https://cdn.mi-sitio.com"></ux-driven-viewer>
```

**El JSON puede pedir cosas a tu API en nombre del usuario**: un validador, unas sugerencias o una subida llevan su [sesión](session.md). No cargues un JSON de quien no pueda hacer esas peticiones él mismo.

Ver [Subida de archivos](file-upload.md#a-dónde-se-puede-subir) y [Autocompletado](validators.md#autocompleteconfig-sugerencias-mientras-se-escribe).

## Quill y Flatpickr

Si tu página carga una de estas librerías y no su hoja de estilos, el motor la pide a su CDN. Para evitarlo, pon tú el `<link>`.

## Sesión y tokens

La credencial de la [sesión](session.md) va solo a tu API y no aparece en datos, eventos ni mensajes. Las rutas privadas no protegen nada por sí solas: comprueba los permisos en el servidor. Dónde conviene guardar los tokens: [comparación](session.md#seguridad).

## Reportar una vulnerabilidad

Ver [SECURITY.md](../SECURITY.md).

---

[← Volver al índice de documentación](../README.md#documentación)

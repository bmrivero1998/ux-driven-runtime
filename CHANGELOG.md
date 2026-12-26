# Changelog

Los cambios relevantes de este proyecto se documentan aquí.
El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y el proyecto usa [versionado semántico](https://semver.org/lang/es/).

## [Sin publicar]

### Añadido

- **Extensión de VS Code**: completa los datos, campos, stores y acciones de cada pantalla sin comentarios de tipos, y el HTML, los atributos y los `@click` de `` html`...` ``. Se crea con `npm run build:vscode`. Ver `docs/types.md`.

## [2.0.0-beta.3] - 2026-12-25

### Añadido

- **Bloques listos**: el paquete opcional `@uxdriven/ui` trae `Button`, `Card`, `Tag`, `Alert`, `Switch`, `Tabs`, `Accordion`, `Menu`, `Dialog`, `Progress`, `Avatar` y `Spinner`, con modo oscuro y más de 2200 iconos de Lucide. Se usan en `components` y dentro de `` html`...` ``: `Button({ text: 'Pagar', icon: CartIcon, action: 'pay' })`. Solo llega a la página lo que importas. `theme({ primary: '#7c3aed', radius: 12, dark: 'auto' })` cambia su aspecto. Ver `docs/ui.md`.
- `UXDriven.use(Button, CartIcon)` permite que el JSON de un servidor use por su nombre los componentes e iconos de una librería: `{ "type": "ui-button", "icon": "cart" }`. Si falta, el aviso dice cómo permitirlo.
- En `component()`: `values`, los únicos valores que admite una opción; los tipos `icon`, `content` e `items`; `css` como lista, y `json: false`, para que un JSON no lo pueda nombrar hasta usar `use`. Ver `docs/javascript.md`.
- Al describir una pantalla, los `children` de un componente propio usado como función admiten `{ type: 'input', … }` tal cual.
- `disabled` en un campo propio.
- `styles` en una pantalla descrita en JSON: un texto con CSS, o una lista, que solo afecta a esa pantalla. Ver `docs/apps.md`.
- `\{{` en un texto muestra unas llaves tal cual, sin buscar el dato. En JSON, `"\\{{ nombre }}"`. Ver `docs/components.md`.
- `children` es opcional en un `container`: sin él, está vacío.
- Textos `ux.online`, `ux.busy` y `ux.offline`, los del estado de un `Avatar`.

### Corregido

- Al enviar un formulario con un campo mal dentro de un `<details>` cerrado, no se veía cuál era: ahora se abre. Una parte tuya con `hidden="until-found"` recibe `beforematch` para abrirse.
- `alwaysDisabled` de un `formMapping` no desactivaba el campo.
- Una descripción creada en otra ventana, como un `<iframe>`, mostraba sus `{{ dato }}` sin rellenar.
- En una opción propia que no es un texto, `"{{ dato }}"` conserva su tipo: `false` y `0` llegaban vacíos o como texto.

## [2.0.0-beta.2] - 2026-12-25

### Añadido

- **Describe la pantalla**: un archivo de pantalla puede exportar `components`, la lista de lo que se ve, en lugar de `template`: `[{ type: 'text', text: 'Hola, {{ nombre }}' }]`, o una función de los datos. También en `createApp`, en `UXDriven.modal` y ya pintada al compilar. Tipo `Components`. Ver `docs/components.md`.
- **Componentes nuevos**: `link`, `image` y `piece`; `disabled` en `button`, `as` en `container` (`section`, `ul`, `li`…) y `role` en `text`. Ver `docs/components.md`.
- **Pantallas que describe tu servidor**: `'/producto/:id': { from: '/screens/producto/:id', actions, auth }`. Se pide en cada visita y responde `{ title, data, components }`; solo datos, nunca código. Ver `docs/apps.md`.
- `api-url` y `localSchema` de `<ux-driven-viewer>`, `validateSchema` y el JSON Schema admiten esa misma descripción, además del arreglo de secciones.
- Avisos durante el desarrollo: un formulario que no se envía por un campo cuyo error no se ve (oculto, de tamaño cero, sin sitio para el mensaje o con `pattern=""`), y qué hacer con un `contenteditable`, un `<iframe>` o la etiqueta de otra librería que quitó el saneado.
- **Piezas**: `UXDriven.piece('mapa', (element, { options, send, signal }) => { … })` pone tu propio código en los elementos con `data-piece="mapa"`: un mapa, un vídeo de YouTube, un `<canvas>`, una librería. Se monta y se limpia sola con la pantalla, y lo que hace se respeta al actualizarla. Ver `docs/piezas.md`.
- **Piezas que se actualizan**: si devuelven `{ update, destroy }`, al cambiar sus `data-*` reciben los nuevos sin volver a empezar. `data-props="${objeto}"` les pasa un objeto o una lista, y `fail(error)` avisa de un error posterior. Ver `docs/piezas.md`.
- **Componentes de React**: el paquete opcional `@uxdriven/react` los pone en una pantalla con una línea, `reactPiece('calendar', DayPicker, ({ props, send }) => ({ ...props, onSelect: send }))`. Conservan su estado al actualizarse. Ver `docs/react.md`.
- **Librerías de npm**: después de `npm install swiper`, cualquier archivo de la app puede escribir `import Swiper from 'swiper'`, y un `.css`, `@import 'swiper/css'`. Funciona igual con `npm start`, al compilar y en la vista previa, sin configurar nada. Un `importmap` sigue ganando. Ver `docs/tools.md`.
- **Varios formularios en una pantalla**: `<form @submit="guardar(${id})">`, también en listas, condiciones y ventanas. Cada uno valida y envía solo sus campos; `values`, `setErrors`, `setValues` y `reset` son del suyo. Con `novalidate`, la acción se ejecuta aunque falte algo. La acción `submit` sigue igual. En las pruebas, `click('guardar', [2])` y `fill(valores, 'guardar', [2])`. Ver `docs/javascript.md`.
- `fetchpriority` en un `<img>`.

### Cambiado

- La documentación y la plantilla `minima` empiezan por describir la pantalla.
- `contentUpdated` y `ready` se emiten con el contenido ya en la página; antes, justo antes de pintarlo. `updateSections` lo pinta en el acto.
- En `` html`...` `` y en `{{ }}`, un atributo cuyo valor entero es `undefined` o `null` no se pone. Antes quedaba vacío: `src=""`, o un `pattern=""` que no dejaba enviar.
- `` html`...` `` conserva el espacio del principio y del final si no tiene un salto de línea: `` html`a${html` <em>x</em>`}` ``.
- `data-piece` tiene ahora un significado: si ya lo usabas para otra cosa, durante el desarrollo se avisa de que no hay ninguna pieza con ese nombre.
- Un elemento no se reutiliza para otro con distinto `data-piece`: se crea de nuevo.
- Un `import` sin `./` que no está instalado dice `Falta "swiper". Instálala con: npm install swiper`.

### Corregido

- `inputMask`: escribir letras donde van números ya no llena el campo con los `9` de la máscara: `(999) 999-9999` se enviaba como un teléfono inventado. Lo que no vale en su lugar se descarta.
- Unos radios o un `<select>` cuyas opciones cambian ya no se quedan con una elección que no existe: manda el `checked` o el `selected` de la plantilla (en `fields`, `value`).
- Quitar el `#ancla` de la URL con `history.replaceState` nada más abrir la página ya no la recarga.

## [2.0.0-beta.1] - 2026-12-25

### Añadido

- **Pantallas ya pintadas**: `npm run build` escribe cada pantalla pública en su HTML (`/contacto` en `contacto.html`). Se ve antes de que cargue el JavaScript, y la app sigue con esos mismos nodos: sin parpadeo, sin repetir animaciones y sin perder lo escrito. Se quita con `prerender: false`. Ver `docs/tools.md`.
- `npm run preview` responde `contacto.html` a `/contacto`.
- **Acción `scroll`** en las pantallas, como `load` y `submit`: `scroll({ data }, y) { data.bajando = y > 50; }`. Se ejecuta al abrir la pantalla y al desplazar la página, una vez por fotograma como mucho. Ver `docs/javascript.md`.

### Cambiado

- Si una pantalla ya tenía una acción llamada `scroll` para un botón, su `@click` sigue funcionando, pero ahora se ejecuta también al abrir la pantalla y al desplazar la página. Si no lo quieres, cámbiale el nombre.

## [2.0.0-beta.0] - 2026-12-25

El proyecto deja de depender de Angular, y una pantalla se puede describir sin escribir HTML. El JSON que ya tengas, los atributos, los eventos y los métodos de `<ux-driven-viewer>` siguen funcionando igual.

### Añadido

- **`npm create @uxdriven@beta mi-app`** crea un proyecto de una pantalla, listo para `npm start`; con `--template tienda`, una tienda de ejemplo. Empieza por `docs/lo-basico.md`.
- **Paquetes de npm**: `@uxdriven/core`, `@uxdriven/engine`, `@uxdriven/runtime` (el script, también para un CDN, y el comando `uxdriven dev | build | preview`) y `@uxdriven/create`. Se montan con `npm run build:packages` y tienen una sola versión, la del `package.json` de la raíz. Cómo se publican: `docs/publishing.md`.
- `npm start`, `build:app` y `preview` aceptan `--port`, `--host` y `--base`.
- **Componentes en el JSON**: una sección puede declarar `components` (`text`, `input`, `select`, `checkbox`, `button`, `container` y `html`) en lugar de `htmlComponent`. El motor genera el HTML, la validación, los mensajes y los estilos básicos. `validateSchema` y el JSON Schema los comprueban. Ver `docs/components.md`.
- **Más componentes**: `radio`, `file`, `steps` / `step` y `table` (con formatos de número, dinero y fecha, y acciones por fila), en JSON, con funciones y en `fields`. Al cambiar los datos se conservan el paso, los archivos con su subida en curso y el desplazamiento de las tablas.
- **Subida de archivos a cualquier servidor**: `headers`, `data`, `bodyType`, `resultPath`, `errorPath`, el método `PATCH`, y una función propia con `upload` o `UXDriven.uploader`. `clearSelector` conecta un botón para quitar lo elegido. Ver `docs/file-upload.md`.
- **Pantallas en JavaScript**: `UXDriven.section`, `input`, `row`, `` html`...` ``, `` css`...` ``… devuelven el mismo JSON. También en Node, con `@uxdriven/engine/authoring`. Ver `docs/javascript.md`.
- **Apps de varias pantallas**: `UXDriven.createApp({ routes })`, con URL propia, parámetros, título y botón Atrás. Las acciones reciben `route` y `go`, y `load` se ejecuta al abrir la pantalla. Ver `docs/apps.md`.
- **Apps de una sola pantalla**: `UXDriven.createApp({ data, template, fields, actions })` o `createApp({ screen })`, sin rutas.
- **Clases, donde va un objeto**: `store(new Carrito())`, `actions = new MisAcciones()` e instancias en `data`, con métodos, `get`, herencia y `super`. Son opcionales. Los campos `#privados` no se pueden observar, y el error lo dice; un método escrito como flecha se avisa durante el desarrollo. Ver `docs/state.md`.
- **Opciones mal escritas**: una ruta con una opción que no existe (`requiresAuth`, `canActivate`…) impide arrancar y dice la correcta (`auth`, `roles`, `guard`); una función de ruta que no devuelve nada explica que sobran las llaves; y `createApp` avisa en la consola de una opción que no conoce.
- **Llamar a tu API**: `UXDriven.http` y `UXDriven.createHttp`, sin suponer nada del backend: URL, cabeceras, sobres, errores, cuerpos y hasta el transporte se configuran. Con reintentos, tiempo límite, cancelación y mensajes de error que se pueden mostrar. Ver `docs/http.md`.
- **Sesión**: `UXDriven.session`, con cookies, JWT, API key, OAuth o el SDK de un tercero. Renueva la credencial una sola vez para todas las peticiones, la recupera al recargar, la comparte entre pestañas y solo la envía a tu API; también en las peticiones del propio widget (contenido, sugerencias, validadores y subidas), que llevan además las cabeceras y el CSRF de `http`. Ver `docs/session.md`.
- **Una sesión por API**: `UXDriven.createHttp({ baseUrl, session })` da a ese cliente su propia `session`, independiente de la de la app: ninguna credencial sale por otro cliente, tampoco entre dos APIs del mismo dominio. Con `session: false` no lleva ninguna. `session.whenReady()` espera a saber si había sesión. Si caduca durante una acción, el usuario ve un aviso y la sesión de la app sigue. Ver `docs/http.md`.
- **Rutas privadas**: `{ screen, auth, roles, guard }` en `routes`, y `403` para la pantalla de "sin permiso".
- `npm start` y `npm run preview` responden `/api` con una API de demostración si no hay otra en el puerto 3001, y la plantilla trae una pantalla de entrar y una privada.
- **Estado compartido**: `UXDriven.store` (datos observables con funciones y valores calculados, que se pueden guardar en el navegador) y `UXDriven.watch`. `save` admite también `{ key, storage }`, con `sessionStorage` o un almacén propio. Ver `docs/state.md`.
- **Idiomas**: `createApp({ i18n })`, `UXDriven.t` y `UXDriven.i18n.locale`, que cambia el idioma sin recargar y conserva lo escrito. Con plurales, idiomas que se descargan al usarlos y escritura de derecha a izquierda. Los textos del framework se pueden cambiar uno a uno, y en inglés están en `ux-driven-viewer.en.js` (`@uxdriven/runtime/en`). Ver `docs/i18n.md`.
- `event.code` en `errorOccurred`: el tipo de error, sin depender del texto. Ver `docs/errors.md`.
- **Errores del servidor en su campo**: `setErrors({ campo: mensaje })` en las acciones, con el foco en el primero, también si está en otro paso. Y `reset()`, para vaciar el formulario sin salir de la pantalla. Ver `docs/apps.md`.
- **`setValues({ nombre: 'Ana' })`** en las acciones: escribe solo en esos campos, también en los escritos a mano, y quita sus errores.
- **Campos escritos a mano** en los archivos de pantalla: todo `<input name="correo">` está en `values` sin declararlo en `fields`, y `<button type="submit">` y Enter ejecutan `submit`. Valida el navegador, con sus mensajes. Se puede usar un `<form>` propio. Ver `docs/javascript.md`.
- **`values` en la plantilla**: `${values.buscar}` se actualiza al escribir, y solo se vuelve a pintar si cambia un valor que se lee.
- **`id`** en los campos y en los botones, y **`formId`** en los archivos de pantalla, que es también el `id` del `<form>`: para scripts de terceros que buscan los suyos. Una sección JSON con `components` y `formId` también lo recibe: comprueba que otra parte de la página no use el mismo.
- `data-disable-when="formIsInvalid"` en un botón escrito en HTML, con las condiciones de `disableWhen`.
- **`validate`** en los archivos de pantalla: reglas entre varios campos, o con los datos y los stores. Ver `docs/javascript.md`.
- **Una acción `async` no se repite mientras está en marcha**, y su botón lo muestra. Con otros `params` se ejecuta en paralelo.
- `signal` en las acciones y en `load`: cancela las peticiones al salir de la pantalla o cerrar la ventana.
- `updateSections` en las acciones y en `load`: pinta al momento y, si el usuario ya salió de la pantalla, no hace nada.
- **Anclas en las apps**: `#faq` y `/ayuda#faq`, desde cualquier pantalla y al abrir la página, aunque el contenido llegue después. No vuelven a abrir la pantalla, quedan en el historial, mueven el foco del teclado y respetan `scroll-padding-top` y `scroll-behavior`. Atrás devuelve también la posición de una pantalla que carga sus datos. Ver `docs/apps.md`.
- `createApp({ viewer })`: las opciones del visor, como `showBackToTop`, `scrollOffset` o `successClass`.
- `target="_blank"` se conserva en los enlaces, siempre con `rel="noopener"`.
- **Una acción que falla avisa al usuario** en las apps de `createApp`, con un mensaje que se puede mostrar. Se cierra solo si la acción se repite y termina bien. Se cambia o se quita con `onError`. El widget suelto sigue sin mostrar nada.
- **Avisos y ventanas**: `UXDriven.toast`, `UXDriven.confirm` y `UXDriven.modal`, que abre un archivo de pantalla en una ventana y devuelve su resultado. `toast` devuelve una función que cierra el aviso. Con `<dialog>` nativo, manejo del foco y cierre al navegar. Ver `docs/dialogs.md`.
- **Autocompletado y tipos**: tipos de `UXDriven` y `<ux-driven-viewer>` para JavaScript y TypeScript, sacados del código, y `jsconfig.json` en la plantilla. Ver `docs/types.md`.
- **Herramientas de prueba**: `createContext`, `mockHttp`, `mockDialogs`, `waitFor`, `renderScreen` y `reset`, para `node:test`, Vitest o Jest, en `@uxdriven/runtime/testing`. La plantilla trae un ejemplo, que se ejecuta con `npm test`, y los `*.test.js` y `*.spec.js` no se publican. Ver `docs/testing.md`.
- Carpeta `app/`, una plantilla con pantallas, controladores y servicios. `npm run build:app` la deja lista para publicar.
- **Errores en pantalla** con `npm start`: sintaxis, imports, `{{ }}` mal escritos, acciones que fallan y errores sin capturar, con archivo y línea. Ver `docs/tools.md`.
- **Compilación para producción**: `npm run build:app` empaqueta y minifica la app, mantiene cada pantalla en su archivo y pone un hash en los nombres para guardarlos en caché. Con `BASE=/carpeta`, para una carpeta del sitio.
- `npm run preview`, que sirve la app compilada como en producción.
- `ux.config.mjs`: carpetas, puerto, `base` y `proxy`, para enviar las peticiones a cualquier API durante el desarrollo.
- **Extensiones**: `UXDriven.component` (plantilla, props, CSS y campos propios), `UXDriven.validator` y `UXDriven.action`.
- **Archivos de pantalla**: un `.js` con las constantes `data`, `styles`, `template`, `fields` y `actions`, que se abre con `<ux-driven-viewer screen="contacto.js">`. Al cambiar `data`, la pantalla se actualiza sola.
- **`@click`, `@input` y `@change`** en las plantillas, el `htmlComponent` y los modales, en cualquier elemento: `@click="borrar(${p.id})"` llama a `borrar(contexto, id)`. Los argumentos conservan su tipo, y un dato no puede cambiar la llamada. Con `@input` y `@change`, el contexto trae `value`, y cada tecla de `@input` cancela el `signal` de la anterior. `data-dynamic-action` sigue funcionando, y ahora tampoco se limita a los `<button>`. Ver `docs/javascript.md`.
- **`type: 'email'`** (y los demás de un `<input>`, o `'textarea'`) y **`pattern: /\d{5}/`** en `fields`. `inputType` y `multiline` siguen valiendo.
- **La acción de la pantalla gana** a las palabras integradas: con `submitOrder`, `cancel_order` o `resetAll` en `actions`, solo se ejecuta ella.
- **Booleanos en los atributos** de `` html`...` `` y de `{{ }}`: `disabled="${false}"` lo quita, y `aria-*` y `data-*` escriben `true` o `false`. También vale `?disabled=${x}`.
- **Avisos que dicen qué escribir**, una sola vez y también en el panel de `npm start`: una acción que no existe (con la más parecida), `onclick`, `(click)`, `v-if` y similares, un componente escrito como etiqueta, un tipo de campo que no existe, un formulario sin acción `submit`, un objeto o una función en un atributo, `{{ dato }}` dentro de `` html`...` `` y una plantilla a la que le falta `html`. Los lleva `ux-driven-viewer.dev.js`, el script de `npm start` y `uxdriven dev`; el de producción, no. Ver `docs/tools.md`.
- Los botones aceptan `params`, y el componente `html` acepta `children`.
- `expandComponents(section)` en el motor, para quien lo use como librería.

### Cambiado

- **Al actualizar una pantalla o una sección `dynamic` solo se toca lo que cambió**, no la sección entera: los demás elementos son los mismos, con lo escrito, el foco y lo que haya cambiado otro script. El formulario de una `dynamic` ya no se reinicia. En las listas, `data-key` identifica cada fila; en un campo con `@input` o `@change` manda el `value` nuevo de la plantilla. Ver `docs/updating-content.md`.
- Un botón de `components` solo lleva `id` si se lo pones o si tiene `disableWhen`.
- `createApp({ shared })`, de las versiones de prueba, ya no existe. Durante el desarrollo, un error lleva a `UXDriven.store`.
- Una instancia de una clase dentro de un `store` o de `data` también se observa. `Date`, `Map`, `Set` y lo demás del navegador siguen intactos.
- `npm start` levanta la app de `app/`; el playground pasa a `npm run playground`. Solo escuchan en este equipo; con `HOST=0.0.0.0`, también en la red.
- **Los clics en un enlace llegan a los demás scripts de la página**, también dentro de una pantalla o una ventana: antes no los veían ni un listener del propio enlace ni uno de `document`. Si uno llama a `preventDefault()`, se respeta.
- El navegador abre los enlaces que no son del framework: otro sitio, `mailto:`, `tel:`, `download`, `target="_blank"` y los clics con Ctrl, Cmd o Mayús. Antes el widget suelto los cancelaba y emitía `navigate`; ya no lo emite para ellos, porque el host abriría el enlace dos veces. Una ruta de tu sitio (`/contacto`) sigue igual: la decide el host.
- En una app, un enlace a la pantalla abierta ya no la vuelve a abrir, y `#ancla` cambia la URL y no emite `navigate`: su animación la decide el CSS. `go` con la misma ruta la sigue abriendo de nuevo.
- En una app, el botón "volver arriba" ya no sale por defecto: `viewer: { showBackToTop: true }`. En el widget suelto, sí.
- En una app, los campos válidos ya no reciben `is-valid`, que Bootstrap pinta de verde: `viewer: { successClass: 'is-valid' }`. En el widget suelto, sí.
- **El evento `submit` del navegador** solo lo ven los demás scripts si el envío es válido y se hace, y antes que `formSubmit` y que la acción `submit`. Antes veían también los intentos inválidos, y nada con un botón de `data-dynamic-action="submit_form"`. Ese botón ya no cancela su clic, sino el `submit` que produce. Ver `docs/events.md`.
- Un envío inválido lleva el foco al primer campo con error, como `setErrors` y como hace el navegador.
- Un `<form>` de una sección sin `formMappings` conserva la validación del navegador. El motor no lo valida, y con `novalidate` sus `required` no servían de nada.
- La plantilla de una pantalla se pinta como está escrita: ya no se separan 16 px los elementos de su primer nivel, salvo los campos. Una lista de componentes sigue igual.
- Lo que el saneado quita del HTML se avisa una vez en la consola, durante el desarrollo. Y ya no quita el `id` ni el `name` de `<input name="title">` o `<section id="links">`, que no tapan nada.
- El `Error` que lanza `parse` gana a `errorMessage`, como decía la documentación.
- `error-class` y `success-class` con un texto vacío quitan la clase; antes se ignoraba.
- La compilación adelanta la descarga de la pantalla abierta, que antes esperaba a que se ejecutara `index.js`, y no publica dos veces las fuentes de un CSS.
- **`@uxdriven/core`**: inyección de dependencias, componentes, formularios reactivos, HTTP y custom element propios, con la misma API y el mismo comportamiento que las piezas de Angular que se usaban.
- Los mensajes por defecto de longitud, mínimo y máximo dicen el límite: "Escribe al menos 8 caracteres.".
- `ux-driven-viewer.js` pasa de 370 kB (118 kB con gzip) a 288 kB (97 kB con gzip), ya con todo lo nuevo. También carga, pinta y responde al escribir más rápido.
- El script del widget ya no incluye RxJS, sino una versión propia con solo lo que usa, que se comporta igual: 5 kB menos con gzip. `@uxdriven/core` y `@uxdriven/engine` siguen dependiendo de `rxjs`.
- El script del widget ya admite `type="module"`, y no modifica las funciones globales del navegador (era cosa de `zone.js`).
- Desarrollo: esbuild y Playwright sustituyen a Angular CLI, ng-packagr, webpack y Karma. `npm run build:engine` pasa a ser `npm run build:libs`.

### Seguridad

- Un JSON ya no puede ejecutar código con `tableBindings` (tampoco sus filas), con `valueProperty` ni con el valor guardado de un editor Quill.
- `asyncValidator.endpoint` y el `action` de un `<form>` siguen la regla de las demás URL del JSON: solo tu página, tu API y `allowed-origins`. Un `<form>` sin `formMappings` lo envía el motor.
- El CSS del JSON ya no puede cambiar la página ni comprobar lo que hay en ella: los `<style>` del HTML se aíslan a su sección, y se quitan `@scope`, las reglas anidadas que salían de ella y selectores como `:is(body:has(…) *)`. Ver `docs/styling.md`.
- Un dato de tu API con forma de componente se muestra como texto en `{{ }}`, en `` html`...` `` y en las celdas. Para insertar componentes que envía tu servidor, `column(dato)`.
- `go` rechaza un destino `javascript:`.
- `npm start` y `npm run preview` rechazan un dominio que no sea `localhost`, una IP o su `host`: así una web ajena no puede leer tu código ni tu API.
- El JSON ya no puede dejar sin valor las variables globales de la página, y las hojas de Quill y Flatpickr solo se piden a su CDN si la página usa la librería y no puso la suya.
- Una sección mal escrita ya no queda a medias: no envía nada y se informa. Tampoco impide pintar las demás. El `action` hacia otro origen se quita antes de poner el HTML en la página.
- Un dato con forma de componente tampoco se inserta si la plantilla lo devuelve directamente, en una lista o como contenido de un componente. **Una plantilla que devuelve `{ type: 'button', … }` escrito a mano debe usar `button(…)`.**
- `<label for>`, `popovertarget` y `commandfor` solo pueden apuntar a un elemento de su propia sección.
- Un hueco suelto en una etiqueta de `` html`...` `` solo admite el nombre de un atributo u otra plantilla.

### Corregido

- Tras un `reset()` al enviar con el ratón, el último campo ya no muestra "Este campo es obligatorio." sin haberlo tocado.
- Un campo escrito a mano (`value="${nombre}"`, también `<textarea>`, `<select>` y `checked`) toma el valor nuevo cuando la plantilla lo cambia, aunque el usuario hubiera escrito en él. Si tiene el foco, se queda lo escrito.
- Enter en un campo sin `name`, como un buscador, ya no envía el formulario que tiene al lado.
- Una clase sin `new` en `data`, `actions` o `store` da un solo error, que dice qué escribir.
- Si el código de una pantalla falla al cargar, la página de error ya no pide revisar la conexión: eso queda para los fallos de red.
- Un valor sin comillas en un atributo de `` html`...` `` (`value=${texto}`) ya no se corta en el primer espacio, ni puede añadir otros atributos.
- **Editar algo que ya existe**: un campo con `value` toma los datos que llegan en `load`. Antes se quedaba vacío, y al guardar se mandaba en blanco. Ver `docs/apps.md`.
- Escribir un número con decimales, una fecha o una tilde mientras la pantalla se actualiza ya no pierde lo que está a medias.
- Una sección cuyo `id_DocumentHTMLCSS` lleva espacios ya no falla al pintarse. En su clase `dynamic-<id>` van como `-`.
- El error que aparece al salir de un campo ya no mueve el botón que se está pulsando, que perdía el clic.
- **Accesibilidad**: los modales del JSON se manejan con el teclado y se anuncian con su título; enviar con errores lleva al primer campo mal, también sin pasos; un enlace a un `#id` lleva el foco; los errores se leen en modo oscuro, y el desplazamiento respeta la preferencia de menos movimiento.
- Enviar mientras se sube un archivo avisa al usuario en las apps de `createApp`.
- Iniciar sesión se refleja siempre en las demás pestañas, también en Firefox.
- La tienda de la plantilla ya no se queda en "Cargando…" si los datos no llegan.
- Cambiar de pantalla, cerrar una ventana o actualizarla al pulsar un botón de envío con acción ya no deja en la consola "Form submission canceled because the form is not connected".
- Llamar otra vez a `i18n.configure()` con un idioma que se descarga ya no muestra las claves de los textos mientras llega, ni si no se puede descargar.
- Con `session` en modo `cookie`, un cliente de `createHttp` a otro servidor ya no pide enviar cookies.
- El indicador de pasos se puede usar con el teclado, y el botón de ver la contraseña tiene nombre para un lector de pantalla.
- `UXDriven.modal` rechaza la promesa si la plantilla lanza un error, en vez de abrir una ventana vacía.
- Un `mode` o un `storage` mal escrito en `session` se avisa en la consola.
- "Máximo 1 archivo permitido", en singular.
- Un botón escrito a mano en una pantalla en JavaScript ya no ocupa todo el ancho.
- Un archivo rechazado en un campo opcional ya no deja el formulario bloqueado: `clearSelector` también descarta el error.
- Ocultar y volver a mostrar un campo de archivo durante su subida ya no permite enviar el formulario antes de que termine.
- Una `uploadUrl` o una URL de sugerencias como `/\otro.com/x`, que el navegador lee como `//otro.com/x`, ya no pasa por ruta propia: se rechaza si ese origen no está permitido. Tampoco recibe el token `XSRF-TOKEN`.
- Un campo o un `formId` se pueden llamar `constructor` o `toString`: antes fallaba la sección, o no se validaba.
- `{{ cliente.nombre }}` con `cliente` en `null` queda vacío en lugar de avisar de un error.
- Con un `FormGroup` de una aplicación Angular en `externalForm`, `formStateChanged` ya informa de los cambios de `touched` y `dirty`.
- El botón de una acción que abre una ventana con `UXDriven.modal` o `confirm` ya no se ve ocupado mientras está abierta.
- Ir a un ancla con el teclado ya no dibuja la marca del foco alrededor de toda la sección de destino.
- En una app, Atrás, Adelante y recargar vuelven a la posición exacta aunque `load` traiga después datos que van por encima.

### Incompatible (solo si usas el motor como librería)

- `@ux-driven-viewer/core` y `@ux-driven-viewer/engine` pasan a ser `@uxdriven/core` y `@uxdriven/engine`. El elemento sigue siendo `<ux-driven-viewer>`.
- `htmlComponent` pasa a ser opcional en el tipo `ApiDrivenContent`.
- `@uxdriven/engine` **ya no es una librería Angular**: `<app-dynamic-viewer>` no se puede poner en una plantilla. En una aplicación Angular usa el custom element `<ux-driven-viewer>`, que sigue admitiendo un `FormGroup` de Angular en `externalForm`; o crea el componente a mano, ver `projects/engine/README.md`.
- Los interceptores de Angular no se aplican a las peticiones del motor. El equivalente es `HTTP_INTERCEPTORS` de `@uxdriven/core`.
- `DynamicViewerComponent` ya no tiene `takeState` ni `restoreState`, ni existe `ViewerState`: el mismo visor se actualiza.

## [1.0.0] - 2026-11-16

Primera versión estable: contrato del JSON con JSON Schema y validación, `static` / `dynamic` por sección, formularios con validadores, lógica condicional, estilos aislados y aceptación de cualquier framework CSS, subida de archivos, formularios de varios pasos, autocompletado dinámico, páginas de error y pruebas E2E.

### Añadido (contrato del JSON)

- **JSON Schema oficial** (draft-07) en `schema/ux-driven-viewer.schema.json`, derivado de los modelos del engine; los ejemplos de `examples/schemas` lo cumplen.
- **`validateSchema(json): SchemaIssue[]`** (y `formatSchemaIssue`) en el engine, sin dependencias nuevas: devuelve cada problema con su ruta (`[2].formMappings[0].validatorConfig[1].type`) y mensaje en español. Detecta además ids de sección repetidos, `domSelector` / `errorDisplaySelector` que no existen en el `htmlComponent` de su sección, `matchControl` hacia un control inexistente y `controlName` repetidos. Ver `docs/schema.md`.
- El widget lo usa solo como aviso: un `console.warn` agrupado y los problemas en `issues` de `contentUpdated`; nunca bloquea el render.

### Eliminado (código sin uso)

- Loader (`LoaderService`, `LoaderComponent`) y `LoaderInterceptor`, y los toasts (`ToastService`, `ToastContainerComponent`) del runtime: nada los usaba ni se podían describir en el JSON.
- `projects/engine/src/lib/experimental` (navegación dinámica y registro de componentes), que no se exportaba.
- `HtmlSanitizerInterceptor`, que no se registraba; el HTML ya se sanea con DOMPurify en el widget. Se quitan también las opciones `sanitizationLevel`, `allowedHtmlTags` y `disallowExternalCssResources` de `DYNAMIC_CONFIG`, que solo leía ese interceptor.

### Añadido (estilos con cualquier framework CSS)

- **Atributo `stylesheets`** (o propiedad): el widget carga las hojas que le indiques (Bootstrap, un Tailwind compilado, la de tu marca) una sola vez, sin duplicar las que la página ya tenga. Una hoja caída o lenta (8 s) no bloquea la pantalla.
- **`cssLinks` en una sección del JSON**: el backend puede pedir hojas externas. Solo se cargan relativas o de un origen de confianza (misma regla que la subida y el autocompletado); si no, se informa por `errorOccurred`.
- **`error-class` / `success-class`**: clases de validación configurables desde el widget (con Tailwind, `border-red-500`...). Antes solo se podían cambiar desde la librería Angular.
- Ejemplo `tailwind.json`, y docs en `docs/styling.md` (Tailwind compilado o Play CDN).
- Verificado en navegador: el Play CDN de Tailwind genera las clases dentro del widget y `stylesheets` carga Bootstrap sin que la página lo incluya.

### Eliminado (Bootstrap del repo)

- Bootstrap ya no es dependencia del repo (ni del playground ni de los tests): el playground lo pide con `stylesheets`.

### Añadido (formularios de varios pasos)

- **Stepper dirigido por el HTML** de la sección, sin configuración aparte: `data-dynamic-stepper` en un contenedor, `data-dynamic-step="id"` en cada paso y botones con `data-dynamic-action="next_step"` / `"previous_step"`. Ver `docs/steppers.md`.
- "Siguiente" **valida los campos del paso actual**: si alguno es inválido (o está pendiente) no avanza, muestra sus errores y enfoca el primero. "Atrás" no valida y conserva lo escrito.
- Enter en un paso intermedio avanza en vez de enviar. Al enviar con un paso anterior inválido, el formulario **vuelve a ese paso** y muestra el error (también con varias secciones y con botones `submit_form`).
- Indicador de pasos opcional (`data-dynamic-stepper-nav`) con `data-step-state` (`active`, `completed`, `pending`) y `aria-current`; clic en un paso ya alcanzado vuelve a él. `data-show-on-step` muestra u oculta botones según el paso.
- Evento `stepChanged` (`formId`, `stepId`, `index`, `total`, `direction`, `completed`).
- Se elimina el antiguo `DynamicStepperService` (nunca se usó): era un servicio de estado con callbacks, sin forma de describirse en un JSON ni de dibujarse.

### Añadido (autocompletado)

- `autoCompleteConfig.sourceUrl` (y `queryParam`): las sugerencias se piden a un endpoint mientras se escribe (`GET <sourceUrl>?q=<texto>`), con lo que el autocompletado dinámico ya se puede usar desde el JSON. Acepta textos u objetos `{ value, label }`.
- Cada búsqueda cancela la anterior, `minChars` y `debounceTime` aceptan 0, con menos de `minChars` se vacía la lista y un fallo la deja vacía sin romper el campo.
- La `source` como función (solo librería Angular) por fin muestra lo que devuelve: antes lo imprimía en consola. Antes tampoco estaba documentado.
- Ejemplos `pasos.json` y `autocompletado.json`, y `GET /api/ciudades` en `npm run mock-api`.

### Cambiado (orígenes de confianza)

- Lo que el JSON puede pedir que se mande a una URL (los archivos de la subida y lo que el usuario escribe en el autocompletado) se rige por **una sola regla**: URL relativa, o absoluta del origen de la página, de `api-url` / `apiUrl`, de `allowed-origins` (widget) o de `allowedOrigins` (`DYNAMIC_CONFIG`). Cualquier otra falla sin hacer ninguna petición. Se exporta `resolveTrustedUrl`.

### Añadido (subida de archivos)

- **El motor ahora sube los archivos.** Con `fileUploadConfig.uploadUrl`, los archivos válidos se suben (multipart, una petición por archivo, en paralelo) apenas se eligen, con avance en `progressSelector`, lista de archivos en `fileListSelector` y el motivo de cualquier fallo en `errorDisplaySelector`. Al terminar, el valor del campo es la respuesta del servidor (un arreglo con varios archivos), y es lo que recibe `formSubmit`. Antes solo se validaba y se avisaba con `fileSelected`; la subida era cosa del host, que sigue pudiendo hacerla si no indica `uploadUrl`. Ver `docs/file-upload.md`.
- Evento `fileUploadChanged` (`status`: `uploading`, `done` o `error`, con `progress`, `result` y `error`).
- `method` (`POST` o `PUT`) y `fieldName` en `fileUploadConfig`.
- **La URL de subida no se confía a ciegas.** Una URL absoluta solo se acepta si su origen es el de la página, el de `api-url` / `apiUrl` o uno declarado en `allowed-origins` (widget) o `allowedOrigins` (`DYNAMIC_CONFIG`); cualquier otra falla sin hacer ninguna petición.
- `FileUploadTransferService` en la API pública de la librería.
- Ejemplo `examples/schemas/archivos.json`, API de prueba `npm run mock-api` y proxy del playground.

### Corregido (subida de archivos)

- Mientras un archivo sube, un botón con `formIsInvalid` o `formIsInvalidOrPristine` seguía **habilitado**: Angular no considera un formulario pendiente ni válido ni inválido. Ahora ambas condiciones deshabilitan el botón también mientras haya algo pendiente (una subida o un validador asíncrono).
- Enviar el formulario mientras algo está pendiente ya no se confunde con un formulario inválido: no se envía y se explica por qué.
- `maxCount` estaba documentado pero no existía en el tipo `FileUploadConfig`, que además estaba definido dos veces.
- Un error de un campo que trae su propio texto (el de una subida) se muestra en `errorDisplaySelector`.
- `ButtonStateService` no tenía pruebas.

### Añadido (errores de carga)

- **Página de error** cuando falla la primera carga por `api-url`: 404, sin acceso (401/403), servicio no disponible (sin red, 408, 429, 5xx) y error genérico. Los dos últimos ofrecen "Reintentar", que vuelve a pedir el contenido. Usa estilos propios, sin depender de Bootstrap ni de fuentes de iconos. Ver `docs/errors.md`.
- Atributo `show-error-page` (por defecto `true`): con `"false"` solo se emite `errorOccurred`, para que el host muestre su propia página.
- `errorOccurred` incluye el código HTTP: `Error cargando configuración dinámica (HTTP 404)`.

### Cambiado (errores de carga)

- Un fallo al **volver a cargar** (`refresh()`) con la pantalla ya funcionando no la reemplaza por una página de error: solo se informa.
- Se elimina `MockErrorHandlerInterceptor`. Nunca estuvo registrado, y de haberlo estado habría convertido **cualquier** error HTTP de la aplicación en una respuesta `200` falsa, también el de un validador asíncrono (un `500` en `/check-username` se habría leído como "usuario ya tomado"). Los fallos de carga se resuelven ahora de forma explícita, solo para el contenido de la pantalla.

### Corregido (acciones)

- Una acción con "modal" en el nombre (`open_modal`, `show_modal_help`, `modal_confirm`) **ya no se confunde con cerrar un modal ni se traga**: antes cerraba el modal y el host nunca la recibía, lo que hacía imposible abrir un modal desde una acción.
- Las acciones integradas se reconocen por **palabras completas** (`close_modal`, `close-modal` y `closeModal` son lo mismo) y no por texto suelto: `reset_password` ya no vacía el formulario, `resubmit_later` ya no envía nada y `disclose` ya no cierra un modal. Aplica al widget y al marco del modal.
- Las acciones de cerrar y de vaciar el formulario ahora **también se reportan al host** como `actionTriggered`, además de ejecutarse. `submit` sigue sin reportarse como acción (llega `formSubmit`). Ver `docs/events.md`.
- Los atributos HTML del elemento llegaban como texto: `show-back-to-top="false"` seguía mostrando el botón (el texto "false" cuenta como verdadero) y `debug="false"` activaba el modo debug. Ahora los booleanos y los números se convierten (`scroll-offset`, `grid-gap`, `back-to-top-threshold`, `form-state-debounce`).

### Documentación

- Se documenta que los listeners de los eventos de la primera carga deben registrarse antes del `<script>` del widget, para no perderlos si el servidor responde muy rápido.

### Cambiado (carga y actualización de contenido)

- **`static` y `dynamic` ahora significan cómo se actualiza una sección**, no dónde se pinta. Al recibir contenido, el widget lo compara por `id_DocumentHTMLCSS` contra lo que tiene en memoria: si cambia una sección `static` se recarga toda la pantalla; si cambian solo secciones `dynamic` se actualiza únicamente cada una, y las demás conservan su componente y lo que el usuario escribió; si no cambia nada, no se toca nada. Ver `docs/updating-content.md`.
- **El orden en pantalla es el del JSON.** Antes todas las `static` se pintaban primero, aunque estuvieran al final del arreglo.
- Las secciones `static` ya no se ven mientras carga y las `dynamic` no se ocultan: solo hay indicador de carga en la primera carga por API. Al volver a cargar, lo que está en pantalla se queda hasta que llega la respuesta.
- `ready` se emite cuando la pantalla se pinta completa (primera carga y recarga completa), no al actualizar una `dynamic`.
- Una respuesta ilegible de la API (o un JSON roto) ya no vacía la pantalla: se informa por `errorOccurred` y se deja todo como estaba.
- `DynamicViewerService` deja de ser un singleton: se provee en cada widget. Se eliminan `staticContent$`, `dynamicContent$`, `updateStaticContent` y `updateDynamicContent`; en su lugar hay `content$`, `getContentValue()` y `updateSections()`. `loadInitialContent` y `setLocalContent` devuelven un `ContentChange`.

### Añadido (carga y actualización de contenido)

- Método `updateSections([...])` en el elemento y en el widget: actualiza solo las secciones que se le mandan, por `id_DocumentHTMLCSS`.
- Método `refresh()` en el elemento (antes solo existía en el componente y no era accesible desde el custom element).
- Evento `contentUpdated` (`mode`: `initial`, `patched` o `reloaded`, más `changedIds` e `issues`).
- Ejemplo `examples/schemas/secciones.json` y botones en el playground para ver la diferencia entre actualizar una `dynamic`, una `static` o reenviar el mismo JSON.

### Corregido (carga de contenido)

- Dos `<ux-driven-viewer>` en la misma página compartían el contenido en memoria y se pisaban.
- Con `api-url`, el contenido se pedía dos veces al iniciar.
- Una sección sin `renderType` (o con un typo) se descartaba en silencio; ahora se pinta como `static` y se informa. Lo mismo con una sección sin `id_DocumentHTMLCSS` (se le asigna uno) o con un `id` repetido (se conserva la primera).

### Corregido (aislamiento del CSS)

- El `cssComponent` de cada sección queda aislado a esa sección: una regla `.card { … }` del JSON ya no afecta a las tarjetas de la página host ni a otras secciones. Antes dependía de que el backend prefijara bien cada selector; ahora el motor lo hace por su cuenta.
- Los JSON que ya prefijan sus selectores con `.dynamic-<id>` siguen funcionando sin cambios.
- `html`, `body` y `:root` dentro de un `cssComponent` se refieren a la raíz de la sección, no a la página.
- Los `@keyframes` se renombran por sección, para que dos secciones con el mismo nombre no se pisen.
- Se elimina `@import` de los `cssComponent`.
- El prefijo de aislamiento usa `:where()`, así que no cambia la especificidad de las reglas.
- Se quita el Bootstrap completo que iba empaquetado dentro del componente y que no aplicaba a nada (el HTML inyectado no lleva los atributos del componente). `ux-driven-viewer.js` pasa de unos 696 kB a unos 338 kB, y la librería deja de depender del paquete `bootstrap`.

### Cambiado (aislamiento del CSS)

- `DynamicViewerComponent` pone la clase `dynamic-<contentId>` en su propio elemento; ya no la pone el widget.
- `DynamicInyectCssService.injectCss` acepta un cuarto argumento `{ scopeClass }`. Se exportan `scopeCss` y `scopeClassFor`.
- Un `cssComponent` de una sección sin `contentId` no se inyecta.

### Corregido (lógica condicional)

- `showIf` / `hideIf` aceptan los literales `true`, `false` y `null` (`acepta === true`) y el prefijo `form.` (`form.tipo === 'premium'`). Antes lanzaban `SyntaxError` y el campo quedaba oculto para siempre; los ejemplos de la demo no funcionaban.
- Las expresiones ya no se ejecutan con `new Function`: se analizan con un evaluador propio de lenguaje reducido. Dejan de requerir `unsafe-eval` en la CSP del host y de poder acceder a `constructor` / `prototype`.
- Ocultar o mostrar un campo actualiza la validez del formulario, la del formulario padre y el estado de los botones. Antes un campo obligatorio oculto seguía bloqueando el envío, y el input rehabilitado podía quedar deshabilitado en el DOM.
- Un campo que el host deshabilitó por su cuenta, o con `alwaysDisabled`, ya no se rehabilita al mostrarse.
- La evaluación inicial es síncrona y ocurre cuando los controles ya tienen su valor inicial: el campo oculto nunca llega a pintarse, y una condición sobre un checkbox `checked` del HTML se evalúa bien.
- El contenedor a ocultar se elige por el ancestro más cercano y no por el primero de una lista fija, y nunca incluye a otros campos del formulario. Se dejan de considerar `.card-body`, `[id*="section"]`, `[id*="group"]` y `.row > div`, que podían ocultar la tarjeta entera.
- Un mapping sobre un elemento sin valor (p. ej. un contenedor) ya no vacía el control con cada tecla que se escribe en sus hijos.
- Los ejemplos de `examples/schemas` mapeaban el campo VIP a su contenedor en vez de al `<input>`.

### Corregido

- Los errores de validación ahora se muestran al escribir, al salir del campo y tras un intento de envío inválido. Antes los campos nunca se marcaban como `dirty` ni `touched`, así que no aparecía ningún error.
- Un campo con máscara ya no se trunca: no se le pone `maxlength` / `minlength` nativo, y el formato se conserva al salir del campo y al asignar el valor por código.
- El mensaje de `requiredTrue`, el del validador asíncrono y el motivo de rechazo de un archivo ahora se muestran. Hay mensajes por defecto para `maxlength`, `pattern`, `min` y `max`.
- `defaultValue: false` y `defaultValue: 0` se respetan (antes se convertían en `''`).
- Conectar un formulario ya no borra los valores que trae el HTML (`value`, `checked`, `<option selected>`).
- Un clic en un botón con `data-dynamic-action` dentro de un `<form>` ya no produce además un envío nativo (emitía `formSubmit` dos veces, con datos distintos).
- Un archivo rechazado ya no queda como valor del formulario, ni provoca un error interno al refrescar el input.
- `keyFilter` y las máscaras localizan el campo por `domSelector`; antes dependían de que el atributo `name` coincidiera con `controlName`.
- `keyFilter` ya no bloquea teclas de función, modificadores ni atajos con Alt.
- La posición del cursor al escribir en un campo con máscara.
- Los botones con condiciones basadas en `pristine` / `touched` (`formIsPristine`, `controlsDoNotMatch`…) se recalculan cuando cambia ese estado.

### Cambiado (afecta a quien consume el widget)

- Una expresión `showIf` / `hideIf` inválida deja el campo **visible** y se informa una vez en consola. Antes lo ocultaba en silencio.
- Un campo oculto por la lógica condicional queda deshabilitado y fuera de `value` del formulario, y al ocultarse o mostrarse emite eventos de estado (`controlChanged`, `formStateChanged`).
- `formSubmit` tiene una sola forma: `{ [formId]: { campo: valor } }`, con todos los formularios de la página. Antes, el envío con Enter emitía solo los campos de una sección, sin agrupar.
- `required` considera vacío un checkbox sin marcar.
- El motor añade `novalidate` a los `<form>` inyectados.
- `controlChanged` y `formStateChanged` también se emiten cuando cambia `touched` o `dirty`.
- Con máscara, el control guarda siempre el valor limpio, también en el evento `controlChanged`.

### Añadido

- Validador `matchControl` para comparar un campo con otro (confirmar contraseña).
- Atributo `aria-invalid` en los campos con error.
- Pruebas de integración del formulario con DOM real (`dynamic-viewer.integration.spec.ts`).

### Cambiado

- El repositorio se reorganiza en tres proyectos con dependencias en un solo sentido: `engine` (librería), `runtime` (custom element `<ux-driven-viewer>`) y `playground` (página host para desarrollo).
- La librería pasa a llamarse `@ux-driven-viewer/engine`, exporta su API en `public-api.ts` y vuelve a compilar con `ng build engine`.
- El modal, el loader, los toasts, la carga de contenido y los interceptores HTTP se mueven de la librería y de la app de demo al `runtime`.
- Cada proyecto compila en su propia carpeta de `dist/`.
- La documentación del README se divide por temas en `docs/`.
- Scripts de npm renombrados: `build:engine`, `build:runtime`, `test:engine`, `test:runtime`.

### Añadido

- Playground (`npm start`) con selector de ejemplos y visor de eventos.
- Esquemas de ejemplo en `examples/schemas` y un host mínimo en `examples/host-basico.html`.
- Licencia MIT, guía de contribución, política de seguridad y CI en GitHub Actions.
- `karma.conf.js` compartido, con un launcher headless apto para CI.

### Eliminado

- `bundle.js` y `demo.html`, obsoletos.
- `DynamicInteractionService` y `Builder.interface.ts`, que no se usaban.
- Dependencias sin uso: `@angular/router`, `crypto-js`, `concat`, `fs-extra`.

## [1.0.3] (interna, anterior a 1.0.0)

Versión previa a la reorganización del repositorio. Nunca se publicó; la numeración se reinicia en 1.0.0.

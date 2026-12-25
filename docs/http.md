# Llamar a tu API: `http`

`UXDriven.http` hace las peticiones de tu app. Se configura una vez en `index.js` y se usa en `services/`:

```js
// index.js
UXDriven.createApp({
  http: { baseUrl: '/api' },
  routes: { /* ... */ },
});
```

```js
// services/productos.js
const { http } = UXDriven;

export const listar = (pagina) => http.get('/productos', { params: { pagina } });
export const crear = (producto) => http.post('/productos', producto);
```

Devuelve el cuerpo ya interpretado: un objeto si es JSON, texto si no, y `null` si viene vacío. No supone nada de tu backend: lo que sea distinto [se configura](#adaptarlo-a-tu-backend).

| Función | |
|---|---|
| `http.get(url, opciones?)`, `http.delete(url, opciones?)` | |
| `http.post(url, cuerpo?, opciones?)`, `put`, `patch` | Un objeto se envía como JSON. `FormData`, `URLSearchParams`, `Blob` y texto se envían tal cual. |
| `http.request(método, url, { body, ...opciones })` | Cualquier otro método, o un `DELETE` con cuerpo. |

| Opción | Qué hace |
|---|---|
| `params` | Lo que va tras `?`. Omite `null` y `undefined`; un arreglo repite el nombre. |
| `headers` | Cabeceras de esta petición. |
| `signal` | Un `AbortSignal`, para cancelarla. El que [recibe cada acción](apps.md#al-salir-de-la-pantalla) la cancela al salir de la pantalla. |
| `as` | `'blob'` (descargar un archivo), `'text'` o `'response'` (la `Response` de `fetch`). |
| `auth: false` | Sin la [sesión](session.md). |

Una petición admite también `timeout`, `retries`, `credentials`, `parse`, `errorMessage`, `serializeBody`, `serializeQuery` y `fetch`, y ganan a los de la configuración.

## Errores

Si algo falla, se lanza un `HttpError`. Su `message` se puede mostrar al usuario:

```js
export async function submit({ values, setErrors }) {
  try {
    await crear(values);
  } catch (error) {
    if (error.status === 422) return setErrors({ monto: error.data?.detalle }); // en su campo
    throw error; // un aviso: "No se pudo conectar con el servidor. ..."
  }
}
```

Captura solo lo que sepas resolver. De lo demás [ya se avisa al usuario](apps.md#cuando-algo-falla). Si lo quieres en un sitio fijo de la pantalla, captúralo y guárdalo: `data.error = error.message`. Más sobre `setErrors`: [Errores de un formulario](apps.md#errores-de-un-formulario).

Un error que una acción no captura se informa también con `errorOccurred` y, con `npm start`, [en la propia página](tools.md#errores-en-pantalla). No cuentan una petición cancelada ni la respuesta que terminó la [sesión](session.md#cuando-caduca) de la app.

| Propiedad | |
|---|---|
| `kind` | `'http'` (respondió con error), `'network'`, `'timeout'` o `'aborted'`. |
| `status` | El estado HTTP, o 0 si no hubo respuesta. |
| `data` | El cuerpo de la respuesta. |
| `url`, `response` | |

El mensaje es el del servidor si trae una frase en `message`, `error.message`, `error_description`, `detail`, `error` o `title`; si no, uno según el estado. De un 5xx no se muestra lo que diga el servidor.

## Configuración

| Opción | Por defecto | |
|---|---|---|
| `baseUrl` | — | Va delante de cada URL relativa: `/api`, `https://api.ejemplo.com/v1`. |
| `headers` | — | Un objeto, o una función (puede ser `async`) que recibe `{ url, method, headers, body }`. |
| `origins` | — | Otros orígenes que también son tuyos: `['https://archivos.ejemplo.com']`. |
| `timeout` | `30000` | Milisegundos por intento. `0`: sin límite. |
| `retries` | `2` | Cuántas veces repetir si falla la red o responde 429, 502, 503 o 504. Respeta `Retry-After`, hasta 10 s. Nunca repite un `POST` o un `PATCH`. |
| `credentials` | lo de `fetch` | `'include'` si tu API está en otro origen y usa cookies. |
| `csrf` | — | `{ cookie: 'XSRF-TOKEN', header: 'X-XSRF-TOKEN' }`: devuelve esa cookie en esa cabecera al modificar datos. Las peticiones que hace el widget a rutas relativas ya usan esos dos nombres si la cookie existe; lo que pongas aquí los sustituye, y con `false` no se usa ninguno. |
| `parse`, `errorMessage`, `serializeBody`, `serializeQuery`, `fetch` | — | Ver abajo. |

**`headers`, `csrf`, `credentials` y la sesión solo se envían a tu API**: al origen de `baseUrl` (o al de la página, si no hay) y a los de `origins`. Si pides una URL de otro sitio, no recibe nada de eso.

Lo llevan también las peticiones que hace el widget por su cuenta: `api-url`, sugerencias, validadores y subida de archivos. En ellas escribe la URL entera (`/api/archivos`): no se les pone delante `baseUrl`. Los orígenes de `baseUrl` y `origins` quedan permitidos para [subir archivos](file-upload.md#a-dónde-se-puede-subir) y pedir sugerencias, sin repetirlos en `allowed-origins`.

Se puede cambiar en cualquier momento, también sin `createApp`: `UXDriven.http.config = { baseUrl: '/api' }`.

Lo que pongas en `index.js` lo puede leer cualquiera que abra la página: usa ahí solo claves públicas.

## Adaptarlo a tu backend

**Las respuestas vienen dentro de un sobre.** Basta la ruta de lo que interesa:

```js
http: { baseUrl: '/api', parse: 'data' }                     // { "data": [...] }
```

**Siempre responde 200, y el error va dentro.** Con una función; si lanza un `Error`, la petición falla con ese mensaje:

```js
parse: (body) => {
  if (!body.ok) throw new Error(body.error);
  return body.data;
}
```

Una respuesta vacía (un 204) no pasa por aquí: devuelve `null`.

**GraphQL:**

```js
http: {
  baseUrl: 'https://api.ejemplo.com/graphql',
  parse: ({ data, errors }) => {
    if (errors) throw new Error(errors[0].message);
    return data;
  },
}
// en un servicio
export const yo = () => http.post('', { query: '{ yo { nombre } }' });
```

**Un dato está en una cabecera**, como el total de páginas:

```js
http.get('/productos', { parse: (items, response) => ({ items, total: Number(response.headers.get('X-Total')) }) });
```

**El mensaje de error está en otro sitio**, o quieres escribirlo tú (también en otro idioma):

```js
errorMessage: 'fallo.texto'
errorMessage: (error) => ({ SIN_SALDO: 'No te alcanza el saldo.' })[error.data?.codigo]   // sin valor: el de siempre
```

El motivo de un `Error` que lance `parse` tiene preferencia: es más concreto.

**Espera formularios en vez de JSON**, o escribe los arreglos de otra forma:

```js
serializeBody: (body) => new URLSearchParams(body),
serializeQuery: (params) => new URLSearchParams(params),     // o la librería que uses
```

**No es HTTP, o aún no hay backend.** `fetch` recibe lo mismo que el del navegador y devuelve una `Response`. Sirve para datos de ejemplo, para pruebas o para pasar por un SDK:

```js
fetch: async (url, { method, body }) => Response.json([{ id: '1', nombre: 'Café' }])
```

## El servidor manda

Cambia los datos de la pantalla **cuando el servidor confirme**, no antes: así nunca se ve algo que no ocurrió. Y si responde que alguien se adelantó (409), pide los datos otra vez:

```js
const { http, toast } = UXDriven;

export async function load({ data, signal }) {
  data.productos = await http.get('/productos', { signal });
}

export async function borrar({ data, params, signal }) {
  try {
    await http.delete(`/productos/${params.id}`);
    data.productos = data.productos.filter((producto) => String(producto.id) !== params.id);
  } catch (error) {
    if (error.status !== 409) throw error;
    toast('Otra persona lo cambió. Estos son los datos de ahora.');
    data.productos = await http.get('/productos', { signal });
  }
}
```

Mientras espera, el botón de esa fila se ve ocupado y no se repite; las demás filas siguen disponibles.

## Varias APIs

`UXDriven.http` es la API principal de tu app. ¿Cómo se entra en la otra?

| La otra API | Qué hacer |
|---|---|
| Es independiente: pública, o con su propia clave. | `createHttp` |
| Usa el mismo login que la principal. | `origins` |
| Tiene su propio login. | `createHttp` con `session` |

**Independiente.** Un cliente con su configuración. No recibe nada de lo que pongas en `http`:

```js
// services/mapas.js
export const mapas = UXDriven.createHttp({ baseUrl: 'https://mapas.ejemplo.com', headers: { 'X-Api-Key': '...' } });
```

**El mismo login.** Di que ese origen también es tuyo, y llevará la misma [sesión](session.md):

```js
http: { baseUrl: 'https://api.ejemplo.com', origins: ['https://archivos.ejemplo.com'] }
```

**Su propio login.** Con `session`, el cliente tiene una sesión aparte: su credencial, su renovación, lo que guarda y su salida.

```js
// services/pagos.js
export const pagos = UXDriven.createHttp({
  baseUrl: 'https://pagos.ejemplo.com',
  session: { login: '/entrar', refresh: '/renovar', logout: '/salir' },
});

// en un controlador
await pagos.session.login({ pin });
await pagos.get('/saldo');
```

`pagos.session` funciona como `UXDriven.session`, y admite las mismas opciones menos las de pantallas. Ver [Otra sesión](session.md#otra-sesión-para-otra-api).

### Qué sesión lleva una petición

La decide el cliente con el que la haces:

| Cliente | Sesión |
|---|---|
| `createHttp` con `session: { ... }` | La suya, y nunca otra. |
| `UXDriven.http`, y `createHttp` sin `session` | La de la app. |
| `createHttp` con `session: false` | Ninguna. |

Y solo si la URL es de los orígenes de esa sesión: el `baseUrl` y los `origins` del cliente al que pertenece. A cualquier otro sitio va sin credencial.

Un origen es el esquema, el dominio y el puerto, **sin la ruta**: `/api/ventas` y `/api/rh` son el mismo. Si cada una tiene su login, dale a la segunda su `session`; si la segunda no debe recibir la credencial de la primera, `session: false`. Sin ninguna de las dos cosas, un 401 de la segunda daría por caducada la sesión de la app.

Las cookies son del navegador: a tu mismo dominio las envía siempre, también con `session: false`. Para que no vayan, `credentials: 'omit'`.

## En Node

`import { createHttp } from '@uxdriven/engine/authoring'`. Ahí `baseUrl` debe ser una URL completa.

---

[← Volver al índice de documentación](../README.md#documentación)

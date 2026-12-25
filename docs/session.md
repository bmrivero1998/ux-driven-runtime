# Sesión y rutas privadas

`UXDriven.session` sabe quién ha entrado. Pone la credencial en las peticiones, la renueva cuando caduca y la recupera al recargar.

```js
// index.js
UXDriven.createApp({
  http: { baseUrl: '/api' },
  session: { mode: 'cookie', login: '/login', logout: '/logout', me: '/me' },
  routes: {
    '/': () => import('./screens/inicio.js'),
    '/login': () => import('./screens/entrar.js'),
    '/cuenta': { screen: () => import('./screens/cuenta.js'), auth: true },
  },
});
```

```js
// controllers/entrar.js
const { session } = UXDriven;

export async function submit({ values, setErrors }) {
  try {
    await session.login(values);      // la app vuelve sola a donde el usuario quería ir
  } catch (error) {
    if (error.status === 401) return setErrors({ clave: error.message });
    throw error;
  }
}
```

La plantilla de `app/` lo trae hecho, con una API de demostración: `npm start` y entra en "Mi cuenta".

| `session` | |
|---|---|
| `user`, `isLoggedIn` | El usuario, o `null`. En plantillas, `{{ session.user.nombre }}`; en el menú, `data-text="session.user.nombre"`. |
| `ready` | `false` mientras se averigua, al cargar la página, si había sesión. `await whenReady()` espera a saberlo. |
| `login(datos)`, `logout()` | `logout` cierra la sesión en la app aunque el servidor no responda. |
| `hasRole('admin', 'ventas')` | ¿Tiene alguno? |
| `set({ access, refresh, expiresIn, user })` | Abre una sesión obtenida por otro medio. |
| `configure({ ... })` | Lo que hace la opción `session`, si no usas `createApp`. |

Entrar y salir se propaga a las demás pestañas. Los tokens no se ven en `session`, ni en los eventos, ni en los mensajes de error.

## Recetas

Cada paso (`login`, `logout`, `refresh`, `me`) puede ser:

- una URL: `'/login'`. Es un `POST`, salvo `me`, que es un `GET`;
- una URL con detalles: `{ url, method, body, headers, parse... }`. `body` puede ser una función;
- una función que hace lo que quieras.

Todos son opcionales: configura los que tenga tu backend.

### Cookie del servidor

```js
session: { mode: 'cookie', login: '/login', logout: '/logout', me: '/me' }
```

`me` devuelve el usuario, y un 401 o una respuesta vacía si no hay sesión. Sin él, la app no puede saber al recargar que el usuario sigue dentro. Si tu backend pide CSRF, configura [`http.csrf`](http.md#configuración).

### JWT en JSON

```js
session: { login: '/auth/login', refresh: '/auth/refresh', logout: '/auth/logout' }
```

Se reconocen los nombres habituales: `access_token`, `accessToken`, `access`, `token` o `jwt`; `refresh_token` o `refreshToken`; `expires_in` o `expiresIn` (segundos); y `user`. Con otros, di dónde están:

```js
map: { access: 'datos.jwt', refresh: 'datos.renovar', user: 'datos.perfil' }
map: (respuesta) => ({ access: respuesta.t, user: { nombre: respuesta.n } })
```

`refresh` y `logout` envían `{ refresh_token }` si hay uno. Para otro cuerpo: `refresh: { url: '/auth/refresh', body: ({ refresh }) => ({ token: refresh }) }`. Si el servidor guarda el token de renovación en una cookie httpOnly, no hay que hacer nada: la sesión se recupera al recargar sin guardar nada en la página (si la API está en otro dominio, pon `http.credentials: 'include'` para que el navegador envíe esa cookie). Si viene en el JSON, se pierde al recargar, salvo que elijas otro [`storage`](#seguridad).

### OAuth con usuario y contraseña (formulario)

```js
login: {
  url: 'https://auth.ejemplo.com/token',
  body: ({ correo, clave }) => new URLSearchParams({ grant_type: 'password', username: correo, password: clave }),
}
```

### API key

```js
session: {
  login: ({ clave }) => ({ access: clave }),
  credential: { header: 'X-Api-Key', scheme: '' },
  storage: 'session',
}
```

`credential` puede ser una función, para poner la credencial en la URL o firmar la petición:

```js
credential: ({ url, method, headers, body }, access) => { url.searchParams.set('key', access); }
```

### Un SDK (Firebase, Auth0, Supabase...)

El SDK guarda la sesión y da los tokens. Una función que devuelve la actual sirve para entrar, para renovar y para recuperarla al recargar:

```js
const actual = async () => sdk.user && { access: await sdk.getToken(), expiresIn: 3600, user: sdk.user };

session: {
  login: async ({ correo, clave }) => { await sdk.signIn(correo, clave); return actual(); },
  refresh: actual,          // sin usuario devuelve null: no hay sesión
  logout: () => sdk.signOut(),
}
```

### OAuth / OIDC con redirección

`login` se va a otra página y no devuelve nada. A la vuelta, la pantalla de `redirect_uri` abre la sesión:

```js
session: { login: () => sdk.loginWithRedirect() }

// controllers/vuelta.js, de la ruta '/vuelta'
export async function load({ go }) {
  await UXDriven.session.set(await sdk.handleRedirect());   // { access, refresh, expiresIn, user }
  go('/', { replace: true });
}
```

Si la pantalla de entrar es del propio servidor, indica su dirección en `loginRoute` y no la pongas en `routes`: el navegador irá allí. `nextParam` es el nombre del parámetro con la dirección de vuelta.

### Sin backend

```js
session: { mode: 'cookie', storage: 'local', login: ({ nombre }) => ({ user: { nombre } }) }
```

## Opciones

Un `mode` o un `storage` que no existe se avisa en la consola y se usa el valor por defecto.

| Opción | Por defecto | |
|---|---|---|
| `mode` | `'token'` | `'cookie'`: la credencial la lleva el navegador. |
| `storage` | `'memory'` | `'session'`, `'local'`, o un objeto `{ get, set, remove }` que guarda un texto (puede ser `async`). |
| `credential` | `Authorization: Bearer …` | `{ header, scheme }` o una función. |
| `expired` | `401` | Qué respuesta significa "caducada": un estado, varios, o `(error) => boolean`. |
| `roles` | `user.roles` o `user.role` | Una ruta (`'permisos.lista'`) o `(user) => [...]`. |
| `loginRoute` | `'/login'` | La pantalla para entrar. |
| `afterLogin` | `'/'` | A dónde ir al entrar, si no se venía de otra pantalla. |
| `afterLogout` | `loginRoute` | A dónde ir al salir desde una pantalla privada. |
| `nextParam` | `'next'` | Solo se acepta una ruta de tu propia web. |
| `key` | `'ux-session'` | Cámbiala si hay dos apps en el mismo dominio. Dos sesiones de una página con la misma clave se avisan en la consola. |

La credencial va **solo a tu API**: al origen de `http.baseUrl` y a los de [`http.origins`](http.md#configuración). Vale también para lo que pide el widget por su cuenta: `api-url`, sugerencias, validadores y subida de archivos. Si tu API redirige a otro dominio, el navegador quita `Authorization`, pero no una cabecera propia como `X-Api-Key`.

## Cuando caduca

Si una respuesta dice que la sesión caducó, se llama a `refresh` una sola vez, aunque hubiera varias peticiones (o pestañas) esperando, y cada una se repite una vez. Si se sabe `expiresIn`, se renueva un poco antes.

Si no se puede renovar, se cierra la sesión y la app va a `loginRoute`, cerrando las [ventanas](dialogs.md#con-la-navegación) abiertas; al entrar, se vuelve a la misma pantalla. La petición falla con su error, pero una acción no tiene que capturarlo: no se informa como un fallo. Un fallo de red al renovar no cierra la sesión.

Una petición que empezó con una sesión y termina cuando ya hay otra falla con `kind: 'aborted'`: los datos de un usuario no llegan al siguiente.

Si escribes `login` o `refresh` como función y hace varias peticiones con `http`, pon `{ auth: false }` en las que van después de un `await`.

## Rutas privadas

```js
routes: {
  '/cuenta': { screen: () => import('./screens/cuenta.js'), auth: true },
  '/admin': { screen: () => import('./screens/admin.js'), roles: ['admin'] },
  '/pago': { screen: () => import('./screens/pago.js'), guard: () => carrito.total > 0 || '/carrito' },
  '403': () => import('./screens/sin-permiso.js'),
}
```

| Opción | |
|---|---|
| `auth: true` | Sin sesión, va a `loginRoute`. |
| `roles` | Sin sesión, va a `loginRoute`. Con ella, debe tener ese rol (`'admin'`) o alguno de esos (`['admin', 'ventas']`): si no, se ve la pantalla `403` (hay una por defecto). |
| `guard({ route, session })` | `true` para entrar, otra ruta para ir a ella, y cualquier otra cosa para "sin permiso". Puede ser `async`. |

Con otro nombre (`requiresAuth`, `canActivate`…) la app no arranca y dice cuál es el correcto: así una pantalla privada nunca queda abierta por error.

Si no puede entrar, la pantalla no se descarga. Al recargar en una privada, la app espera a saber si hay sesión: no se ve la pantalla de entrar por un momento.

## Otra sesión, para otra API

Si otra API tiene su propio login, dale a su cliente una `session`. Es independiente: entrar, renovar o salir en una no afecta a la otra, y [ninguna credencial sale por otro cliente](http.md#qué-sesión-lleva-una-petición). Si es el mismo login, basta con [`origins`](http.md#varias-apis).

```js
// services/pagos.js
export const pagos = UXDriven.createHttp({
  baseUrl: 'https://pagos.ejemplo.com',
  session: { login: '/entrar', refresh: '/renovar', logout: '/salir', storage: 'session' },
});
```

```js
// index.js
import { pagos } from './services/pagos.js';

UXDriven.createApp({
  http: { baseUrl: '/api' },
  session: { mode: 'cookie', login: '/login', me: '/me' },     // la de la app
  stores: { pagos: pagos.session },                            // {{ pagos.user.nombre }} en las plantillas y el menú
  routes: {
    '/entrar-pagos': () => import('./screens/entrar-pagos.js'),
    '/pagos': {
      screen: () => import('./screens/pagos.js'),
      guard: async () => {
        await pagos.session.whenReady();                       // al recargar, aún se está recuperando
        return pagos.session.isLoggedIn || '/entrar-pagos';
      },
    },
  },
});
```

Se configura con las opciones de arriba, con dos diferencias:

- **No decide a qué pantalla ir**: no usa `loginRoute`, `afterLogin`, `afterLogout` ni `nextParam`, y `auth` y `roles` de las rutas miran la de la app. Navega tú tras `pagos.session.login(...)`. Cuando termina, `isLoggedIn` pasa a `false` y la petición falla: si la acción no captura el error, el usuario ve un [aviso](apps.md#cuando-algo-falla), "Tu sesión terminó. Vuelve a entrar.", o lo que diga tu servidor. Para ir además a otra pantalla en ese momento:

  ```js
  const app = UXDriven.createApp({ /* ... */ });
  UXDriven.watch(() => pagos.session.isLoggedIn, (dentro) => { if (!dentro) app.go('/entrar-pagos'); });
  ```

- **`key`** es, por defecto, `ux-session:` y su `baseUrl`.

Las peticiones que hace el propio widget llevan la de la app. Para subir un archivo a esta otra API, usa una [función propia](file-upload.md): `upload: (file) => pagos.post('/archivos', file)`.

Con `mode: 'cookie'` en dos APIs del mismo dominio, el navegador envía a cada una las cookies que le correspondan: es el servidor quien las separa, con otro nombre o con `Path`.

## Seguridad

**Las rutas privadas son comodidad, no protección.** El código de la app lo tiene cualquiera que abra la página, y `isLoggedIn` se puede cambiar desde la consola. Es el servidor quien debe comprobar, en cada petición, quién es y qué puede hacer.

Dónde guardar la credencial, de mejor a peor:

| | Un script malicioso en tu página (XSS)... | Al recargar |
|---|---|---|
| Cookie httpOnly, `Secure` y `SameSite` | puede hacer peticiones mientras está abierta, pero no llevársela. | Sigue. Necesita protección CSRF. |
| `memory` | tiene difícil llevársela. | Se pierde, salvo que `refresh` use una cookie httpOnly: es una buena combinación. |
| `session` | la lee y se la lleva. | Sigue, solo en esa pestaña. |
| `local` | la lee y se la lleva, también días después. | Sigue. |

Usa `local` solo si no puedes cambiar el servidor, con tokens de vida corta.

Si el servidor no se entera del `logout` (sin conexión) y la sesión depende de una cookie, seguirá abierta al recargar: se avisa en la consola.

---

[← Volver al índice de documentación](../README.md#documentación)

# Publicar en npm

Para quien mantiene el proyecto. Los paquetes, en el orden en que se publican:

| Paquete | Carpeta | Qué es |
|---|---|---|
| `@uxdriven/core` | `dist/core` | El núcleo, como librería. |
| `@uxdriven/engine` | `dist/engine` | El motor, como librería. Usa `core`. |
| `@uxdriven/runtime` | `dist/runtime` | El script del widget, sus tipos, las herramientas de prueba y el comando `uxdriven`. |
| `@uxdriven/create` | `dist/create` | `npm create @uxdriven`. El proyecto que crea usa `runtime`. |

## La versión

Los cuatro comparten la del `package.json` de la raíz. Se cambia en ese único sitio, y no crea ninguna etiqueta de git:

```bash
npm version 2.0.1 --no-git-tag-version
```

La primera en npm es la **2.0.0**, que ya está puesta: hay cambios incompatibles desde la 1.0.0. Para probar antes con una beta, ponle `2.0.0-beta.0`, `2.0.0-beta.1`… y publícala con la etiqueta `beta`.

Antes de publicar, pasa lo de `[Sin publicar]` en `CHANGELOG.md` a su versión y, la primera vez, quita de `README.md` y `docs/getting-started.md` el aviso de que los paquetes aún no están en npm.

## La primera vez, a mano

Un paquete tiene que existir para poder conectarlo con GitHub Actions. Hace falta npm 11.5.1 o superior (`npm install -g npm@latest`), una cuenta con permiso en la organización `uxdriven` y la verificación en dos pasos activada.

```bash
npm ci
npx playwright install chromium
npm run build
npm run test:ci
npm run test:e2e

npm login
npm publish ./dist/core --access public
npm publish ./dist/engine --access public
npm publish ./dist/runtime --access public
npm publish ./dist/create --access public
```

- El `./` es necesario: sin él, npm entiende `dist/core` como un repositorio de GitHub.
- En cada uno, npm abre el navegador para confirmar con la llave de seguridad.
- Con una beta, añade `--tag beta` a los cuatro. Aun así, npm puede poner también `latest` a la primera versión de un paquete, porque no hay otra.
- Para verlo antes sin publicar nada: `npm publish ./dist/core --access public --dry-run`.
- Una versión publicada no se puede reemplazar. Si algo salió mal, sube la versión y publica de nuevo.

Compruébalo en una carpeta vacía: `npm create @uxdriven@latest prueba`, o `@uxdriven@beta`.

## Las siguientes, desde GitHub Actions

Con [Trusted Publishing](https://docs.npmjs.com/trusted-publishers), GitHub se identifica ante npm en cada publicación. No hay tokens que guardar ni que caduquen; npm, además, deja de admitir en enero de 2027 publicar directamente con tokens.

### Conectar los paquetes

En npmjs.com, en **cada uno** de los cuatro: *Settings* → *Trusted Publisher* → *GitHub Actions*.

| Campo | Valor |
|---|---|
| Organization or user | `bmrivero1998` |
| Repository | `ux-driven-runtime` |
| Workflow filename | `publish.yml` |
| Environment name | vacío |
| Allowed actions | marca `npm publish` |

**La conexión caduca si no se publica con ella en 2 días.** Hazlo cuando tengas una versión nueva preparada; si caduca, bórrala y créala de nuevo.

### Publicar

1. Cambia la versión, sube el cambio a `main` y espera a que la CI termine bien.
2. En GitHub: *Actions* → *Publicar en npm* → *Run workflow*, en `main`.

[`publish.yml`](../.github/workflows/publish.yml) solo se ejecuta así, a mano. Pasa las pruebas, monta los paquetes y los publica en orden. Una versión con guion (`2.1.0-beta.0`) va a la etiqueta `beta`; las demás, a `latest`. Si se corta a la mitad, vuelve a ejecutarlo: se salta los que ya están.

El permiso para publicar (`id-token: write`) solo lo tiene el último trabajo, que no instala dependencias. npm añade la procedencia: qué commit y qué ejecución produjeron cada paquete.

Requisitos que ya cumple: ejecutores de GitHub, Node 22.14 y npm 11.5.1 o superiores, y un `repository.url` igual al del repositorio. Si el repositorio o `publish.yml` cambian de nombre, hay que cambiar también la conexión en npm.

### Cerrar la otra puerta

Cuando la primera publicación automática haya funcionado, en cada paquete: *Settings* → *Publishing access* → **Require two-factor authentication and disallow tokens**. Trusted Publishing sigue funcionando, y nadie puede publicar con un token robado.

---

[← Volver al índice de documentación](../README.md#documentación)

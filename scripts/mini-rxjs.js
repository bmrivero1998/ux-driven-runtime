/**
 * El widget lleva una versión pequeña de RxJS, con solo lo que usa: unos 5 kB menos con gzip.
 * Se compila en lugar de `rxjs`; los paquetes `core` y `engine` siguen usando el de siempre.
 */
const path = require('path');

const FILE = 'projects/runtime/src/lib/rxjs/mini-rxjs.ts';
const file = path.join(__dirname, '..', FILE);

/** Para la opción `alias` de esbuild. */
const alias = { rxjs: file, 'rxjs/operators': file };

/** Añade a los errores de esbuild qué hacer cuando al archivo le falta algo de RxJS. */
const explainMissing = {
  name: 'mini-rxjs',
  setup: (build) =>
    build.onEnd(({ errors, warnings, metafile }) => {
      const missing = [...errors, ...warnings].flatMap(({ text }) => {
        // `import { x }`, `import * as rx` con `rx.x`, y `import 'rxjs/x'`.
        const name = /^(?:No matching export in|Import) "(.*)" (?:for import|will always be undefined because there is no matching export in) "(.*)"/.exec(text);
        if (name) return name.slice(1).some((part) => part.endsWith('mini-rxjs.ts')) ? name.slice(1).filter((part) => !part.endsWith('mini-rxjs.ts')) : [];
        return /^Could not resolve .*"(rxjs\/[^"]+)"/.exec(text)?.[1] ?? [];
      });
      if (Object.keys(metafile?.inputs ?? {}).some((input) => input.includes('node_modules/rxjs/'))) missing.push('rxjs');
      if (!missing.length) return undefined;
      return { errors: [{ text: `El widget no lleva RxJS, sino su propia versión, y le falta: ${[...new Set(missing)].join(', ')}. Añádelo en ${FILE}, con su caso en mini-rxjs.spec.ts, o no lo uses.` }] };
    }),
};

module.exports = { alias, explainMissing };

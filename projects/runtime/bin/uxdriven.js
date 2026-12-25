#!/usr/bin/env node
/** El comando `uxdriven` del paquete. `lib/` es la copia de `scripts/lib` que hace `npm run build:packages`. */
const path = require('path');
const { run } = require('../lib/cli');
const { version } = require('../package.json');

run(process.argv.slice(2), { widget: path.join(__dirname, '..', 'ux-driven-viewer.js'), version });

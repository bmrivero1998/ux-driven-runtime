#!/usr/bin/env node
/** El comando `uxdriven` del paquete. `lib/` es la copia de `scripts/lib` que hace `npm run build:packages`. */
const path = require('path');
const { run } = require('../lib/cli');
const { version } = require('../package.json');

const file = (name) => path.join(__dirname, '..', name);
run(process.argv.slice(2), { widget: file('ux-driven-viewer.js'), devWidget: file('ux-driven-viewer.dev.js'), version });

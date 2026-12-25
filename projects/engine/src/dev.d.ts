/**
 * ¿Van los avisos para quien escribe la pantalla? Sí, salvo en el script de producción, donde
 * `scripts/build.js` la cambia por `false` y esbuild quita el código. Se escribe entera en cada
 * `if`, y siempre `!== false`: sin compilar así (los paquetes de npm, las pruebas) no está definida.
 * Nunca dentro de ella una comprobación de seguridad ni un `errorOccurred`.
 */
declare var UX_DEV: boolean | undefined;

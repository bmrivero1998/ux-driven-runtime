/**
 * Qué clase de aviso trae `errorOccurred`, en `event.code`. No depende del
 * idioma del mensaje, que va en `event.detail`. Los demás no llevan `code`:
 * son problemas del contenido o del código. Ver `docs/errors.md`.
 */
export type ErrorCode = 'form-invalid' | 'form-pending' | 'load-failed' | 'screen-failed';

/** Escribe en la consola lo que informa un visor. Lo que el usuario ya ve (un formulario sin rellenar, la página de error) va como `info`. */
export function logErrors(viewer: HTMLElement, name: string): void {
  viewer.addEventListener('errorOccurred', (event) => {
    const { detail, code } = event as CustomEvent<string> & { code?: ErrorCode };
    console[code && code !== 'screen-failed' ? 'info' : 'warn'](`[${name}] ${detail}`);
  });
}

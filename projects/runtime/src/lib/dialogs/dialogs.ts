import { DynamicClickPayload, ScreenContext, ScreenModule, localize, refreshPieces, withData, rememberControl } from '@uxdriven/engine';
import { ErrorCode, logErrors } from '../widget/log-errors';
import { standaloneContext } from '../screen/screen-instance';
import { state } from './state';
import { addStyles, button, closeButton, element } from './styles';
import { placeToasts } from './toast';

export interface ConfirmOptions {
  /** Título de la ventana, encima del texto. */
  title?: string;
  /** Texto del botón que acepta. */
  accept?: string;
  /** Texto del botón que cancela; `false` lo quita, para un mensaje que solo se acepta. */
  cancel?: string | false;
  /** La acción no se puede deshacer: el botón es rojo y el foco empieza en "Cancelar". */
  danger?: boolean;
}

/** Un archivo de pantalla, su `import()`, o una función que lo importa. */
export type ModalSource = ScreenModule | Promise<ScreenModule> | (() => ScreenModule | Promise<ScreenModule>);

/** Pregunta y espera la respuesta. Cerrar con Esc o pulsando fuera equivale a cancelar. */
export function confirm(text: string, options: ConfirmOptions = {}): Promise<boolean> {
  const { title, accept, cancel, danger } = options;
  const { dialog, finish, show, result } = createDialog('ux-confirm', false);
  const message = element('div', 'ux-dialog-text', String(text));
  message.id = `ux-dialog-text-${++state.count}`;
  dialog.setAttribute('role', 'alertdialog');
  dialog.setAttribute('aria-label', title || message.textContent!);
  if (title) {
    dialog.setAttribute('aria-describedby', message.id);
    dialog.append(heading(title));
  }

  const actions = element('div', 'ux-dialog-actions');
  const acceptButton = button(`ux-button ux-button-${danger ? 'danger' : 'primary'}`, accept ?? '', () => finish(true));
  if (accept === undefined) localize(acceptButton, 'accept');
  if (cancel !== false) {
    const cancelButton = button('ux-button', cancel ?? '', () => finish(false));
    if (cancel === undefined) localize(cancelButton, 'cancel');
    actions.append(cancelButton);
  }
  actions.append(acceptButton);
  dialog.append(message, actions);
  show(danger ? [] : [acceptButton]); // sin indicarlo, el foco va al primero: "Cancelar"
  return result;
}

/**
 * Abre una pantalla en una ventana y espera a que se cierre. Devuelve lo que su
 * acción pase a `close(...)`, o `undefined` si se cancela. Si la pantalla no se
 * puede pintar no se abre, y la promesa falla.
 */
export async function modal<T = any>(source: ModalSource, options: { data?: Record<string, any> } = {}): Promise<T | undefined> {
  if (state.opening?.()) return undefined; // un doble clic mientras se descarga
  const { dialog, finish, show, result, isOpen } = createDialog<T | undefined>('ux-modal', undefined);
  state.opening = isOpen;
  try {
    // Si se cancela mientras se descarga, no se espera a que termine.
    const module = await Promise.race([typeof source === 'function' ? source() : source, result as Promise<never>]);
    if (!isOpen()) return await result;
    if (!module?.template && !module?.components) throw new Error('modal necesita un archivo de pantalla: modal(() => import("./detalle.js")).');

    const title = heading('');
    const header = element('div', 'ux-dialog-header');
    header.append(title, closeButton(() => finish(undefined)));
    const body = element('div', 'ux-dialog-body');
    const viewer = document.createElement('ux-driven-viewer');
    const base = state.context ?? standaloneContext();
    const nameDialog = () => {
      const name = title.textContent || viewer.querySelector('h1, h2, h3')?.textContent || '';
      if (name !== dialog.getAttribute('aria-label')) dialog.setAttribute('aria-label', name);
    };
    const context: ScreenContext = {
      ...base,
      go: (path, goOptions) => {
        base.go(path, goOptions);
        closeDialogs(); // en una app ya las cerró el cambio de pantalla
      },
      close: (value) => finish(value as T),
      setTitle: (text) => {
        const role = text ? 'heading' : 'none';
        if (text !== title.textContent) title.textContent = text;
        if (role !== title.getAttribute('role')) title.setAttribute('role', role);
        setTimeout(nameDialog); // la plantilla se pinta después del título
      },
    };
    Object.assign(viewer, {
      showBackToTop: false,
      screenContext: context,
      // Un id propio: sus estilos y sus campos no deben mezclarse con los de la pantalla de debajo.
      screen: { ...module, id: `modal-${++state.count}`, data: withData(module.data, options.data) },
      tabIndex: -1,
    });
    viewer.style.outline = 'none';
    logErrors(viewer, 'modal');
    let failure: Error | undefined;
    viewer.addEventListener('errorOccurred', (event) => {
      const { detail, code } = event as CustomEvent<string> & { code?: ErrorCode };
      if (code === 'screen-failed') failure = new Error(detail);
    });
    // Fuera de una app, el visor deja los enlaces al host, que aquí es la ventana: se abren como cualquier otro.
    viewer.addEventListener('actionTriggered', (event) => {
      const { action, payload } = (event as CustomEvent<DynamicClickPayload>).detail;
      if (action === 'navigate' && payload && !payload.route.startsWith('#')) base.go(payload.route);
    });
    body.append(viewer);
    dialog.append(header, body);

    // Se pinta antes de mostrarla, para no enseñarla vacía y saber dónde poner el foco.
    document.body.append(dialog);
    await new Promise((resolve) => setTimeout(resolve));
    if (failure) throw failure; // la plantilla falló: no se abre vacía
    nameDialog();
    show(viewer.querySelectorAll('input, select, textarea'));
  } catch (error) {
    finish(undefined);
    throw error;
  } finally {
    if (state.opening === isOpen) state.opening = undefined;
  }
  return result;
}

/**
 * Cierra todas las ventanas, como si se cancelaran. Quien las abrió no continúa
 * hasta que termine `until`: con la pantalla nueva ya abierta, su `go` no tiene efecto.
 */
export function closeDialogs(until: Promise<unknown> = Promise.resolve()): void {
  const after = until.then(() => new Promise((resolve) => setTimeout(resolve)));
  [...state.open].reverse().forEach((cancel) => cancel(after));
}

function createDialog<T>(className: string, cancelled: T) {
  addStyles();
  const active = document.activeElement;
  const opener = active instanceof HTMLElement ? rememberControl(active) : () => null;
  const dialog = element('dialog', `ux-dialog ${className}`);
  let resolve!: (value: T | Promise<T>) => void;
  const result = new Promise<T>((done) => (resolve = done));
  // Después de un `await` no se sabe cuál la abre: cuentan todas las que están en marcha.
  const openers = state.task ? [state.task] : [...state.tasks];
  let isShown = false;
  const countWindow = (change: number) =>
    openers.forEach((task) => {
      task.windows += change;
      task.paint();
    });

  const cancel = (after?: Promise<unknown>) => finish(after ? after.then(() => cancelled) : cancelled);
  const finish = (value: T | Promise<T>) => {
    if (!state.open.delete(cancel)) return;
    dialog.close();
    if (state.region) placeToasts(); // los avisos no se van con la ventana
    dialog.remove();
    if (isShown) countWindow(-1);
    opener()?.focus({ preventScroll: true });
    resolve(value);
  };
  state.open.add(cancel);

  // Lo que queda de un doble clic, o de Enter mantenido, sobre el botón que la abrió no es una respuesta.
  let answering = false;
  const ignoreLeftover = (event: Event) => {
    answering ||= !((event as KeyboardEvent).repeat || (event as MouseEvent).detail > 1);
    if (answering) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  for (const type of ['mousedown', 'click', 'keydown']) dialog.addEventListener(type, ignoreLeftover, true);

  // El navegador cierra con Esc, y avisa con `close`. Un componente de dentro puede emitir otro `close`.
  dialog.addEventListener('close', ({ target }) => target === dialog && cancel());
  let pressedOutside = false;
  const isOutside = ({ target, clientX: x, clientY: y }: MouseEvent) => {
    const box = dialog.getBoundingClientRect();
    return target === dialog && (x < box.left || x > box.right || y < box.top || y > box.bottom);
  };
  // Empezar y acabar fuera: seleccionar texto arrastrando no la cierra.
  dialog.addEventListener('pointerdown', (event) => (pressedOutside = isOutside(event)));
  dialog.addEventListener('click', (event) => {
    if (pressedOutside && isOutside(event)) cancel();
  });

  return {
    dialog,
    result,
    finish,
    isOpen: () => state.open.has(cancel),
    /** `focus`: dónde empieza el foco; el primero que lo admita (puede haber campos ocultos o desactivados). */
    show: (focus: Iterable<HTMLElement>) => {
      if (!state.open.has(cancel)) return; // `load` ya la cerró
      document.body.append(dialog);
      dialog.showModal();
      isShown = true;
      countWindow(1);
      for (const control of focus) {
        control.focus();
        if (control === document.activeElement) break;
      }
      refreshPieces(); // esperaban a que tuviera tamaño, y pueden llevarse el foco
      if (state.region) placeToasts();
    },
  };
}

/** Un título que no hereda el tamaño ni los márgenes que la página dé a sus `h2`. */
function heading(text: string): HTMLElement {
  const title = element('div', 'ux-dialog-title', text);
  title.setAttribute('role', 'heading');
  title.setAttribute('aria-level', '2');
  return title;
}

import { FormControl, Renderer2, ValidationErrors } from '@ux-driven-viewer/core';
import { Observable, Subscription } from 'rxjs';
import { FileUploadChange, FileUploadConfig } from '../../models/form-field-mapping.model';
import { FileUploadService } from './file-upload.service';
import { UploadState } from './file-upload-transfer.service';

/**
 * Lo que un campo de archivo sabe y no está en el valor del formulario. Es
 * independiente del HTML: si la pantalla se vuelve a pintar, el campo nuevo
 * sigue con él, incluida la subida en curso.
 */
export interface FileFieldState {
  /** Lo que eligió el usuario. Tras subirlo, el valor del campo ya es la respuesta del servidor. */
  files: File[];
  /** Por qué se rechazó lo último que eligió. */
  error?: ValidationErrors;
  upload?: { state$: Observable<UploadState>; cancel: () => void };
  /** Otro campo va a seguir con este estado: al soltarlo no se cancela la subida. */
  handedOver?: boolean;
}

export interface FileFieldOptions {
  element: HTMLInputElement;
  container: HTMLElement;
  config: FileUploadConfig | undefined;
  control: FormControl;
  state: FileFieldState;
  renderer: Renderer2;
  service: FileUploadService;
  /** Empieza a subir. Lanza un error si no puede. */
  startUpload: (files: File[]) => FileFieldState['upload'];
  onSelected: (files: File | File[]) => void;
  onError: (error: ValidationErrors) => void;
  onUploadChange: (change: Omit<FileUploadChange, 'controlName' | 'formId'>) => void;
}

/** Conecta un `<input type="file">`: valida, sube, lista los archivos y muestra el avance. Devuelve cómo soltarlo. */
export function bindFileField(options: FileFieldOptions): () => void {
  const { element, container, config, control, state, renderer, service } = options;
  const find = (selector: string | undefined) => (selector ? container.querySelector<HTMLElement>(selector) : null);
  const progressElement = find(config?.progressSelector);
  const listElement = find(config?.fileListSelector);
  const clearButton = find(config?.clearSelector);
  // Un avance que empieza oculto solo se ve mientras sube.
  const hidesProgress = !!progressElement?.hidden;
  const listeners: Array<() => void> = [];
  let view = new Subscription();
  /** El último valor que puso este campo: cualquier otro viene de fuera. */
  let current: unknown = control.value;

  const setValue = (value: unknown, emitEvent = true) => {
    current = value;
    control.setValue(value, { emitEvent });
  };

  const cancelUpload = () => {
    view.unsubscribe();
    state.upload?.cancel();
    state.upload = undefined;
  };

  /** Olvida lo elegido, sin tocar el valor del formulario. */
  const forget = () => {
    cancelUpload();
    state.files = [];
    state.error = undefined;
    paintFiles();
    paintProgress(null);
  };

  const reject = (error: ValidationErrors) => {
    // Va antes de reportar el error: cambiar el valor revalida el control y lo borraría.
    setValue(null, false);
    element.value = ''; // para poder volver a elegir el mismo archivo
    forget();
    state.error = error;
    options.onError(error);
  };

  const paintFiles = () => {
    const labels = state.files.length > 0 ? state.files.map(describe) : listOf(control.value).map(describe).filter(Boolean);
    if (clearButton) renderer.setProperty(clearButton, 'hidden', labels.length === 0 || control.disabled);
    if (!listElement) return;
    if (!(listElement instanceof HTMLUListElement || listElement instanceof HTMLOListElement)) {
      renderer.setProperty(listElement, 'textContent', labels.join(', '));
      return;
    }
    listElement.replaceChildren(
      ...labels.map((label) => {
        const item: HTMLElement = renderer.createElement('li');
        renderer.setProperty(item, 'textContent', label);
        return item;
      }),
    );
  };

  /** Un `<progress>`, o el texto `45%` en cualquier otro elemento. `null` lo reinicia. */
  const paintProgress = (percent: number | null) => {
    if (!progressElement) return;
    if (hidesProgress) renderer.setProperty(progressElement, 'hidden', percent === null || percent === 100);
    if (progressElement instanceof HTMLProgressElement) {
      renderer.setProperty(progressElement, 'max', 100);
      // Sin `value` se ve "en marcha": puede que quien sube no informe del avance.
      if (percent === 0) renderer.removeAttribute(progressElement, 'value');
      else renderer.setProperty(progressElement, 'value', percent ?? 0);
    } else {
      renderer.setProperty(progressElement, 'textContent', percent === null ? '' : `${percent}%`);
    }
  };

  /** Un `File` con su tamaño. De un valor que vino del servidor, su nombre o el final de su URL. */
  const describe = (value: unknown): string => {
    if (value instanceof File) return `${value.name} (${service.formatBytes(value.size)})`;
    if (typeof value === 'string') return value.split(/[?#]/)[0].split('/').pop() ?? '';
    const { name } = (value ?? {}) as { name?: unknown };
    return typeof name === 'string' ? name : '';
  };

  /** Mientras sube, el control está `pending`: el formulario no se puede enviar. */
  const followUpload = () => {
    control.markAsPending();
    paintProgress(0);
    view = new Subscription();
    view.add(
      state.upload!.state$.subscribe({
        next: ({ status, progress, result }) => {
          paintProgress(progress);
          if (status === 'uploading') {
            options.onUploadChange({ status, progress });
            return;
          }
          state.upload = undefined;
          // Una respuesta vacía no deja el campo vacío: queda el nombre del archivo.
          const names = state.files.map((file) => file.name);
          const value = Array.isArray(result) ? result.map((item, i) => item ?? names[i] ?? null) : result ?? names[0];
          setValue(value);
          control.markAsDirty();
          control.markAsTouched();
          options.onUploadChange({ status, progress, result: value });
        },
        error: (error: unknown) => fail(error),
      }),
    );
  };

  const fail = (error: unknown) => {
    const message = error instanceof Error ? error.message : 'No se pudo subir el archivo.';
    reject({ upload: message });
    options.onUploadChange({ status: 'error', progress: 0, error: message });
  };

  const onChange = () => {
    const files = Array.from(element.files ?? []);
    if (files.length === 0) {
      setValue(null);
      forget();
      return;
    }

    cancelUpload();
    state.error = undefined;
    const errors = service.validateFiles(files, config);
    if (errors.length > 0) {
      reject({ fileValidation: errors });
      return;
    }

    state.files = files;
    const value = config?.multiple ? files : files[0];
    setValue(value);
    control.markAsDirty();
    control.markAsTouched();
    paintFiles();
    options.onSelected(value);

    if (!config?.uploadUrl && !config?.upload) return;
    try {
      state.upload = options.startUpload(files);
    } catch (error) {
      fail(error);
      return;
    }
    followUpload();
  };

  if (config?.accept) renderer.setAttribute(element, 'accept', config.accept);
  if (config?.multiple) renderer.setAttribute(element, 'multiple', 'true');
  listeners.push(renderer.listen(element, 'change', onChange));

  if (clearButton) {
    listeners.push(
      renderer.listen(clearButton, 'click', () => {
        control.setValue(null);
        control.markAsDirty();
        control.markAsTouched();
        element.focus(); // el botón desaparece y el foco se perdería
      }),
    );
  }

  // Lo cambió otro: el botón de quitar, `reset`, o el host. Lo elegido ya no vale.
  const values = control.valueChanges.subscribe((value) => {
    if (value === current) return;
    current = value;
    if (listOf(value).length === 0) element.value = '';
    forget();
  });

  // El campo puede venir de antes: con lo que ya tenía elegido o subiendo, o con el valor que trajo el servidor.
  const chosen = state.files.length > 0 ? state.files : listOf(control.value).filter((value) => value instanceof File);
  if (chosen.length > 0) showInInput(element, chosen as File[]);
  if (chosen.length > 0 || listOf(control.value).length > 0) paintFiles();
  if (state.upload) followUpload();
  else if (state.error) options.onError(state.error);

  return () => {
    values.unsubscribe();
    listeners.forEach((unlisten) => unlisten());
    listeners.length = 0;
    if (state.handedOver) {
      view.unsubscribe();
      state.handedOver = false;
    } else {
      cancelUpload();
    }
  };
}

const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : value === null || value === undefined || value === '' ? [] : [value]);

/** El navegador solo deja asignar archivos así. No dispara `change`. */
function showInInput(element: HTMLInputElement, files: File[]): void {
  if (element.type !== 'file') return;
  const transfer = new DataTransfer();
  files.forEach((file) => transfer.items.add(file));
  element.files = transfer.files;
}

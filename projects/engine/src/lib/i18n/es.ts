/**
 * Los textos propios del framework que ve el usuario. Una app los cambia en sus
 * `messages`, con `ux.` delante: `'ux.errors.required': 'Falta este dato.'`.
 * Lo que solo lee quien programa (la consola) no está aquí: va siempre en español.
 */
export const es = {
  accept: 'Aceptar',
  cancel: 'Cancelar',
  close: 'Cerrar',
  retry: 'Reintentar',
  remove: 'Quitar',
  notices: 'Avisos',
  information: 'Información',
  loading: 'Cargando',
  loadingForm: 'Cargando formulario...',
  backToTop: 'Volver arriba',

  online: 'En línea',
  busy: 'Ocupado',
  offline: 'Sin conexión',

  steps: 'Pasos',
  previous: 'Atrás',
  next: 'Siguiente',
  submit: 'Enviar',

  actions: 'Acciones',
  empty: 'No hay datos.',
  more: '{list} y {n} más',
  editor: 'Escribe aquí...',
  showPassword: 'Mostrar la contraseña',

  errors: {
    required: 'Este campo es obligatorio.',
    email: 'Formato de correo inválido.',
    minlength: 'Escribe al menos {requiredLength} caracteres.',
    maxlength: 'Escribe como máximo {requiredLength} caracteres.',
    pattern: 'El formato no es válido.',
    min: 'Debe ser {min} o más.',
    max: 'Debe ser {max} o menos.',
    matchvalue: 'El valor no es el esperado.',
    matchcontrol: 'Los valores no coinciden.',
    generic: 'Entrada inválida.',
  },

  form: {
    invalid: 'El formulario contiene errores.',
    /** Un error de un campo que llegó sin explicación. */
    invalidValue: 'Valor no válido.',
    pending: 'Hay operaciones en curso (por ejemplo, un archivo subiéndose). Espera a que terminen para enviar.',
  },

  file: {
    saved: 'Archivo guardado',
    uploading: 'Subiendo {label}',
    tooBig: 'El archivo {name} excede el tamaño máximo de {size}',
    wrongType: 'El archivo {name} no es de un tipo aceptado: {accept}',
    tooMany: { one: 'Máximo {n} archivo permitido', other: 'Máximo {n} archivos permitidos' },
    failed: 'No se pudo subir "{name}".',
    failedStatus: 'No se pudo subir "{name}" (HTTP {status}).',
    offline: 'No se pudo subir "{name}": sin conexión con el servidor.',
    noPath: 'No se pudo subir "{name}": la respuesta del servidor no trae "{path}".',
    rejectedSize: 'El servidor rechazó "{name}": el archivo es demasiado grande.',
    rejectedType: 'El servidor rechazó "{name}": tipo de archivo no admitido.',
    forbidden: 'No tienes permiso para subir "{name}".',
    error: 'No se pudo subir el archivo.',
    noUrl: 'El campo no tiene una URL de subida configurada.',
    untrustedUrl: 'La URL de subida apunta a un origen no permitido.',
  },

  http: {
    network: 'No se pudo conectar con el servidor. Revisa tu conexión.',
    timeout: 'El servidor tardó demasiado en responder.',
    aborted: 'La petición se canceló.',
    unauthorized: 'No pudimos comprobar tu identidad. Revisa tus datos de acceso.',
    forbidden: 'No tienes permiso para hacer esto.',
    notFound: 'No encontramos lo que buscas.',
    conflict: 'Los datos cambiaron mientras los editabas. Vuelve a intentarlo.',
    tooMany: 'Demasiadas peticiones seguidas. Espera un momento.',
    unavailable: 'El servidor no está disponible. Inténtalo más tarde.',
    failed: 'No se pudo completar la petición.',
    badResponse: 'La respuesta del servidor no es válida.',
  },

  session: {
    changed: 'La sesión cambió mientras se hacía la petición.',
    unknown: 'El servidor no reconoce la sesión.',
    /** Caducó mientras el usuario hacía algo, y no se pudo renovar. */
    ended: 'Tu sesión terminó. Vuelve a entrar.',
  },

  /** Las pantallas que pone `createApp` si la app no tiene las suyas. */
  app: {
    home: 'Ir al inicio',
    notFound: 'Página no encontrada',
    forbiddenTitle: 'Sin permiso',
    forbidden: 'No tienes permiso para ver esta página',
    loadFailed: 'No se pudo abrir la página',
    checkConnection: 'Revisa tu conexión.',
    /** Una acción falló por algo que el usuario no puede entender ni arreglar. */
    actionFailed: 'Algo salió mal. Inténtalo de nuevo.',
  },

  /** Las páginas de error del visor, cuando falla la carga del JSON. */
  load: {
    failed: 'Error cargando configuración dinámica',
    notFoundTitle: 'No encontramos este contenido',
    notFound: 'El contenido que buscas no existe o cambió de lugar.',
    forbiddenTitle: 'Acceso no autorizado',
    forbidden: 'No tienes permisos para ver este contenido, o tu sesión expiró.',
    unavailableTitle: 'Servicio no disponible',
    unavailable: 'No pudimos conectar con el servidor. Inténtalo de nuevo en unos minutos.',
    errorTitle: 'Algo salió mal',
    error: 'No pudimos cargar el contenido. Inténtalo de nuevo.',
  },
};

type Text = string | { other: string };
type Plural = { other: string } & Partial<Record<Intl.LDMLPluralRule, string>>;
type Texts<T> = { [K in keyof T]: T[K] extends string ? string : T[K] extends { other: string } ? Plural : Texts<T[K]> };
type Keys<T> = { [K in keyof T & string]: T[K] extends Text ? K : `${K}.${Keys<T[K]>}` }[keyof T & string];

/** Todos los textos del framework, para traducirlo a otro idioma sin olvidar ninguno. */
export type FrameworkTexts = Texts<typeof es>;
export type FrameworkKey = Keys<typeof es>;

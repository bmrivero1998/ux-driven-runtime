import type { FrameworkTexts } from './es';

/** Los textos del framework en inglés. No va en el widget: se importa aparte (ver docs/i18n.md). */
const en: FrameworkTexts = {
  accept: 'OK',
  cancel: 'Cancel',
  close: 'Close',
  retry: 'Try again',
  remove: 'Remove',
  notices: 'Notifications',
  information: 'Information',
  loading: 'Loading',
  loadingForm: 'Loading form...',
  backToTop: 'Back to top',

  online: 'Online',
  busy: 'Busy',
  offline: 'Offline',

  steps: 'Steps',
  previous: 'Back',
  next: 'Next',
  submit: 'Submit',

  actions: 'Actions',
  empty: 'No data.',
  more: '{list} and {n} more',
  editor: 'Write here...',
  showPassword: 'Show password',

  errors: {
    required: 'This field is required.',
    email: 'Invalid email format.',
    minlength: 'Enter at least {requiredLength} characters.',
    maxlength: 'Enter {requiredLength} characters or fewer.',
    pattern: 'The format is not valid.',
    min: 'Must be {min} or more.',
    max: 'Must be {max} or less.',
    matchvalue: 'The value is not the expected one.',
    matchcontrol: 'The values do not match.',
    generic: 'Invalid value.',
  },

  form: {
    invalid: 'The form has errors.',
    invalidValue: 'Invalid value.',
    pending: 'Something is still in progress (a file upload, for example). Wait until it finishes to submit.',
  },

  file: {
    saved: 'Saved file',
    uploading: 'Uploading {label}',
    tooBig: 'The file {name} exceeds the maximum size of {size}',
    wrongType: 'The file {name} is not an accepted type: {accept}',
    tooMany: { one: 'Only {n} file allowed', other: 'Only {n} files allowed' },
    failed: 'Could not upload "{name}".',
    failedStatus: 'Could not upload "{name}" (HTTP {status}).',
    offline: 'Could not upload "{name}": no connection to the server.',
    noPath: 'Could not upload "{name}": the server response has no "{path}".',
    rejectedSize: 'The server rejected "{name}": the file is too large.',
    rejectedType: 'The server rejected "{name}": file type not supported.',
    forbidden: 'You do not have permission to upload "{name}".',
    error: 'Could not upload the file.',
    noUrl: 'The field has no upload URL configured.',
    untrustedUrl: 'The upload URL points to an origin that is not allowed.',
  },

  http: {
    network: 'Could not connect to the server. Check your connection.',
    timeout: 'The server took too long to respond.',
    aborted: 'The request was cancelled.',
    unauthorized: 'We could not verify your identity. Check your sign-in details.',
    forbidden: 'You do not have permission to do this.',
    notFound: 'We could not find what you are looking for.',
    conflict: 'The data changed while you were editing it. Please try again.',
    tooMany: 'Too many requests in a row. Wait a moment.',
    unavailable: 'The server is not available. Please try again later.',
    failed: 'The request could not be completed.',
    badResponse: 'The server response is not valid.',
  },

  session: {
    changed: 'The session changed while the request was being made.',
    unknown: 'The server does not recognize the session.',
    ended: 'Your session has ended. Please sign in again.',
  },

  app: {
    home: 'Go to the home page',
    notFound: 'Page not found',
    forbiddenTitle: 'No permission',
    forbidden: 'You do not have permission to see this page',
    loadFailed: 'The page could not be opened',
    checkConnection: 'Check your connection.',
    actionFailed: 'Something went wrong. Please try again.',
  },

  load: {
    failed: 'Error loading dynamic configuration',
    notFoundTitle: 'We could not find this content',
    notFound: 'The content you are looking for does not exist or has moved.',
    forbiddenTitle: 'Access not authorized',
    forbidden: 'You do not have permission to see this content, or your session expired.',
    unavailableTitle: 'Service unavailable',
    unavailable: 'We could not connect to the server. Try again in a few minutes.',
    errorTitle: 'Something went wrong',
    error: 'We could not load the content. Please try again.',
  },
};

export default en;

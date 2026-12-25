/**
 * Playground: una página host de mentira para desarrollar y probar el widget.
 *
 * No usa la API interna: consume `<ux-driven-viewer>` igual que lo haría
 * cualquier host real (propiedades JS + eventos del DOM). Lo único que comparte
 * con el runtime es que lo importa desde el código fuente para tener recarga
 * en caliente con `npm start`.
 */
import '../../runtime/src/main';

/** Esquemas servidos desde examples/schemas (ver scripts/serve.js). */
const EXAMPLES: Record<string, string> = {
  'Contacto (archivo de pantalla)': 'screens/contacto.js',
  'Tienda (pantalla en JavaScript)': 'screens/tienda.js',
  'Componentes (sin escribir HTML)': 'schemas/componentes.json',
  'Pasos, radios, archivo y tabla (necesita npm run mock-api)': 'schemas/solicitud.json',
  'Static y dynamic (actualizar secciones)': 'schemas/secciones.json',
  'Formulario de varios pasos': 'schemas/pasos.json',
  'Autocompletado (necesita npm run mock-api)': 'schemas/autocompletado.json',
  'Subida de archivos (necesita npm run mock-api)': 'schemas/archivos.json',
  'Tailwind (el playground lo carga por CDN)': 'schemas/tailwind.json',
  'Landing estática': 'schemas/landing.json',
  'Formulario básico': 'schemas/formulario-basico.json',
  'Formulario completo': 'schemas/formulario-completo.json',
};

const WIDGET_EVENTS = [
  'ready',
  'formSubmit',
  'actionTriggered',
  'errorOccurred',
  'modalResult',
  'fileSelected',
  'controlChanged',
  'formStateChanged',
  'contentUpdated',
  'fileUploadChanged',
  'stepChanged',
];

interface Section {
  id_DocumentHTMLCSS: string;
  renderType: 'static' | 'dynamic';
  htmlComponent?: string;
  components?: unknown[];
}

type ViewerElement = HTMLElement & {
  localSchema?: unknown;
  screen?: unknown;
  /** Lo publica el widget en el propio elemento (ver docs/updating-content.md). */
  updateSections?: (sections: unknown) => { mode: string; changedIds: string[]; issues: string[] };
};

const viewer = document.getElementById('pg-viewer') as ViewerElement;
const select = document.getElementById('pg-example') as HTMLSelectElement;
const status = document.getElementById('pg-status') as HTMLElement;
const eventList = document.getElementById('pg-events') as HTMLOListElement;
const clearButton = document.getElementById('pg-clear') as HTMLButtonElement;
const patchButton = document.getElementById('pg-patch') as HTMLButtonElement;
const staticButton = document.getElementById('pg-static') as HTMLButtonElement;
const resendButton = document.getElementById('pg-resend') as HTMLButtonElement;

/** Lo último que se le envió al widget, para poder modificar una sección y reenviar. */
let currentSchema: Section[] = [];

function describe(detail: unknown): string {
  try {
    // Elementos del DOM y eventos nativos no se pueden serializar: se resumen.
    return JSON.stringify(detail, (_key, value) =>
      value instanceof Node || value instanceof Event ? `[${value.constructor.name}]` : value,
    );
  } catch {
    return String(detail);
  }
}

function logEvent(name: string, detail: unknown): void {
  const item = document.createElement('li');
  const label = document.createElement('span');
  label.className = 'pg-ev';
  label.textContent = name;
  item.append(label, ' ', describe(detail));
  eventList.prepend(item);
}

async function loadExample(url: string): Promise<void> {
  status.textContent = `Cargando ${url}…`;
  try {
    if (url.endsWith('.js')) {
      const module = await import(new URL(url, document.baseURI).href);
      if (!module.default) {
        currentSchema = [];
        viewer.screen = module;
        status.textContent = url;
        return;
      }
      currentSchema = module.default;
    } else {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      currentSchema = await response.json();
    }
    viewer.localSchema = structuredClone(currentSchema);
    status.textContent = url;
  } catch (error) {
    status.textContent = `No se pudo cargar ${url}: ${String(error)}`;
  }
}

/**
 * Modifica una sección (le pone una marca de hora) y se la manda al widget con
 * `updateSections`: una `dynamic` solo actualiza esa sección; una `static`
 * recarga toda la pantalla. Compáralo escribiendo algo en el formulario antes.
 */
function changeSection(renderType: Section['renderType']): void {
  const candidates = currentSchema.filter((section) => section.renderType === renderType);
  const target = renderType === 'dynamic' ? candidates[candidates.length - 1] : candidates[0];
  if (!target || !viewer.updateSections) {
    status.textContent = `No hay ninguna sección ${renderType} en este ejemplo.`;
    return;
  }

  const time = new Date().toLocaleTimeString();
  if (target.components) {
    const others = target.components.filter((component) => (component as { class?: string }).class !== 'pg-stamp');
    target.components = [...others, { type: 'text', as: 'small', class: 'pg-stamp', text: `actualizada ${time}` }];
  } else {
    const stamp = `<small class="pg-stamp"> · actualizada ${time}</small>`;
    target.htmlComponent = (target.htmlComponent ?? '')
      .replace(/<small class="pg-stamp">.*?<\/small>/, '')
      .replace(/(<\/(?:span|footer|nav|div|p|form)>)$/, `${stamp}$1`);
  }

  viewer.updateSections([structuredClone(target)]);
}

patchButton.addEventListener('click', () => changeSection('dynamic'));
staticButton.addEventListener('click', () => changeSection('static'));
resendButton.addEventListener('click', () => {
  const eventsBefore = eventList.childElementCount;
  viewer.localSchema = structuredClone(currentSchema);

  // Si el contenido es idéntico al que hay, el widget no emite nada: se dice
  // explícitamente para que no parezca que el estado anterior sigue vigente.
  setTimeout(() => {
    const emitted = Array.from(eventList.children)
      .slice(0, eventList.childElementCount - eventsBefore)
      .some((item) => item.textContent?.startsWith('contentUpdated'));
    if (!emitted) status.textContent = 'Reenviado el mismo JSON: sin cambios (no se emitió contentUpdated)';
  }, 150);
});

for (const [label, url] of Object.entries(EXAMPLES)) {
  select.add(new Option(label, url));
}

WIDGET_EVENTS.forEach((name) =>
  viewer.addEventListener(name, (event) => {
    const detail = (event as CustomEvent).detail;
    logEvent(name, detail);
    if (name === 'contentUpdated') {
      status.textContent = `contentUpdated: ${detail.mode}${detail.changedIds.length ? ' · ' + detail.changedIds.join(', ') : ''}`;
    }
  }),
);
select.addEventListener('change', () => loadExample(select.value));
clearButton.addEventListener('click', () => eventList.replaceChildren());

loadExample(select.value);

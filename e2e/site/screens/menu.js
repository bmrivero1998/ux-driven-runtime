const { html } = UXDriven;

const enlaces = [
  { id: 'btn_tracking_nav_productos', href: '/#productos', texto: 'Productos' },
  { id: 'btn_tracking_nav_contacto', href: '/#contacto', texto: 'Contacto' },
  { id: 'btn_tracking_nav_cita', href: '/cita', texto: 'Cita' },
];

export const id = 'menu';
export const data = { abierto: false };

export const template = ({ abierto }) => html`
  <nav class="menu" aria-label="Principal">
    <a href="/" id="btn_tracking_nav_logo">Taller</a>
    <button type="button" id="btn_tracking_nav_toggle" aria-expanded="${abierto}" aria-controls="menu-enlaces" data-dynamic-action="alternar">Menú</button>
    <ul id="menu-enlaces" class="${abierto ? 'abierto' : ''}">
      ${enlaces.map(({ id, href, texto }) => html`<li><a id="${id}" href="${href}">${texto}</a></li>`)}
    </ul>
  </nav>`;

export const actions = {
  load: ({ data, viewer, signal }) => viewer.addEventListener('click', ({ target }) => target.closest('a') && (data.abierto = false), { signal }),
  alternar: ({ data }) => { data.abierto = !data.abierto; },
};

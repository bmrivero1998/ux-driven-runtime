import { resenas } from '../services/api.js';
import { catalogo } from '../stores/catalogo.js';

const { html, button } = UXDriven;

export const id = 'inicio';
export const formId = 'form_tracking';
export const data = { resenas: 'Cargando…', enviado: false };

export const fields = {
  name: { id: 'form_tracking_name', label: 'Nombre', required: true, autocomplete: 'name' },
  email: { id: 'form_tracking_email', label: 'Correo', inputType: 'email', required: true, autocomplete: 'email' },
  message: { id: 'form_tracking_message', label: 'Mensaje', multiline: true, required: true },
};

export const template = ({ catalogo, resenas, enviado, fields }) => html`
  <section id="inicio">
    <h1>Taller de instrumentos</h1>
    <a id="btn_tracking_hero_contacto" href="#contacto">Escríbenos</a>
  </section>
  <section id="productos">
    <h2>Productos</h2>
    <ul>${catalogo.productos.map(({ nombre }) => html`<li>${nombre}</li>`)}</ul>
    <a id="btn_tracking_ver_todos" href="/productos">Ver todos</a>
  </section>
  <section id="resenas"><h2>Reseñas</h2><p>${resenas}</p></section>
  <section id="contacto">
    <h2>Contacto</h2>
    <div class="formulario">
      ${fields.name} ${fields.email} ${fields.message}
      ${button('Enviar mensaje', { id: 'btn_tracking_contact_submit' })}
      <p role="status">${enviado && '¡Gracias! Te contactaremos pronto.'}</p>
    </div>
  </section>`;

export const actions = {
  async load({ data }) {
    await Promise.all([catalogo.cargar(), resenas().catch((error) => { data.resenas = error.message; })]);
  },
  // El mensaje lo envía el rastreador, que ya vio el formulario lleno.
  submit({ data, reset }) {
    data.enviado = true;
    reset();
  },
};

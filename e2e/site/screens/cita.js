const { html } = UXDriven;

export const id = 'cita';
export const title = 'Cita';
export const data = { pedida: '' };
export const fields = {
  title: { label: 'Instrumento', required: true },
  dia: { label: 'Día', inputType: 'date', required: true },
};

// El botón depende del formulario, y va escrito en la propia plantilla.
export const template = ({ pedida, fields }) => html`
  <section>
    <h1>Pide una cita</h1>
    <div class="formulario">
      ${fields.title} ${fields.dia}
      <button type="submit" id="btn_tracking_cita" data-disable-when="formIsInvalid">Pedir cita</button>
      <p role="status">${pedida}</p>
    </div>
  </section>`;

export const actions = {
  submit: ({ data, values }) => { data.pedida = `Te esperamos el ${values.dia} con tu ${values.title}.`; },
};

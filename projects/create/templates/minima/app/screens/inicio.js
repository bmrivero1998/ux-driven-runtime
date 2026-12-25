/** Una pantalla: datos, lo que se ve y lo que pasa. Guía: docs/lo-basico.md */
const { html } = UXDriven;

export const title = 'Inicio';

export const data = {
  siguiente: 2,
  tareas: [{ id: 1, texto: 'Editar app/screens/inicio.js', hecha: false }],
};

export const template = ({ tareas }) => html`
  <h1>${tareas.filter((t) => !t.hecha).length} por hacer</h1>

  <input name="texto" aria-label="Nueva tarea" placeholder="Nueva tarea" required>
  <button type="submit">Agregar</button>

  <ul>
    ${tareas.map((t) => html`
      <li data-key="${t.id}">
        <label><input type="checkbox" checked="${t.hecha}" @change="marcar(${t.id})"> ${t.texto}</label>
        <button type="button" aria-label="Borrar ${t.texto}" @click="borrar(${t.id})">Borrar</button>
      </li>`)}
  </ul>`;

export const actions = {
  submit({ data, values, reset }) {
    data.tareas.push({ id: data.siguiente++, texto: values.texto, hecha: false });
    reset();
  },
  marcar({ data, value }, id) { data.tareas.find((t) => t.id === id).hecha = value; },
  borrar({ data }, id) { data.tareas = data.tareas.filter((t) => t.id !== id); },
};

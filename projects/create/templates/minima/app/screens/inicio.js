/** Una pantalla: datos, lo que se ve y lo que pasa. Guía: docs/lo-basico.md */
export const title = 'Inicio';

export const data = {
  siguiente: 2,
  tareas: [{ id: 1, texto: 'Editar app/screens/inicio.js', estado: 'Por hacer' }],
};

export const components = ({ tareas }) => [
  { type: 'text', as: 'h1', text: `${tareas.filter((t) => t.estado === 'Por hacer').length} por hacer` },

  { type: 'input', name: 'texto', label: 'Nueva tarea', required: true },
  { type: 'button', text: 'Agregar' },

  {
    type: 'table',
    empty: 'No hay tareas.',
    columns: [{ key: 'texto', label: 'Tarea' }, { key: 'estado', label: 'Estado' }],
    rows: tareas,
    actions: [{ text: 'Hecha', action: 'marcar' }, { text: 'Borrar', action: 'borrar' }],
  },
];

export const actions = {
  submit({ data, values, reset }) {
    data.tareas.push({ id: data.siguiente++, texto: values.texto, estado: 'Por hacer' });
    reset();
  },
  // `params.id` es el de la fila, siempre como texto.
  marcar({ data, params }) { data.tareas.find((t) => String(t.id) === params.id).estado = 'Hecha'; },
  borrar({ data, params }) { data.tareas = data.tareas.filter((t) => String(t.id) !== params.id); },
};

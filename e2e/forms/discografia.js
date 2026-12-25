/**
 * La sección "Discografía" de un panel de administración real: una lista de
 * discos, una ventana para crear o editar uno, y otra con sus canciones y el
 * formulario de una. Todo en la misma pantalla. `window.api` hace de servidor.
 */
const { html } = UXDriven;

export const id = 'discografia';
export const data = { albums: [], editing: null, album: null, track: null };

const field = (name, label, { value = '', type = 'text', required = false } = {}) => html`
  <label>${label} <input name="${name}" type="${type}" required="${required}" value="${value}"></label>`;

const albumForm = (editing) => html`
  <div role="dialog" aria-label="Disco">
    <form data-key="${editing.id}" @submit="saveAlbum(${editing.id})">
      ${field('title', 'Título', { value: editing.title, required: true })}
      ${field('releaseDate', 'Fecha', { value: editing.releaseDate, required: true, type: 'date' })}
      ${field('cover', 'Portada', { type: 'file' })}
      <label>Descripción <textarea name="description">${editing.description}</textarea></label>
      <button type="button" @click="close">Cancelar</button>
      <button>Guardar</button>
    </form>
  </div>`;

const tracksOf = (album, track) => html`
  <div role="dialog" aria-label="Canciones">
    <button type="button" @click="editTrack(null)">Añadir canción</button>
    <ul>${album.tracks.map((item) => html`<li data-key="${item.id}">${item.trackNumber}. ${item.title} <button type="button" @click="editTrack(${item.id})">Editar ${item.title}</button></li>`)}</ul>
    ${track && html`
      <form data-key="${track.id}" @submit="saveTrack(${track.id})">
        ${field('title', 'Canción', { value: track.title, required: true })}
        ${field('trackNumber', 'Número', { value: track.trackNumber, required: true, type: 'number' })}
        <button>Guardar</button>
      </form>`}
  </div>`;

export const template = ({ albums, editing, album, track }) => html`
  <button type="button" @click="edit(null)">Nuevo disco</button>
  <section>${albums.map((item) => html`
    <form data-key="${item.id}" aria-label="${item.title}" @submit="rename(${item.id})">
      <h3>${item.title}</h3>
      <input name="title" aria-label="Nombre" value="${item.title}" required>
      <button>Renombrar</button>
      <button type="button" @click="edit(${item.id})">Editar</button>
      <button type="button" @click="openTracks(${item.id})">Canciones</button>
    </form>`)}</section>
  ${editing && albumForm(editing)}
  ${album && tracksOf(album, track)}`;

const byId = (list, id) => list.find((item) => item.id === id);

export const actions = {
  async load({ data }) { data.albums = await window.api('GET albums'); },
  edit({ data }, id) { data.editing = byId(data.albums, id) ?? { id: null }; },
  close({ data }) { data.editing = null; },
  async rename({ data, values }, id) { Object.assign(byId(data.albums, id), await window.api('PUT album', id, values)); },
  async saveAlbum({ data, values, setErrors }, id) {
    const saved = await window.api(id ? 'PUT album' : 'POST album', id, values);
    if (saved.errors) return setErrors(saved.errors);
    if (id) Object.assign(byId(data.albums, id), saved);
    else data.albums.push(saved);
    data.editing = null;
  },
  openTracks({ data }, id) { data.album = byId(data.albums, id); },
  editTrack({ data }, id) { data.track = byId(data.album.tracks, id) ?? { id: null, trackNumber: data.album.tracks.length + 1 }; },
  async saveTrack({ data, values, reset }, id) {
    const saved = await window.api(id ? 'PUT track' : 'POST track', id, values);
    if (id) Object.assign(byId(data.album.tracks, id), saved);
    else data.album.tracks.push(saved);
    reset();
  },
};

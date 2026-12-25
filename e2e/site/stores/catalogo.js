import { productos } from '../services/api.js';

export const catalogo = UXDriven.store({
  productos: [],
  async cargar() {
    if (this.productos.length === 0) this.productos = await productos();
  },
});

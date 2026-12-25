/**
 * Pruebas de la lógica: `node --test`. No necesitan navegador ni servidor.
 * Guía: docs/testing.md
 */
import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createContext, mockDialogs, mockHttp, reset } from '@uxdriven/runtime/testing'; // antes que los archivos de la app
import * as carritoController from '../controllers/carrito.js';
import * as productoController from '../controllers/producto.js';
import * as pantallaProducto from '../screens/producto.js';
import { carrito } from '../stores/carrito.js';

const cafe = { id: '1', nombre: 'Café', precio: 120 };

// Cada prueba empieza con el carrito vacío, sin sesión y sin respuestas inventadas.
afterEach(reset);

test('el carrito junta las unidades del mismo producto', () => {
  carrito.agregar(cafe);
  carrito.agregar(cafe);
  assert.equal(carrito.items.length, 1);
  assert.equal(carrito.importe, 240);
});

test('quitar pregunta antes', async () => {
  carrito.agregar(cafe);

  const { confirms } = mockDialogs({ confirm: false });
  await carritoController.quitar(createContext({ params: { id: '1' } }));
  assert.equal(confirms[0].text, '¿Quitar Café del carrito?');
  assert.equal(carrito.total, 1);

  mockDialogs({ confirm: true });
  await carritoController.quitar(createContext({ params: { id: '1' } }));
  assert.equal(carrito.total, 0);
});

test('la pantalla de un producto pide sus datos, y agregarlo avisa', async () => {
  mockHttp({ 'GET *productos.json': [cafe] });
  const { toasts } = mockDialogs();
  const context = createContext({ data: pantallaProducto.data, route: { params: { id: '1' } } });

  await productoController.load(context);
  assert.equal(context.data.producto.nombre, 'Café');

  productoController.agregar(context);
  assert.equal(carrito.total, 1);
  assert.equal(toasts[0].text, 'Café está en el carrito');
});

test('un producto que no existe lleva a la pantalla de "no encontrada"', async () => {
  mockHttp({ 'GET *productos.json': [cafe] });
  const context = createContext({ data: pantallaProducto.data, route: { params: { id: '99' } } });
  await productoController.load(context);
  assert.deepEqual(context.visited, ['/no-existe']);
});

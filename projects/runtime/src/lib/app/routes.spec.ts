import { RouteTable } from './routes';

describe('RouteTable', () => {
  const table = new RouteTable({ '*': 'nada', '/producto/:id': 'producto', '/producto/nuevo': 'nuevo', '/': 'inicio', '/a/:x/b/:y': 'dos' });

  it('encuentra la ruta y sus parámetros, sin importar la barra final', () => {
    expect(table.match('/')?.target).toBe('inicio');
    expect(table.match('/producto/7/')).toEqual({ target: 'producto', params: { id: '7' } });
    expect(table.match('/a/caf%C3%A9/b/%')).toEqual({ target: 'dos', params: { x: 'café', y: '%' } });
  });

  it('prefiere la ruta literal, aunque se declare después', () => {
    expect(table.match('/producto/nuevo')?.target).toBe('nuevo');
  });

  it('no inventa coincidencias; la alternativa va aparte', () => {
    expect(table.match('/producto')).toBeNull();
    expect(table.match('/producto/1/2')).toBeNull();
    expect(table.fallback).toBe('nada');
    expect(new RouteTable({ '403': 'prohibido' }).forbidden).toBe('prohibido');
    expect(() => new RouteTable({ contacto: 1 })).toThrowError(/empezar con/);
  });
});

import { afterLogin, internalPath, isPrivate, loginUrl, toGuarded } from './access';

describe('rutas con condiciones', () => {
  it('`next` solo se acepta si es una ruta de esta web', () => {
    expect(internalPath('/privada?a=1#b')).toBe('/privada?a=1#b');
    expect(internalPath('/')).toBe('/');
    const outside = [
      undefined, '', 'privada', '//evil.test', '///evil.test', '/\\evil.test', '\\\\evil.test', '\\/evil.test', '/\t/evil.test', '/\n\\evil.test', '\t//evil.test',
      '/.//evil.test', '/a/..//evil.test', '/./\\evil.test', 'https://evil.test', 'https:evil.test', 'javascript:alert(1)', ' javascript:alert(1)', 'data:text/html,x',
    ];
    for (const value of outside) expect(internalPath(value)).withContext(JSON.stringify(value)).toBeNull();
  });

  it('sin sesión configurada usa los nombres por defecto', () => {
    expect(loginUrl('/a?b=1')).toBe('/login?next=%2Fa%3Fb%3D1');
    expect(afterLogin({ path: '/login', params: {}, query: { next: '//evil.test' } })).toBe('/');
    expect(afterLogin({ path: '/login', params: {}, query: { next: '/a' } })).toBe('/a');
  });

  it('distingue una pantalla de una ruta con condiciones', () => {
    const load = () => ({ template: 'x' });
    expect(toGuarded(load)).toEqual({ screen: load });
    expect(toGuarded({ template: 'x' })).toEqual({ screen: { template: 'x' } });
    expect([{ auth: true }, { roles: ['a'] }, { auth: false }, {}].map((entry) => isPrivate({ screen: load, ...entry }))).toEqual([true, true, false, false]);
  });
});

import { afterLogin, internalPath, isPrivate, loginUrl, routeProblem, toGuarded } from './access';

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

  it('una condición mal escrita impide abrir la ruta, y dice cómo se escribe', () => {
    const screen = () => ({ template: 'x' });
    const wrong: object[] = [
      { screen, requiresAuth: true }, { screen, canActivate: [] }, { screen, rol: 'admin' }, { screen, meta: { auth: true } }, { screen, auth: true, role: 'admin' },
      { template: 'x', auth: true }, { template: 'x', canActivate: () => false }, { component: screen, requiresLogin: true }, { template: 'x', privada: true },
    ];
    for (const target of wrong) expect(routeProblem(target as never)).withContext(Object.keys(target).join()).toMatch(/no es una opción.*auth: true.*roles.*guard/);
    for (const name of ['auth', 'roles', 'guard']) expect(routeProblem({ screen, [name]: undefined })).toContain(`"${name}" no tiene valor`);
    const right: object[] = [screen, { screen }, { screen, auth: false }, { screen, auth: true, roles: ['a'], guard: () => true }, { template: 'x', title: 'y' }, { template: 'x', login() {}, authHeader: '' }];
    for (const target of right) expect(routeProblem(target as never)).toBeUndefined();
  });

  it('distingue una pantalla de una ruta con condiciones', () => {
    const load = () => ({ template: 'x' });
    expect(toGuarded(load)).toEqual({ screen: load });
    expect(toGuarded({ template: 'x' })).toEqual({ screen: { template: 'x' } });
    expect([{ auth: true }, { roles: ['a'] }, { auth: false }, {}].map((entry) => isPrivate({ screen: load, ...entry }))).toEqual([true, true, false, false]);
  });
});

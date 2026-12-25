import { tienda } from './tienda.js';

const app = UXDriven.createApp({
  title: 'Tienda',
  stores: { tienda },
  http: { baseUrl: '/api', parse: 'data', headers: ({ url }) => ({ 'X-Ruta': url.pathname }) },
  session: { mode: 'cookie', login: '/login', me: { url: '/me', method: 'GET' }, roles: (user) => user.permisos },
  routes: {
    '/': () => import('./pantalla.js'),
    '/admin': { screen: () => import('./pantalla.js'), roles: ['admin'], guard: ({ session, route }) => session.hasRole('admin') || `/no/${route.path}` },
    '*': { template: '<h1>No existe</h1>' },
  },
});
app.go('/');
app.viewer.refresh();
app.viewer.addEventListener('stepChanged', ({ detail }) => detail.stepId.trim());

UXDriven.toast('Listo', { type: 'success', action: { text: 'Deshacer', run: () => app.go('/') } });
UXDriven.confirm('¿Seguro?', { cancel: false }).then((si) => si === true);
UXDriven.modal(() => import('./pantalla.js'), { data: { estado: 'x' } });
UXDriven.http.get('/x', { params: { a: 1 }, as: 'blob' });
UXDriven.validator('codigo-postal', (valor) => /^\d{5}$/.test(valor) || 'Son 5 dígitos');
UXDriven.action('agregar', ({ params, viewer }) => viewer.updateSections([params]));
const tarjeta = UXDriven.component('mi-tarjeta', { props: { titulo: 'string' }, template: ({ titulo, children }) => [titulo, children] });
UXDriven.section('caja', { css: '.a {}' }, tarjeta({ titulo: 'Hola' }), UXDriven.text('b', { as: 'h2' }));

const pagos = UXDriven.createHttp({ baseUrl: 'https://pagos.ejemplo.com', session: { login: '/entrar', refresh: '/renovar', key: 'pagos' } });
pagos.session.login({ pin: 1 }).then((user) => user?.nombre);
pagos.session.whenReady().then(() => pagos.session.isLoggedIn && pagos.session.hasRole('cajero'));
UXDriven.createApp({ routes: {}, stores: { pagos: pagos.session } });
UXDriven.createHttp({ baseUrl: '/api/rh', session: false }).get('/x');
// @ts-expect-error sin `session` no la tiene
UXDriven.createHttp({ baseUrl: '/api/rh' }).session;
// @ts-expect-error la pantalla de entrar es cosa de la sesión de la app
UXDriven.createHttp({ session: { login: '/entrar', loginRoute: '/entrar' } });

UXDriven.createApp({ title: 'Una', data: { n: 0 }, template: '{{ n }}', fields: {}, actions: { sumar: ({ data }) => data.n++ } });
UXDriven.createApp({ screen: () => import('./pantalla.js'), auth: true });
class Acciones { n = 0; submit() { this.n++; } }
UXDriven.createApp({ template: '', data: new Acciones(), actions: new Acciones() });
UXDriven.store(new Acciones()).submit();
// @ts-expect-error `shared` ya no existe
UXDriven.createApp({ routes: {}, shared: {} });
// @ts-expect-error falta `routes`
UXDriven.createApp({ title: 'Tienda' });
// @ts-expect-error se llama `baseUrl`
UXDriven.createApp({ routes: {}, http: { baseURL: '/api' } });
// @ts-expect-error a la pantalla le falta `template`
UXDriven.createApp({ routes: { '/': { title: 'Inicio' } } });
// @ts-expect-error no es un tipo de aviso
UXDriven.toast('Listo', { type: 'ok' });
// @ts-expect-error los nombres propios llevan guion
UXDriven.component('tarjeta', { template: () => '' });
// @ts-expect-error no existe
UXDriven.creatApp;

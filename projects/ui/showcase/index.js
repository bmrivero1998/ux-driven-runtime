import { applyLook } from './look.js';

if (typeof document !== 'undefined') applyLook();

UXDriven.createApp({ routes: { '/': () => import('./home.js'), '/pedidos': () => import('./orders.js') } });

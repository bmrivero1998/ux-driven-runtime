import { ScreenRoute } from '@ux-driven-viewer/engine';

interface Pattern<T> {
  path: string;
  segments: string[];
  target: T;
}

/**
 * Tabla de rutas: `/`, `/contacto`, `/producto/:id`, `*` para lo que no
 * coincide con ninguna y `403` para lo que el usuario no puede ver. El orden no importa: gana la que tenga menos `:param`,
 * así que `/producto/nuevo` se prefiere a `/producto/:id`.
 */
export class RouteTable<T> {
  private readonly patterns: Pattern<T>[];
  readonly fallback?: T;
  readonly forbidden?: T;

  constructor(routes: Record<string, T>) {
    this.fallback = routes['*'];
    this.forbidden = routes['403'];
    this.patterns = Object.entries(routes)
      .filter(([path]) => path !== '*' && path !== '403')
      .map(([path, target]) => {
        if (!path.startsWith('/')) throw new Error(`La ruta "${path}" debe empezar con "/".`);
        return { path, segments: split(path), target };
      })
      .sort((a, b) => countParams(a) - countParams(b));
  }

  match(pathname: string): { target: T; params: ScreenRoute['params'] } | null {
    const segments = split(pathname);
    for (const pattern of this.patterns) {
      if (pattern.segments.length !== segments.length) continue;
      const params: Record<string, string> = {};
      const matches = pattern.segments.every((expected, i) => {
        if (!expected.startsWith(':')) return expected === decode(segments[i]);
        params[expected.slice(1)] = decode(segments[i]);
        return true;
      });
      if (matches) return { target: pattern.target, params };
    }
    return null;
  }
}

const split = (path: string): string[] => path.split('/').filter(Boolean);
const countParams = (pattern: Pattern<unknown>): number => pattern.segments.filter((segment) => segment.startsWith(':')).length;

function decode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment; // un `%` suelto en la URL
  }
}

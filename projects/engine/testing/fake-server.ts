/** Un backend de mentira para los specs: sustituye a `fetch` y anota lo que recibe. */
export interface Call {
  method: string;
  url: string;
  path: string;
  headers: Headers;
  body: any;
  init: RequestInit;
}
type Answer = Response | Promise<Response>;

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });

export function fakeServer(answer: (call: Call) => Answer) {
  const calls: Call[] = [];
  const fetch = async (url: string, init: RequestInit): Promise<Response> => {
    const { pathname, search } = new URL(url);
    const call: Call = { method: init.method!, url, path: pathname + search, headers: init.headers as Headers, body: init.body, init };
    if (call.headers.get('Content-Type') === 'application/json') call.body = JSON.parse(init.body as string);
    calls.push(call);
    return answer(call);
  };
  return { fetch, calls, to: (path: string) => calls.filter((call) => call.path === path) };
}

/** Lo que lanza la promesa. */
export const failure = async (promise: Promise<unknown>): Promise<any> => {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('Se esperaba un fallo.');
};

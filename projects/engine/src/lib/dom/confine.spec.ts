import { confine } from './confine';
import { sanitizeHtml } from './sanitize-html';

describe('confine', () => {
  function run(html: string, isTrusted?: (url: string) => boolean): string {
    const template = document.createElement('template');
    template.innerHTML = html;
    confine(template.content, isTrusted);
    return template.innerHTML;
  }

  it('quita el `action` y el `formaction` que no se admiten', () => {
    const html = '<form action="/a"><button formaction="/b">x</button></form><template><form action="/b"></form></template>';
    expect(run(html, (url) => url === '/a')).toBe('<form action="/a"><button>x</button></form><template><form></form></template>');
    expect(sanitizeHtml('<form action="/a">x</form>')).toBe('<form>x</form>');
  });
});

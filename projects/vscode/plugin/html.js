/** Lo que se sugiere dentro de html`...`: HTML, los atributos de UXDriven y los nombres de las acciones. */
const { getLanguageService, newHTMLDataProvider, getDefaultHTMLDataProvider, TextDocument } = require('vscode-html-languageservice');

const EVENTS = { '@click': 'Ejecuta una acción al pulsar.', '@input': 'Ejecuta una acción con cada tecla. En la acción, `value` es lo que vale el campo.', '@change': 'Ejecuta una acción al terminar de cambiar el campo.' };
const uxAttributes = newHTMLDataProvider('uxdriven', {
  version: 1.1,
  globalAttributes: [
    ...Object.entries(EVENTS).map(([name, description]) => ({ name, description })),
    { name: 'data-key', description: 'Identifica a cada elemento de una lista, para conservarlo al ordenar o quitar.' },
    { name: 'data-piece', description: 'Una pieza: tu propio código en este elemento.' },
    { name: 'data-props', description: 'Un objeto o una lista para la pieza.' },
    { name: 'data-error-for', description: 'Muestra aquí el error de ese campo.' },
    { name: 'data-text', description: 'Muestra un dato de un store, como `carrito.total`.' },
  ],
  tags: [
    { name: 'form', attributes: [{ name: '@submit', description: 'Ejecuta una acción al enviar este formulario, si sus campos están bien.' }] },
    { name: 'button', attributes: [{ name: 'data-disable-when', description: 'Condición para apagar el botón, como `formIsInvalid`.' }] },
  ],
});
const service = getLanguageService({ useDefaultDataProvider: false, customDataProviders: [uxAttributes, getDefaultHTMLDataProvider()] });

/** El template html`...` donde está el cursor, si está en su HTML y no en un ${}. */
function templateAt(ts, source, position) {
  let found = null;
  const visit = (node) => {
    if (position <= node.getStart(source) || position >= node.end) return;
    if (ts.isTaggedTemplateExpression(node)) {
      const tag = ts.isPropertyAccessExpression(node.tag) ? node.tag.name.text : node.tag.text;
      if (tag === 'html') found = node.template;
    }
    // Dentro de un ${} manda JavaScript, salvo que ahí haya otro html`...`.
    if (ts.isTemplateSpan(node) && position <= node.literal.getStart(source)) found = null;
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found && position > found.getStart(source) && position < found.end ? found : null;
}

/** El archivo con solo ese HTML: lo demás son espacios, para que las posiciones no cambien. */
function onlyHtml(ts, source, template) {
  const { text } = source;
  const from = template.getStart(source) + 1;
  let html = text.slice(0, from).replace(/[^\r\n]/g, ' ');
  if (ts.isNoSubstitutionTemplateLiteral(template)) return html + text.slice(from, template.end - 1);
  html += text.slice(from, template.head.end - 2);
  for (const { literal } of template.templateSpans) {
    const start = literal.getStart(source) + 1;
    html += text.slice(html.length, start).replace(/[^\r\n]/g, 'x');
    html += text.slice(start, literal.end - (ts.isTemplateTail(literal) ? 1 : 2));
  }
  return html;
}

function completeHtml(ts, source, template, position, actionNames) {
  const html = onlyHtml(ts, source, template);
  const before = html.slice(0, position);
  const action = /<[^<>]*\s@[a-z]+\s*=\s*(["'])([\w$]*)$/.exec(before);
  if (action) {
    const start = position - action[2].length;
    const length = /^[\w$]*/.exec(html.slice(start))[0].length;
    return actionNames().map((name) => ({ name, kind: ts.ScriptElementKind.memberFunctionElement, kindModifiers: '', sortText: '0', replacementSpan: { start, length } }));
  }
  const document = TextDocument.create('uxdriven://a.html', 'html', 1, html);
  const { items } = service.doComplete(document, document.positionAt(position), service.parseHTMLDocument(document));
  const seen = new Set();
  return items.filter(({ label }) => !seen.has(label) && seen.add(label)).map((item) => {
    const { range, newText } = item.textEdit ?? {};
    const start = range ? document.offsetAt(range.start) : position;
    const isUx = /^(@|data-)/.test(item.label);
    return {
      name: item.label,
      kind: item.label.startsWith('</') || !/["=]/.test(newText ?? '') ? ts.ScriptElementKind.classElement : ts.ScriptElementKind.memberVariableElement,
      kindModifiers: '',
      sortText: isUx ? '1' : '2',
      filterText: item.filterText,
      insertText: newText ?? item.insertText ?? item.label,
      isSnippet: item.insertTextFormat === 2 || undefined,
      replacementSpan: { start, length: range ? document.offsetAt(range.end) - start : 0 },
      labelDetails: isUx ? { description: 'UXDriven' } : undefined,
    };
  });
}

module.exports = { completeHtml, templateAt, EVENTS };

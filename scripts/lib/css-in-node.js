/**
 * Lo mínimo del CSSOM para que `scopeCss` (projects/engine/src/lib/dom/css-scoper.ts) aísle en Node el CSS de una
 * pantalla igual que en el navegador. Lee el CSS que ya ordenó esbuild: sin comentarios y con cada bloque cerrado.
 */
const esbuild = require('esbuild');

class CSSRule {
  constructor(text) {
    this.cssText = text;
  }
}
class CSSImportRule extends CSSRule {}
class CSSNamespaceRule extends CSSRule {}

class CSSKeyframesRule {
  constructor(prelude, body) {
    [, this.at, this.name] = /^(@[\w-]+)\s+(.*)$/s.exec(prelude);
    this.body = body;
  }
  get cssText() {
    return `${this.at} ${this.name} {${this.body}}`;
  }
}

class RuleList {
  constructor(body) {
    this.cssRules = parse(body);
  }
  deleteRule(index) {
    this.cssRules.splice(index, 1);
  }
  get inside() {
    return this.cssRules.map((rule) => rule.cssText).join('\n');
  }
}
class CSSGroupingRule extends RuleList {
  constructor(prelude, body) {
    super(body);
    this.prelude = prelude;
  }
  get cssText() {
    return `${this.prelude} {\n${this.inside}\n}`;
  }
}
class CSSScopeRule extends CSSGroupingRule {}
class CSSStyleRule extends RuleList {
  constructor(selector, body) {
    super(body);
    this.selectorText = selector;
    const find = (name) => this.cssRules.filter((rule) => rule instanceof Declaration && rule.name === name).at(-1);
    this.style = {
      getPropertyValue: (name) => find(name)?.value ?? '',
      getPropertyPriority: () => '', // va con el valor
      setProperty: (name, value) => void (find(name).value = value),
    };
  }
  get cssText() {
    return `${this.selectorText} {\n${this.inside}\n}`;
  }
}
class Declaration {
  constructor(text) {
    [, this.name, this.value] = /^([^:]*):(.*)$/s.exec(text) ?? [text, text, ''];
    this.name = this.name.trim();
  }
  get cssText() {
    return `${this.name}:${this.value};`;
  }
}

class CSSStyleSheet extends RuleList {
  constructor() {
    super('');
  }
  replaceSync(css) {
    this.cssRules = parse(css);
  }
}

/** Dónde acaba lo que empieza en `at`: el primer `ends` que no esté en un texto ni entre paréntesis o llaves. */
function endOf(css, at, ends) {
  let depth = 0;
  for (let quote = ''; at < css.length; at++) {
    const char = css[at];
    if (char === '\\') at++;
    else if (quote) quote = char === quote ? '' : quote;
    else if (depth === 0 && ends.includes(char)) return at;
    else if (char === '"' || char === "'") quote = char;
    // `url(data:image/svg+xml;...)` puede llevar comillas sueltas.
    else if (/^url\(\s*[^"'\s]/i.test(css.slice(at, at + 12))) at = css.indexOf(')', at);
    else if ('([{'.includes(char)) depth++;
    else if (')]}'.includes(char)) depth--;
    if (at < 0) break;
  }
  return css.length;
}

function parse(css) {
  const rules = [];
  for (let at = 0; at < css.length; ) {
    const end = endOf(css, at, '{;');
    const prelude = css.slice(at, end).trim();
    if (css[end] !== '{') {
      if (/^@import/i.test(prelude)) rules.push(new CSSImportRule(`${prelude};`));
      else if (/^@namespace/i.test(prelude)) rules.push(new CSSNamespaceRule(`${prelude};`));
      else if (prelude[0] === '@') rules.push(new CSSRule(`${prelude};`));
      else if (prelude) rules.push(new Declaration(prelude));
      at = end + 1;
      continue;
    }
    const close = endOf(css, end + 1, '}');
    const body = css.slice(end + 1, close);
    at = close + 1;
    if (/^--[\w-]+\s*:/.test(prelude)) {
      // Una variable puede valer `{...}`.
      const last = endOf(css, at, ';');
      rules.push(new Declaration(`${prelude}{${body}}${css.slice(at, last)}`));
      at = last + 1;
    } else if (/^@(-\w+-)?keyframes\b/i.test(prelude)) rules.push(new CSSKeyframesRule(prelude, body));
    else if (/^@(media|supports|container|layer|starting-style)\b/i.test(prelude)) rules.push(new CSSGroupingRule(prelude, body));
    else if (/^@scope\b/i.test(prelude)) rules.push(new CSSScopeRule(prelude, body));
    else if (prelude[0] === '@') rules.push(new CSSRule(`${prelude} {${body}}`));
    else rules.push(new CSSStyleRule(prelude, body));
  }
  return rules;
}

const NAMES = { CSSRule, CSSImportRule, CSSNamespaceRule, CSSKeyframesRule, CSSGroupingRule, CSSStyleRule, CSSStyleSheet };

const LOAD = { loader: 'css', charset: 'utf8', legalComments: 'none', logLevel: 'silent', tsconfigRaw: {} };
/** Lo mismo, sin espacios de más. */
const compact = (css) => esbuild.transformSync(css, { ...LOAD, minifyWhitespace: true }).code.trim();

/** `scopeCss`, con todo lo que usa del navegador puesto solo mientras se ejecuta. */
function scopeInNode(scopeCss, css, scopeClass) {
  const { code } = esbuild.transformSync(css, LOAD);
  const before = Object.fromEntries(Object.keys(NAMES).map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  Object.assign(globalThis, NAMES);
  try {
    return compact(scopeCss(code, scopeClass));
  } finally {
    for (const [name, property] of Object.entries(before)) {
      if (property) Object.defineProperty(globalThis, name, property);
      else delete globalThis[name];
    }
  }
}

/** Las reglas de `css` que pueden servirle a `html`: las que nombran una clase `ux-` que no está, no. */
const usedRules = (css, html) =>
  compact(
    parse(css)
      .filter(({ cssText }) => (cssText.split('{')[0].match(/\.ux-[\w-]+/g) ?? ['']).some((name) => html.includes(name.slice(1))))
      .map((rule) => rule.cssText)
      .join('\n'),
  );

module.exports = { scopeInNode, usedRules };

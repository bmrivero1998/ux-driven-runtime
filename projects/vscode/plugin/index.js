/**
 * Plugin del servidor de TypeScript, que es el que completa en VS Code tanto
 * JavaScript como TypeScript. Solo actúa en proyectos con `@uxdriven/runtime`.
 */
const { annotations } = require('./annotate');
const { completeHtml, templateAt } = require('./html');

module.exports = ({ typescript: ts }) => ({
  create(info) {
    const { languageService: service, languageServiceHost: host } = info;
    const usesUXDriven = (program) => program.getSourceFiles().some(({ fileName }) => fileName.includes('/@uxdriven/runtime/'));

    // Otro servicio que ve los mismos archivos con los comentarios de tipo ya puestos.
    const cache = new Map();
    let files = [];
    const annotated = (fileName) => {
      const version = `${host.getScriptVersion(fileName)}|${files.key}`;
      const saved = cache.get(fileName);
      if (saved?.version === version) return saved;
      const original = host.getScriptSnapshot(fileName);
      if (!original) return null;
      const entry = { version, inserts: [], snapshot: original };
      if (/\.m?js$/.test(fileName) && !fileName.includes('/node_modules/')) {
        const text = original.getText(0, original.getLength());
        entry.inserts = annotations(ts, ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true), files);
        if (entry.inserts.length) {
          let result = '';
          let last = 0;
          for (const { at, text: comment } of entry.inserts) {
            result += text.slice(last, at) + comment;
            last = at;
          }
          entry.snapshot = ts.ScriptSnapshot.fromString(result + text.slice(last));
        }
      }
      cache.set(fileName, entry);
      return entry;
    };
    // Solo lo necesario para leer: el resto de `host` cambia el estado del proyecto abierto.
    const typedHost = {
      getScriptSnapshot: (name) => annotated(name)?.snapshot,
      getScriptVersion: (name) => annotated(name)?.version ?? host.getScriptVersion(name),
    };
    for (const key of ['getCompilationSettings', 'getScriptFileNames', 'getScriptKind', 'getCurrentDirectory', 'getDefaultLibFileName', 'getProjectVersion', 'fileExists', 'readFile', 'readDirectory', 'directoryExists', 'getDirectories', 'realpath', 'useCaseSensitiveFileNames', 'getNewLine']) {
      if (typeof host[key] === 'function') typedHost[key] = (...args) => host[key](...args);
    }
    let typed;
    const typedService = (program) => {
      files = program.getSourceFiles().map(({ fileName }) => fileName).filter((name) => !name.includes('/node_modules/')).sort();
      files.key = files.join('|');
      return (typed ??= ts.createLanguageService(typedHost));
    };

    const forward = (fileName, position) => position + annotated(fileName).inserts.reduce((sum, { at, text }) => (at <= position ? sum + text.length : sum), 0);
    const back = (fileName, position) => {
      let moved = 0;
      for (const { at, text } of annotated(fileName).inserts) if (at + moved + text.length <= position) moved += text.length;
      return position - moved;
    };
    const spanBack = (fileName, span) => span && { start: back(fileName, span.start), length: span.length };

    /** Los nombres de `actions`, estén en la pantalla o en su controlador. */
    const actionNames = (program, fileName) => {
      const checker = program.getTypeChecker();
      const source = program.getSourceFile(fileName);
      const module = checker.getSymbolAtLocation(source);
      const symbol = module && checker.getExportsOfModule(module).find(({ name }) => name === 'actions');
      if (!symbol) return [];
      return checker.getTypeOfSymbolAtLocation(symbol, source).getProperties().map(({ name }) => name).filter((name) => /^[\w$]+$/.test(name) && name !== 'scroll');
    };

    /** `{ type: 'button', action: '|' }` */
    const actionString = (source, position) => {
      let found = null;
      const visit = (node) => {
        if (position <= node.getStart(source) || position >= node.end) return;
        if (ts.isPropertyAssignment(node) && node.name.text === 'action' && ts.isStringLiteralLike(node.initializer) && position > node.initializer.getStart(source)) found = node.initializer;
        ts.forEachChild(node, visit);
      };
      visit(source);
      return found;
    };

    const result = (entries) => ({ isGlobalCompletion: false, isMemberCompletion: false, isNewIdentifierLocation: false, entries });
    const safely = (attempt, fallback) => {
      try {
        const program = service.getProgram();
        return (program && usesUXDriven(program) && attempt(program)) || fallback();
      } catch (error) {
        info.project.projectService.logger.info(`uxdriven: ${error?.stack ?? error}`);
        return fallback();
      }
    };

    const proxy = Object.create(null);
    for (const key of Object.keys(service)) proxy[key] = (...args) => service[key](...args);

    proxy.getCompletionsAtPosition = (fileName, position, ...rest) =>
      safely((program) => {
        const source = program.getSourceFile(fileName);
        const template = templateAt(ts, source, position);
        if (template) return result(completeHtml(ts, source, template, position, () => actionNames(program, fileName)));
        const string = actionString(source, position);
        if (string) {
          const start = string.getStart(source) + 1;
          const names = actionNames(program, fileName);
          if (names.length) return result(names.map((name) => ({ name, kind: ts.ScriptElementKind.string, kindModifiers: '', sortText: '0', replacementSpan: { start, length: string.end - 1 - start } })));
        }
        const other = typedService(program);
        if (!annotated(fileName)?.inserts.length) return null;
        const found = other.getCompletionsAtPosition(fileName, forward(fileName, position), ...rest);
        if (!found) return null;
        return {
          ...found,
          optionalReplacementSpan: spanBack(fileName, found.optionalReplacementSpan),
          entries: found.entries.map((entry) => (entry.replacementSpan ? { ...entry, replacementSpan: spanBack(fileName, entry.replacementSpan) } : entry)),
        };
      }, () => service.getCompletionsAtPosition(fileName, position, ...rest));

    proxy.getCompletionEntryDetails = (fileName, position, name, formatOptions, entrySource, preferences, data) =>
      service.getCompletionEntryDetails(fileName, position, name, formatOptions, entrySource, preferences, data) ??
      safely((program) => {
        // Lo que se importa solo lleva cambios al archivo: esos los da el servicio normal.
        if (entrySource || templateAt(ts, program.getSourceFile(fileName), position)) return null;
        const other = typedService(program);
        return annotated(fileName)?.inserts.length ? other.getCompletionEntryDetails(fileName, forward(fileName, position), name, formatOptions, entrySource, preferences, data) : null;
      }, () => undefined);

    proxy.getQuickInfoAtPosition = (fileName, position, ...rest) =>
      safely((program) => {
        const other = typedService(program);
        if (!annotated(fileName)?.inserts.length) return null;
        const found = other.getQuickInfoAtPosition(fileName, forward(fileName, position), ...rest);
        return found && { ...found, textSpan: spanBack(fileName, found.textSpan) };
      }, () => service.getQuickInfoAtPosition(fileName, position, ...rest));

    proxy.dispose = () => {
      typed?.dispose();
      service.dispose();
    };
    return proxy;
  },
});

const { parseSync, transformAsync, transformFromAstAsync } = require('@babel/core');
const { minify } = require('terser');
const bindTheme = require('./babel-theme-bindings');
const privateImmer = require('./babel-umd-immer');
const typeNamespaces = require('./babel-umd-types');
const shareConstants = require('./babel-umd-constants');
const identifiers = require('./umd-identifiers');

const parser = { sourceType: 'script', configFile: false, babelrc: false };

// Read notices before compression can drop their neighbouring statements.
// deep-eql also marks its internal @param documentation with a bang.
function notices(source, comments) {
  return comments
    .filter(
      ({ value }) =>
        /copyright|licen[cs]e|@preserve|SPDX|©/i.test(value) ||
        (/^!/.test(value) && !/@param\b/.test(value)),
    )
    .map(({ start, end }) => source.slice(start, end))
    .join('\n');
}

// Repeated destructuring and calls compress better when the same source
// name tends to get the same short name across components. Record its usual
// position without reserving the name or changing any other scope.
function localPositions(ast) {
  const positions = new Map();
  ast.walk({
    _visit(node, descend) {
      if (Array.isArray(node.argnames) && node.parent_scope?.parent_scope?.parent_scope) {
        let index = 0;
        for (const name of node.variables.keys()) {
          if (!positions.has(name)) positions.set(name, []);
          positions.get(name).push(index++);
        }
      }
      descend?.call(node);
    },
  });
  const typical = new Map();
  for (const [name, ranks] of positions) {
    if (ranks.length < 10) continue;
    ranks.sort((a, b) => a - b);
    typical.set(name, ranks[Math.floor(ranks.length / 2)]);
  }
  return typical;
}

// The pinned Terser 5 AST lets us order name allocation without moving
// declarations or rewriting any references. Terser still handles shadowing,
// reserved words, closed-over variables and the original source locations.
async function mangleLocals(code, sheetHelpers) {
  const { ast } = await minify(code, {
    ecma: 2020,
    compress: false,
    mangle: false,
    format: { ast: true, code: false },
  });
  // A default parameter can close over an outer variable even when a
  // declaration inside the function has the same name. Terser's scope
  // lookup can associate both with the body binding. Keep the spelling
  // across scopes so the engine resolves the reference at call time.
  const conflicts = new Set();
  function protect(argument, bindings) {
    argument.walk({
      _visit(node, descend) {
        if (node.TYPE === 'SymbolRef' && bindings.has(node.name)) conflicts.add(node.name);
        descend?.call(node);
      },
    });
  }

  ast.figure_out_scope();
  const positions = localPositions(ast);
  ast.walk({
    _visit(node, descend) {
      if (Array.isArray(node.argnames)) {
        for (const arg of node.argnames) protect(arg, node.variables);
      }
      if (node.parent_scope?.parent_scope && Array.isArray(node.argnames)) {
        const factory = !node.parent_scope.parent_scope.parent_scope;
        if (factory && sheetHelpers?.size) {
          // These arrows run once at startup. Keep their parentheses to
          // encourage eager parsing in V8. Let Terser print them so the
          // generated columns still match the source map.
          for (const statement of node.body) {
            if (statement.TYPE !== 'Const') continue;
            for (const { name, value } of statement.definitions) {
              if (sheetHelpers.has(name.name) && value?.TYPE === 'Arrow') {
                value.needs_parens = () => true;
              }
            }
          }
        }
        // Preserve the early constants in the factory, leaving the last
        // few single-letter names available for heavily used helpers.
        // Keep the remaining bindings in source order for better gzip.
        // The prefix sizes and reference cutoff come from full builds.
        const keep = Math.max(factory ? 50 : 5, node.argnames.length);
        if (node.variables.size > keep + 1) {
          const locals = [...node.variables.values()].slice(keep);
          const score = (local) => {
            const count = local.references.length;
            return factory && count < 50 ? 0 : count;
          };
          locals.sort((a, b) => score(b) - score(a));
          if (!factory) {
            // Keep reference frequency dominant. The 3:2 weighting and the
            // minimum of ten functions were measured on the complete bundle.
            const ranks = new Map();
            locals.forEach((local, index) => {
              const position = positions.get(local.name);
              const target = position === undefined ? index : Math.max(0, position - keep);
              ranks.set(local, 3 * index + 2 * target);
            });
            locals.sort((a, b) => ranks.get(a) - ranks.get(b));
          }
          for (const local of locals) node.variables.delete(local.name);
          for (const local of locals) node.variables.set(local.name, local);
        }
      }
      descend?.call(node);
    },
  });
  ast.mangle_names({
    nth_identifier: identifiers,
    reserved: [
      'jssStyle',
      'semClass',
      'semStyle',
      'size',
      'onChange',
      'keygen',
      'mode',
      'disabled',
      ...conflicts,
    ],
  });
  return ast;
}

module.exports = async function minifyUmd(chunk, filename, palettes) {
  const ast = parseSync(chunk.code, parser);
  const preamble = notices(chunk.code, ast.comments);
  const bound = await transformFromAstAsync(ast, chunk.code, {
    ...parser,
    compact: true,
    cloneInputAst: false,
    sourceMaps: true,
    inputSourceMap: JSON.parse(chunk.map.toString()),
    plugins: [
      [bindTheme, { palettes }],
      typeNamespaces,
      [privateImmer, { modules: chunk.modules }],
    ],
  });
  const compact = await minify(bound.code, {
    ecma: 2020,
    compress: { passes: 3 },
    mangle: false,
    // Keep separate source locations for keys and values until the final pass.
    format: { comments: false, shorthand: false },
    sourceMap: { content: bound.map, includeSources: true, filename, asObject: true },
  });
  const shared = await transformAsync(compact.code, {
    ...parser,
    minified: true,
    sourceMaps: true,
    inputSourceMap: compact.map,
    plugins: [[shareConstants, { theme: bound.metadata.theme }]],
  });
  // A second compression pass would inline the strings again.
  const renamed = await mangleLocals(shared.code, shared.metadata.sheetHelpers);
  const { code, map } = await minify(renamed, {
    ecma: 2020,
    compress: false,
    mangle: false,
    format: { comments: false, preamble },
    sourceMap: {
      content: shared.map,
      asObject: true,
      filename,
      url: filename + '.map',
    },
  });
  // Terser cannot includeSources when printing an AST. Use its final
  // source order, since unmapped files can disappear during generation.
  const content = new Map(
    shared.map.sources.map((name, i) => [name, shared.map.sourcesContent[i]]),
  );
  map.sourcesContent = map.sources.map((name) => content.get(name));
  return { code, map: JSON.stringify(map) };
};

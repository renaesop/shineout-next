const styleParams = require('./umd-style-params');
const groupFunctions = require('./umd-functions');
const { singleCount } = require('./umd-identifiers');

// Distant repetitions can fall outside gzip's 32 KiB history. Estimate
// that distance in source characters before mangling. The thresholds were
// measured on the complete bundle, including the cost of declaring a name.
function worthSharing([value, paths]) {
  if (paths.length >= 18) return true;
  if (value.length < 7 || paths.length < 8) return false;
  let groups = 1;
  for (let i = 1; i < paths.length; i++) {
    if (paths[i].node.start - paths[i - 1].node.start > 50000) groups++;
  }
  return groups >= 4;
}

// Run between compression and name mangling, when the surviving strings and
// the Rollup IIFE are known. References point directly to string constants.
module.exports = ({ types: t }) => ({
  name: 'umd-string-constants',
  visitor: {
    VariableDeclarator(declaration, state) {
      if (!t.isIdentifier(declaration.node.id, { name: 'Shineout' })) return;
      if (!declaration.get('init').isCallExpression()) return;
      const factory = declaration.get('init.callee');
      // A default parameter runs outside the scope of body declarations.
      if (!factory.isFunctionExpression() || !factory.node.params.every((p) => t.isIdentifier(p)))
        return;

      const identifiers = new Set();
      const uses = new Map();
      const record = (value, path) => {
        // Even "li" and "div" include quotes at every use. A short property
        // such as .get would cost brackets instead, so keep it static.
        if (!/^[a-zA-Z0-9_%.-]{2,}$/.test(value)) return;
        if (value.length < 4 && !path.isStringLiteral()) return;
        if (
          value === '__proto__' ||
          value === 'constructor' ||
          value === 'eval' ||
          value === 'Function'
        )
          return;
        if (!uses.has(value)) uses.set(value, []);
        uses.get(value).push(path);
      };

      factory.traverse({
        Identifier(path) {
          identifiers.add(path.node.name);
        },
        StringLiteral(path) {
          if (path.isReferenced()) record(path.node.value, path);
        },
        'MemberExpression|OptionalMemberExpression'(path) {
          const { computed, property } = path.node;
          if (!computed && t.isIdentifier(property)) record(property.name, path.get('property'));
        },
        ObjectProperty(path) {
          const { key, computed } = path.node;
          if (computed || !t.isIdentifier(key) || !path.parentPath.isObjectExpression()) return;
          // Computed keys on props and other short-lived objects slow down
          // rendering. Only change keys on objects created at module startup.
          const owner = path.findParent((p) => p.isFunction() || p.isClass() || p.isLoop());
          if (owner === factory) record(key.name, path.get('key'));
        },
      });

      const declarations = [];
      let index = 0;
      // Keep only profitable strings. Terser assigns short names in declaration
      // order, so give the most frequently referenced constants priority.
      const frequent = [...uses].filter(worthSharing).sort((a, b) => b[1].length - a[1].length);
      // Each factory parameter also takes a short name. Within the remaining
      // single-character slots, favour constants used in fewer functions.
      // Terser can then reuse the first letters for more local bindings.
      const slots = Math.max(0, singleCount - factory.node.params.length);
      const short = frequent.splice(0, slots).map(([value, paths]) => {
        const scopes = new Set([factory.scope]);
        for (const path of paths) scopes.add(path.scope.getFunctionParent());
        return { value, paths, score: paths.length / scopes.size };
      });
      short.sort((a, b) => b.score - a.score);
      frequent.unshift(...short.map(({ value, paths }) => [value, paths]));
      for (const [value, paths] of frequent) {
        let name;
        do {
          name = '_string' + index++;
        } while (identifiers.has(name));
        const id = t.identifier(name);
        declarations.push(t.variableDeclarator(id, t.stringLiteral(value)));
        for (const path of paths) {
          if (path.key === 'key' || path.key === 'property') {
            path.parent.computed = true;
            path.parent.shorthand = false;
          }
          path.replaceWith(t.inherits(t.cloneNode(id), path.node));
        }
      }
      if (!identifiers.has('eval')) {
        const helpers = groupFunctions(factory, state.file.code, t);
        state.file.metadata.sheetHelpers = helpers;
        state.file.metadata.styleParams = styleParams(factory, state.opts.theme, helpers, t);
      }
      if (declarations.length)
        factory.get('body').unshiftContainer('body', t.variableDeclaration('const', declarations));
      declaration.skip();
    },
  },
});

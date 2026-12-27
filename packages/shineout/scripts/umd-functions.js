// Keep similar functions within gzip's sliding window. Compare overlapping
// seven-character fragments before mangling. Common fragments carry less
// weight. The fragment size and lookback were measured on the full UMD.
function arrange(nodes, source) {
  const terms = new Map();
  nodes.forEach(({ start, end }, index) => {
    for (let pos = start; pos + 7 <= end; pos++) {
      const key = source.slice(pos, pos + 7);
      if (!terms.has(key)) terms.set(key, []);
      const group = terms.get(key);
      if (group[group.length - 1] !== index) group.push(index);
    }
  });
  const scores = nodes.map(() => new Float64Array(nodes.length));
  for (const group of terms.values()) {
    if (group.length < 2 || group.length > 80) continue;
    for (const i of group) {
      for (const j of group) scores[i][j] += 1 / group.length;
    }
  }

  // Greedily prefer overlap with recent functions, normalized by their
  // combined weight. Break ties by the original declaration order.
  const left = new Set(nodes.keys());
  const order = [];
  while (left.size) {
    let next = left.values().next().value;
    let best = 0;
    for (const i of left) {
      let score = 0;
      for (let d = 1; d <= Math.min(12, order.length); d++) {
        const j = order[order.length - d];
        score += scores[i][j] / (scores[i][i] + scores[j][j] || 1) / d;
      }
      if (score > best) {
        next = i;
        best = score;
      }
    }
    order.push(next);
    left.delete(next);
  }
  return order.map((index) => nodes[index]);
}

module.exports = function groupFunctions(factory, source, t) {
  const block = factory.get('body');
  if (!block.isInStrictMode()) return;
  const functions = new Map();
  const names = new Map();
  function collect(node) {
    const binding = factory.scope.getOwnBinding(node.id.name);
    if (!binding?.constant) return;
    const fn = { callers: new Set(), first: Infinity };
    functions.set(node, fn);
    names.set(node.id.name, fn);
  }
  for (const statement of block.node.body) {
    if (t.isFunctionDeclaration(statement)) collect(statement);
    if (t.isVariableDeclaration(statement, { kind: 'const' })) {
      for (const decl of statement.declarations) {
        if (t.isIdentifier(decl.id) && t.isArrowFunctionExpression(decl.init)) collect(decl);
      }
    }
  }
  // Bound the pairwise comparison table even if the bundle grows substantially.
  if (functions.size < 2 || functions.size > 2048) return;

  // A direct read may call or expose the function immediately. A read in
  // another function (including parameter defaults) can happen as soon as
  // that function escapes. Other hoisted declarations may run at entry.
  // Include writes and shadowed identifiers conservatively. In particular
  // switch discriminants run outside the lexical scope of the case clauses,
  // a distinction the binding reference list can miss for nested closures.
  factory.traverse({
    Identifier(path) {
      const fn = names.get(path.node.name);
      if (!fn || ((path.key === 'key' || path.key === 'property') && !path.parent.computed)) return;
      const owner = path.findParent(
        (p) =>
          p.parentPath === block || (p.isVariableDeclarator() && p.parentPath.parentPath === block),
      );
      const caller = functions.get(owner?.node);
      if (caller) fn.callers.add(caller);
      else {
        const start = owner && !owner.isFunctionDeclaration() ? owner.node.start : 0;
        fn.first = Math.min(fn.first, start ?? 0);
      }
    },
  });
  let changed;
  do {
    changed = false;
    for (const fn of functions.values()) {
      for (const caller of fn.callers) {
        if (caller.first < fn.first) {
          fn.first = caller.first;
          changed = true;
        }
      }
    }
  } while (changed);
  for (const [node, fn] of functions) {
    // Keep the temporal dead zone if any read can precede initialization.
    if (t.isVariableDeclarator(node) && node.start >= fn.first) functions.delete(node);
  }

  const body = [];
  for (const node of arrange([...functions.keys()], source)) {
    if (t.isFunctionDeclaration(node)) body.push(node);
    else if (t.isVariableDeclaration(body[body.length - 1]))
      body[body.length - 1].declarations.push(node);
    else body.push(t.inherits(t.variableDeclaration('const', [node]), node));
  }
  for (const statement of block.node.body) {
    if (functions.has(statement)) continue;
    if (t.isVariableDeclaration(statement, { kind: 'const' })) {
      const kept = statement.declarations.filter((decl) => !functions.has(decl));
      if (!kept.length) continue;
      if (kept[0] !== statement.declarations[0]) {
        body.push(t.inherits(t.variableDeclaration('const', kept), kept[0]));
        continue;
      }
      statement.declarations = kept;
    }
    body.push(statement);
  }
  block.node.body = body;
};

const path = require('path');
const { optimize } = require('svgo');

const icons = path.resolve(__dirname, '../../base/src/icons/icons.tsx');

// Limit the rewrite to static path data in the built-in icon set. Keep curves
// and subpaths intact instead of fitting new arcs or straightening curves.
module.exports = () => ({
  name: 'optimize-builtin-icons',
  visitor: {
    Program(program, state) {
      if (state.filename !== icons) return;
      program.traverse({
        StringLiteral(literal) {
          const { node, parentPath } = literal;
          const attribute = parentPath.isJSXAttribute() && parentPath.node.name.name === 'd';
          if (!attribute && !parentPath.isArrayExpression()) return;
          if (!/^M[\d .,+\-ACHLMQSTVZachlmqstvz]+$/.test(node.value)) return;

          const { data } = optimize(`<svg><path d="${node.value}"/></svg>`, {
            plugins: [
              {
                name: 'convertPathData',
                params: {
                  floatPrecision: 3,
                  makeArcs: false,
                  straightCurves: false,
                  convertToQ: false,
                  // Repeated relative deltas compress better across similar
                  // icons. Keep cubic curves, including the SVG shorthand.
                  utilizeAbsolute: false,
                  curveSmoothShorthands: true,
                  applyTransforms: false,
                },
              },
            ],
          });
          const match = data.match(/ d="([^"]+)"/);
          if (match && match[1].length < node.value.length) node.value = match[1];
        },
      });
    },
  },
});

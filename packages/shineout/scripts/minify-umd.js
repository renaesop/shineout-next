const { parseSync, transformAsync } = require('@babel/core');
const { minify } = require('terser');
const shareConstants = require('./babel-umd-constants');
const identifiers = require('./umd-identifiers');

const parser = { sourceType: 'script', configFile: false, babelrc: false };

// Read notices before compression can drop their neighbouring statements.
// deep-eql also marks its internal @param documentation with a bang.
function notices(source) {
  const { comments } = parseSync(source, { ...parser, parserOpts: { attachComment: false } });
  return comments
    .filter(
      ({ value }) =>
        /copyright|licen[cs]e|@preserve|SPDX|©/i.test(value) ||
        (/^!/.test(value) && !/@param\b/.test(value)),
    )
    .map(({ start, end }) => source.slice(start, end))
    .join('\n');
}

module.exports = async function minifyUmd(chunk, filename) {
  const preamble = notices(chunk.code);
  const compact = await minify(chunk.code, {
    ecma: 2020,
    compress: { passes: 3 },
    mangle: false,
    // Keep separate source locations for keys and values until the final pass.
    format: { comments: false, shorthand: false },
    sourceMap: { content: chunk.map.toString(), includeSources: true, filename, asObject: true },
  });
  const shared = await transformAsync(compact.code, {
    ...parser,
    minified: true,
    sourceMaps: true,
    inputSourceMap: compact.map,
    plugins: [shareConstants],
  });
  // A second compression pass would inline the strings again.
  return minify(shared.code, {
    ecma: 2020,
    compress: false,
    // Keep common destructuring, shorthand props and semantic style calls
    // consistent across component scopes so gzip can reuse longer matches.
    mangle: {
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
      ],
    },
    format: { comments: false, preamble },
    sourceMap: {
      content: shared.map,
      includeSources: true,
      filename,
      url: filename + '.map',
    },
  });
};

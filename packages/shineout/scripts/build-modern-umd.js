const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { gunzipSync, gzipSync } = require('node:zlib');
const { transformAsync } = require('@babel/core');
const { gzipAsync } = require('@gfx/zopfli');
const commonjs = require('@rollup/plugin-commonjs');
const { nodeResolve } = require('@rollup/plugin-node-resolve');
const replace = require('@rollup/plugin-replace');
const { rollup } = require('rollup');
const { minify } = require('terser');
const checkModernUmd = require('./check-modern-umd');

const packages = path.resolve(__dirname, '../..');
const file = path.resolve(__dirname, '../dist/dist/shineout.modern.min.js');
const filename = path.basename(file);
const staticPreset = path.join(__dirname, 'static-jss-preset.js');
const input = path.join(packages, 'shineout/src/index.ts');
const workspace = new Map([['shineout', input]]);
for (const name of ['base', 'hooks', 'shineout-style', 'theme']) {
  workspace.set(`@sheinx/${name}`, path.join(packages, name, 'src/index.ts'));
}

// Compile the workspace sources together, before the legacy transforms add helpers.
const sources = {
  name: 'shineout-sources',
  resolveId(id, importer) {
    if (id === 'jss-preset-default' && importer?.includes('/react-jss/')) {
      return staticPreset;
    }
    if (id === 'shineout-runtime') return { id: 'react', external: true };
    if (id === 'shineout-runtime/jsx-runtime') return '\0jsx-runtime';
    return workspace.get(id);
  },
  load(id) {
    // Bind the JSX helpers once. React's runtime stays in the bundle.
    if (id === '\0jsx-runtime') {
      return 'import runtime from "react/jsx-runtime"; export const { jsx, jsxs, Fragment } = runtime;';
    }
  },
  async transform(code, id) {
    if (!id.startsWith(packages + path.sep) || !/\.tsx?$/.test(id)) return;
    const result = await transformAsync(code, {
      filename: id,
      configFile: false,
      babelrc: false,
      sourceMaps: true,
      sourceFileName: id,
      presets: [
        [
          '@babel/preset-env',
          {
            targets: { chrome: '80', edge: '80', firefox: '83', safari: '14' },
            modules: false,
            bugfixes: true,
          },
        ],
        ['@babel/preset-react', { runtime: 'automatic', importSource: 'shineout-runtime' }],
        '@babel/preset-typescript',
      ],
      plugins: [require('./babel-optimize-icons')],
    });
    return { code: result.code, map: result.map };
  },
};

// Keep the existing UMD contract, including AMD's two dependencies and the
// exports-only CommonJS fallback. All four branches return the same namespace.
const banner = `(function(root, factory) {
  if (typeof exports === 'object' && typeof module === 'object')
    module.exports = factory(require('react'), require('react-dom'));
  else if (typeof define === 'function' && define.amd) define(['react', 'react-dom'], factory);
  else if (typeof exports === 'object') exports.Shineout = factory(require('react'), require('react-dom'));
  else root.Shineout = factory(root.React, root.ReactDOM);
})(globalThis, function(React, ReactDOM) { 'use strict';`;

async function build() {
  const bundle = await rollup({
    input,
    external: ['react', 'react-dom'],
    onwarn(warning, report) {
      if (warning.code === 'MODULE_LEVEL_DIRECTIVE' && warning.message.includes('use client'))
        return;
      if (warning.code === 'UNRESOLVED_IMPORT') throw new Error(warning.message);
      report(warning);
    },
    plugins: [
      sources,
      replace({
        preventAssignment: true,
        'process.env.NODE_ENV': JSON.stringify('production'),
        __SHINEOUT_STANDALONE__: 'true',
      }),
      // ES2020 provides globalThis, including in environments that disallow eval.
      replace({
        preventAssignment: true,
        include: [/\/jss\/dist\/jss\.esm\.js$/, /\/symbol-observable\/es\/index\.js$/],
        "Function('return this')()": 'globalThis',
      }),
      nodeResolve({ extensions: ['.mjs', '.js', '.ts', '.tsx', '.json'], browser: true }),
      commonjs({ transformMixedEsModules: true }),
    ],
  });
  try {
    const { output } = await bundle.generate({
      file,
      format: 'iife',
      name: 'Shineout',
      exports: 'named',
      globals: { react: 'React', 'react-dom': 'ReactDOM' },
      interop: 'auto',
      externalLiveBindings: false,
      generatedCode: 'es2015',
      sourcemap: true,
      banner,
      footer: 'return Shineout; });',
    });
    const chunks = output.filter((item) => item.type === 'chunk');
    assert.equal(chunks.length, 1);
    assert.ok(output.every((item) => item.type === 'chunk' || item.fileName === filename + '.map'));
    const [chunk] = chunks;
    assert.deepEqual(chunk.imports.slice().sort(), ['react', 'react-dom']);
    assert.deepEqual(chunk.dynamicImports, []);
    assert.ok(chunk.modules[staticPreset], 'Expected the static JSS preset');
    const { code, map } = await minify(chunk.code, {
      ecma: 2020,
      compress: { passes: 3 },
      format: { comments: /^!|@license|@preserve/ },
      sourceMap: {
        content: chunk.map.toString(),
        includeSources: true,
        filename,
        url: filename + '.map',
      },
    });
    checkModernUmd(code);
    const source = Buffer.from(code);
    // Let Zopfli choose block boundaries across the whole file.
    const compressed = await gzipAsync(source, { numiterations: 100, blocksplittingmax: 0 });
    assert.ok(gunzipSync(compressed).equals(source));
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file + '.map', map);
    await fs.writeFile(file + '.gz', compressed);
    await fs.writeFile(file, source);
    console.log(
      `${filename}: ${source.length} bytes, gzip: ${gzipSync(source).length}, precompressed: ${
        compressed.length
      }`,
    );
  } finally {
    await bundle.close();
  }
}

build().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

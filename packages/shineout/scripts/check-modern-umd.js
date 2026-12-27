const assert = require('node:assert/strict');
const vm = require('node:vm');
const React = require('react');
const ReactDOM = require('react-dom');
const { renderToString } = require('react-dom/server');

const peers = { react: React, 'react-dom': ReactDOM };

const components = `
  Alert Avatar Badge BorderBeam Breadcrumb Button Card CardGroup Carousel Cascader Checkbox Collapse
  DatePicker Descriptions Divider Drawer Dropdown EditableArea Empty Form Gap Grid Icon Image Input
  InputNumber Link List Menu Message Modal Pagination Popover Progress Radio Rate Rule Segmented
  Select Skeleton Slider Spin Steps Sticky Switch Table Tabs Tag Textarea Tooltip Transfer Tree
  TreeSelect Upload Watermark
`
  .trim()
  .split(/\s+/);
const helpers = `
  DarkTokens JssProvider SheetsRegistry TYPE Tokens color config default icons scopeNormalizeStyle
  setConfig setIcons setJssConfig setLocale setToken style useToken utils
`
  .trim()
  .split(/\s+/);

function checkModernUmd(source) {
  const script = new vm.Script(source, { filename: 'shineout.modern.min.js' });
  assert.ok(!/\b(?:eval|Function)\s*\(/.test(source), 'Unexpected dynamic code execution');

  // Rollup cannot identify a computed import until after constant folding.
  assert.doesNotMatch(source, /\bimport\s*\(/, 'Unexpected dynamic module import');

  for (const mode of ['global', 'amd', 'commonjs', 'exports']) {
    const requests = [];
    const load = (name) => {
      requests.push(name);
      return peers[name];
    };
    const context = { console };
    if (mode === 'global') Object.assign(context, { React, ReactDOM });
    if (mode === 'commonjs') {
      context.module = { exports: {} };
      context.exports = context.module.exports;
      context.require = load;
    }
    if (mode === 'exports') Object.assign(context, { exports: {}, require: load });
    if (mode === 'amd') {
      context.define = (dependencies, factory) => {
        context.Shineout = factory(...dependencies.map(load));
      };
      context.define.amd = true;
    }
    script.runInNewContext(context, { contextCodeGeneration: { strings: false, wasm: false } });
    assert.deepEqual(requests, mode === 'global' ? [] : ['react', 'react-dom']);
    const lib = context.module?.exports || context.exports?.Shineout || context.Shineout;
    assert.equal(lib.default.version, require('../../../package.json').version);
    assert.deepEqual(Object.keys(lib).sort(), [...components, ...helpers].sort());
    assert.deepEqual(Object.keys(lib.TYPE).sort(), components);
    for (const name of components) assert.ok(lib[name], `Missing component: ${name}`);
    assert.ok(Object.keys(lib.Tokens).length >= 2539);
    assert.ok(Object.keys(lib.DarkTokens).length >= 398);
    assert.equal(
      lib.Tokens.buttonPrimaryBackgroundColor,
      'var(--soui-button-primary-background-color,var(--soui-brand-6,#197AFA))',
    );
    assert.equal(
      lib.useToken().token.backgroundPopup,
      'var(--soui-background-popup,var(--soui-neutral-fill-1,#FFFFFF))',
    );
    assert.equal(lib.Tokens['Brand-6'], '#197AFA');
    assert.equal(lib.DarkTokens['Neutral-fill-1'], '#262626');
    assert.equal(lib.utils.number.sub(0.1, 0.2), 0.3);
    assert.equal(lib.utils.objects.deepGet({ rows: [{ id: 2 }] }, 'rows[0].id'), 2);

    const registry = new lib.SheetsRegistry();
    const button = React.createElement(lib.Button, { type: 'primary' }, 'Continue');
    const html = renderToString(
      React.createElement(lib.JssProvider, { registry, isSSR: true }, button),
    );
    assert.match(html, /soui-button-primary/);
    assert.match(html, />Continue</);
    const css = registry.toString();
    assert.ok(css.includes('display: inline-flex;'));
    assert.ok(
      css.includes('var(--soui-button-primary-background-color,var(--soui-brand-6,#197AFA))'),
    );
    assert.ok(!css.includes('[object Object]'));
    assert.equal(lib.useToken().token.colorPrimary, 'var(--soui-brand-6,#197AFA)');
  }
}

module.exports = checkModernUmd;

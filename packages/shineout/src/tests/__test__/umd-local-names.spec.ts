import { runInNewContext } from 'node:vm';
import { gzipSync } from 'node:zlib';

const { transformSync } = require('@babel/core');
const minifyUmd = require('../../../scripts/minify-umd');
const localNames = require('../../../scripts/umd-local-names');

function script(body: string) {
  return '(function(){"use strict";return function(){' + body + '}()})()';
}

const run = (code: string) =>
  runInNewContext(code, {}, { contextCodeGeneration: { strings: false, wasm: false } });

describe('Modern UMD short names', () => {
  it('reduces gzip bytes for neighboring functions with equivalent parameter positions', async () => {
    const source =
      '(function(){"use strict";return [(function(a){return a+17})(0),(function(b){return b+17})(1),(function(c){return c+17})(2),(function(d){return d+17})(3)]})()';
    const result = await localNames(source);
    expect(run(result)).toEqual([17, 18, 19, 20]);
    expect(gzipSync(result).length).toBeLessThan(gzipSync(source).length);
  });

  async function compile(body: string) {
    const source = `(function(o,g){o.Shineout=g()})(globalThis,function(){"use strict";
      var Shineout=(function(exports){
        exports.read=function(input){${body}};
        return exports;
      })({});
      return Shineout;
    })`;
    const map = JSON.stringify({
      version: 3,
      sources: ['input.js'],
      sourcesContent: [source],
      names: [],
      mappings: 'AAAA',
    });
    const { code } = await minifyUmd({ code: source, map }, 'output.js');
    return run((await localNames(code)) + '\nShineout.read');
  }

  it('captures the outer value through compression and final name assignment', async () => {
    const read = await compile('const c=input;return (t=()=>c)=>{let c=t.length;return [t(),c]}');
    expect(read(7)()).toEqual([7, 0]);
    expect(read(11)((n: number) => (n === undefined ? 9 : 0))).toEqual([9, 1]);
  });

  it('keeps compression enabled for parameters local to a nested callback', () => {
    const { metadata } = transformSync('function f(cb=(x)=>x){let x=2;return cb(x)}', {
      configFile: false,
      babelrc: false,
      plugins: [localNames.protectParameters],
    });
    expect(metadata.keepParameterBindings).toBeUndefined();
  });

  it('separates a captured parameter from a var in the function body', async () => {
    const read = await compile('function f(z,t=()=>z){var z=5;return [t(),z]}return f(input)');
    expect(read(7)).toEqual([7, 5]);
  });

  it('observes the outer value at each call before and after reassignment', async () => {
    const read = await compile(
      'function f(t=z){let z=3;return [t,z]}let z=input;const y=f();z=9;return [y,f()]',
    );
    expect(read(7)).toEqual([
      [7, 3],
      [9, 3],
    ]);
  });

  it('keeps independent captures through nested parameter and body scopes', async () => {
    const read = await compile(
      'let z=input;return (t=()=>z)=>{let z=1;return ((u=()=>z)=>{let z=2;return [u(),t(),z]})()}',
    );
    expect(read(7)()).toEqual([1, 7, 2]);
  });
  it('keeps a catch assignment scoped to the parameter when a default captures an outer value', async () => {
    const read = await compile(
      'let z=input;return (t=()=>z)=>{try{throw 9}catch(z){var z=4}return [t(),typeof z]}',
    );
    expect(read(7)()).toEqual([7, 'undefined']);
  });
  it('preserves a function expression name used only by a parameter initializer', async () => {
    const read = await compile(
      'let z=input;return function z(t=()=>z){let z=12;return [typeof t(),z]}',
    );
    expect(read(7)()).toEqual(['function', 12]);
  });

  it.each([
    ['z=4', 4],
    ['z+=3', 10],
    ['({x:z}={x:9})', 9],
  ] as const)(
    'keeps writes to the outer binding from %s in a default initializer',
    async (expr, expected) => {
      const result = await localNames(
        script('let z=7;function r(t=()=>' + expr + '){let z=12;t();return z}return [r(),z]'),
      );
      expect(run(result)).toEqual([12, expected]);
    },
  );

  it('keeps a function declaration distinct from a parameter with the same name', async () => {
    const make = (arg: number) =>
      '(function(a,t){function e(e){return e+7}function t(t){return e(t)+1}return {t:t(a),e:e(a)}})(' +
      arg +
      ',8)';
    const source = '(function(){"use strict";return [' + [6, 7, 8, 9].map(make).join(',') + ']})()';
    const result = await localNames(source);
    expect(result).not.toBe(source);
    expect(await localNames(source)).toBe(result);
    expect(run(result)).toEqual([
      { t: 14, e: 13 },
      { t: 15, e: 14 },
      { t: 16, e: 15 },
      { t: 17, e: 16 },
    ]);
  });

  it.each([
    'const z=7;function a(t=()=>z){let z=12;return [t(),z]}return a()',
    'const z=7;function a({x:t=()=>z}={}){let z=12;return [t(),z]}return a()',
    'const z=7;return ((x=()=>z)=>{const z=12;return [x(),z]})()',
    'let z=7;function a(t=z){function z(){return 12}return [t,z()]}return a()',
  ])('resolves the default outside the function body in %s', async (source) => {
    expect(run(await localNames(script(source)))).toEqual([7, 12]);
  });

  it('leaves the computed parameter key outside the scope of the body', async () => {
    const result = await localNames(
      script('let z=5;function y({[z]:t}={5:3}){let z=8;return t}return [z,y()]'),
    );
    expect(run(result)).toEqual([5, 3]);
  });
  it('keeps the var declaration of a catch parameter separate from an outer const', async () => {
    const result = await localNames(script('const z=2;try{throw 7}catch(f){var f=11}return z'));
    expect(run(result)).toBe(2);
  });

  it('respects shorthand props, destructured defaults, private names, labels and captures', async () => {
    const source = script(`
      const z=7, q={z}, {x=23,...r}=q;
      class A { #z=3; value(){return this.#z} }
      let b=0;
      k:for (let k=0;k<9;k++){ if(k===3)break k; b+=k }
      try { throw 9 } catch(z) { return [q,x,r,new A().value(),b,()=>z] }
    `);
    const [q, x, r, value, count, get] = run(await localNames(source));
    expect([q, x, r, value, count, get()]).toEqual([{ z: 7 }, 23, { z: 7 }, 3, 3, 9]);
  });

  it('keeps the spelling of host globals and UTF-16 offsets after multibyte text', async () => {
    const source = script(
      'const z="💎汉字",xy=9;function n(e){return e+xy}return [z,n(3),Map.name,"end"]',
    );
    const result = await localNames(source);
    expect(result.length).toBe(source.length);
    expect(result.indexOf('"end"')).toBe(source.indexOf('"end"'));
    expect(run(result)).toEqual(['💎汉字', 12, 'Map', 'end']);
  });

  it('leaves dynamic scopes alone', async () => {
    const source = script('let z=2;return eval("z")');
    expect(await localNames(source)).toBe(source);
  });
});

describe('UMD name scoring', () => {
  const costs = require('../../../scripts/umd-name-cost');
  function compare(gap: number, swaps: boolean) {
    const bytes = Buffer.from('ABaCD' + 'z'.repeat(gap - 5) + 'ABbCD');
    const slots = new Int32Array(bytes.length).fill(-1);
    slots[gap + 2] = 0;
    const score = costs(bytes, slots, [97, 98, 99]);
    const gains = new Float32Array(128);
    score(gains, swaps);
    const match = gains[97];
    expect(gains[98]).toBe(0);
    expect(gains.every(Number.isFinite)).toBe(true);
    // Reuse the same scratch arrays after changing the earlier character.
    bytes[2] = 98;
    score(gains, swaps);
    return [match, gains[97]];
  }
  it.each([false, true])('respects the 32 KiB gzip window with swaps set to %s', (swaps) => {
    const [match, loss] = compare(32768, swaps);
    expect(match).toBeGreaterThan(1);
    expect(loss).toBeLessThan(0);
    const [far, changed] = compare(32769, swaps);
    expect(far).toBeCloseTo(0);
    expect(changed).toBeCloseTo(0);
  });
});

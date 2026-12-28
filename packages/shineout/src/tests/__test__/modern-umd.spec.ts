import { create, getDynamicStyles, Styles } from 'jss';
import { jss } from 'react-jss';

const preset = require('../../../scripts/static-jss-preset').default;
const compact = create(preset());
const sheets: [string, Styles][] = [];

// Capture the inputs to JSS after the library's gap and logical-property fallbacks.
jest.isolateModules(() => {
  jest.doMock('react-jss', () => ({
    ...jest.requireActual('react-jss'),
    createUseStyles: (rules: Styles, { name }: { name: string }) => {
      sheets.push([name, rules]);
      return () => ({});
    },
  }));
  require('@sheinx/shineout-style');
  jest.dontMock('react-jss');
});

const options = {
  meta: 'built-in style',
  generateId: (rule: { key: string }) => 'test-' + rule.key,
};

describe('Modern UMD styles', () => {
  it.each([
    [
      'select',
      '0 var(--soui-select-result-text-padding-x,var(--soui-spacing-4,4px))',
      -99999,
      '& $optionInner:not($optionDisabled):not($optionActive):hover',
    ],
    [
      'treeSelect',
      '0 var(--soui-tree-select-result-text-padding-x,var(--soui-spacing-4,4px))',
      0,
      '& $optionInner:hover',
    ],
    [
      'cascader',
      '0 var(--soui-cascader-result-text-padding-x,var(--soui-spacing-4,4px))',
      0,
      '& $optionInner:hover',
    ],
  ] as const)(
    'preserves %s token names, input placement and hover exceptions',
    (name, padding, left, selector) => {
      const [, rules] = sheets.find(([id]) => id === name)!;
      expect(rules.resultTextPadding).toMatchObject({ padding });
      expect(rules.inputMirror).toMatchObject({ left, top: left, visibility: 'hidden' });
      expect(Object.keys(rules.controlMouse)).toEqual([selector]);
      expect(rules.resultTextWrapper).toHaveProperty('& > input');
      expect(rules.multipleResultWrapper).toMatchObject({ flexWrap: 'wrap' });
    },
  );

  it('keeps separate inner title and size rules for each picker', () => {
    // Check the exported objects before handleStyle clones the rules for JSS.
    const { selectStyle, treeSelectStyle, cascaderStyle } =
      require('@sheinx/shineout-style') as typeof import('@sheinx/shineout-style');
    const tags = new Set<unknown>();
    for (const rules of [selectStyle, treeSelectStyle, cascaderStyle]) {
      const wrapper = rules.wrapper as Record<string, Record<string, unknown>>;
      const inner = wrapper['&$wrapperInnerTitle'];
      expect(inner).toEqual({
        '& $placeholder,$ellipsis,$space,input': { marginTop: 0, marginBottom: 0 },
        '& $tag': {
          marginTop: 0,
          marginBottom: 'var(--soui-select-inner-title-margin-y,var(--soui-spacing-2,2px))',
          paddingTop: 0,
          paddingBottom: 0,
          border: 'none',
        },
        '&$wrapperSmall $tag': { marginBottom: 2 },
        '&$wrapperLarge $tag': { marginBottom: 2 },
      });
      expect(wrapper['&$wrapperSmall']).toMatchObject({
        '& $tag': { marginTop: 1, marginBottom: 1, border: 'none' },
        '& $placeholder,$ellipsis,$space,input': { marginTop: 0, marginBottom: 0 },
      });
      tags.add(inner['& $tag']);
    }
    expect(tags.size).toBe(3);
  });

  it.each(['tooltip', 'popover'])(
    'keeps the %s animation origins and transform fallbacks',
    (name) => {
      const [, rules] = sheets.find(([id]) => id === name)!;
      expect(rules['@keyframes moveRight']).toEqual({
        '0%': {
          transformOrigin: 'left center',
          transform: 'var(--soui-popup-transform) scale(0.5)',
        },
        '100%': {
          transformOrigin: 'left center',
          transform: 'var(--soui-popup-transform) scale(1)',
        },
      });
      expect(rules.wrapperOpen).toMatchObject({
        '&[data-soui-position^="top"]': {
          animation: '$fadeIn 200ms ease, $moveTop 200ms cubic-bezier(0.22, 0.61, 0.36, 1);',
        },
      });
    },
  );

  it('keeps tooltip fills and popover error text separate from arrow shadows', () => {
    const [, tooltip] = sheets.find(([id]) => id === 'tooltip')!;
    const [, popover] = sheets.find(([id]) => id === 'popover')!;
    const fill = 'var(--soui-tooltip-danger-background-color,var(--soui-danger-1,#FCE6E6))';
    expect(tooltip.wrapper).toMatchObject({
      '&[data-soui-type^="danger"]': {
        backgroundColor: fill,
        '--tooltip-background-color': fill,
        color: 'var(--soui-tooltip-danger-color,var(--soui-danger-7,#CC2C29))',
      },
    });
    const border = 'var(--soui-popover-error-border-color,var(--soui-danger-1,#FCE6E6))';
    const background = 'var(--soui-popover-error-background-color,var(--soui-danger-1,#FCE6E6))';
    expect(popover.wrapper).toMatchObject({
      '&[data-soui-type="error"]': {
        borderColor: border,
        backgroundColor: background,
        '& $content': {
          color: 'var(--soui-popover-error-font-color,var(--soui-danger-7,#CC2C29))',
        },
        '& > $arrow': {
          filter:
            `drop-shadow(0 1px 0 ${border}) drop-shadow(0 -1px 0 ${border}) ` +
            `drop-shadow(1px 0 0 ${border}) drop-shadow(-1px 0 0 ${border})`,
        },
        '& > $arrow::before': { backgroundColor: background },
      },
    });
    expect(popover.wrapperOpen).toMatchObject({
      '&[data-soui-position^="bottom-left"]': {
        animation: '$fadeIn 200ms ease, $moveBottomLeft 200ms cubic-bezier(0.22, 0.61, 0.36, 1)',
      },
    });
  });

  const sheet = (name: string) => {
    const [, rules] = sheets.find(([id]) => name === id)!;
    return compact.createStyleSheet(rules, options).toString();
  };

  it('uses the corner keyframes only for Popover placements', () => {
    const [, rules] = sheets.find(([id]) => id === 'popover')!;
    expect(rules['@keyframes moveRightTop']).toEqual({
      '0%': { transformOrigin: 'left top', transform: 'var(--soui-popup-transform) scale(0.5)' },
      '100%': { transformOrigin: 'left top', transform: 'var(--soui-popup-transform) scale(1)' },
    });
    expect(rules['@keyframes moveLeftBottom']).toEqual({
      '0%': {
        transformOrigin: 'right bottom',
        transform: 'var(--soui-popup-transform, rotate(0deg)) scale(0.5)',
      },
      '100%': {
        transformOrigin: 'right bottom',
        transform: 'var(--soui-popup-transform, rotate(0deg)) scale(1)',
      },
    });
    const tooltip = sheet('tooltip');
    expect(tooltip.match(/@keyframes test-keyframes-\w+/g)).toEqual([
      '@keyframes test-keyframes-fadeIn',
      '@keyframes test-keyframes-moveRight',
      '@keyframes test-keyframes-moveLeft',
      '@keyframes test-keyframes-moveTop',
      '@keyframes test-keyframes-moveBottom',
    ]);
    expect(sheet('popover')).toContain('test-keyframes-moveRightTop 200ms');
  });

  it.each([
    ['checkbox', 'bounce-in-center', '0.2s cubic-bezier(0.22, 0.61, 0.36, 1)'],
    ['radio', 'bounce-in-center', '0.2s cubic-bezier(0.22, 0.61, 0.36, 1)'],
    ['datePicker', 'scale-y-top', '0.2s ease-in-out forwards'],
  ])('emits only the animation used by %s', (name, animation, timing) => {
    const css = sheet(name);
    expect(css.match(/@keyframes /g)).toHaveLength(1);
    expect(css).toContain(`@keyframes test-keyframes-${animation} {`);
    expect(css).toContain(`animation: test-keyframes-${animation} ${timing};`);
  });

  it('registers the common sheet before components that import its animations', () => {
    const order = sheets.map(([name]) => name);
    expect(order).toContain('common');
    expect(order.indexOf('common')).toBeLessThan(order.indexOf('carousel'));
  });

  it('keeps carousel transitions and the full public animation collection', () => {
    const css = sheet('carousel');
    const styles = require('@sheinx/shineout-style');
    expect(styles.commonStyle).toHaveProperty('highlight.color');
    expect(typeof styles.useCommonStyle).toBe('function');
    expect(styles).not.toHaveProperty('bounceAnimation');
    expect(styles).not.toHaveProperty('scaleYAnimation');
    expect(styles).not.toHaveProperty('carouselAnimations');
    const { animations } = styles;
    expect(Object.keys(animations)).toHaveLength(12);
    expect(animations['@keyframes bounce-in-center']['100%'].transform).toBe(
      'translate(-50%, -50%) scale(1)',
    );
    expect(animations['@keyframes scale-y-top']['0%'].transform).toBe(
      'translateY(-100%) scaleY(0)',
    );
    expect(css.match(/@keyframes /g)).toHaveLength(10);
    for (const name of [
      'r2c',
      'c2r',
      'l2c',
      'c2l',
      't2c',
      'c2t',
      'b2c',
      'c2b',
      'fade-in',
      'fade-out',
    ]) {
      expect(css).toContain(`@keyframes test-keyframes-${name} {`);
      expect(css).toContain(`animation: test-keyframes-${name} 0.4s ease-in-out;`);
    }
  });

  it('positions both Spin circles from their shared wrapper and animates the SVGs', () => {
    const css = sheet('spin');
    expect(css).toMatch(
      /\.test-fadingCircle \.test-item:nth-child\(12\) \{\s*transform: rotateZ\(330deg\);/,
    );
    expect(css).toMatch(
      /\.test-fadingCircle \.test-item:nth-child\(12\) svg \{\s*animation-delay: -0.1s;/,
    );
    expect(css).toMatch(
      /\.test-fadingCircle svg \{[^}]*animation: test-keyframes-fading-circle 1.2s infinite ease-in-out both;/,
    );
    expect(css).toMatch(
      /\.test-scaleCircle svg \{[^}]*animation: test-keyframes-scale-circle 1.2s infinite ease-in-out both;/,
    );
    expect(css).not.toContain('.test-scaleCircle .test-item');
    expect(css).not.toContain('keyframesScale');
  });

  it.each([
    ['menu', ['wrapperCollapse', '&$wrapperLight', '$menuRoot > $itemActive > $itemContent']],
    ['tabs', ['headerWrapper', '$tab']],
    ['tree', ['line', '&$sizeLarge', '']],
    ['spin', ['wave', '& $item', ':last-child']],
  ] as const)('omits ignored nested declarations from %s', (name, path) => {
    const [, rules] = sheets.find(([id]) => id === name)!;
    expect(rules).toHaveProperty(path[0]);
    expect(rules).not.toHaveProperty([...path]);
  });

  it('keeps size-specific tab tokens and the legacy radius fallback', () => {
    const [, rules] = sheets.find(([id]) => id === 'tabs')!;
    expect(rules.small).toMatchObject({
      '& $headerWrapper $prev svg, & $headerWrapper $next svg, & $collapsible svg': {
        width: 'var(--soui-tabs-small-arrow-font-size,var(--soui-font-12,12px))',
      },
      '& $lineInner': {
        borderRadius:
          'var(--soui-tabs-small-tab-inner-border-radius, var(--soui-tabs-tab-inner-border-radius, var(--soui-tabs-tab-border-radius,var(--soui-radius-default,4px))))',
      },
    });
    const outerRadius =
      'var(--soui-tabs-large-tab-border-radius, var(--soui-tabs-tab-border-radius,var(--soui-radius-default,4px)))';
    expect(rules.large).toMatchObject({
      '& $fillInner': {
        borderRadius:
          'var(--soui-tabs-large-tab-inner-border-radius, var(--soui-tabs-tab-inner-border-radius, var(--soui-tabs-tab-border-radius,var(--soui-radius-default,4px))))',
      },
      '& $headerWrapper': {
        '&[data-soui-shape="fill"] $header $tab:first-child': {
          '&[dir=ltr]': { borderRadius: `${outerRadius} 0 0 ${outerRadius}` },
        },
      },
      '& $headerWrapper[data-soui-shape="fill"] $header $tab': {
        '&:first-child': {
          '@supports (margin-inline-start: 1px)': {
            paddingInlineStart: 'var(--soui-tabs-large-fill-padding-x,var(--soui-spacing-4,4px))',
          },
          '@supports not (margin-inline-start: 1px)': {
            paddingLeft: 'var(--soui-tabs-large-fill-padding-x,var(--soui-spacing-4,4px))',
          },
        },
      },
      '& $headerWrapper[data-soui-shape="card"] $header $tab': {
        '&[data-soui-state="active"]': {
          fontSize: 'var(--soui-tabs-large-card-checked-font-size,var(--soui-font-16,16px))',
        },
      },
      '& $headerWrapper[data-soui-shape="line"] $header $tab': {
        padding:
          'var(--soui-tabs-large-line-padding-top,var(--soui-spacing-8,8px)) var(--soui-tabs-large-line-padding-x,var(--soui-spacing-12,12px)) var(--soui-tabs-large-line-padding-bottom,var(--soui-spacing-8,8px))',
      },
      '& $headerWrapper[data-soui-shape="dash"] $header $tab': {
        '&[data-soui-state="active"]': {
          fontSize: 'var(--soui-tabs-large-dash-active-font-size,var(--soui-font-16,16px))',
        },
      },
    });
  });

  it('limits the column hover background to enabled Select options', () => {
    expect(sheet('select')).toMatch(
      /\.test-columnsOption:not\(\[data-disabled\]\):hover \{[^}]*background: var\(--soui-select-option-hover-background-color,var\(--soui-neutral-fill-2,#F4F5F8\)\);/,
    );
  });

  it('preserves custom scrollbar widths when reserving the table header and footer gutters', () => {
    const css = sheet('table');
    expect(css).toMatch(
      /\.test-scrollY\.test-headWrapper, \.test-scrollY\.test-footWrapper \{[^}]*overflow: hidden scroll;/,
    );
    // A non-auto scrollbar-color overrides ::-webkit-scrollbar sizing in Chromium.
    expect(css).not.toContain('scrollbar-color:');
    expect(css).toMatch(
      /\.test-scrollY\.test-overlayScrollbar\.test-headWrapper, \.test-scrollY\.test-overlayScrollbar\.test-footWrapper \{[^}]*overflow: hidden;/,
    );
    expect(css).toMatch(
      /\.test-scrollY\.test-footWrapper::-webkit-scrollbar \{[^}]*background: transparent;/,
    );
  });

  it('keeps the fill tab padding with only the fill background', () => {
    const blocks = sheet('tabs').match(
      /^ *\.test-headerWrapper\[data-soui-shape="fill"\] \.test-header \.test-tab \{[^}]+\}/gm,
    );
    const css = blocks?.join('\n') || '';
    expect(css).toContain('padding: var(--soui-tabs-fill-padding-y,var(--soui-spacing-3,3px)) 0;');
    expect(css).toContain(
      'background: var(--soui-tabs-fill-background-color,var(--soui-neutral-fill-2,#F4F5F8));',
    );
    expect(css.match(/background:/g)).toHaveLength(1);
  });

  it('uses the upload error text token as a color', () => {
    expect(sheet('upload')).toMatch(
      /\.test-imageResultTip \{[^}]*\scolor: var\(--soui-upload-image-result-error-font-color,var\(--soui-danger-6,#EB4242\)\);/,
    );
  });

  it('keeps error and hover selectors only for states supported by each field', () => {
    const area = sheet('editableArea');
    expect(area).toContain('.test-wrapperError:not(.test-wrapperDisabled):hover');
    expect(area).not.toContain('wrapperFocus');
    const input = sheet('input');
    expect(input).toContain('.test-wrapperError:not(.test-wrapperDisabled).test-wrapperFocus');
    expect(input).toContain('.test-groupError:not(.test-groupDisabled).test-groupFocus');
    expect(input).toContain('.test-wrapperPaddingBox');
    const [, rules] = sheets.find(([id]) => id === 'input')!;
    expect(Object.keys(rules).filter((key) => key.startsWith('group'))).toEqual([
      'group',
      'groupSeparate',
      'groupSmall',
      'groupLarge',
      'groupFocus',
      'groupError',
      'groupDisabled',
    ]);
  });

  it.each(['input', 'textarea'])(
    'keeps the %s field transparent with one background declaration',
    (name) => {
      const [, rules] = sheets.find(([id]) => id === name)!;
      expect(rules[name]).toHaveProperty('background', 'transparent');
      expect(rules[name]).not.toHaveProperty('backgroundColor');
      expect(rules.wrapper).toHaveProperty('boxSizing', 'border-box');
    },
  );

  const declarationsFor = (css: string, selector: string) => {
    const matches = css.split('}').filter((rule) => rule.trim().startsWith(selector + ' {'));
    expect(matches).toHaveLength(1);
    return matches[0].split('{')[1];
  };

  it('keeps dashed separators out of the solid button hover rules', () => {
    const css = sheet('button-group');
    expect(css).not.toMatch(/:not\(\.soui-button-dashed\)[^\s,{]*\.soui-button-dashed:hover/);
    for (const variant of ['dashed', 'outline']) {
      const selector = `.test-group .soui-button-${variant}.soui-button-primary:not(:disabled):hover::before`;
      expect(declarationsFor(css, selector)).toContain(
        'background: var(--soui-button-primary-outline-hover-border-color,var(--soui-brand-5,#429AFF));',
      );
    }
  });

  it('shares box sizing between table header and body cells', () => {
    const css = sheet('table');
    expect(css).toMatch(
      /\.test-wrapper table th, \.test-wrapper table td \{[^}]*box-sizing: border-box;/,
    );
    expect(css).not.toMatch(/\.test-wrapper table th \{[^}]*box-sizing:/);
  });

  it('applies the upload hover colors once to the handler and its icon', () => {
    const hover = '.test-wrapperDrop:not(.test-wrapperDisabled) .test-handler:hover';
    const css = sheet('upload');
    expect(css).not.toContain(`${hover}, ${hover} {`);
    const colors = declarationsFor(css, `${hover}, ${hover} svg`);
    expect(colors).toContain(
      'color: var(--soui-upload-image-handler-hover-font-color,var(--soui-brand-5,#429AFF));',
    );
    expect(colors).toContain(
      'border-color: var(--soui-upload-image-handler-hover-border-color,var(--soui-brand-5,#429AFF));',
    );
  });

  it('keeps the drag indicator color above the default SVG color without hover', () => {
    const css = sheet('upload');
    const item = 'span.test-dropItem[data-soui-dragover="true"]';
    const icons = `${item} .test-handler *, ${item} .test-imageHandler *, ${item} .test-imageResult *`;
    expect(declarationsFor(css, icons)).toContain(
      'color: var(--soui-upload-image-handler-hover-font-color,var(--soui-brand-5,#429AFF));',
    );
    const normal = '.test-wrapperDrop:not(.test-wrapperDisabled) .test-handler svg {';
    expect(css).toContain(normal);
    expect(css.indexOf(icons)).toBeGreaterThan(css.indexOf(normal));
    expect(css).not.toContain(':not(wrapperDisabled)');
  });

  it('uses the outline separator on secondary buttons and preserves its position', () => {
    const css = sheet('button-group');
    const rule = css.match(/\.soui-button-secondary::before \{[^}]+\}/g);
    const separator = rule?.find((item) => item.includes('transition: none;'));
    expect(separator).toContain(
      'background: var(--soui-button-splitline-outline-background-color,var(--soui-neutral-border-2,#CCCFD7));',
    );
    expect(separator).toContain('top: var(--button-before-line-top, calc(25% + 1px));');
    expect(css).toContain(
      'background: var(--soui-button-splitline-full-background-color,var(--soui-neutral-fill-1,#FFFFFF));',
    );
  });

  it('keeps opacity keyframes without numeric transforms', () => {
    const [, rules] = sheets.find(([id]) => id === 'form-item')!;
    expect(rules['@keyframes appear']).toEqual({
      '25%': { opacity: 0.5 },
      '50%': { opacity: 1 },
      '75%': { opacity: 0.5 },
    });
  });

  it('omits invalid badge animation and icon smoothing declarations', () => {
    const badge = sheet('badge');
    expect(badge).toContain('animationProgressing');
    expect(badge).not.toContain('animation-direction: 0.3');
    const icon = sheet('icon');
    expect(icon).toContain('font-style: normal;');
    expect(icon).not.toMatch(/\s(?:webkit|moz-osx)-font-smoothing:/);
  });

  it('handles CSS units, custom properties, invalid values and nested rules', () => {
    const css = compact
      .createStyleSheet(
        {
          item: {
            width: 24,
            fontWeight: 700,
            lineHeight: 1.5,
            '--customColor': 'red',
            '&:hover': { paddingTop: 3 },
            bogus: { foo: 2 },
            empty: '',
          },
        },
        options,
      )
      .toString();

    expect(css).toContain('width: 24px;');
    expect(css).toContain('font-weight: 700;');
    expect(css).toContain('line-height: 1.5;');
    expect(css).toContain('--customColor: red;');
    expect(css).toContain('.test-item:hover {');
    expect(css).toContain('padding-top: 3px;');
    expect(css).not.toMatch(/bogus|object Object|empty:/);
  });

  it('includes all built-in style sheets', () => {
    expect(sheets.length).toBeGreaterThanOrEqual(58);
    const [, rules] = sheets.find(([name]) => name === 'table')!;
    const table = compact.createStyleSheet(rules, options).toString();
    expect(table).toContain('body[data-soui-table-selection]');
    expect(table).toContain('@supports (margin-inline-start: 1px)');
    expect(table).toContain('@supports not (margin-inline-start: 1px)');
  });

  it('preserves keyframe and logical border prefixes in browser and server CSS', () => {
    const cssFor = (probe: Record<string, string> | null) =>
      create(preset(probe))
        .createStyleSheet(
          {
            '@keyframes spin': { to: { transform: 'rotate(360deg)' } },
            box: {
              userSelect: 'none',
              borderInlineStart: '1px solid red',
              borderInlineEnd: '2px solid blue',
              maskImage: 'none',
              backdropFilter: 'blur(2px)',
            },
          },
          options,
        )
        .toString();

    const webkit = cssFor({
      WebkitTransform: '',
      WebkitBorderStart: '',
      WebkitBorderEnd: '',
      WebkitMaskImage: '',
      WebkitBackdropFilter: '',
      '-apple-trailing-word': '',
    });
    expect(webkit).toContain('@-webkit-keyframes test-keyframes-spin');
    expect(webkit).toContain('-webkit-user-select: none;');
    expect(webkit).toContain('-webkit-border-start: 1px solid red;');
    expect(webkit).toContain('-webkit-border-end: 2px solid blue;');
    expect(webkit).toContain('-webkit-mask-image: none;');
    expect(webkit).toContain('-webkit-backdrop-filter: blur(2px);');
    const moz = cssFor({ MozTransform: '', WebkitTransform: '', WebkitBorderStart: '' });
    expect(moz).toContain('@-moz-keyframes test-keyframes-spin');
    expect(moz).toContain('-moz-user-select: none;');
    expect(moz).toContain('border-inline-start: 1px solid red;');
    expect(moz).not.toContain('-webkit-');
    const server = cssFor(null);
    expect(server).toContain('@keyframes test-keyframes-spin');
    expect(server).toContain('border-inline-end: 2px solid blue;');
    expect(server).not.toMatch(/-moz-|-webkit-/);
  });

  it.each(sheets)('matches the default JSS output for %s', (name, rules) => {
    expect(typeof rules).toBe('object');
    expect(getDynamicStyles(rules)).toBeNull();
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const config = { ...options, meta: name };
      const regular = jss.createStyleSheet(rules, config);
      const expectedWarnings = warn.mock.calls.slice();
      warn.mockClear();
      const modern = compact.createStyleSheet(rules, config);
      expect(warn.mock.calls).toEqual(expectedWarnings);
      expect(modern.classes).toEqual(regular.classes);
      expect(modern.toString()).toBe(regular.toString());
    } finally {
      warn.mockRestore();
    }
  });
});

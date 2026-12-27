import { tokenToVars } from '..';
import { setConfig, getConfig } from '../../config';
import { useToken } from '../..';

describe('theme runtime', () => {
  test('component styles and aliases work without the design metadata', () => {
    jest.doMock('../figma.js', () => {
      throw new Error('Design metadata should only be needed during generation');
    });
    try {
      jest.isolateModules(() => {
        const theme = require('../..');
        expect(theme.default.buttonPrimaryBackgroundColor).toBe(
          'var(--soui-button-primary-background-color,var(--soui-brand-6,#197AFA))',
        );
        expect(theme.useToken().token.backgroundPopup).toBe(
          'var(--soui-background-popup,var(--soui-neutral-fill-1,#FFFFFF))',
        );
      });
    } finally {
      jest.dontMock('../figma.js');
    }
  });

  test('overrides preserve named colors and use the current prefix', () => {
    const { prefix } = getConfig();
    try {
      setConfig({ prefix: 'sample' });
      const { token } = useToken({ token: { colorPrimary: '#010203' } });
      expect(token.colorPrimary).toBe('#010203');
      expect(token.colorPrimaryHover).toBe('var(--sample-brand-5,#429AFF)');
      expect(token).not.toHaveProperty('brand_6');
      expect(useToken().token.brand_6).toBe('var(--sample-brand-6)');
    } finally {
      setConfig({ prefix });
    }
  });

  test('custom token metadata still resolves aliases and literal values', () => {
    const meta = { name: '', type: '', describe: '' };
    const styles = tokenToVars(
      { panelFill: 'Surface', panelWidth: '14px', panelBorder: 'transparent' },
      {
        Size: { ...meta, value: '2px' },
        Surface: { ...meta, value: 'Accent' },
        Accent: { ...meta, value: '#ABCDEF' },
      },
    );
    expect(styles).toEqual({
      panelFill: 'var(--soui-panel-fill,var(--soui-surface,var(--soui-accent,#ABCDEF)))',
      panelWidth: '14px',
      panelBorder: 'var(--soui-panel-border,var(--soui-transparent,transparent))',
    });
  });
});

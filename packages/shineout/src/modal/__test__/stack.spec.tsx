import React from 'react';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { Drawer, Modal } from 'shineout';

describe('Modal stack', () => {
  const html = document.documentElement;
  const originalStyle = html.style.cssText;
  afterEach(() => {
    cleanup();
    html.style.cssText = originalStyle;
  });

  it('keeps the scroll lock until the last masked modal leaves', () => {
    html.style.overflow = 'scroll';
    html.style.paddingRight = '7px';
    const background = render(
      <Modal visible mask={false}>
        Background
      </Modal>,
    );
    expect(html.style.overflow).toBe('scroll');
    const first = render(<Modal visible>First</Modal>);
    const second = render(<Modal visible>Second</Modal>);
    expect(html.style.overflow).toBe('hidden');
    first.unmount();
    expect(html.style.overflow).toBe('hidden');
    second.unmount();
    expect(html.style.overflow).toBe('scroll');
    expect(html.style.paddingRight).toBe('7px');
    background.unmount();
  });

  it('captures the current page styles on each open and handles a cancelled exit', () => {
    html.style.overflow = 'scroll';
    const view = render(
      <Modal visible rootClassName='exit-target'>
        Contents
      </Modal>,
    );
    const wrapper = document.querySelector('.exit-target')!;
    view.rerender(
      <Modal visible={false} rootClassName='exit-target'>
        Contents
      </Modal>,
    );
    expect(html.style.overflow).toBe('hidden');
    view.rerender(
      <Modal visible rootClassName='exit-target'>
        Contents
      </Modal>,
    );
    fireEvent.animationEnd(wrapper);
    expect(html.style.overflow).toBe('hidden');
    view.unmount();
    expect(html.style.overflow).toBe('scroll');
    html.style.overflow = 'auto';
    html.style.paddingRight = '11px';
    const next = render(<Modal visible>Next</Modal>);
    expect(html.style.overflow).toBe('hidden');
    next.rerender(
      <Modal visible mask={false}>
        Next
      </Modal>,
    );
    expect(html.style.overflow).toBe('auto');
    expect(html.style.paddingRight).toBe('11px');
    next.unmount();
  });

  it('moves the mask and offset between independent portals without stale entries', async () => {
    const first = render(
      <Drawer visible maskFollowTop rootClassName='first-panel' cascade={{ width: 144 }}>
        First
      </Drawer>,
    );
    const second = render(
      <Drawer visible maskFollowTop rootClassName='second-panel'>
        Second
      </Drawer>,
    );
    const wrapper = document.querySelector('.first-panel')!;
    const panel = wrapper.querySelector<HTMLElement>('.soui-modal-panel')!;
    await waitFor(() => expect(panel.style.marginRight).toBe('144px'));
    expect(wrapper.classList.contains('soui-modal-wrapper-is-mask')).toBe(false);
    expect(document.querySelector('.second-panel.soui-modal-wrapper-is-mask')).toBeTruthy();
    second.unmount();
    await waitFor(() => expect(panel.style.marginRight).toBe('0px'));
    expect(wrapper.classList.contains('soui-modal-wrapper-is-mask')).toBe(true);
    first.unmount();
    expect(html.style.overflow).not.toBe('hidden');
  });

  it('tracks drawer side and width changes and retains offsets after a vetoed close', async () => {
    const first = (width: number) => (
      <Drawer visible position='right' rootClassName='under' cascade={{ width }}>
        Under
      </Drawer>
    );
    const onClose = jest.fn();
    const second = (position: 'left' | 'right') => (
      <Drawer visible position={position} onClose={onClose} rootClassName='over'>
        Over
      </Drawer>
    );
    const under = render(first(180));
    const over = render(second('right'));
    const panel = document.querySelector<HTMLElement>('.under .soui-modal-panel')!;
    await waitFor(() => expect(panel.style.marginRight).toBe('180px'));
    under.rerender(first(210));
    expect(panel.style.marginRight).toBe('210px');
    over.rerender(second('left'));
    await waitFor(() => expect(panel.style.marginRight).toBe('0px'));
    over.rerender(second('right'));
    await waitFor(() => expect(panel.style.marginRight).toBe('210px'));
    fireEvent.click(document.querySelector('.over .soui-modal-mask')!);
    expect(onClose).toHaveBeenCalledTimes(1);
    await act(async () => {});
    expect(panel.style.marginRight).toBe('210px');
    over.unmount();
    under.unmount();
  });
});

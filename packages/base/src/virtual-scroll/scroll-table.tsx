import React, { useLayoutEffect, useEffect, useRef } from 'react';
import type { ViewportProps } from './use-viewport';
import { spacerStyle, useViewport } from './use-viewport';

interface ScrollProps extends ViewportProps {
  tbodyRef?: React.RefObject<HTMLTableElement>;
  setFakeVirtual?: (v: boolean) => void;
  tableRef: React.RefObject<HTMLDivElement>;
  isScrollX?: boolean;
  isEmpty?: boolean;
}

const Scroll = (props: ScrollProps) => {
  const { containerRef, scrollRef, height, measuredHeight, scroller, container } =
    useViewport(props);
  const { current: context } = useRef({
    lastTableHeight: 0,
    prevTableHeight: 0,
  });
  const { scrollHeight = 0, scrollWidth = 0 } = props;
  // 高度尚未测量时不设置 paddingTop，避免首帧出现巨大占位导致布局抖动
  const heightReady = measuredHeight > 0;

  const scrollerStyle = {
    flex: 1,
    minWidth: 0,
    minHeight: 0,
    overflow: 'auto',
    width: '100%',
  };
  const containerStyle = {
    height: '100%',
    width: '100%',
    display: 'flex',
    position: 'sticky',
    flexDirection: 'column',
    top: 0,
  } as React.CSSProperties;

  let paddingTop = heightReady ? Math.max(0, Math.floor(scrollHeight - height)) : 0;
  if (props.isEmpty) {
    paddingTop = 0;
    Object.assign(scrollerStyle, { display: 'flex', flexDirection: 'column' });
  }

  // 组件元素隐藏时，设置定高，解决恢复显示时滚动条位置未保持住的问题
  useEffect(() => {
    if (!props.tableRef.current) return;

    const isVisible = props.tableRef.current.offsetParent !== null;
    const wasHidden = props.tableRef.current.getAttribute('data-was-hidden') === 'true';

    const h = context.prevTableHeight || props.tableRef.current.clientHeight;
    if (h > 0) {
      context.prevTableHeight = h;
    }
    if (isVisible && wasHidden) {
      props.tableRef.current.style.height = '100%';
      props.tableRef.current.removeAttribute('data-was-hidden');
    } else if (
      !isVisible &&
      props.tableRef.current.style.height === '100%' &&
      context.prevTableHeight > 0
    ) {
      // 加height === '100%'判断是因为：多层父级flex嵌套才有这个问题
      props.tableRef.current.style.height = `${context.prevTableHeight}px`;
      props.tableRef.current.setAttribute('data-was-hidden', 'true');
    }
  }, [paddingTop]);

  // 非定高的Table但依旧采用了virtual渲染方式，需要渲染出全部的data
  useLayoutEffect(() => {
    if (!props.tableRef.current || !props.setFakeVirtual) return;

    // 明确的像素高度或 flex 约束时，Table 有确定的高度，可以正常虚拟滚动
    if (props.tableRef.current.style.flex) return;
    const inlineHeight = props.tableRef.current.style.height;
    if (inlineHeight && !inlineHeight.endsWith('%')) return;

    const content = containerRef.current;
    if (!content?.offsetParent) return;

    const rootTableHeight = props.tableRef.current.clientHeight;

    // 核心检测：如果 scrollRef 的 scrollHeight 等于 scrollRef 的 clientHeight，
    // 说明 scrollRef 没有被约束——它被内容撑开了（高度 = 内容高度），没有产生滚动。
    // 在这种情况下虚拟滚动无意义，退回全量渲染。
    const scrollEl = scrollRef.current;
    if (scrollEl && paddingTop > 0) {
      const noScrollConstraint = scrollEl.scrollHeight <= scrollEl.clientHeight + 1;
      if (noScrollConstraint) {
        props.setFakeVirtual(true);
        context.lastTableHeight = 0;
        return;
      }
    }

    // 判断Table的根节点dom高度是否发生变化，如果变化了，则是因为不定高，被内部元素撑高了导致的
    const isRealScroll = content.scrollHeight > rootTableHeight;
    if (
      paddingTop > 0 &&
      context.lastTableHeight > 0 &&
      context.lastTableHeight !== rootTableHeight &&
      !isRealScroll
    ) {
      props.setFakeVirtual(true);
      context.lastTableHeight = 0;
    } else {
      context.lastTableHeight = rootTableHeight;
    }
  }, [paddingTop, props.setFakeVirtual]);

  if (props.isEmpty) {
    return (
      <div {...scroller} style={scrollerStyle}>
        <div style={{ width: scrollWidth }} />
        {props.children}
      </div>
    );
  }

  return (
    <div className={props.className} style={props.style}>
      <div {...scroller} style={scrollerStyle}>
        <div {...container} style={containerStyle}>
          {props.children}
        </div>
        <div style={spacerStyle(props, paddingTop)}>&nbsp;</div>
      </div>
    </div>
  );
};

export default Scroll;

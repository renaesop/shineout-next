import { usePersistFn } from '../../common/use-persist-fn';
import { useRef, useEffect, useMemo } from 'react';
import { useVirtualRows } from '../../common/use-virtual-rows';
import { TableFormatColumn } from './use-table.type';
import useTableVirtualExternal from './use-table-virtual-external';

interface UseTableVirtualProps {
  virtual?: boolean | 'lazy';
  data: any[];
  rowsInView: number;
  rowHeight: number;
  strictRowHeight?: number;
  scrollRef: React.RefObject<HTMLDivElement>;
  innerRef: React.RefObject<HTMLDivElement>;
  scrollLeft?: number;
  disabled?: boolean;
  isRtl?: boolean;
  columns: TableFormatColumn<any>[];
  colgroup: (number | string | undefined)[];
  theadHeight: number;
  tfootHeight: number;
  virtualScrollContainer?: () => HTMLElement | null;
  tableRef?: React.RefObject<HTMLDivElement>;
  externalStickyHeader?: boolean;
}
const useTableVirtual = (props: UseTableVirtualProps) => {
  const { strictRowHeight } = props;
  const rowsInView = props.rowsInView === 0 ? props.data.length : props.rowsInView;

  const rowSpanInfo = useMemo(() => {
    const { data } = props;
    const columns = props.columns.filter((col) => typeof col.rowSpan === 'function');
    if (!columns.length) return null;

    // 各列独立记录当前合并组的首行。不同列的组可能重叠，不能共用一个起点。
    const starts = columns.map(() => 0);
    const rowSpanIndexArray: number[] = [];
    let maxRowSpan = 0;
    for (let i = 0; i < data.length; i++) {
      let start = i;
      for (let j = 0; j < columns.length; j++) {
        const { rowSpan } = columns[j];
        if (i && !rowSpan!(data[i - 1], data[i])) starts[j] = i;
        start = Math.min(start, starts[j]);
      }
      // 两列的合并范围可能交错，起点的重复次数不一定等于合并行数。
      maxRowSpan = Math.max(maxRowSpan, i - start + 1);
      rowSpanIndexArray.push(start);
    }
    return maxRowSpan > 1 ? { rowSpanIndexArray, maxRowSpan } : null;
  }, [props.data, props.columns]);

  const { current: context } = useRef({ rowSpanRows: 0, autoAddRows: 0 });
  const scrollContainerHeight = rowSpanInfo
    ? Math.max(props.scrollRef.current?.clientHeight || 0, 200)
    : 0;

  const spanHeight = (index: number, heightAt: (i: number) => number) => {
    const { rowSpanIndexArray } = rowSpanInfo!;
    let height = 0;
    context.rowSpanRows = 0;
    // 不同列的合并组可能交错，只需向后检查到当前可见区域末尾。
    for (let i = index + 1; i < rowSpanIndexArray.length && height < scrollContainerHeight; i++) {
      if (rowSpanIndexArray[i] > index) break;
      height += heightAt(i);
      context.rowSpanRows++;
    }
    return height;
  };

  const virtual = useVirtualRows(
    { ...props, rowsInView },
    0,
    rowSpanInfo ? spanHeight : undefined,
    rowSpanInfo
      ? (count) => {
          if (count >= rowsInView) return;
          context.autoAddRows = count;
          setTimeout(() => {
            context.autoAddRows = 0;
          }, 300);
        }
      : undefined,
  );

  const {
    context: rows,
    scrollHeight,
    startIndex,
    top: innerTop,
    offsetY,
    getContentHeight,
  } = virtual;

  const scrollColumnByLeft = usePersistFn((targetLeft: number) => {
    if (targetLeft < 0) return;
    const scrollEl = props.scrollRef.current;
    if (!scrollEl) return;
    // scrollLeft max
    const max = scrollEl.scrollWidth - scrollEl.clientWidth;
    const left = Math.min(targetLeft, max);
    if (left === scrollEl.scrollLeft) return;
    scrollEl.scrollLeft = left;
  });
  const scrollColumnIntoView = usePersistFn((colKey: string | number) => {
    if (colKey === undefined) return;
    const col = props.columns.find((col) => col.key === colKey);
    if (!col || col.fixed) return;
    let left = 0;
    for (let i = 0, len = col.index; i < len; i++) {
      if (props.columns[i].fixed) {
        left = 0;
      } else {
        left += props.colgroup[i] as number;
      }
    }
    scrollColumnByLeft(left);
  });

  useEffect(() => {
    if (props.scrollLeft) {
      scrollColumnByLeft(props.scrollLeft);
    }
  }, [props.scrollLeft]);

  useEffect(() => {
    const scrollRefHeight = props.scrollRef.current ? props.scrollRef.current.clientHeight : 0;
    const tableRefHeight = props.innerRef.current ? props.innerRef.current.clientHeight : 0;
    const remainHeight = scrollRefHeight - tableRefHeight;
    if (!props.disabled && remainHeight > 0) {
      let addonHeight = 0;
      let addonCount = 0;
      for (let i = startIndex + rowsInView; i < props.data.length; i++) {
        const height = strictRowHeight || rows.heights[i] || props.rowHeight;
        addonHeight += height;
        addonCount += 1;
        if (addonHeight >= remainHeight + (strictRowHeight || rows.heights[0] || props.rowHeight))
          break;
      }
      context.autoAddRows = addonCount;
    }
  }, [props.data.length]);

  const finalRowsInView =
    rowsInView + (rowSpanInfo ? context.rowSpanRows : 0) + context.autoAddRows;

  const renderData = useMemo(() => {
    if (props.disabled) return props.data;
    return props.data.slice(startIndex, startIndex + finalRowsInView);
  }, [props.data, props.disabled, startIndex, finalRowsInView]);

  // 跳到末行时，浏览器可能先按旧占位高度截断 scrollTop。
  // 等待目标行提交并完成测量，再按新高度定位并通知调用方。
  const syncJump = () => {
    const el = props.scrollRef.current;
    const jump = rows.jump;
    if (!el || !jump) return;
    el.scrollTop = getContentHeight(jump.index - 1) - props.theadHeight - props.tfootHeight;
    jump.top = el.scrollTop;
    if (jump.index < startIndex || jump.index >= startIndex + renderData.length) return;
    if (getContentHeight() !== scrollHeight) return;
    rows.jump = undefined;
    jump.callback?.();
  };

  const scrollToIndex = usePersistFn((index: number, callback?: () => void) => {
    if (props.disabled || !props.scrollRef.current || !props.data.length) return;
    virtual.flushHeight();
    rows.jump = { index: Math.max(0, Math.min(index, props.data.length - 1)), top: 0, callback };
    syncJump();
  });

  useEffect(syncJump, [startIndex, innerTop, scrollHeight]);

  const translateStyle = `translate3d(0, ${0 - Math.max(0, innerTop + offsetY)}px, 0)`;

  return {
    scrollHeight,
    startIndex,
    translateStyle,
    data: renderData,
    handleScroll: virtual.handleScroll,
    setRowHeight: virtual.setRowHeight,
    scrollToIndex,
    scrollColumnByLeft,
    scrollColumnIntoView,
    rowSpanInfo,
    isExternalScroll: !!props.virtualScrollContainer,
    ...useTableVirtualExternal(props, virtual),
  };
};

export default useTableVirtual;

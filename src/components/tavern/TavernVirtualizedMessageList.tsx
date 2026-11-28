import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export interface TavernVirtualizedMessageListProps<T extends { id: string }> {
  items: readonly T[];
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  renderItem: (item: T, index: number) => React.ReactNode;
  /** 少于该阈值时直接全量渲染，不启用虚拟窗口；默认 60 条 */
  virtualizeThreshold?: number;
  /** 未测量高度的默认估算像素 */
  estimatedItemHeight?: number;
  /** 上下可视区外预渲染缓冲像素 */
  overscanPx?: number;
  /** 始终保持挂载的尾部楼层数量（保障最新回复、沙盒与自动滚动稳定） */
  keepTailCount?: number;
  /** 需要强制挂载的特定消息 ID（例如搜索定位目标） */
  pinnedItemId?: string;
  className?: string;
}

const DEFAULT_ESTIMATED_HEIGHT = 180;

interface VirtualRowProps {
  itemId: string;
  rowSpacingClass: string;
  onMeasure: (id: string, height: number) => void;
  children: React.ReactNode;
}

const VirtualRow: React.FC<VirtualRowProps> = React.memo(({ itemId, rowSpacingClass, onMeasure, children }) => {
  const rowRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const node = rowRef.current;
    if (!node) return;
    const report = () => {
      const h = node.getBoundingClientRect().height;
      if (h > 0) onMeasure(itemId, Math.ceil(h));
    };
    report();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(report);
    observer.observe(node);
    return () => observer.disconnect();
  }, [itemId, onMeasure]);

  return <div ref={rowRef} className={rowSpacingClass}>{children}</div>;
});

VirtualRow.displayName = 'VirtualRow';

const splitSpaceYClass = (className: string): { containerClass: string; rowSpacingClass: string } => {
  const tokens = className.split(/\s+/).filter(Boolean);
  let rowSpacingClass = 'pb-3';
  const kept: string[] = [];
  for (const token of tokens) {
    if (token === 'space-y-3') rowSpacingClass = 'pb-3';
    else if (token === 'space-y-2.5') rowSpacingClass = 'pb-2.5';
    else if (token === 'space-y-2') rowSpacingClass = 'pb-2';
    else if (token === 'space-y-4') rowSpacingClass = 'pb-4';
    else if (token.startsWith('space-y-')) rowSpacingClass = token.replace(/^space-y-/, 'pb-');
    else kept.push(token);
  }
  return { containerClass: kept.join(' '), rowSpacingClass };
};

/**
 * 轻量可变高度视口窗口化消息列表（支持 500–2000+ 楼长剧情流畅滚动）：
 * - 短/中会话（<=60 条）零开销直出；
 * - 长会话自动根据 ResizeObserver 实测高度 + 上下 spacer 仅挂载可视区域与尾部最新消息。
 */
export function TavernVirtualizedMessageList<T extends { id: string }>({
  items,
  scrollContainerRef,
  renderItem,
  virtualizeThreshold = 60,
  estimatedItemHeight = DEFAULT_ESTIMATED_HEIGHT,
  overscanPx = 900,
  keepTailCount = 8,
  pinnedItemId,
  className = 'space-y-3',
}: TavernVirtualizedMessageListProps<T>): React.ReactElement {
  const shouldVirtualize = items.length > virtualizeThreshold;
  const heightCacheRef = useRef<Map<string, number>>(new Map());
  const itemOffsetsRef = useRef<Map<string, number>>(new Map());
  const [measureVersion, setMeasureVersion] = useState(0);
  const [viewport, setViewport] = useState({ scrollTop: 0, clientHeight: 800 });
  const { containerClass: virtualContainerClass, rowSpacingClass } = useMemo(() => splitSpaceYClass(className), [className]);

  // 清理已删除消息的高度缓存
  useEffect(() => {
    if (!shouldVirtualize) return;
    const activeIds = new Set(items.map((item) => item.id));
    for (const key of heightCacheRef.current.keys()) {
      if (!activeIds.has(key)) heightCacheRef.current.delete(key);
    }
  }, [items, shouldVirtualize]);

  // 监听滚动容器（rAF 节流）
  useEffect(() => {
    if (!shouldVirtualize) return;
    const container = scrollContainerRef.current;
    if (!container) return;
    let rafId = 0;
    const syncViewport = () => {
      rafId = 0;
      const nextTop = container.scrollTop;
      const nextHeight = container.clientHeight || 800;
      setViewport((prev) => (
        Math.abs(prev.scrollTop - nextTop) >= 48 || Math.abs(prev.clientHeight - nextHeight) >= 48
          ? { scrollTop: nextTop, clientHeight: nextHeight }
          : prev
      ));
    };
    const onScroll = () => {
      if (rafId) return;
      rafId = typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame(syncViewport)
        : (window.setTimeout(syncViewport, 16) as unknown as number);
    };
    syncViewport();
    container.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      container.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (rafId) {
        if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
        else clearTimeout(rafId);
      }
    };
  }, [scrollContainerRef, shouldVirtualize]);

  const handleMeasure = useCallback((id: string, height: number) => {
    const prev = heightCacheRef.current.get(id);
    const baseline = prev ?? estimatedItemHeight;
    if (prev !== undefined && Math.abs(prev - height) < 4) return;
    const delta = height - baseline;
    heightCacheRef.current.set(id, height);
    // 向上回翻时，视口上方刚挂载的行从估算高度变为真实高度会产生高度差；补偿 scrollTop 防止阅读跳动
    const container = scrollContainerRef.current;
    const itemTop = itemOffsetsRef.current.get(id);
    if (container && itemTop !== undefined && Math.abs(delta) >= 4 && itemTop + baseline <= container.scrollTop + 4) {
      container.scrollTop = Math.max(0, container.scrollTop + delta);
    }
    setMeasureVersion((v) => v + 1);
  }, [estimatedItemHeight, scrollContainerRef]);

  const layout = useMemo(() => {
    if (!shouldVirtualize) return null;
    const count = items.length;
    const offsets = new Float64Array(count + 1);
    const offsetMap = new Map<string, number>();
    const cache = heightCacheRef.current;
    for (let i = 0; i < count; i += 1) {
      offsetMap.set(items[i].id, offsets[i]);
      const h = cache.get(items[i].id) ?? estimatedItemHeight;
      offsets[i + 1] = offsets[i] + h;
    }
    itemOffsetsRef.current = offsetMap;

    const totalHeight = offsets[count];
    const effectiveScrollTop = Math.max(0, Math.min(viewport.scrollTop, Math.max(0, totalHeight - viewport.clientHeight)));
    const viewStart = Math.max(0, effectiveScrollTop - overscanPx);
    const viewEnd = effectiveScrollTop + viewport.clientHeight + overscanPx;

    // 二分查找 startIndex（严格钳位 <= count - 1，防止 /cut /del 后列表缩水时渲染出空窗口）
    let lo = 0;
    let hi = count;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (offsets[mid + 1] < viewStart) lo = mid + 1;
      else hi = mid;
    }
    let startIndex = count > 0 ? Math.max(0, Math.min(count - 1, lo)) : 0;

    // 二分查找 endIndex
    lo = startIndex;
    hi = count;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (offsets[mid] <= viewEnd) lo = mid + 1;
      else hi = mid;
    }
    let endIndex = Math.min(count, Math.max(startIndex + 1, lo));

    // 若靠近底部或需要保证尾部最新楼层挂载，扩展到尾部
    const tailStart = Math.max(0, count - keepTailCount);
    if (endIndex >= tailStart - 4 || effectiveScrollTop + viewport.clientHeight >= totalHeight - overscanPx) {
      endIndex = count;
      if (startIndex > tailStart) startIndex = tailStart;
    }

    // 若存在定位消息且在当前窗口外，将其放在真实偏移位置处独立挂载（切分 spacer），既不展开数百楼，又让 scrollIntoView 精准定位
    let isolatedPinnedIndex = -1;
    if (pinnedItemId) {
      const pinnedIdx = items.findIndex((it) => it.id === pinnedItemId);
      if (pinnedIdx >= 0 && (pinnedIdx < startIndex || pinnedIdx >= endIndex)) {
        isolatedPinnedIndex = pinnedIdx;
      }
    }

    const pinnedBefore = isolatedPinnedIndex >= 0 && isolatedPinnedIndex < startIndex;
    const pinnedAfter = isolatedPinnedIndex >= 0 && isolatedPinnedIndex >= endIndex;
    const topSpacerBeforePinnedPx = pinnedBefore ? Math.max(0, Math.round(offsets[isolatedPinnedIndex])) : 0;
    const topSpacerPx = pinnedBefore
      ? Math.max(0, Math.round(offsets[startIndex] - offsets[isolatedPinnedIndex + 1]))
      : Math.max(0, Math.round(offsets[startIndex]));
    const bottomSpacerPx = pinnedAfter
      ? Math.max(0, Math.round(offsets[isolatedPinnedIndex] - offsets[endIndex]))
      : Math.max(0, Math.round(offsets[count] - offsets[endIndex]));
    const bottomSpacerAfterPinnedPx = pinnedAfter
      ? Math.max(0, Math.round(offsets[count] - offsets[isolatedPinnedIndex + 1]))
      : 0;
    return {
      startIndex,
      endIndex,
      isolatedPinnedIndex,
      topSpacerBeforePinnedPx,
      topSpacerPx,
      bottomSpacerPx,
      bottomSpacerAfterPinnedPx,
    };
  }, [estimatedItemHeight, items, keepTailCount, measureVersion, overscanPx, pinnedItemId, shouldVirtualize, viewport.clientHeight, viewport.scrollTop]);

  if (!shouldVirtualize || !layout) {
    return (
      <div className={className}>
        {items.map((item, idx) => (
          <React.Fragment key={item.id}>{renderItem(item, idx)}</React.Fragment>
        ))}
      </div>
    );
  }

  const slice = items.slice(layout.startIndex, layout.endIndex);
  const pinnedItem = layout.isolatedPinnedIndex >= 0 ? items[layout.isolatedPinnedIndex] : null;
  const pinnedBefore = Boolean(pinnedItem && layout.isolatedPinnedIndex < layout.startIndex);
  const pinnedAfter = Boolean(pinnedItem && layout.isolatedPinnedIndex >= layout.endIndex);
  return (
    <div className={virtualContainerClass} data-virtualized-list="true" data-rendered-count={slice.length + (pinnedItem ? 1 : 0)}>
      {pinnedBefore && layout.topSpacerBeforePinnedPx > 0 && (
        <div aria-hidden="true" style={{ height: `${layout.topSpacerBeforePinnedPx}px` }} />
      )}
      {pinnedBefore && pinnedItem && (
        <VirtualRow key={pinnedItem.id} itemId={pinnedItem.id} rowSpacingClass={rowSpacingClass} onMeasure={handleMeasure}>
          {renderItem(pinnedItem, layout.isolatedPinnedIndex)}
        </VirtualRow>
      )}
      {layout.topSpacerPx > 0 && (
        <div aria-hidden="true" style={{ height: `${layout.topSpacerPx}px` }} />
      )}
      {slice.map((item, offset) => {
        const realIdx = layout.startIndex + offset;
        return (
          <VirtualRow key={item.id} itemId={item.id} rowSpacingClass={rowSpacingClass} onMeasure={handleMeasure}>
            {renderItem(item, realIdx)}
          </VirtualRow>
        );
      })}
      {layout.bottomSpacerPx > 0 && (
        <div aria-hidden="true" style={{ height: `${layout.bottomSpacerPx}px` }} />
      )}
      {pinnedAfter && pinnedItem && (
        <VirtualRow key={pinnedItem.id} itemId={pinnedItem.id} rowSpacingClass={rowSpacingClass} onMeasure={handleMeasure}>
          {renderItem(pinnedItem, layout.isolatedPinnedIndex)}
        </VirtualRow>
      )}
      {pinnedAfter && layout.bottomSpacerAfterPinnedPx > 0 && (
        <div aria-hidden="true" style={{ height: `${layout.bottomSpacerAfterPinnedPx}px` }} />
      )}
    </div>
  );
}

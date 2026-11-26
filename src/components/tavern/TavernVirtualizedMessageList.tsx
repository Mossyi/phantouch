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
  onMeasure: (id: string, height: number) => void;
  children: React.ReactNode;
}

const VirtualRow: React.FC<VirtualRowProps> = React.memo(({ itemId, onMeasure, children }) => {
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

  return <div ref={rowRef}>{children}</div>;
});

VirtualRow.displayName = 'VirtualRow';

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
  const [measureVersion, setMeasureVersion] = useState(0);
  const [viewport, setViewport] = useState({ scrollTop: 0, clientHeight: 800 });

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
    if (prev !== undefined && Math.abs(prev - height) < 4) return;
    heightCacheRef.current.set(id, height);
    setMeasureVersion((v) => v + 1);
  }, []);

  const layout = useMemo(() => {
    if (!shouldVirtualize) return null;
    const count = items.length;
    const offsets = new Float64Array(count + 1);
    const cache = heightCacheRef.current;
    for (let i = 0; i < count; i += 1) {
      const h = cache.get(items[i].id) ?? estimatedItemHeight;
      offsets[i + 1] = offsets[i] + h;
    }

    const viewStart = Math.max(0, viewport.scrollTop - overscanPx);
    const viewEnd = viewport.scrollTop + viewport.clientHeight + overscanPx;

    // 二分查找 startIndex
    let lo = 0;
    let hi = count;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (offsets[mid + 1] < viewStart) lo = mid + 1;
      else hi = mid;
    }
    let startIndex = Math.max(0, lo);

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
    if (endIndex >= tailStart - 4 || viewport.scrollTop + viewport.clientHeight >= offsets[count] - overscanPx) {
      endIndex = count;
    }

    // 若存在定位消息，将其纳入渲染窗口
    if (pinnedItemId) {
      const pinnedIdx = items.findIndex((it) => it.id === pinnedItemId);
      if (pinnedIdx >= 0) {
        startIndex = Math.min(startIndex, pinnedIdx);
        endIndex = Math.max(endIndex, pinnedIdx + 1);
      }
    }

    const topSpacerPx = Math.max(0, Math.round(offsets[startIndex]));
    const bottomSpacerPx = Math.max(0, Math.round(offsets[count] - offsets[endIndex]));
    return {
      startIndex,
      endIndex,
      topSpacerPx,
      bottomSpacerPx,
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
  return (
    <div className={className} data-virtualized-list="true" data-rendered-count={slice.length}>
      {layout.topSpacerPx > 0 && (
        <div aria-hidden="true" style={{ height: `${layout.topSpacerPx}px` }} />
      )}
      {slice.map((item, offset) => {
        const realIdx = layout.startIndex + offset;
        return (
          <VirtualRow key={item.id} itemId={item.id} onMeasure={handleMeasure}>
            {renderItem(item, realIdx)}
          </VirtualRow>
        );
      })}
      {layout.bottomSpacerPx > 0 && (
        <div aria-hidden="true" style={{ height: `${layout.bottomSpacerPx}px` }} />
      )}
    </div>
  );
}

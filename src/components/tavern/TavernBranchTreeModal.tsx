import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { GitBranch, GitCommitHorizontal, RotateCcw, Search, X } from 'lucide-react';
import type { TavernChatArchive } from '../../core/tavern/tavernData';

interface BranchNode {
  archive: TavernChatArchive;
  children: BranchNode[];
}

export interface BranchTimelineGraphNode {
  archive: TavernChatArchive;
  x: number;
  y: number;
  depth: number;
  parentX?: number;
  parentY?: number;
}

export interface TavernBranchTreeModalProps {
  open: boolean;
  archives: TavernChatArchive[];
  activeArchiveId: string | null;
  onRestore: (archive: TavernChatArchive) => boolean | void | Promise<boolean>;
  onClose: () => void;
}

export const buildArchiveBranchTree = (archives: TavernChatArchive[]): BranchNode[] => {
  const byId = new Map<string, BranchNode>();
  const sorted = [...archives].sort((a, b) => a.createdAt - b.createdAt);
  for (const archive of sorted) {
    byId.set(archive.id, { archive, children: [] });
  }
  const attachedParent = new Map<string, string>();
  const createsCycle = (childId: string, candidateParentId: string): boolean => {
    let cursor: string | undefined = candidateParentId;
    const seen = new Set<string>([childId]);
    while (cursor) {
      if (seen.has(cursor)) return true;
      seen.add(cursor);
      cursor = attachedParent.get(cursor);
    }
    return false;
  };
  const roots: BranchNode[] = [];
  for (const archive of sorted) {
    const node = byId.get(archive.id)!;
    const parent = archive.parentArchiveId ? byId.get(archive.parentArchiveId) : undefined;
    if (parent && parent !== node && !createsCycle(archive.id, parent.archive.id)) {
      attachedParent.set(archive.id, parent.archive.id);
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  }
  return roots;
};

/**
 * 零依赖确定性树图布局算法（ST Timeline View SVG 节点图）：
 * 按深度横向展开，按叶节点顺序纵向排布，保证任意多分支与检查点零重叠。
 */
export const computeBranchGraphLayout = (
  roots: readonly BranchNode[],
): { nodes: BranchTimelineGraphNode[]; width: number; height: number } => {
  const nodes: BranchTimelineGraphNode[] = [];
  const colGap = 152;
  const rowGap = 72;
  const padX = 56;
  const padY = 44;
  let nextRow = 0;

  const visit = (node: BranchNode, depth: number, parentPos?: { x: number; y: number }, seen = new Set<string>()) => {
    if (seen.has(node.archive.id) || depth > 24) return;
    const nextSeen = new Set(seen);
    nextSeen.add(node.archive.id);

    const row = nextRow;
    nextRow += 1;
    const x = padX + depth * colGap;
    const y = padY + row * rowGap;
    nodes.push({
      archive: node.archive,
      x,
      y,
      depth,
      ...(parentPos ? { parentX: parentPos.x, parentY: parentPos.y } : {}),
    });
    for (const child of node.children) {
      visit(child, depth + 1, { x, y }, nextSeen);
    }
  };

  for (const root of roots) {
    visit(root, 0);
  }
  const maxX = nodes.reduce((m, n) => Math.max(m, n.x), 220);
  const maxY = nodes.reduce((m, n) => Math.max(m, n.y), 120);
  return {
    nodes,
    width: maxX + 120,
    height: maxY + 60,
  };
};

export interface BranchDiffSummary {
  commonCount: number;
  leftOnly: TavernChatArchive['messages'];
  rightOnly: TavernChatArchive['messages'];
  leftCharsDelta: number;
  rightCharsDelta: number;
}

/**
 * 平行分支对比器：自动定位两条时间线的共同前缀分叉楼层，并抽出各自独有的后续剧情段。
 */
export const computeBranchDiff = (
  left: TavernChatArchive,
  right: TavernChatArchive,
): BranchDiffSummary => {
  const a = left.messages || [];
  const b = right.messages || [];
  let common = 0;
  while (common < a.length && common < b.length) {
    if (a[common].role === b[common].role && a[common].content === b[common].content) {
      common += 1;
    } else {
      break;
    }
  }
  const leftOnly = a.slice(common);
  const rightOnly = b.slice(common);
  const sumChars = (list: TavernChatArchive['messages']) => list.reduce((s, m) => s + (m.content?.length || 0), 0);
  return {
    commonCount: common,
    leftOnly,
    rightOnly,
    leftCharsDelta: sumChars(leftOnly),
    rightCharsDelta: sumChars(rightOnly),
  };
};

const KIND_STYLE: Record<TavernChatArchive['kind'], { label: string; cls: string; stroke: string; fill: string }> = {
  branch: { label: '🌿 分支', cls: 'bg-pink-100 text-pink-700 border-pink-200', stroke: '#ec4899', fill: '#fdf2f8' },
  checkpoint: { label: '🚩 存档点', cls: 'bg-emerald-100 text-emerald-700 border-emerald-200', stroke: '#10b981', fill: '#ecfdf5' },
  auto: { label: '自动', cls: 'bg-sky-100 text-sky-700 border-sky-200', stroke: '#0ea5e9', fill: '#f0f9ff' },
  save: { label: '存档', cls: 'bg-amber-100 text-amber-700 border-amber-200', stroke: '#f59e0b', fill: '#fffbeb' },
};

const TreeNodeItem: React.FC<{
  node: BranchNode;
  depth: number;
  activeArchiveId: string | null;
  matchedIds: ReadonlySet<string> | null;
  onRestore: (archive: TavernChatArchive) => void;
  visited?: Set<string>;
}> = ({ node, depth, activeArchiveId, matchedIds, onRestore, visited }) => {
  const { archive } = node;
  if (visited?.has(archive.id) || depth > 40) return null;
  const nextVisited = new Set(visited);
  nextVisited.add(archive.id);
  const isActive = archive.id === activeArchiveId;
  const isMatched = matchedIds ? matchedIds.has(archive.id) : false;
  const kind = KIND_STYLE[archive.kind] || KIND_STYLE.save;
  return (
    <div className={depth > 0 ? 'ml-4 border-l-2 border-pink-200/80 pl-3 mt-2' : 'mt-2.5'}>
      <div className={`rounded-2xl border p-2.5 transition ${
        isMatched
          ? 'border-amber-400 bg-amber-50/75 ring-2 ring-amber-200/60'
          : isActive
            ? 'border-pink-400 bg-pink-50/70 shadow-sm'
            : 'border-pink-100 bg-white'
      }`}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <GitCommitHorizontal className="h-3.5 w-3.5 text-pink-500 shrink-0" />
              <span className={`rounded border px-1.5 py-0.5 text-[8px] font-black ${kind.cls}`}>{kind.label}</span>
              {isActive && <span className="rounded bg-pink-600 px-1.5 py-0.5 text-[8px] font-black text-white">当前线</span>}
              {isMatched && <span className="rounded bg-amber-500 px-1.5 py-0.5 text-[8px] font-black text-white">命中</span>}
              <span className="text-[8.5px] font-mono text-slate-400">{new Date(archive.updatedAt).toLocaleString('zh-CN')}</span>
            </div>
            <p className="mt-1 truncate text-[11px] font-black text-slate-800">{archive.title}</p>
            <p className="mt-0.5 text-[9px] text-slate-500">
              {archive.messages.length} 条消息
              {archive.branchMemory?.immersiveStory ? ' · ✨ 沉浸' : ''}
              {archive.branchMemory?.variables ? ` · 变量 ${Object.keys(archive.branchMemory.variables).length}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onRestore(archive)}
            className="flex shrink-0 items-center gap-1 rounded-xl bg-gradient-to-r from-pink-500 to-rose-500 px-2.5 py-1.5 text-[9.5px] font-black text-white shadow-xs active:scale-95"
          >
            <RotateCcw className="h-3 w-3" />跳转
          </button>
        </div>
      </div>
      {node.children.map((child) => (
        <TreeNodeItem
          key={child.archive.id}
          node={child}
          depth={depth + 1}
          activeArchiveId={activeArchiveId}
          matchedIds={matchedIds}
          onRestore={onRestore}
          visited={nextVisited}
        />
      ))}
    </div>
  );
};

export const TavernBranchTreeModal: React.FC<TavernBranchTreeModalProps> = ({
  open,
  archives,
  activeArchiveId,
  onRestore,
  onClose,
}) => {
  const [viewMode, setViewMode] = useState<'graph' | 'list' | 'diff'>('graph');
  const [kindFilter, setKindFilter] = useState<'all' | 'branch' | 'checkpoint'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(activeArchiveId);
  const [diffLeftId, setDiffLeftId] = useState<string>('');
  const [diffRightId, setDiffRightId] = useState<string>('');
  const [diffShowAll, setDiffShowAll] = useState(false);
  const graphScrollRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (open) {
      setSelectedId(activeArchiveId);
      setDiffShowAll(false);
    }
  }, [open, activeArchiveId]);

  const filteredArchives = useMemo(() => {
    if (kindFilter === 'all') return archives;
    return archives.filter((a) => a.kind === kindFilter);
  }, [archives, kindFilter]);

  const checkpointCount = useMemo(
    () => archives.filter((a) => a.kind === 'checkpoint').length,
    [archives],
  );

  const roots = useMemo(() => buildArchiveBranchTree(filteredArchives), [filteredArchives]);
  const graph = useMemo(() => computeBranchGraphLayout(roots), [roots]);

  const matchedIds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return null;
    const hits = new Set<string>();
    for (const arch of archives) {
      if (
        arch.title.toLowerCase().includes(q)
        || arch.messages.some((m) => String(m.content || '').toLowerCase().includes(q))
      ) {
        hits.add(arch.id);
      }
    }
    return hits;
  }, [archives, searchQuery]);

  if (!open) return null;

  const selectedArchive = archives.find((a) => a.id === (selectedId || activeArchiveId)) || graph.nodes[0]?.archive || null;

  const handleJump = async (archive: TavernChatArchive) => {
    const accepted = await onRestore(archive);
    if (accepted !== false) onClose();
  };

  const modal = (
    <div
      className="fixed inset-0 z-[105] flex items-center justify-center bg-black/60 p-3 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] supports-[height:100dvh]:max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-pink-200/90 bg-white/[0.98] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="space-y-2 border-b border-pink-100 bg-gradient-to-r from-pink-50/60 via-white to-rose-50/40 px-4 py-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <h3 className="flex items-center gap-1.5 text-sm font-black text-slate-800">
                <GitBranch className="h-4 w-4 shrink-0 text-pink-500" />可视化剧情时间线 · Timeline ({archives.length})
              </h3>
              <p className="mt-0.5 text-[10px] text-slate-500">支持 SVG 分支节点图、静默存档点筛选与跨分支全文检索，点击节点预览并一键回溯。</p>
            </div>
            <button type="button" onClick={onClose} aria-label="关闭分支树" className="shrink-0 rounded-xl border border-pink-100 bg-white p-1.5 text-slate-500 hover:text-slate-800">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {([
              { id: 'all' as const, label: `全部 (${archives.length})` },
              { id: 'branch' as const, label: `🌿 分支 (${archives.filter((a) => a.kind === 'branch').length})` },
              { id: 'checkpoint' as const, label: `🚩 存档点 (${checkpointCount})` },
            ]).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setKindFilter(tab.id)}
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold transition ${
                  kindFilter === tab.id
                    ? tab.id === 'checkpoint'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-pink-600 text-white'
                    : 'border border-pink-100 bg-white text-slate-600 hover:bg-pink-50'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setViewMode('graph')}
                className={`rounded-full px-2.5 py-1 text-[10px] font-black transition ${
                  viewMode === 'graph' ? 'bg-pink-500 text-white' : 'border border-pink-200 bg-white text-slate-600'
                }`}
              >
                SVG 节点图
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`rounded-full px-2.5 py-1 text-[10px] font-black transition ${
                  viewMode === 'list' ? 'bg-pink-500 text-white' : 'border border-pink-200 bg-white text-slate-600'
                }`}
              >
                血缘列表
              </button>
              {archives.length >= 2 && (
                <button
                  type="button"
                  onClick={() => setViewMode('diff')}
                  className={`rounded-full px-2.5 py-1 text-[10px] font-black transition ${
                    viewMode === 'diff' ? 'bg-violet-600 text-white' : 'border border-violet-200 bg-white text-violet-700'
                  }`}
                >
                  🔀 分支对比
                </button>
              )}
            </div>
            <div className="relative min-w-[140px] flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="跨分支搜索对话或标题…"
                className="w-full rounded-xl border border-pink-200/80 bg-white py-1 pl-8 pr-2 text-[10.5px] text-slate-700 outline-none focus:border-pink-400"
              />
            </div>
            {matchedIds && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[9.5px] font-black text-amber-800">
                命中 {matchedIds.size}
              </span>
            )}
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-3.5 pb-[max(1rem,env(safe-area-inset-bottom,0px))]" data-allow-scroll="true">
          {viewMode === 'diff' ? (() => {
            if (archives.length < 2) {
              return (
                <div className="mt-4 rounded-2xl border border-dashed border-violet-200 p-6 text-center text-xs text-slate-500">
                  至少需要保存 2 个分支或存档后才能进行差异对比。
                </div>
              );
            }
            const leftArch = archives.find((a) => a.id === diffLeftId) || archives[0];
            const rightArch = archives.find((a) => a.id === diffRightId) || archives.find((a) => a.id !== leftArch?.id) || archives[0];
            const diff = leftArch && rightArch ? computeBranchDiff(leftArch, rightArch) : null;
            return (
              <div className="mt-3 space-y-2.5 text-[10px]">
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="font-black text-pink-700">分支 A（左）</span>
                    <select
                      value={leftArch?.id || ''}
                      onChange={(e) => setDiffLeftId(e.target.value)}
                      className="w-full rounded-xl border border-pink-200 bg-white px-2 py-1.5 text-[10px] font-bold text-slate-700"
                    >
                      {archives.map((a) => <option key={a.id} value={a.id}>{a.title} ({a.messages.length}条)</option>)}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="font-black text-violet-700">分支 B（右）</span>
                    <select
                      value={rightArch?.id || ''}
                      onChange={(e) => setDiffRightId(e.target.value)}
                      className="w-full rounded-xl border border-violet-200 bg-white px-2 py-1.5 text-[10px] font-bold text-slate-700"
                    >
                      {archives.map((a) => <option key={a.id} value={a.id}>{a.title} ({a.messages.length}条)</option>)}
                    </select>
                  </label>
                </div>
                {diff && (
                  <>
                    <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[10px] font-bold text-slate-700">
                      共同前缀：前 <strong>{diff.commonCount}</strong> 楼完全一致 · 分叉后：分支 A 延伸 <strong>{diff.leftOnly.length}</strong> 条（{diff.leftCharsDelta} 字），分支 B 延伸 <strong>{diff.rightOnly.length}</strong> 条（{diff.rightCharsDelta} 字）
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div className="space-y-1.5 rounded-2xl border border-pink-200 bg-pink-50/35 p-2.5">
                        <div className="flex items-center justify-between">
                          <span className="font-black text-pink-800 truncate">{leftArch.title}</span>
                          <button type="button" onClick={() => handleJump(leftArch)} className="shrink-0 rounded-lg bg-pink-500 px-2 py-0.5 text-[9px] font-black text-white">回溯 A</button>
                        </div>
                        {diff.leftOnly.length === 0 ? (
                          <p className="text-[9.5px] text-slate-400">分叉点后无新增消息</p>
                        ) : (diffShowAll ? diff.leftOnly : diff.leftOnly.slice(0, 8)).map((m, idx) => (
                          <div key={m.id || idx} className="rounded-lg bg-white p-1.5 text-[9.5px] text-slate-700 shadow-2xs">
                            <span className="font-black text-pink-600 mr-1">#{diff.commonCount + idx + 1} {m.role === 'user' ? '你' : 'AI'}:</span>
                            <span className="line-clamp-3">{m.content}</span>
                          </div>
                        ))}
                      </div>
                      <div className="space-y-1.5 rounded-2xl border border-violet-200 bg-violet-50/35 p-2.5">
                        <div className="flex items-center justify-between">
                          <span className="font-black text-violet-800 truncate">{rightArch.title}</span>
                          <button type="button" onClick={() => handleJump(rightArch)} className="shrink-0 rounded-lg bg-violet-600 px-2 py-0.5 text-[9px] font-black text-white">回溯 B</button>
                        </div>
                        {diff.rightOnly.length === 0 ? (
                          <p className="text-[9.5px] text-slate-400">分叉点后无新增消息</p>
                        ) : (diffShowAll ? diff.rightOnly : diff.rightOnly.slice(0, 8)).map((m, idx) => (
                          <div key={m.id || idx} className="rounded-lg bg-white p-1.5 text-[9.5px] text-slate-700 shadow-2xs">
                            <span className="font-black text-violet-600 mr-1">#{diff.commonCount + idx + 1} {m.role === 'user' ? '你' : 'AI'}:</span>
                            <span className="line-clamp-3">{m.content}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                    {(diff.leftOnly.length > 8 || diff.rightOnly.length > 8) && (
                      <div className="flex justify-center">
                        <button
                          type="button"
                          onClick={() => setDiffShowAll((v) => !v)}
                          className="rounded-full border border-pink-200 bg-white px-3.5 py-1 text-[9.5px] font-black text-pink-700 hover:bg-pink-50"
                        >
                          {diffShowAll
                            ? '收起至前 8 条分叉消息'
                            : `展开全部分叉消息（A 共 ${diff.leftOnly.length} 条 · B 共 ${diff.rightOnly.length} 条）`}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })() : roots.length === 0 ? (
            <div className="mt-4 space-y-2 rounded-2xl border border-dashed border-pink-200 p-6 text-center text-xs text-slate-500">
              <p>
                {archives.length > 0
                  ? '当前筛选条件下没有匹配的分支或存档。'
                  : '还没有保存过分支或检查点。在聊天中点击「对话分支」或长按消息「保存检查点」即可构建剧情树。'}
              </p>
              {archives.length > 0 && (
                <button
                  type="button"
                  data-testid="branch-tree-reset-filter-btn"
                  onClick={() => {
                    setKindFilter('all');
                    setSearchQuery('');
                  }}
                  className="rounded-full border border-pink-300 bg-pink-50 px-3 py-1 text-[10.5px] font-black text-pink-700 hover:bg-pink-100"
                >
                  显示全部 ({archives.length})
                </button>
              )}
            </div>
          ) : viewMode === 'graph' ? (
            <div className="mt-3 space-y-3">
              {activeArchiveId && graph.nodes.some((n) => n.archive.id === activeArchiveId) && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      const activeNode = graph.nodes.find((n) => n.archive.id === activeArchiveId);
                      const box = graphScrollRef.current;
                      if (!activeNode || !box) return;
                      setSelectedId(activeArchiveId);
                      box.scrollTo({
                        left: Math.max(0, activeNode.x - box.clientWidth / 2),
                        top: Math.max(0, activeNode.y - box.clientHeight / 2),
                        behavior: 'smooth',
                      });
                    }}
                    className="rounded-full border border-pink-200 bg-pink-50/80 px-2.5 py-0.5 text-[9.5px] font-black text-pink-700 hover:bg-pink-100"
                  >
                    🎯 定位当前线
                  </button>
                </div>
              )}
              <div ref={graphScrollRef} className="max-h-72 overflow-auto rounded-2xl border border-pink-100 bg-gradient-to-br from-slate-50/70 via-white to-pink-50/30 p-2">
                <svg
                  width={graph.width}
                  height={graph.height}
                  className="block"
                  role="img"
                  aria-label="剧情分支时间线节点图"
                >
                  {/* 贝塞尔曲线连接父子节点 */}
                  {graph.nodes.map((node) => {
                    if (node.parentX === undefined || node.parentY === undefined) return null;
                    const midX = (node.parentX + node.x) / 2;
                    return (
                      <path
                        key={`edge_${node.archive.id}`}
                        d={`M ${node.parentX} ${node.parentY} C ${midX} ${node.parentY}, ${midX} ${node.y}, ${node.x} ${node.y}`}
                        fill="none"
                        stroke="#f9a8d4"
                        strokeWidth={2}
                      />
                    );
                  })}
                  {/* 节点与标签 */}
                  {graph.nodes.map((node) => {
                    const kind = KIND_STYLE[node.archive.kind] || KIND_STYLE.save;
                    const isActive = node.archive.id === activeArchiveId;
                    const isSelected = selectedArchive?.id === node.archive.id;
                    const isHit = matchedIds ? matchedIds.has(node.archive.id) : false;
                    return (
                      <g
                        key={node.archive.id}
                        transform={`translate(${node.x}, ${node.y})`}
                        onClick={() => setSelectedId(node.archive.id)}
                        style={{ cursor: 'pointer' }}
                      >
                        {(isActive || isSelected || isHit) && (
                          <circle
                            r={21}
                            fill="none"
                            stroke={isHit ? '#f59e0b' : isActive ? '#ec4899' : '#8b5cf6'}
                            strokeWidth={2.5}
                            strokeDasharray={isHit ? '4 3' : undefined}
                          />
                        )}
                        <circle
                          r={15}
                          fill={kind.fill}
                          stroke={kind.stroke}
                          strokeWidth={2.5}
                        />
                        <text
                          textAnchor="middle"
                          dy="4"
                          fontSize="9"
                          fontWeight="800"
                          fill="#1e293b"
                        >
                          {node.archive.messages.length}
                        </text>
                        <text
                          x={22}
                          dy="-2"
                          fontSize="10"
                          fontWeight="700"
                          fill="var(--ink, #0f172a)"
                        >
                          {node.archive.pinned ? '📌 ' : ''}{node.archive.title.slice(0, 12)}{node.archive.title.length > 12 ? '…' : ''}
                        </text>
                        <text
                          x={22}
                          dy="11"
                          fontSize="8.5"
                          fill="var(--ink-secondary, #64748b)"
                        >
                          {kind.label}{isActive ? ' · 当前' : ''}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              {selectedArchive && (
                <div className="rounded-2xl border border-pink-200 bg-pink-50/40 p-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`rounded border px-1.5 py-0.5 text-[8.5px] font-black ${(KIND_STYLE[selectedArchive.kind] || KIND_STYLE.save).cls}`}>
                          {(KIND_STYLE[selectedArchive.kind] || KIND_STYLE.save).label}
                        </span>
                        {selectedArchive.pinned && (
                          <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[8.5px] font-black text-amber-700">
                            📌 已置顶
                          </span>
                        )}
                        <span className="text-[11px] font-black text-slate-800">{selectedArchive.title}</span>
                      </div>
                      <div className="mt-0.5 text-[9.5px] text-slate-500">
                        共 {selectedArchive.messages.length} 条消息 · 更新于 {new Date(selectedArchive.updatedAt).toLocaleString('zh-CN')}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleJump(selectedArchive)}
                      className="flex shrink-0 items-center gap-1 rounded-xl bg-gradient-to-r from-pink-500 to-rose-500 px-3 py-1.5 text-[10px] font-black text-white shadow-xs active:scale-95"
                    >
                      <RotateCcw className="h-3 w-3" />跳转至此线
                    </button>
                  </div>
                  {selectedArchive.messages.length > 0 && (
                    <div className="rounded-xl border border-white bg-white/90 px-2.5 py-1.5 text-[10px] text-slate-600 line-clamp-2">
                      末句预览：{String(selectedArchive.messages[selectedArchive.messages.length - 1]?.content || '').replace(/\s+/g, ' ').slice(0, 120)}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            roots.map((root) => (
              <TreeNodeItem
                key={root.archive.id}
                node={root}
                depth={0}
                activeArchiveId={activeArchiveId}
                matchedIds={matchedIds}
                onRestore={handleJump}
              />
            ))
          )}
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
};

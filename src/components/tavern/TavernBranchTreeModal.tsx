import React, { useMemo } from 'react';
import { createPortal } from 'react-dom';
import { GitBranch, GitCommitHorizontal, RotateCcw, X } from 'lucide-react';
import type { TavernChatArchive } from '../../core/tavern/tavernData';

interface BranchNode {
  archive: TavernChatArchive;
  children: BranchNode[];
}

export interface TavernBranchTreeModalProps {
  open: boolean;
  archives: TavernChatArchive[];
  activeArchiveId: string | null;
  onRestore: (archive: TavernChatArchive) => boolean | void;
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

const KIND_STYLE: Record<TavernChatArchive['kind'], { label: string; cls: string }> = {
  branch: { label: '分支', cls: 'bg-pink-100 text-pink-700 border-pink-200' },
  checkpoint: { label: '检查点', cls: 'bg-emerald-100 text-emerald-700 border-emerald-200' },
  auto: { label: '自动', cls: 'bg-sky-100 text-sky-700 border-sky-200' },
  save: { label: '存档', cls: 'bg-amber-100 text-amber-700 border-amber-200' },
};

const TreeNodeItem: React.FC<{
  node: BranchNode;
  depth: number;
  activeArchiveId: string | null;
  onRestore: (archive: TavernChatArchive) => void;
  visited?: Set<string>;
}> = ({ node, depth, activeArchiveId, onRestore, visited }) => {
  const { archive } = node;
  if (visited?.has(archive.id) || depth > 40) return null;
  const nextVisited = new Set(visited);
  nextVisited.add(archive.id);
  const isActive = archive.id === activeArchiveId;
  const kind = KIND_STYLE[archive.kind] || KIND_STYLE.save;
  return (
    <div className={depth > 0 ? 'ml-4 border-l-2 border-pink-200/80 pl-3 mt-2' : 'mt-2.5'}>
      <div className={`rounded-2xl border p-2.5 transition ${isActive ? 'border-pink-400 bg-pink-50/70 shadow-sm' : 'border-pink-100 bg-white'}`}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <GitCommitHorizontal className="h-3.5 w-3.5 text-pink-500 shrink-0" />
              <span className={`rounded border px-1.5 py-0.5 text-[8px] font-black ${kind.cls}`}>{kind.label}</span>
              {isActive && <span className="rounded bg-pink-600 px-1.5 py-0.5 text-[8px] font-black text-white">当前线</span>}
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
  const roots = useMemo(() => buildArchiveBranchTree(archives), [archives]);
  if (!open) return null;

  const modal = (
    <div
      className="fixed inset-0 z-[105] flex items-center justify-center bg-black/60 p-3 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] supports-[height:100dvh]:max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-pink-200/90 bg-white/[0.98] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-start justify-between gap-2 border-b border-pink-100 bg-gradient-to-r from-pink-50/60 via-white to-rose-50/40 px-4 py-3">
          <div className="min-w-0 flex-1">
            <h3 className="flex items-center gap-1.5 text-sm font-black text-slate-800">
              <GitBranch className="h-4 w-4 shrink-0 text-pink-500" />可视化剧情分支树
            </h3>
            <p className="mt-0.5 text-[10px] text-slate-500">按父子血缘展示主线、分支与检查点，点「跳转」即可回溯。</p>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭分支树" className="shrink-0 rounded-xl border border-pink-100 bg-white p-1.5 text-slate-500 hover:text-slate-800">
            <X className="h-4 w-4" />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-3.5 pb-4">
          {roots.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed border-pink-200 p-6 text-center text-xs text-slate-500">
              还没有保存过分支或检查点。在聊天中点击「对话分支」或长按消息「保存检查点」即可构建剧情树。
            </div>
          ) : (
            roots.map((root) => (
              <TreeNodeItem
                key={root.archive.id}
                node={root}
                depth={0}
                activeArchiveId={activeArchiveId}
                onRestore={(archive) => {
                  const accepted = onRestore(archive);
                  if (accepted !== false) onClose();
                }}
              />
            ))
          )}
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
};

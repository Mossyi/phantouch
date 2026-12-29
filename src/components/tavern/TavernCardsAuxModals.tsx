// Wave 66 (Split 16.2): Lazy auxiliary modals host extracted from TavernCardsTab.tsx
import React, { Suspense, lazy } from 'react';
import { createPortal } from 'react-dom';
import type { TavernCharacterCard } from '../../core/tavern/tavernTypes';
import type { TavernStore } from '../../core/tavern/tavernData';
import type { TavernWorldbook } from '../../core/tavern/tavernWorldbooks';
import {
  mergeDuplicateTavernCard,
  type TavernDuplicateCardMergeMode,
} from '../../core/tavern/tavernCardMerge';
import {
  applyCardRevisionToCard,
  recordCardRevision,
  type TavernCardRevisionEntry,
} from '../../core/tavern/tavernCardRevisions';

const TavernCreatorNotesModal = lazy(() =>
  import('./TavernChatAuxModals').then((m) => ({ default: m.TavernCreatorNotesModal })),
);
const TavernGlobalSearchModal = lazy(() =>
  import('./TavernChatDiscoveryModals').then((m) => ({ default: m.TavernGlobalSearchModal })),
);
const TavernLifetimeStatsModal = lazy(() =>
  import('./TavernLifetimeStatsModal').then((m) => ({ default: m.TavernLifetimeStatsModal })),
);
const TavernCardRevisionsModal = lazy(() =>
  import('./TavernCardRevisionsModal').then((m) => ({ default: m.TavernCardRevisionsModal })),
);
const TavernV3AssetsModal = lazy(() =>
  import('./TavernV3AssetsModal').then((m) => ({ default: m.TavernV3AssetsModal })),
);

export interface PendingDuplicateCardImport {
  existing: TavernCharacterCard;
  incoming: TavernCharacterCard;
  companionWorldbooks: readonly TavernWorldbook[];
  silentNotice?: boolean;
}

export interface TavernCardsAuxModalsProps {
  store: TavernStore;
  cards: TavernCharacterCard[];
  setCards: React.Dispatch<React.SetStateAction<TavernCharacterCard[]>>;
  activeCardId: string;
  setActiveCardId: React.Dispatch<React.SetStateAction<string>>;
  onSelectCard: (card: TavernCharacterCard) => void;
  onSelectCardAndChat: (card: TavernCharacterCard) => void;
  showNotice: (msg: string) => void;
  viewingNotesCard: TavernCharacterCard | null;
  setViewingNotesCard: React.Dispatch<React.SetStateAction<TavernCharacterCard | null>>;
  showGlobalSearchModal: boolean;
  setShowGlobalSearchModal: React.Dispatch<React.SetStateAction<boolean>>;
  pendingDuplicateImport: PendingDuplicateCardImport | null;
  setPendingDuplicateImport: React.Dispatch<React.SetStateAction<PendingDuplicateCardImport | null>>;
  commitImportedCard: (
    card: TavernCharacterCard,
    companionWorldbooks?: readonly TavernWorldbook[],
    options?: { silentNotice?: boolean; skipDuplicatePrompt?: boolean },
  ) => Promise<unknown>;
  showLifetimeStatsModal: boolean;
  setShowLifetimeStatsModal: React.Dispatch<React.SetStateAction<boolean>>;
  revisionsCard: TavernCharacterCard | null;
  setRevisionsCard: React.Dispatch<React.SetStateAction<TavernCharacterCard | null>>;
  showV3AssetsModal: boolean;
  setShowV3AssetsModal: React.Dispatch<React.SetStateAction<boolean>>;
  editingCard: TavernCharacterCard | null;
  setEditingCard: React.Dispatch<React.SetStateAction<TavernCharacterCard | null>>;
}

export const TavernCardsAuxModals: React.FC<TavernCardsAuxModalsProps> = ({
  store,
  cards,
  setCards,
  activeCardId,
  setActiveCardId,
  onSelectCard,
  onSelectCardAndChat,
  showNotice,
  viewingNotesCard,
  setViewingNotesCard,
  showGlobalSearchModal,
  setShowGlobalSearchModal,
  pendingDuplicateImport,
  setPendingDuplicateImport,
  commitImportedCard,
  showLifetimeStatsModal,
  setShowLifetimeStatsModal,
  revisionsCard,
  setRevisionsCard,
  showV3AssetsModal,
  setShowV3AssetsModal,
  editingCard,
  setEditingCard,
}) => (
  <>
    {Boolean(viewingNotesCard) && (
      <Suspense fallback={null}>
        <TavernCreatorNotesModal
          open={Boolean(viewingNotesCard)}
          cardName={viewingNotesCard?.nickname || viewingNotesCard?.name || ''}
          creator={viewingNotesCard?.creator}
          version={viewingNotesCard?.characterVersion}
          notes={viewingNotesCard?.creatorNotes || ''}
          onClose={() => setViewingNotesCard(null)}
        />
      </Suspense>
    )}
    {showGlobalSearchModal && (
      <Suspense fallback={null}>
        <TavernGlobalSearchModal
          open={showGlobalSearchModal}
          onSelectHit={(hit) => {
            setShowGlobalSearchModal(false);
            const target = cards.find((c) => c.id === hit.cardId);
            if (target) {
              onSelectCardAndChat(target);
              showNotice(`已打开「${hit.cardName}」· 命中楼层 #${hit.floorIndex}`);
            }
          }}
          onClose={() => setShowGlobalSearchModal(false)}
        />
      </Suspense>
    )}
    {pendingDuplicateImport && typeof document !== 'undefined' && createPortal(
      <div
        className="fixed inset-0 z-[98] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
        onClick={() => setPendingDuplicateImport(null)}
      >
        <div
          data-allow-scroll="true"
          className="max-h-[85vh] supports-[height:100dvh]:max-h-[85dvh] w-full max-w-sm overflow-y-auto rounded-3xl border border-pink-200 bg-white p-4 shadow-2xl space-y-3"
          onClick={(e) => e.stopPropagation()}
        >
          <div>
            <h4 className="text-sm font-black text-slate-800">⚠️ 检测到重名角色卡</h4>
            <p className="mt-1 text-[10.5px] leading-relaxed text-slate-600">
              本地已存在角色 <strong>「{pendingDuplicateImport.existing.name}」</strong>，请选择本次导入策略：
            </p>
          </div>
          <div className="space-y-2">
            {([
              ['overwrite_keep_chat', '🔄 覆盖设定（100% 保留聊天记录与记忆）', '保留原角色 ID、会话历史、存档和记忆库，仅更新最新角色设定与资产', 'border-pink-300 bg-pink-50 text-pink-900 hover:bg-pink-100'],
              ['merge_assets_only', '🎨 仅合并立绘 / 图集 / 多开场白', '完全保留现有文字人设与调教内容，仅增量补齐新卡的表情立绘、相册和开场白', 'border-violet-200 bg-violet-50 text-violet-900 hover:bg-violet-100'],
              ['save_as_copy', '📄 另存为独立新卡副本', '自动分配全新 ID 并加 (新导入) 后缀，与旧角色互不干扰', 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100'],
            ] as Array<[TavernDuplicateCardMergeMode, string, string, string]>).map(([mode, title, desc, cls]) => (
              <button
                key={mode}
                type="button"
                onClick={async () => {
                  const pending = pendingDuplicateImport;
                  setPendingDuplicateImport(null);
                  if (mode === 'overwrite_keep_chat') {
                    recordCardRevision(pending.existing, '重名覆盖导入前自动快照');
                  }
                  const merged = mergeDuplicateTavernCard(pending.existing, pending.incoming, mode);
                  if (merged.regexScripts?.length) {
                    merged.regexScripts = merged.regexScripts.map((s) => ({ ...s, cardId: merged.id }));
                  }
                  if (mode !== 'save_as_copy' && pending.existing.linkedWorldbookId && !merged.linkedWorldbookId) {
                    merged.linkedWorldbookId = pending.existing.linkedWorldbookId;
                  }
                  await commitImportedCard(merged, pending.companionWorldbooks, {
                    silentNotice: pending.silentNotice,
                    skipDuplicatePrompt: true,
                  });
                }}
                className={`w-full rounded-2xl border p-2.5 text-left transition ${cls}`}
              >
                <div className="text-[11px] font-black">{title}</div>
                <div className="mt-0.5 text-[9.5px] opacity-80">{desc}</div>
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setPendingDuplicateImport(null)}
            className="w-full rounded-xl border border-slate-200 py-1.5 text-[10.5px] font-bold text-slate-500 hover:bg-slate-50"
          >
            取消导入
          </button>
        </div>
      </div>,
      document.body,
    )}
    {showLifetimeStatsModal && (
      <Suspense fallback={null}>
        <TavernLifetimeStatsModal
          open={true}
          cards={cards}
          getMessagesForCard={(cid) => store.getSession(cid) || []}
          onSelectCard={(cid) => {
            const target = cards.find((c) => c.id === cid);
            if (target) {
              setActiveCardId(target.id);
              onSelectCard(target);
            }
          }}
          onClose={() => setShowLifetimeStatsModal(false)}
        />
      </Suspense>
    )}
    {revisionsCard && (
      <Suspense fallback={null}>
        <TavernCardRevisionsModal
          open={true}
          card={revisionsCard}
          onRollback={async (targetCard, rev: TavernCardRevisionEntry) => {
            recordCardRevision(targetCard, '回滚历史版本前自动备份');
            const restored = applyCardRevisionToCard(targetCard, rev);
            const ok = await store.updateCardInPlaceAsync(restored);
            if (!ok) {
              showNotice('角色卡回滚保存失败，请检查存储空间');
              return;
            }
            setCards(store.getCards());
            setRevisionsCard(restored);
            if (activeCardId === restored.id) onSelectCard(restored);
            showNotice(`⏪ 已回滚「${restored.name}」至历史快照（${rev.reason}）`);
          }}
          onClose={() => setRevisionsCard(null)}
        />
      </Suspense>
    )}
    {showV3AssetsModal && editingCard?.v3Assets && (
      <Suspense fallback={null}>
        <TavernV3AssetsModal
          open={true}
          onClose={() => setShowV3AssetsModal(false)}
          cardName={editingCard.name}
          v3Assets={editingCard.v3Assets}
          onSetWallpaper={(url, assetName) => {
            setEditingCard((prev) => (prev ? { ...prev, sceneWallpaper: url } : prev));
            showNotice(`🖼️ 已将 V3 资产「${assetName}」设为场景壁纸（记得保存角色卡）`);
          }}
          onSetAvatar={(url, assetName) => {
            setEditingCard((prev) => (prev ? { ...prev, avatar: url } : prev));
            showNotice(`👤 已将 V3 资产「${assetName}」设为角色头像（记得保存角色卡）`);
          }}
          onBindEmotion={(emotion, url, assetName) => {
            setEditingCard((prev) => (prev
              ? { ...prev, expressions: { ...(prev.expressions || {}), [emotion]: url } }
              : prev));
            showNotice(`✨ 已将 V3 资产「${assetName}」绑定到 [${emotion}] 表情槽（记得保存角色卡）`);
          }}
        />
      </Suspense>
    )}
  </>
);

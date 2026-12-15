import React, { Suspense, lazy, useEffect, useState } from 'react';
import { TAVERN_CARDS_CHANGED_EVENT, TavernStore } from '../core/tavern/tavernData';
import {
  TAVERN_FULLSCREEN_CHANGED_EVENT,
  isTavernFullscreenActive,
  setTavernFullscreenActive,
} from '../core/tavern/tavernFullscreenBridge';
import { TavernCharacterCard } from '../core/tavern/tavernTypes';
import { TavernChatTab } from '../components/tavern/TavernChatTab';
import { SegmentedTabs, SegmentedTabItem } from '../components/SegmentedTabs';
import { useBackLayer } from '../components/tavern/useOverlayBack';
import { BookOpen, Contact, MessagesSquare, NotebookPen, Puzzle, SlidersHorizontal, Target, UserRound } from 'lucide-react';

const TavernCardsTab = lazy(() => import('../components/tavern/TavernCardsTab').then((m) => ({ default: m.TavernCardsTab })));
const TavernPlayerPresetsTab = lazy(() => import('../components/tavern/TavernPlayerPresetsTab').then((m) => ({ default: m.TavernPlayerPresetsTab })));
const TavernLorebookTab = lazy(() => import('../components/tavern/TavernLorebookTab').then((m) => ({ default: m.TavernLorebookTab })));
const TavernTextRulesTab = lazy(() => import('../components/tavern/TavernTextRulesTab').then((m) => ({ default: m.TavernTextRulesTab })));
const TavernQuestsTab = lazy(() => import('../components/tavern/TavernQuestsTab').then((m) => ({ default: m.TavernQuestsTab })));
const TavernDiaryCapsuleTab = lazy(() => import('../components/tavern/TavernDiaryCapsuleTab').then((m) => ({ default: m.TavernDiaryCapsuleTab })));
const TavernApiTab = lazy(() => import('../components/tavern/TavernApiTab').then((m) => ({ default: m.TavernApiTab })));

export const TavernView: React.FC = () => {
  const store = TavernStore.getInstance();
  const [activeSubTab, setActiveSubTab] = useState<'cards' | 'chat' | 'player' | 'lorebook' | 'text_rules' | 'quests' | 'diary' | 'api'>('chat');
  const [activeCard, setActiveCard] = useState<TavernCharacterCard>(store.getActiveCard());
  const [openCardWriterRequest, setOpenCardWriterRequest] = useState(0);
  const [conversationWriterRequest, setConversationWriterRequest] = useState<{ id: number; brief: string } | null>(null);
  const [tavernFullscreen, setTavernFullscreen] = useState<boolean>(() => isTavernFullscreenActive());
  useBackLayer(activeSubTab !== 'chat', () => setActiveSubTab('chat'), 'subnav');

  useEffect(() => {
    const onFs = (ev: Event) => {
      const detail = (ev as CustomEvent<{ active?: boolean }>).detail;
      setTavernFullscreen(Boolean(detail?.active));
    };
    window.addEventListener(TAVERN_FULLSCREEN_CHANGED_EVENT, onFs);
    return () => {
      window.removeEventListener(TAVERN_FULLSCREEN_CHANGED_EVENT, onFs);
      setTavernFullscreenActive(false);
    };
  }, []);

  useEffect(() => {
    if (activeSubTab !== 'chat' && isTavernFullscreenActive()) {
      setTavernFullscreenActive(false);
    }
  }, [activeSubTab]);

  useEffect(() => {
    let cancelled = false;
    const syncActiveCard = () => {
      if (!cancelled) setActiveCard(store.getActiveCard());
    };
    void store.hydrateLargeData().then((updated) => {
      if (!cancelled && updated) syncActiveCard();
    });
    window.addEventListener(TAVERN_CARDS_CHANGED_EVENT, syncActiveCard);
    return () => {
      cancelled = true;
      window.removeEventListener(TAVERN_CARDS_CHANGED_EVENT, syncActiveCard);
    };
  }, [store]);

  const handleSelectCard = (card: TavernCharacterCard) => {
    setActiveCard(card);
    store.setActiveCard(card.id);
  };

  const handleSelectCardAndChat = (card: TavernCharacterCard) => {
    handleSelectCard(card);
    setActiveSubTab('chat');
  };

  const subTabs: SegmentedTabItem<typeof activeSubTab>[] = [
    { id: 'chat', label: '对谈', icon: MessagesSquare },
    { id: 'cards', label: '角色', icon: Contact },
    { id: 'player', label: '预设', icon: UserRound },
    { id: 'lorebook', label: '世界书', icon: BookOpen },
    { id: 'text_rules', label: '规则', icon: Puzzle },
    { id: 'quests', label: '悬赏', icon: Target },
    { id: 'diary', label: '日记', icon: NotebookPen },
    { id: 'api', label: '设置', icon: SlidersHorizontal },
  ];

  return (
    <div className="flex-1 min-h-0 flex flex-col w-full overflow-hidden">
      {!(tavernFullscreen && activeSubTab === 'chat') && (
        <div className="subnav-bar relative z-20 shrink-0 px-2.5 py-1">
          <SegmentedTabs
            ariaLabel="酒馆分区"
            items={subTabs}
            value={activeSubTab}
            onChange={setActiveSubTab}
            className="mx-auto max-w-md md:max-w-2xl lg:max-w-4xl"
          />
        </div>
      )}

      {/* Wave 54: 保持对谈页常驻挂载（CSS 显隐切换），切去世界书/角色/设置时不中断流式生成、不丢滚动位置与 TTS */}
      <div
        data-testid="tavern-chat-keepalive"
        className={activeSubTab === 'chat' ? 'flex-1 min-h-0 flex flex-col w-full overflow-hidden' : 'hidden'}
        aria-hidden={activeSubTab !== 'chat'}
      >
        <TavernChatTab
          key={activeCard.id}
          activeCard={activeCard}
          isActiveTab={activeSubTab === 'chat'}
          onSelectCard={handleSelectCard}
          onOpenCardWriter={(brief) => {
            if (brief) {
              setConversationWriterRequest((current) => ({ id: (current?.id ?? 0) + 1, brief }));
            } else {
              setOpenCardWriterRequest((value) => value + 1);
            }
            setActiveSubTab('cards');
          }}
        />
      </div>
      {activeSubTab !== 'chat' && (
        <div className="flex-1 min-h-0 overflow-y-auto max-w-md md:max-w-2xl lg:max-w-4xl mx-auto w-full px-3.5 py-3 pb-36 overscroll-contain">
          <Suspense fallback={<div className="py-12 text-center text-xs font-bold text-slate-400">加载酒馆模块中…</div>}>
            {activeSubTab === 'cards' && (
              <TavernCardsTab
                onSelectCard={handleSelectCard}
                onSelectCardAndChat={handleSelectCardAndChat}
                openAiWriterRequest={openCardWriterRequest}
                conversationWriterRequest={conversationWriterRequest}
                onConsumeWriterRequest={() => {
                  setOpenCardWriterRequest(0);
                  setConversationWriterRequest(null);
                }}
              />
            )}
            {activeSubTab === 'player' && <TavernPlayerPresetsTab />}
            {activeSubTab === 'lorebook' && <TavernLorebookTab />}
            {activeSubTab === 'text_rules' && <TavernTextRulesTab />}
            {activeSubTab === 'quests' && <TavernQuestsTab />}
            {activeSubTab === 'diary' && <TavernDiaryCapsuleTab />}
            {activeSubTab === 'api' && <TavernApiTab />}
          </Suspense>
        </div>
      )}
    </div>
  );
};

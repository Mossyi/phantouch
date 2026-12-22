import type { TavernSlashScriptHost } from '../../core/tavern/tavernSlashCommands';
import type { DirectorStageCueState } from '../../core/tavern/tavernDirectorStage';
import type {
  TavernWorldClockState,
  TavernPlotOracleState,
  TavernInventoryState,
  TavernClueBoardState,
  TavernWordBanState,
  TavernNarrativeStyleState,
  TavernArcBeatsState,
  TavernLocationMapState,
  TavernWardrobeState,
  TavernFactionsState,
  TavernStatusEffectsState,
  TavernInWorldMessagesState,
  TavernContractsLedgerState,
  TavernMilestonesState,
} from '../../core/tavern/tavernWorkshopRuntime';

type WorkshopRuntimeMod = typeof import('../../core/tavern/tavernWorkshopRuntime');

export interface TavernWorkshopSlashHostDeps {
  cardId: string;
  charDisplayName: string;
  loadWorkshopRuntime: () => Promise<WorkshopRuntimeMod>;
  getMessages: () => ReadonlyArray<{ id: string; role: string; content: string; timestamp?: number }>;
  getDirectorStageCue: () => DirectorStageCueState;
  setDirectorStageCue: (next: DirectorStageCueState) => void;
  createEmptyDirectorStageCue: () => DirectorStageCueState;
  initialStates: {
    worldClock: TavernWorldClockState | null;
    plotOracle: TavernPlotOracleState | null;
    inventory: TavernInventoryState | null;
    clueBoard: TavernClueBoardState | null;
    wordBan: TavernWordBanState | null;
    narrativeStyle: TavernNarrativeStyleState | null;
    arcBeats: TavernArcBeatsState | null;
    locationMap: TavernLocationMapState | null;
    wardrobe: TavernWardrobeState | null;
    factions: TavernFactionsState | null;
    statusEffects: TavernStatusEffectsState | null;
    inWorldMessages: TavernInWorldMessagesState | null;
    contractsLedger: TavernContractsLedgerState | null;
    milestones: TavernMilestonesState | null;
  };
  setters: {
    setWorldClockState: (next: TavernWorldClockState) => void;
    setPlotOracleState: (next: TavernPlotOracleState) => void;
    setInventoryState: (next: TavernInventoryState) => void;
    setClueBoardState: (next: TavernClueBoardState) => void;
    setWordBanState: (next: TavernWordBanState) => void;
    setNarrativeStyleState: (next: TavernNarrativeStyleState) => void;
    setArcBeatsState: (next: TavernArcBeatsState) => void;
    setLocationMapState: (next: TavernLocationMapState) => void;
    setWardrobeState: (next: TavernWardrobeState) => void;
    setFactionsState: (next: TavernFactionsState) => void;
    setStatusEffectsState: (next: TavernStatusEffectsState) => void;
    setInWorldMessagesState: (next: TavernInWorldMessagesState) => void;
    setContractsLedgerState: (next: TavernContractsLedgerState) => void;
    setMilestonesState: (next: TavernMilestonesState) => void;
    setShowWorldClockModal: (open: boolean) => void;
    setShowDirectiveBar: (open: boolean) => void;
    setShowPlotOracleModal: (open: boolean) => void;
    setShowWritingAnalyticsModal: (open: boolean) => void;
    setShowInventoryModal: (open: boolean) => void;
    setShowClueBoardModal: (open: boolean) => void;
    setShowWordBanModal: (open: boolean) => void;
    setShowNarrativeStyleModal: (open: boolean) => void;
    setShowArcBeatsModal: (open: boolean) => void;
    setShowLocationMapModal: (open: boolean) => void;
    setShowWardrobeModal: (open: boolean) => void;
    setShowSpeechStyleModal: (open: boolean) => void;
    setShowFactionsModal: (open: boolean) => void;
    setShowStatusEffectsModal: (open: boolean) => void;
    setShowInWorldMessagesModal: (open: boolean) => void;
    setShowContractsLedgerModal: (open: boolean) => void;
    setShowPsychProfileModal: (open: boolean) => void;
    setShowMilestonesModal: (open: boolean) => void;
    setShowOutputBlueprintModal: (open: boolean) => void;
  };
}

export const buildTavernWorkshopSlashHost = (
  deps: TavernWorkshopSlashHostDeps,
): Partial<TavernSlashScriptHost> => {
  const { cardId, charDisplayName, loadWorkshopRuntime, getMessages, setters } = deps;
  let liveWorldClock = deps.initialStates.worldClock;
  let livePlotOracle = deps.initialStates.plotOracle;
  let liveInventory = deps.initialStates.inventory;
  let liveClueBoard = deps.initialStates.clueBoard;
  let liveWordBan = deps.initialStates.wordBan;
  let liveNarrativeStyle = deps.initialStates.narrativeStyle;
  let liveArcBeats = deps.initialStates.arcBeats;
  let liveLocationMap = deps.initialStates.locationMap;
  let liveWardrobe = deps.initialStates.wardrobe;
  let liveFactions = deps.initialStates.factions;
  let liveStatusEffects = deps.initialStates.statusEffects;
  let liveInWorldMessages = deps.initialStates.inWorldMessages;
  let liveContractsLedger = deps.initialStates.contractsLedger;
  let liveMilestones = deps.initialStates.milestones;

  return {
    manageWorldClock: async (spec) => {
      const ws = await loadWorkshopRuntime();
      liveWorldClock = liveWorldClock ?? ws.loadTavernWorldClock(cardId);
      if (!spec) {
        setters.setShowWorldClockModal(true);
        const snap = ws.computeWorldClockSnapshot(liveWorldClock);
        return `⏳ 当前故事时钟：${snap.fullLabel}${liveWorldClock.enabled ? '' : '（未启用注入）'}`;
      }
      const applied = ws.applyWorldClockCommandArg(liveWorldClock, spec);
      if (!applied) {
        setters.setShowWorldClockModal(true);
        return '用法：/clock +30m | +2h | +1d | 21:30 | morning（留空打开世界时钟面板）';
      }
      liveWorldClock = ws.saveTavernWorldClock(cardId, applied.next);
      setters.setWorldClockState(liveWorldClock);
      return `⏳ ${applied.summary}`;
    },
    manageDirectorStage: async (spec) => {
      const ws = await loadWorkshopRuntime();
      const parsed = ws.parseDirectorStageCommand(spec || '');
      if (parsed.action === 'open') {
        setters.setShowDirectiveBar(true);
        const curCue = deps.getDirectorStageCue();
        return curCue.instruction
          ? `🎬 当前导演舞台指令（${curCue.sticky ? '常驻' : '单轮'}）：${curCue.instruction}`
          : '🎬 已展开导演舞台指令栏（输入 /stage <提示> 或点选预设）';
      }
      if (parsed.action === 'clear') {
        deps.setDirectorStageCue(deps.createEmptyDirectorStageCue());
        return '已清空导演舞台指令';
      }
      deps.setDirectorStageCue({ instruction: parsed.instruction, sticky: parsed.sticky });
      return `🎬 已装载${parsed.sticky ? '常驻' : '下一轮一次性'}导演指令：${parsed.instruction}`;
    },
    runPlotOracle: async (mode, arg) => {
      const ws = await loadWorkshopRuntime();
      livePlotOracle = livePlotOracle ?? ws.loadTavernPlotOracle(cardId);
      if (mode === 'twist') {
        const genreArg = (arg || '').trim().toLowerCase();
        const matchedGenre: 'modern' | 'mystery' | 'fantasy' | 'romance' = (
          genreArg === 'modern' || genreArg.includes('现代') || genreArg.includes('都市') ? 'modern'
          : genreArg === 'fantasy' || genreArg.includes('奇幻') || genreArg.includes('魔幻') ? 'fantasy'
          : genreArg === 'mystery' || genreArg.includes('悬疑') || genreArg.includes('推理') ? 'mystery'
          : genreArg === 'romance' || genreArg.includes('恋爱') || genreArg.includes('言情') ? 'romance'
          : livePlotOracle.genre
        );
        const entry = ws.rollSparkTwist(matchedGenre, livePlotOracle.chaosFactor);
        livePlotOracle = ws.saveTavernPlotOracle(cardId, {
          ...livePlotOracle,
          genre: matchedGenre,
          history: [entry, ...livePlotOracle.history].slice(0, 40),
        });
        setters.setPlotOracleState(livePlotOracle);
        return entry.summary;
      }
      if (!arg) {
        setters.setShowPlotOracleModal(true);
        return `🔮 已打开 Mythic 命运神谕（当前混乱度 ${livePlotOracle.chaosFactor}/9）`;
      }
      const entry = ws.rollFateOracle(arg, 'fifty_fifty', livePlotOracle.chaosFactor, livePlotOracle.genre);
      livePlotOracle = ws.saveTavernPlotOracle(cardId, {
        ...livePlotOracle,
        history: [entry, ...livePlotOracle.history].slice(0, 40),
      });
      setters.setPlotOracleState(livePlotOracle);
      return entry.summary;
    },
    openWritingAnalytics: () => {
      setters.setShowWritingAnalyticsModal(true);
      return '📊 已打开剧情创作统计复盘面板';
    },
    manageInventory: async (spec) => {
      const ws = await loadWorkshopRuntime();
      liveInventory = liveInventory ?? ws.loadTavernInventory(cardId);
      if (!spec) {
        setters.setShowInventoryModal(true);
        return `🎒 当前行囊：${liveInventory.currencyAmount} ${liveInventory.currencyName} · ${liveInventory.items.length} 件物品`;
      }
      const res = ws.applyInventoryCommandArg(liveInventory, spec);
      if (!res) {
        setters.setShowInventoryModal(true);
        return '用法：/inv add <物品> [数量] | /inv use <物品> [数量] | /inv gold +50';
      }
      liveInventory = ws.saveTavernInventory(cardId, res.next);
      setters.setInventoryState(liveInventory);
      return res.summary;
    },
    manageClueBoard: async (spec) => {
      const ws = await loadWorkshopRuntime();
      liveClueBoard = liveClueBoard ?? ws.loadTavernClueBoard(cardId);
      if (!spec) {
        setters.setShowClueBoardModal(true);
        return `🕵️ 已打开伏笔线索白板（共 ${liveClueBoard.clues.length} 条记录）`;
      }
      const addMatch = spec.match(/^(?:add|新增|秘密|secret)\s+(.+)$/i);
      const isSecret = /^(?:秘密|secret)\s+/i.test(spec);
      const title = addMatch ? addMatch[1].trim() : spec;
      const next = ws.addClueBoardItem(
        liveClueBoard,
        title,
        '',
        isSecret ? 'secret_hidden_from_char' : 'unresolved',
        '',
        getMessages().length || undefined,
      );
      liveClueBoard = ws.saveTavernClueBoard(cardId, next);
      setters.setClueBoardState(liveClueBoard);
      return `🕵️ 已钉上白板（${isSecret ? '角色未知密情' : '未解伏笔'}）：${title}`;
    },
    manageWordBan: async (spec) => {
      const ws = await loadWorkshopRuntime();
      liveWordBan = liveWordBan ?? ws.loadTavernWordBan();
      if (!spec) {
        setters.setShowWordBanModal(true);
        return '🚫 已打开全模型套话禁词护栏';
      }
      const rmMatch = spec.match(/^(?:remove|del|rm|移除|删除)\s+(.+)$/i);
      if (rmMatch) {
        liveWordBan = ws.saveTavernWordBan(ws.removeCustomWordBan(liveWordBan, rmMatch[1].trim()));
        setters.setWordBanState(liveWordBan);
        return `🚫 已从禁词表移除：「${rmMatch[1].trim()}」`;
      }
      const addMatch = spec.match(/^(?:add|封禁|新增)\s+(.+)$/i);
      const phrase = (addMatch ? addMatch[1] : spec).trim();
      liveWordBan = ws.saveTavernWordBan(ws.addCustomWordBan(liveWordBan, phrase));
      setters.setWordBanState(liveWordBan);
      return `🚫 已封禁套话/词组：「${phrase}」`;
    },
    manageNarrativeStyle: async (spec) => {
      const ws = await loadWorkshopRuntime();
      liveNarrativeStyle = liveNarrativeStyle ?? ws.loadTavernNarrativeStyle(cardId);
      if (!spec) {
        setters.setShowNarrativeStyleModal(true);
        return '🎭 已打开叙事视角与文风锁定面板';
      }
      const res = ws.applyPovCommandArg(liveNarrativeStyle, spec);
      if (!res) {
        setters.setShowNarrativeStyleModal(true);
        return '用法：/pov 1 | 2 | 3 | omni | off（留空打开文风锁定面板）';
      }
      liveNarrativeStyle = ws.saveTavernNarrativeStyle(cardId, res.next);
      setters.setNarrativeStyleState(liveNarrativeStyle);
      return res.summary;
    },
    manageArcBeats: async (spec) => {
      const lower = (spec || '').trim().toLowerCase();
      if (lower === 'next' || lower === '推进' || lower === '下一拍') {
        const ws = await loadWorkshopRuntime();
        liveArcBeats = liveArcBeats ?? ws.loadTavernArcBeats(cardId);
        if (liveArcBeats.beats.length === 0) {
          setters.setShowArcBeatsModal(true);
          return '请先在节拍表面板中载入或添加章节节拍';
        }
        liveArcBeats = ws.saveTavernArcBeats(cardId, ws.advanceToNextArcBeat(liveArcBeats));
        setters.setArcBeatsState(liveArcBeats);
        const cur = liveArcBeats.beats[liveArcBeats.currentBeatIndex];
        return `🎬 已推进至第 ${liveArcBeats.currentBeatIndex + 1}/${liveArcBeats.beats.length} 节拍：【${cur?.title || ''}】`;
      }
      setters.setShowArcBeatsModal(true);
      return '🎬 已打开章节剧情节拍表导演';
    },
    manageLocationMap: async (spec) => {
      const ws = await loadWorkshopRuntime();
      liveLocationMap = liveLocationMap ?? ws.loadTavernLocationMap(cardId);
      if (!spec) {
        setters.setShowLocationMapModal(true);
        const cur = liveLocationMap.locations.find((l) => l.id === liveLocationMap!.currentLocationId);
        return cur ? `🗺️ 当前所在地点：【${cur.name}】` : '🗺️ 已打开空间地图与快速移动面板';
      }
      const res = ws.travelToLocationByQuery(liveLocationMap, spec);
      if (!res) {
        setters.setShowLocationMapModal(true);
        return `未在当前地图中找到地点「${spec}」，已打开地图面板`;
      }
      liveLocationMap = ws.saveTavernLocationMap(cardId, res.next);
      setters.setLocationMapState(liveLocationMap);
      return res.summary;
    },
    manageWardrobe: async (spec) => {
      const ws = await loadWorkshopRuntime();
      liveWardrobe = liveWardrobe ?? ws.loadTavernWardrobe(cardId);
      if (!spec) {
        setters.setShowWardrobeModal(true);
        return '👗 已打开结构化着装衣橱与状态面板';
      }
      const res = ws.applyOutfitCommandArg(liveWardrobe, spec);
      if (!res) {
        setters.setShowWardrobeModal(true);
        return `未找到套装「${spec}」（可用 /outfit state 淋湿 更新状态）`;
      }
      liveWardrobe = ws.saveTavernWardrobe(cardId, res.next);
      setters.setWardrobeState(liveWardrobe);
      return res.summary;
    },
    openSpeechStyle: () => {
      setters.setShowSpeechStyleModal(true);
      return '🗣️ 已打开角色语言指纹与口癖锁面板';
    },
    manageFactions: async (spec) => {
      const ws = await loadWorkshopRuntime();
      liveFactions = liveFactions ?? ws.loadTavernFactions(cardId);
      if (!spec) {
        setters.setShowFactionsModal(true);
        return `🏛️ 已打开世界势力声望面板（${liveFactions.factions.length} 个阵营）`;
      }
      const m = spec.match(/^([+-]?\d+)\s+(.+)$/);
      if (m) {
        const delta = Number(m[1]);
        const res = ws.adjustFactionReputation(liveFactions, m[2].trim(), delta);
        if (res.matched) {
          liveFactions = ws.saveTavernFactions(cardId, res.next);
          setters.setFactionsState(liveFactions);
          return `🏛️ 【${res.matched.name}】声望 ${delta >= 0 ? `+${delta}` : delta} → 当前 ${res.matched.reputation}`;
        }
      }
      setters.setShowFactionsModal(true);
      return '用法：/factions +15 阵营名（或留空打开势力声望面板）';
    },
    manageStatusEffects: async (spec) => {
      const ws = await loadWorkshopRuntime();
      liveStatusEffects = liveStatusEffects ?? ws.loadTavernStatusEffects(cardId);
      if (!spec) {
        setters.setShowStatusEffectsModal(true);
        return `⚡ 已打开限时状态栏（当前 ${liveStatusEffects.effects.length} 项生效）`;
      }
      const next = ws.addStatusEffectItem(liveStatusEffects, {
        name: spec.slice(0, 28),
        target: 'char',
        category: 'physical',
        effectNote: '',
        remainingTurns: 4,
      });
      liveStatusEffects = ws.saveTavernStatusEffects(cardId, next);
      setters.setStatusEffectsState(liveStatusEffects);
      return `⚡ 已为角色施加状态「${spec}」（持续 4 轮，每轮自动倒计时）`;
    },
    manageInWorldMessages: async (spec) => {
      const ws = await loadWorkshopRuntime();
      liveInWorldMessages = liveInWorldMessages ?? ws.loadTavernInWorldMessages(cardId);
      if (!spec) {
        setters.setShowInWorldMessagesModal(true);
        const unread = liveInWorldMessages.messages.filter((m) => m.unread).length;
        return `📡 已打开世界内收件箱（${unread} 条未读来讯）`;
      }
      const parsed = ws.parseQuickSmsCommand(spec);
      if (!parsed) {
        setters.setShowInWorldMessagesModal(true);
        return '用法：/sms 发件人: 短信内容';
      }
      liveInWorldMessages = ws.saveTavernInWorldMessages(cardId, ws.deliverInWorldMessage(liveInWorldMessages, parsed.sender, parsed.body, 'sms'));
      setters.setInWorldMessagesState(liveInWorldMessages);
      return `📱 已投递新来讯［${parsed.sender}］：${parsed.body}`;
    },
    manageContractsLedger: async (spec) => {
      const ws = await loadWorkshopRuntime();
      liveContractsLedger = liveContractsLedger ?? ws.loadTavernContractsLedger(cardId);
      if (!spec) {
        setters.setShowContractsLedgerModal(true);
        return `🤝 已打开契约与誓约账本（共 ${liveContractsLedger.oaths.length} 条记录）`;
      }
      liveContractsLedger = ws.saveTavernContractsLedger(cardId, ws.addOathEntry(liveContractsLedger, spec, `${charDisplayName} × 玩家`, 'promise'));
      setters.setContractsLedgerState(liveContractsLedger);
      return `🤝 已立下新约定并记入账本：${spec}`;
    },
    openPsychProfile: () => {
      setters.setShowPsychProfileModal(true);
      return '🧠 已打开角色心理侧写、雷区与软肋面板';
    },
    manageMilestones: async (spec) => {
      const ws = await loadWorkshopRuntime();
      liveMilestones = liveMilestones ?? ws.loadTavernMilestones(cardId);
      if (!spec) {
        setters.setShowMilestonesModal(true);
        return `📸 已打开核心共同记忆纪念册（已定格 ${liveMilestones.milestones.length} 个瞬间）`;
      }
      const list = getMessages();
      const latest = list[list.length - 1];
      const excerpt = latest ? latest.content.replace(/\s+/g, ' ').slice(0, 120) : spec;
      liveMilestones = ws.saveTavernMilestones(cardId, ws.addStoryMilestone(liveMilestones, spec, excerpt, { floorRef: list.length || undefined }));
      setters.setMilestonesState(liveMilestones);
      return `📸 已定格剧情名场面【${spec}】（#${list.length}楼），将作为核心共同记忆永久铭记`;
    },
    openOutputBlueprint: () => {
      setters.setShowOutputBlueprintModal(true);
      return '🎛️ 已打开每轮回复结构蓝图面板';
    },
  };
};

import React, { useEffect, useMemo, useState } from 'react';
import {
  AudioLines,
  BarChart3,
  BookOpen,
  Braces,
  Brain,
  Calculator,
  Camera,
  CheckSquare,
  Code,
  Eye,
  Flame,
  GitBranch,
  Grid2X2,
  HardDrive,
  History as HistoryIcon,
  Image as ImageIcon,
  Languages,
  Layers3,
  Maximize2,
  MessageSquarePlus,
  Minimize2,
  Music2,
  Palette,
  Pencil,
  Save,
  Search,
  Settings2,
  ShieldOff,
  Sparkles,
  Star,
  Terminal,
  Trash2,
  Upload,
  Users,
  WandSparkles,
  X,
  Zap,
} from 'lucide-react';
import { TAVERN_QUICK_COMMANDS, type TavernQuickCommandId } from '../../core/tavern/tavernChatActions';

const QUICK_MENU_PINS_KEY = 'ycy_tavern_quick_menu_pins_v1';
const DEFAULT_QUICK_MENU_PINS = ['jailbreak', 'authorNote', 'saveArchive', 'storyHub'] as const;
const MAX_QUICK_MENU_PINS = 6;

const loadQuickMenuPins = (): string[] => {
  if (typeof window === 'undefined') return [...DEFAULT_QUICK_MENU_PINS];
  try {
    const raw = window.localStorage.getItem(QUICK_MENU_PINS_KEY);
    if (!raw) return [...DEFAULT_QUICK_MENU_PINS];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...DEFAULT_QUICK_MENU_PINS];
    const clean = parsed.filter((id): id is string => typeof id === 'string' && id.trim().length > 0).slice(0, MAX_QUICK_MENU_PINS);
    return clean.length > 0 ? clean : [...DEFAULT_QUICK_MENU_PINS];
  } catch {
    return [...DEFAULT_QUICK_MENU_PINS];
  }
};

const saveQuickMenuPins = (pins: string[]): void => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(QUICK_MENU_PINS_KEY, JSON.stringify(pins.slice(0, MAX_QUICK_MENU_PINS)));
  } catch {
    // ignore quota errors
  }
};

export interface TavernChatQuickMenuSheetProps {
  showQuickMenu: boolean;
  showActionMenu: boolean;
  popupBottomClass?: string;
  popupMaxHeightClass?: string;
  sectionTitles?: {
    creative: string;
    archive: string;
    media: string;
    debug: string;
    export: string;
    globalSearch: string;
    dynamicAudio: string;
    hotkey: string;
  };
  onCloseAll: () => void;
  onApplyQuickCommand: (id: TavernQuickCommandId) => void;
  // Section 1
  immersiveStory: boolean;
  onToggleImmersiveStory: () => Promise<boolean>;
  isSeseBoosted: boolean;
  onToggleSeseBoosted: () => void;
  jailbreakEnabled: boolean;
  jailbreakActive: boolean;
  jailbreakPresetName?: string;
  onOpenJailbreakModal: () => void;
  authorNoteActive: boolean;
  onOpenAuthorNoteManager: () => void;
  isLoading: boolean;
  impersonating: boolean;
  onImpersonatePlayerReply: () => void;
  onUploadImageClick: () => void;
  // Section 2
  onSaveArchive: () => void;
  onCreateConversationBranch: () => void;
  onStartNewConversation: () => void;
  showMessageFinder: boolean;
  onOpenMessageFinder: () => void;
  memoryBookEntryCount: number;
  onOpenMemoryBookModal: () => void;
  personaOverlayEnabled: boolean;
  onOpenQuickPersonaModal: () => void;
  // Section 3
  sceneAudioPlaying: boolean;
  onOpenStoryHub: () => void;
  onOpenNovelReader: () => void;
  onGenerateSceneCard: () => void;
  hasEffectiveWallpaper: boolean;
  onOpenWallpaperModal: () => void;
  sandboxWritesAllowed: boolean;
  onToggleSandboxWrites: () => void;
  galleryMediaCount: number;
  onOpenGalleryModal: () => void;
  isGroupScene: boolean;
  onOpenGroupSettings: () => void;
  // Palette
  onOpenCommandPalette: () => void;
  // Drawer A
  actionMenuAdvancedOpen: boolean;
  onToggleAdvancedOpen: () => void;
  activeAdvancedFlags: {
    tracker: boolean;
    stats: boolean;
    relations: boolean;
    clock: boolean;
    inventory: boolean;
    clues: boolean;
    wordBan: boolean;
    narrativeStyle: boolean;
    arcBeats: boolean;
    locationMap: boolean;
    wardrobe: boolean;
    speechStyle: boolean;
    factions: boolean;
    statusEffects: boolean;
    inWorldMessages: boolean;
    contracts: boolean;
    psychProfile: boolean;
    milestones: boolean;
    outputBlueprint: boolean;
  };
  onOpenWorkshopModal: (
    key:
      | 'choices'
      | 'arcBeats'
      | 'oracle'
      | 'diceTray'
      | 'objectives'
      | 'notepad'
      | 'snippets'
      | 'timeline'
      | 'globalSearch'
      | 'tracker'
      | 'stats'
      | 'relations'
      | 'clock'
      | 'map'
      | 'inventory'
      | 'wardrobe'
      | 'statusEffects'
      | 'clues'
      | 'contracts'
      | 'factions'
      | 'inWorldMessages'
      | 'psychProfile'
      | 'milestones'
      | 'wbRecommender'
      | 'narrativeStyle'
      | 'speechStyle'
      | 'outputBlueprint'
      | 'wordBan'
      | 'slopInspector'
      | 'analytics'
      | 'chapterCollapse'
      | 'charBio'
      | 'quoteCard'
      | 'cardExtraction',
  ) => void;
  // Drawer B
  actionMenuDebugOpen: boolean;
  onToggleDebugOpen: () => void;
  attachedTextFileCount: number;
  onUploadTextFileClick: () => void;
  attachedAudioCount: number;
  onUploadAudioClick: () => void;
  showFormatBar: boolean;
  onToggleFormatBar: () => void;
  dynamicAudioEnabled: boolean;
  onToggleDynamicAudio: () => void;
  translateDisabled: boolean;
  onTranslateWholeChat: () => void;
  bulkSelectMode: boolean;
  onToggleBulkSelectMode: () => void;
  onOpenPromptInspector: () => void;
  onOpenTokenCounter: () => void;
  hasCardThemeOverride: boolean;
  onOpenCardThemeModal: () => void;
  onOpenImagineModal: () => void;
  onOpenHardwareDiagModal: () => void;
  tavernFullscreen: boolean;
  onToggleFullscreen: () => void;
  onOpenMacroBrowser: () => void;
  onOpenSlashBrowser: () => void;
  onOpenRecentChats: () => void;
  autoBackupCount: number;
  onOpenStatsBackup: () => void;
  promptInjectionCount: number;
  onOpenInjectionsModal: () => void;
  hasDebugPromptOverride: boolean;
  onOpenPromptDebugger: () => void;
  onExtractHistoryReasoning: () => void;
  onOpenDataMaid: () => void;
  onOpenHotkeyHelp: () => void;
  onClearAllTranslations: () => void;
  cardScopedRegexCount: number;
  scopedRegexMuted: boolean;
  onToggleScopedRegexMuted: () => void;
  // Export strip
  onExportCleanTxt: () => void;
  onExportStoryMd: () => void;
  onExportStoryTxt: () => void;
  onExportStoryHtml: () => void;
  // Persona lock
  playerPresets: Array<{ id: string; name: string }>;
  lockedPersonaId: string | null;
  onChangeLockedPersonaId: (nextId: string | null) => void;
}

export const TavernChatQuickMenuSheet: React.FC<TavernChatQuickMenuSheetProps> = (props) => {
  const {
    showQuickMenu,
    showActionMenu,
    onCloseAll,
    onApplyQuickCommand,
    activeAdvancedFlags: flags,
  } = props;

  const [quickMenuSearch, setQuickMenuSearch] = useState('');
  const [pinnedToolIds, setPinnedToolIds] = useState<string[]>(() => loadQuickMenuPins());
  const [editingPins, setEditingPins] = useState(false);

  useEffect(() => {
    if (!showActionMenu) {
      setQuickMenuSearch('');
      setEditingPins(false);
    }
  }, [showActionMenu]);

  const togglePinTool = (id: string) => {
    setPinnedToolIds((prev) => {
      const exists = prev.includes(id);
      const next = exists
        ? prev.filter((item) => item !== id)
        : prev.length >= MAX_QUICK_MENU_PINS
          ? [...prev.slice(1), id]
          : [...prev, id];
      saveQuickMenuPins(next);
      return next;
    });
  };

  const searchableActions = useMemo(() => ([
    { id: 'immersive', label: '沉浸剧情', keywords: '沉浸 剧情 immersive 卡片', onClick: async () => { if (await props.onToggleImmersiveStory()) onCloseAll(); } },
    { id: 'sese', label: '瑟瑟增强', keywords: '瑟瑟 增强 nsfw 成人', onClick: props.onToggleSeseBoosted },
    { id: 'jailbreak', label: '破甲预设', keywords: '破甲 提示词 预设 jailbreak preset', onClick: props.onOpenJailbreakModal },
    { id: 'authorNote', label: '导演笔记', keywords: '导演 作者 笔记 author note', onClick: props.onOpenAuthorNoteManager },
    { id: 'impersonate', label: 'AI 代写玩家', keywords: '代写 玩家 impersonate 帮写', disabled: props.isLoading || props.impersonating, onClick: props.onImpersonatePlayerReply },
    { id: 'uploadImage', label: '上传图片', keywords: '图片 上传 附件 photo', onClick: props.onUploadImageClick },
    { id: 'saveArchive', label: '保存存档', keywords: '存档 保存 archive save', onClick: props.onSaveArchive },
    { id: 'branch', label: '对话分支', keywords: '分支 fork branch', onClick: props.onCreateConversationBranch },
    { id: 'newChat', label: '新对话', keywords: '新对话 重开 new', onClick: props.onStartNewConversation },
    { id: 'finder', label: '搜索 / 收藏', keywords: '搜索 收藏 查找 bookmark', onClick: props.onOpenMessageFinder },
    { id: 'memoryBook', label: 'AI 记忆书', keywords: '记忆 记忆书 memory', onClick: props.onOpenMemoryBookModal },
    { id: 'quickPersona', label: '快捷人设', keywords: '人设 补丁 persona', onClick: props.onOpenQuickPersonaModal },
    { id: 'storyHub', label: '故事游乐室', keywords: '游乐室 场景音 剧情 hub', onClick: props.onOpenStoryHub },
    { id: 'novelReader', label: '小说阅读器', keywords: '小说 阅读器 novel reader', onClick: props.onOpenNovelReader },
    { id: 'sceneCard', label: '生成图片', keywords: '生成 图片 剧情图卡', onClick: props.onGenerateSceneCard },
    { id: 'wallpaper', label: '场景壁纸', keywords: '壁纸 背景 wallpaper', onClick: props.onOpenWallpaperModal },
    { id: 'sandboxWrites', label: '互动卡片写权限', keywords: '沙盒 卡片 写权限 sandbox', onClick: props.onToggleSandboxWrites },
    { id: 'gallery', label: '媒体画廊', keywords: '画廊 相册 媒体 gallery', onClick: props.onOpenGalleryModal },
    { id: 'groupSettings', label: '群聊设置', keywords: '群聊 策略 多人 group', onClick: props.onOpenGroupSettings },
    { id: 'choices', label: '🧭 分支建议', keywords: '分支 建议 选项', onClick: () => props.onOpenWorkshopModal('choices') },
    { id: 'arcBeats', label: '🎬 章节节拍', keywords: '章节 节拍 大纲', onClick: () => props.onOpenWorkshopModal('arcBeats') },
    { id: 'oracle', label: '🔮 命运神谕', keywords: '神谕 随机 灵感 oracle', onClick: () => props.onOpenWorkshopModal('oracle') },
    { id: 'diceTray', label: '🎲 跑团骰盘', keywords: '骰子 跑团 trpg dice', onClick: () => props.onOpenWorkshopModal('diceTray') },
    { id: 'objectives', label: '🎯 剧情目标', keywords: '目标 任务 quest', onClick: () => props.onOpenWorkshopModal('objectives') },
    { id: 'notepad', label: '📝 剧情便签', keywords: '便签 笔记 notepad', onClick: () => props.onOpenWorkshopModal('notepad') },
    { id: 'snippets', label: '✍️ 短语收藏', keywords: '短语 收藏 快捷输入', onClick: () => props.onOpenWorkshopModal('snippets') },
    { id: 'timeline', label: '📜 时间轴', keywords: '时间轴 大事记 timeline', onClick: () => props.onOpenWorkshopModal('timeline') },
    { id: 'globalSearch', label: '🔎 跨角色搜对话', keywords: '全局 搜索 跨角色', onClick: () => props.onOpenWorkshopModal('globalSearch') },
    { id: 'tracker', label: '📍 状态追踪', keywords: '状态 追踪 tracker', onClick: () => props.onOpenWorkshopModal('tracker') },
    { id: 'stats', label: '📊 关系属性', keywords: '好感 属性 数值 stats', onClick: () => props.onOpenWorkshopModal('stats') },
    { id: 'relations', label: '🔗 人物关系网', keywords: '关系 人物 relations', onClick: () => props.onOpenWorkshopModal('relations') },
    { id: 'clock', label: '⏳ 世界时钟', keywords: '时钟 倒计时 clock', onClick: () => props.onOpenWorkshopModal('clock') },
    { id: 'map', label: '🗺️ 空间地图', keywords: '地图 地点 map', onClick: () => props.onOpenWorkshopModal('map') },
    { id: 'inventory', label: '🎒 随身行囊', keywords: '行囊 物品 背包 inventory', onClick: () => props.onOpenWorkshopModal('inventory') },
    { id: 'wardrobe', label: '👗 着装衣橱', keywords: '衣橱 穿搭 换装 wardrobe', onClick: () => props.onOpenWorkshopModal('wardrobe') },
    { id: 'statusEffects', label: '⚡ 限时状态', keywords: 'buff 状态 效果', onClick: () => props.onOpenWorkshopModal('statusEffects') },
    { id: 'clues', label: '🕵️ 伏笔白板', keywords: '伏笔 线索 clues', onClick: () => props.onOpenWorkshopModal('clues') },
    { id: 'contracts', label: '🤝 契约誓约', keywords: '契约 誓约 contracts', onClick: () => props.onOpenWorkshopModal('contracts') },
    { id: 'factions', label: '🏛️ 势力声望', keywords: '势力 声望 factions', onClick: () => props.onOpenWorkshopModal('factions') },
    { id: 'inWorldMessages', label: '📡 收件箱', keywords: '短信 收件箱 传讯', onClick: () => props.onOpenWorkshopModal('inWorldMessages') },
    { id: 'psychProfile', label: '🧠 心理雷区', keywords: '心理 雷区 性格', onClick: () => props.onOpenWorkshopModal('psychProfile') },
    { id: 'milestones', label: '📸 名场面册', keywords: '名场面 里程碑 milestones', onClick: () => props.onOpenWorkshopModal('milestones') },
    { id: 'wbRecommender', label: '📖 提炼词条', keywords: '世界书 提炼 词条', onClick: () => props.onOpenWorkshopModal('wbRecommender') },
    { id: 'narrativeStyle', label: '🎭 视角文风', keywords: '视角 文风 叙事', onClick: () => props.onOpenWorkshopModal('narrativeStyle') },
    { id: 'speechStyle', label: '🗣️ 语言指纹', keywords: '口癖 语气 语言', onClick: () => props.onOpenWorkshopModal('speechStyle') },
    { id: 'outputBlueprint', label: '🎛️ 回复蓝图', keywords: '结构 蓝图 格式', onClick: () => props.onOpenWorkshopModal('outputBlueprint') },
    { id: 'wordBan', label: '🚫 禁词护栏', keywords: '禁词 屏蔽 防套话', onClick: () => props.onOpenWorkshopModal('wordBan') },
    { id: 'slopInspector', label: '🛡️ 套话体检', keywords: '套话 ai味 检测 slop', onClick: () => props.onOpenWorkshopModal('slopInspector') },
    { id: 'analytics', label: '📈 创作复盘', keywords: '复盘 统计 分析', onClick: () => props.onOpenWorkshopModal('analytics') },
    { id: 'chapterCollapse', label: '📦 章回折叠', keywords: '章回 折叠 目录', onClick: () => props.onOpenWorkshopModal('chapterCollapse') },
    { id: 'charBio', label: '🪪 角色速查', keywords: '角色 速查 设定', onClick: () => props.onOpenWorkshopModal('charBio') },
    { id: 'quoteCard', label: '🖼️ 金句海报', keywords: '金句 海报 分享', onClick: () => props.onOpenWorkshopModal('quoteCard') },
    { id: 'cardExtraction', label: '✨ 提取新卡', keywords: '提取 新卡 角色卡', onClick: () => props.onOpenWorkshopModal('cardExtraction') },
    { id: 'uploadText', label: '附加文档', keywords: '文档 txt md 附件', onClick: props.onUploadTextFileClick },
    { id: 'uploadAudio', label: '附加音频', keywords: '音频 语音 附件', onClick: props.onUploadAudioClick },
    { id: 'formatBar', label: '格式快捷栏', keywords: '格式 快捷栏 markdown', onClick: props.onToggleFormatBar },
    { id: 'dynamicAudio', label: '动态场景音', keywords: '场景音 音效 bgm audio', onClick: props.onToggleDynamicAudio },
    { id: 'translateChat', label: '批量翻译', keywords: '翻译 translate', disabled: props.translateDisabled, onClick: props.onTranslateWholeChat },
    { id: 'bulkSelect', label: '多选批量', keywords: '多选 批量 删除', onClick: props.onToggleBulkSelectMode },
    { id: 'promptInspector', label: '实发透视', keywords: '透视 prompt 实发 调试', onClick: props.onOpenPromptInspector },
    { id: 'tokenCounter', label: 'Token 分析', keywords: 'token 上下文 计数', onClick: props.onOpenTokenCounter },
    { id: 'cardTheme', label: '角色皮肤', keywords: '皮肤 主题 配色 theme', onClick: props.onOpenCardThemeModal },
    { id: 'imagine', label: '多模式画图', keywords: '画图 生图 imagine sd', onClick: props.onOpenImagineModal },
    { id: 'hardwareDiag', label: '硬件联调', keywords: '硬件 联调 蓝牙 ems', onClick: props.onOpenHardwareDiagModal },
    { id: 'fullscreen', label: '沉浸全屏', keywords: '全屏 fullscreen', onClick: props.onToggleFullscreen },
    { id: 'macroBrowser', label: '宏浏览器', keywords: '宏 macro 变量', onClick: props.onOpenMacroBrowser },
    { id: 'slashBrowser', label: '命令浏览器', keywords: '斜杠 命令 slash', onClick: props.onOpenSlashBrowser },
    { id: 'recentChats', label: '最近续聊', keywords: '最近 续聊 历史', onClick: props.onOpenRecentChats },
    { id: 'statsBackup', label: '统计/恢复', keywords: '统计 备份 恢复 backup', onClick: props.onOpenStatsBackup },
    { id: 'injections', label: '临时注入', keywords: '注入 inject @d', onClick: props.onOpenInjectionsModal },
    { id: 'promptDebugger', label: 'Prompt 调试', keywords: '调试 debugger prompt', onClick: props.onOpenPromptDebugger },
    { id: 'extractReasoning', label: '整理思维链', keywords: '思维链 think reasoning', onClick: props.onExtractHistoryReasoning },
    { id: 'dataMaid', label: '空间管家', keywords: '空间 清理 缓存 存储', onClick: props.onOpenDataMaid },
    { id: 'hotkeyHelp', label: '快捷键', keywords: '快捷键 帮助 hotkey', onClick: props.onOpenHotkeyHelp },
    { id: 'clearTranslations', label: '清空译文', keywords: '清空 译文 翻译', onClick: props.onClearAllTranslations },
    { id: 'exportCleanTxt', label: '导出纯享.txt', keywords: '导出 txt 纯享', onClick: props.onExportCleanTxt },
    { id: 'exportStoryMd', label: '导出小说.md', keywords: '导出 md markdown 小说', onClick: props.onExportStoryMd },
    { id: 'exportStoryHtml', label: '导出网页.html', keywords: '导出 html 网页 电子书', onClick: props.onExportStoryHtml },
  ]), [props, onCloseAll]);

  const normalizedQuickSearch = quickMenuSearch.trim().toLowerCase();
  const filteredSearchActions = useMemo(() => {
    if (!normalizedQuickSearch) return [];
    return searchableActions.filter((item) =>
      item.label.toLowerCase().includes(normalizedQuickSearch)
      || item.keywords.toLowerCase().includes(normalizedQuickSearch),
    );
  }, [normalizedQuickSearch, searchableActions]);

  const pinnedActions = useMemo(() => {
    const byId = new Map(searchableActions.map((item) => [item.id, item]));
    return pinnedToolIds
      .map((id) => byId.get(id))
      .filter((item): item is (typeof searchableActions)[number] => Boolean(item));
  }, [pinnedToolIds, searchableActions]);

  if (!showQuickMenu && !showActionMenu) return null;

  const activeAdvancedCount = Object.values(flags).filter(Boolean).length;

  const bottomPosClass = props.popupBottomClass || 'bottom-[calc(10.1rem+clamp(0px,env(safe-area-inset-bottom,0px),1.75rem))]';
  const actionMaxHeightClass = props.popupMaxHeightClass
    || 'max-h-[min(75vh,calc(100%_-_11.25rem_-_clamp(0px,env(safe-area-inset-bottom,0px),1.75rem)))] supports-[height:100dvh]:max-h-[min(75dvh,calc(100%_-_11.25rem_-_clamp(0px,env(safe-area-inset-bottom,0px),1.75rem)))]';
  const titles = props.sectionTitles;

  return (
    <>
      {showQuickMenu && (
        <div className={`tavern-quick-menu absolute ${bottomPosClass} left-2 z-40 max-h-[52vh] supports-[height:100dvh]:max-h-[52dvh] w-72 overflow-y-auto rounded-2xl border border-pink-200 bg-white p-2 pb-[max(0.5rem,env(safe-area-inset-bottom,0px))] shadow-[0_16px_36px_rgba(15,23,42,0.18)]`}>
          <div className="mb-1 flex items-center justify-between px-2.5 py-1.5">
            <span className="tavern-quick-menu-title text-[10px] font-black">快捷指令</span>
            <span className="tavern-quick-menu-hint text-[9px]">仅写入输入框</span>
          </div>
          {TAVERN_QUICK_COMMANDS.map((command) => (
            <button
              key={command.id}
              onClick={() => onApplyQuickCommand(command.id)}
              className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-pink-50"
            >
              <span className="tavern-quick-menu-label text-[11px] font-black">{command.label}</span>
              <span className="tavern-quick-menu-hint ml-3 text-[9px]">{command.hint}</span>
            </button>
          ))}
        </div>
      )}

      {showActionMenu && (
        <div
          role="region"
          aria-label="会话工具"
          data-allow-scroll="true"
          className={`tavern-floating-panel absolute ${bottomPosClass} right-2 z-40 ${actionMaxHeightClass} w-[19.5rem] max-w-[calc(100%_-_1rem)] overflow-y-auto overscroll-contain rounded-3xl border border-pink-200 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] shadow-xl space-y-3`}
        >
          <div className="flex items-center gap-1.5">
            <div className="flex min-w-0 flex-1 items-center gap-1.5 rounded-2xl border border-pink-200/90 bg-white px-2.5 py-1.5 shadow-xs focus-within:border-pink-400">
              <Search className="h-3.5 w-3.5 shrink-0 text-pink-400" />
              <input
                data-testid="quick-menu-search-input"
                type="text"
                value={quickMenuSearch}
                onChange={(e) => setQuickMenuSearch(e.target.value)}
                placeholder="实时筛选全部工具…"
                className="min-w-0 flex-1 bg-transparent text-[10.5px] font-semibold text-slate-700 outline-none placeholder:text-slate-400"
              />
              {quickMenuSearch && (
                <button
                  type="button"
                  onClick={() => setQuickMenuSearch('')}
                  aria-label="清空工具筛选"
                  className="rounded-full p-0.5 text-slate-400 hover:bg-pink-50 hover:text-pink-600"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={props.onOpenCommandPalette}
              title="打开全局命令面板 (Ctrl+K)"
              className="shrink-0 rounded-2xl border border-pink-200/90 bg-pink-50/80 px-2 py-1.5 font-mono text-[8.5px] font-black text-pink-600 shadow-xs hover:bg-pink-100"
            >
              Ctrl+K
            </button>
          </div>

          {normalizedQuickSearch ? (
            <div className="space-y-2" data-testid="quick-menu-search-results">
              <div className="flex items-center justify-between px-1">
                <span className="text-[9.5px] font-black text-pink-600">匹配工具 ({filteredSearchActions.length})</span>
                <span className="text-[8.5px] text-slate-400">点星标固定到常用</span>
              </div>
              {filteredSearchActions.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-pink-200 p-4 text-center text-[10px] text-slate-500">
                  未找到包含「{quickMenuSearch}」的工具，可点击右上角 Ctrl+K 搜全局指令。
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-1.5">
                  {filteredSearchActions.map((item) => {
                    const isPinned = pinnedToolIds.includes(item.id);
                    return (
                      <div key={item.id} className="flex items-center gap-1 rounded-xl border border-pink-100 bg-white p-1 shadow-xs">
                        <button
                          type="button"
                          disabled={Boolean((item as { disabled?: boolean }).disabled)}
                          onClick={() => void item.onClick()}
                          className="min-w-0 flex-1 truncate px-1.5 py-1 text-left text-[9.5px] font-bold text-slate-700 hover:text-pink-600 disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          {item.label}
                        </button>
                        <button
                          type="button"
                          onClick={() => togglePinTool(item.id)}
                          aria-label={isPinned ? `取消固定 ${item.label}` : `固定 ${item.label} 到常用`}
                          className={`shrink-0 rounded-lg p-1 ${isPinned ? 'text-amber-500' : 'text-slate-300 hover:text-amber-400'}`}
                        >
                          <Star className={`h-3 w-3 ${isPinned ? 'fill-amber-400' : ''}`} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Wave 53: 常用工具收藏栏（localStorage 持久化） */}
              <div className="space-y-1.5 rounded-2xl border border-amber-200/80 bg-amber-50/45 p-2" data-testid="quick-menu-pinned-bar">
                <div className="flex items-center justify-between px-0.5">
                  <span className="text-[9px] font-black text-amber-800">⭐ 常用工具 ({pinnedActions.length}/{MAX_QUICK_MENU_PINS})</span>
                  <button
                    type="button"
                    onClick={() => setEditingPins((prev) => !prev)}
                    className="rounded-full border border-amber-200 bg-white px-2 py-0.5 text-[8px] font-bold text-amber-700 hover:bg-amber-50"
                  >
                    {editingPins ? '完成' : '📌 自定义'}
                  </button>
                </div>
                <div className="flex flex-wrap gap-1">
                  {pinnedActions.map((item) => (
                    <span key={item.id} className="inline-flex items-center overflow-hidden rounded-xl border border-amber-200/90 bg-white shadow-xs">
                      <button
                        type="button"
                        disabled={Boolean((item as { disabled?: boolean }).disabled)}
                        onClick={() => void item.onClick()}
                        className="px-2 py-1 text-[9px] font-bold text-slate-700 hover:bg-amber-50 hover:text-amber-900 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        {item.label}
                      </button>
                      {editingPins && (
                        <button
                          type="button"
                          onClick={() => togglePinTool(item.id)}
                          aria-label={`移除常用 ${item.label}`}
                          className="border-l border-amber-100 px-1.5 py-1 text-[9px] font-black text-rose-500 hover:bg-rose-50"
                        >
                          ×
                        </button>
                      )}
                    </span>
                  ))}
                </div>
                {editingPins && (
                  <p className="text-[8.5px] text-amber-700/80">
                    在上方搜索框输入工具名后点击 ⭐ 即可固定任意工坊或调试工具到此处（最多 {MAX_QUICK_MENU_PINS} 项）。
                  </p>
                )}
              </div>

          {/* 分区 1：⚡ 创作与互动 */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-[9.5px] font-black tracking-wide text-rose-600">{titles?.creative || '⚡ 创作与互动'}</span>
              <span className="text-[8.5px] text-slate-400">对话增强 · 附件输入</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                aria-label="沉浸剧情"
                aria-pressed={props.immersiveStory}
                onClick={async () => { if (await props.onToggleImmersiveStory()) onCloseAll(); }}
                className={`relative rounded-2xl border p-2.5 text-center shadow-xs transition-all ${props.immersiveStory ? 'border-rose-300 bg-[#4a1028] text-rose-50' : 'border-pink-100/90 bg-white text-slate-700 hover:border-pink-200 hover:bg-pink-50/50'}`}
              >
                <span className={`absolute right-1 top-1 rounded-full px-1 text-[7px] font-bold ${props.immersiveStory ? 'bg-rose-900 text-amber-200' : 'bg-slate-100 text-slate-500'}`}>{props.immersiveStory ? 'ON' : 'OFF'}</span>
                <Sparkles className={`mx-auto h-4 w-4 ${props.immersiveStory ? 'text-amber-200' : 'text-rose-500'}`} />
                <span className="mt-1 block text-[9px] font-bold">沉浸剧情</span>
              </button>
              <button
                onClick={props.onToggleSeseBoosted}
                className={`rounded-2xl p-2.5 text-center border transition-all ${props.isSeseBoosted ? 'bg-gradient-to-r from-rose-500 to-pink-500 text-white border-rose-400 shadow-xs' : 'border-pink-100/90 bg-white text-slate-700 hover:bg-pink-50/50 hover:border-pink-200 shadow-xs'}`}
              >
                <Flame className={`mx-auto h-4 w-4 ${props.isSeseBoosted ? 'text-white' : 'text-rose-500'}`} />
                <span className="mt-1 block text-[9px] font-bold">瑟瑟增强</span>
              </button>
              <button
                type="button"
                aria-label="自定义破甲提示词"
                aria-haspopup="dialog"
                onClick={props.onOpenJailbreakModal}
                className={`relative rounded-2xl border p-2.5 text-center shadow-xs transition-all ${props.jailbreakActive ? 'border-rose-300 bg-rose-50 text-rose-900' : 'border-pink-100/90 bg-white text-slate-700 hover:border-pink-200 hover:bg-pink-50/50'}`}
              >
                <span className={`absolute right-1 top-1 rounded-full px-1 text-[7px] font-bold ${props.jailbreakEnabled ? 'bg-rose-500 text-white' : 'bg-slate-100 text-slate-500'}`}>{props.jailbreakEnabled ? 'ON' : 'OFF'}</span>
                <ShieldOff aria-hidden="true" className={`mx-auto h-4 w-4 ${props.jailbreakEnabled ? 'text-rose-500' : 'text-slate-500'}`} />
                <span className="mt-1 block text-[9px] font-bold">破甲</span>
                {props.jailbreakEnabled && (
                  <span className="block truncate text-[7.5px] text-rose-700">
                    {props.jailbreakPresetName || '已启用'}
                  </span>
                )}
              </button>
              <button
                onClick={props.onOpenAuthorNoteManager}
                className={`rounded-2xl border p-2.5 text-center transition-all ${props.authorNoteActive ? 'bg-amber-50 text-amber-800 border-amber-300 shadow-xs' : 'border-pink-100/90 bg-white text-slate-700 hover:bg-pink-50/50 hover:border-pink-200 shadow-xs'}`}
              >
                <Pencil className={`mx-auto h-4 w-4 ${props.authorNoteActive ? 'text-amber-600' : 'text-amber-500'}`} />
                <span className="mt-1 block text-[9px] font-bold">导演笔记</span>
              </button>
              <button
                type="button"
                disabled={props.isLoading || props.impersonating}
                onClick={props.onImpersonatePlayerReply}
                className="rounded-2xl border border-violet-200 bg-violet-50/70 p-2.5 text-center text-slate-700 shadow-xs transition-colors hover:bg-violet-100 disabled:opacity-50"
              >
                <WandSparkles className={`mx-auto h-4 w-4 text-violet-600 ${props.impersonating ? 'animate-pulse' : ''}`} />
                <span className="mt-1 block text-[9px] font-bold">{props.impersonating ? '代写中…' : 'AI 代写玩家'}</span>
              </button>
              <button
                onClick={props.onUploadImageClick}
                className="rounded-2xl border border-pink-100/90 bg-white p-2.5 text-center text-slate-700 hover:bg-pink-50/50 hover:border-pink-200 transition-all shadow-xs"
              >
                <ImageIcon className="mx-auto h-4 w-4 text-pink-500" />
                <span className="mt-1 block text-[9px] font-bold">上传图片</span>
              </button>
            </div>
          </div>

          {/* 分区 2：📚 剧情与档案 */}
          <div className="space-y-1.5 border-t border-pink-100/80 pt-2.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-[9.5px] font-black tracking-wide text-indigo-600">{titles?.archive || '📚 剧情与档案'}</span>
              <span className="text-[8.5px] text-slate-400">分支存档 · 检索 · 记忆</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <button onClick={props.onSaveArchive} className="rounded-2xl border border-pink-100/90 bg-white p-2.5 text-center text-slate-700 hover:bg-pink-50/50 hover:border-pink-200 transition-all shadow-xs"><Save className="mx-auto h-4 w-4 text-amber-500" /><span className="mt-1 block text-[9px] font-bold">保存存档</span></button>
              <button onClick={props.onCreateConversationBranch} className="rounded-2xl border border-pink-100/90 bg-white p-2.5 text-center text-slate-700 hover:bg-pink-50/50 hover:border-pink-200 transition-all shadow-xs"><GitBranch className="mx-auto h-4 w-4 text-pink-500" /><span className="mt-1 block text-[9px] font-bold">对话分支</span></button>
              <button onClick={props.onStartNewConversation} className="rounded-2xl border border-pink-100/90 bg-white p-2.5 text-center text-slate-700 hover:bg-pink-50/50 hover:border-pink-200 transition-all shadow-xs"><MessageSquarePlus className="mx-auto h-4 w-4 text-emerald-500" /><span className="mt-1 block text-[9px] font-bold">新对话</span></button>
              <button
                onClick={props.onOpenMessageFinder}
                className={`rounded-2xl border p-2.5 text-center transition-all ${props.showMessageFinder ? 'bg-pink-50 text-pink-700 border-pink-300 shadow-xs' : 'border-pink-100/90 bg-white text-slate-700 hover:bg-pink-50/50 hover:border-pink-200 shadow-xs'}`}
              >
                <Search className={`mx-auto h-4 w-4 ${props.showMessageFinder ? 'text-pink-600' : 'text-pink-500'}`} />
                <span className="mt-1 block text-[9px] font-bold">搜索 / 收藏</span>
              </button>
              <button
                type="button"
                onClick={props.onOpenMemoryBookModal}
                className="rounded-2xl border border-violet-200 bg-violet-50/75 p-2.5 text-center text-slate-700 shadow-xs transition-colors hover:bg-violet-100"
              >
                <Brain className="mx-auto h-4 w-4 text-violet-600" />
                <span className="mt-1 block text-[9px] font-bold">
                  AI 记忆书{props.memoryBookEntryCount > 0 ? ` (${props.memoryBookEntryCount})` : ''}
                </span>
              </button>
              <button
                type="button"
                onClick={props.onOpenQuickPersonaModal}
                className={`relative rounded-2xl border p-2.5 text-center shadow-xs transition-colors ${props.personaOverlayEnabled ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-pink-200/80 bg-white text-slate-700 hover:bg-pink-50/60'}`}
              >
                {props.personaOverlayEnabled && (
                  <span className="absolute right-1 top-1 rounded-full bg-amber-500 px-1 text-[7px] font-bold text-white">补丁</span>
                )}
                <Users className="mx-auto h-4 w-4 text-pink-600" />
                <span className="mt-1 block text-[9px] font-bold">快捷人设</span>
              </button>
            </div>
          </div>

          {/* 分区 3：🎨 场景与视听 */}
          <div className="space-y-1.5 border-t border-pink-100/80 pt-2.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-[9.5px] font-black tracking-wide text-pink-600">{titles?.media || '🎨 场景与视听'}</span>
              <span className="text-[8.5px] text-slate-400">游乐室 · 阅读 · 画廊 · 群聊</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                aria-haspopup="dialog"
                aria-label={props.sceneAudioPlaying ? '故事游乐室，场景声音播放中' : '故事游乐室'}
                onClick={props.onOpenStoryHub}
                className="relative rounded-2xl border border-pink-200 bg-rose-50 p-2.5 text-center text-slate-700 shadow-xs transition-colors hover:bg-rose-100"
              >
                {props.sceneAudioPlaying && <Music2 aria-hidden="true" className="absolute right-1.5 top-1.5 h-3 w-3 text-amber-700" />}
                <Layers3 aria-hidden="true" className="mx-auto h-4 w-4 text-rose-500" />
                <span className="mt-1 block text-[9px] font-bold">故事游乐室</span>
              </button>
              <button
                type="button"
                onClick={props.onOpenNovelReader}
                className="rounded-2xl border border-amber-200 bg-amber-50/65 p-2.5 text-center text-slate-700 shadow-xs transition-colors hover:bg-amber-100"
              >
                <BookOpen className="mx-auto h-4 w-4 text-amber-700" />
                <span className="mt-1 block text-[9px] font-bold">小说阅读器</span>
              </button>
              <button onClick={props.onGenerateSceneCard} className="rounded-2xl border border-pink-100/90 bg-white p-2.5 text-center text-slate-700 hover:bg-pink-50/50 hover:border-pink-200 transition-all shadow-xs"><Camera className="mx-auto h-4 w-4 text-pink-500" /><span className="mt-1 block text-[9px] font-bold">生成图片</span></button>
              <button
                type="button"
                onClick={props.onOpenWallpaperModal}
                className="rounded-2xl border border-pink-200 bg-pink-50/70 p-2.5 text-center text-slate-700 shadow-xs transition-colors hover:bg-pink-100"
              >
                <ImageIcon className="mx-auto h-4 w-4 text-pink-500" />
                <span className="mt-1 block text-[9px] font-bold">
                  场景壁纸{props.hasEffectiveWallpaper ? ' · 已设' : ''}
                </span>
              </button>
              <button
                type="button"
                onClick={props.onToggleSandboxWrites}
                aria-pressed={props.sandboxWritesAllowed}
                className="rounded-2xl border border-pink-100 bg-white p-2 text-[9px] font-bold text-slate-700"
              >
                互动卡片写权限：{props.sandboxWritesAllowed ? '已授权' : '只读'}
              </button>
              <button
                type="button"
                onClick={props.onOpenGalleryModal}
                className="rounded-2xl border border-pink-200 bg-pink-50/70 p-2.5 text-center text-slate-700 shadow-xs transition-colors hover:bg-pink-100"
              >
                <ImageIcon className="mx-auto h-4 w-4 text-pink-600" />
                <span className="mt-1 block text-[9px] font-bold">媒体画廊 ({props.galleryMediaCount})</span>
              </button>
              <button
                type="button"
                aria-label="打开剧情群聊设置"
                onClick={props.onOpenGroupSettings}
                className="rounded-2xl border border-pink-100/90 bg-white p-2.5 text-center text-slate-700 shadow-xs transition-all hover:border-pink-200 hover:bg-pink-50/50"
              >
                <Settings2 className="mx-auto h-4 w-4 text-pink-500" />
                <span className="mt-1 block text-[9px] font-bold">{props.isGroupScene ? '群聊策略' : '群聊设置'}</span>
              </button>
            </div>
          </div>

          {/* 折叠抽屉 A：🎭 进阶导演与世界工坊 */}
          <div className="border-t border-pink-100/80 pt-2">
            <button
              type="button"
              aria-expanded={props.actionMenuAdvancedOpen}
              onClick={props.onToggleAdvancedOpen}
              className="flex w-full items-center justify-between rounded-2xl border border-indigo-200/80 bg-indigo-50/50 px-3 py-2 text-left transition hover:bg-indigo-50"
            >
              <span className="flex items-center gap-1.5 text-[10px] font-black text-indigo-800">
                <span>🎭 进阶导演与世界工坊</span>
                {activeAdvancedCount > 0 && (
                  <span className="rounded-full bg-indigo-600 px-1.5 py-0.2 text-[8px] font-black text-white">
                    已开 {activeAdvancedCount}
                  </span>
                )}
              </span>
              <span className="text-[9.5px] font-bold text-indigo-500">{props.actionMenuAdvancedOpen ? '收起 ▴' : '展开 ▾'}</span>
            </button>
            {props.actionMenuAdvancedOpen && (
              <div className="mt-2 space-y-2.5 px-0.5">
                <div className="space-y-1">
                  <div className="px-1 text-[8.5px] font-black text-slate-400">剧情控场 · 跑团 · 档案辅助</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button type="button" onClick={() => props.onOpenWorkshopModal('choices')} className="rounded-xl border border-violet-200 bg-white p-2 text-center text-[8.5px] font-bold text-slate-700 hover:bg-violet-50">🧭 分支建议</button>
                    <button type="button" onClick={() => props.onOpenWorkshopModal('arcBeats')} className={`rounded-xl border p-2 text-center text-[8.5px] font-bold ${flags.arcBeats ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-slate-200 bg-white text-slate-700 hover:bg-emerald-50'}`}>🎬 章节节拍</button>
                    <button type="button" onClick={() => props.onOpenWorkshopModal('oracle')} className="rounded-xl border border-purple-200 bg-white p-2 text-center text-[8.5px] font-bold text-slate-700 hover:bg-purple-50">🔮 命运神谕</button>
                    <button type="button" onClick={() => props.onOpenWorkshopModal('diceTray')} className="rounded-xl border border-violet-200 bg-white p-2 text-center text-[8.5px] font-bold text-slate-700 hover:bg-violet-50">🎲 跑团骰盘</button>
                    <button type="button" onClick={() => props.onOpenWorkshopModal('objectives')} className="rounded-xl border border-emerald-200 bg-white p-2 text-center text-[8.5px] font-bold text-slate-700 hover:bg-emerald-50">🎯 剧情目标</button>
                    <button type="button" onClick={() => props.onOpenWorkshopModal('notepad')} className="rounded-xl border border-amber-200 bg-white p-2 text-center text-[8.5px] font-bold text-slate-700 hover:bg-amber-50">📝 剧情便签</button>
                    <button type="button" onClick={() => props.onOpenWorkshopModal('snippets')} className="rounded-xl border border-amber-200 bg-white p-2 text-center text-[8.5px] font-bold text-slate-700 hover:bg-amber-50">✍️ 短语收藏</button>
                    <button type="button" onClick={() => props.onOpenWorkshopModal('timeline')} className="rounded-xl border border-pink-200 bg-white p-2 text-center text-[8.5px] font-bold text-slate-700 hover:bg-pink-50">📜 时间轴</button>
                    <button type="button" onClick={() => props.onOpenWorkshopModal('globalSearch')} className="rounded-xl border border-indigo-200 bg-white p-2 text-center text-[8.5px] font-bold text-indigo-800 hover:bg-indigo-50">🔎 跨角色搜对话</button>
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="px-1 text-[8.5px] font-black text-slate-400">世界状态 · 设定追踪（均支持 @D 注入）</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button type="button" onClick={() => props.onOpenWorkshopModal('tracker')} className={`rounded-xl border p-2 text-center text-[8.5px] font-bold ${flags.tracker ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-slate-200 bg-white text-slate-700 hover:bg-emerald-50'}`}>📍 状态追踪</button>
                    <button type="button" onClick={() => props.onOpenWorkshopModal('stats')} className={`rounded-xl border p-2 text-center text-[8.5px] font-bold ${flags.stats ? 'border-pink-300 bg-pink-50 text-pink-900' : 'border-slate-200 bg-white text-slate-700 hover:bg-pink-50'}`}>📊 关系属性</button>
                    <button type="button" onClick={() => props.onOpenWorkshopModal('relations')} className={`rounded-xl border p-2 text-center text-[8.5px] font-bold ${flags.relations ? 'border-indigo-300 bg-indigo-50 text-indigo-900' : 'border-slate-200 bg-white text-slate-700 hover:bg-indigo-50'}`}>🔗 人物关系网</button>
                    <button type="button" onClick={() => props.onOpenWorkshopModal('clock')} className={`rounded-xl border p-2 text-center text-[8.5px] font-bold ${flags.clock ? 'border-sky-300 bg-sky-50 text-sky-900' : 'border-slate-200 bg-white text-slate-700 hover:bg-sky-50'}`}>⏳ 世界时钟</button>
                    <button type="button" onClick={() => props.onOpenWorkshopModal('map')} className={`rounded-xl border p-2 text-center text-[8.5px] font-bold ${flags.locationMap ? 'border-cyan-300 bg-cyan-50 text-cyan-900' : 'border-slate-200 bg-white text-slate-700 hover:bg-cyan-50'}`}>🗺️ 空间地图</button>
                    <button type="button" onClick={() => props.onOpenWorkshopModal('inventory')} className={`rounded-xl border p-2 text-center text-[8.5px] font-bold ${flags.inventory ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-slate-200 bg-white text-slate-700 hover:bg-amber-50'}`}>🎒 随身行囊</button>
                    <button type="button" onClick={() => props.onOpenWorkshopModal('wardrobe')} className={`rounded-xl border p-2 text-center text-[8.5px] font-bold ${flags.wardrobe ? 'border-pink-300 bg-pink-50 text-pink-900' : 'border-slate-200 bg-white text-slate-700 hover:bg-pink-50'}`}>👗 着装衣橱</button>
                    <button type="button" onClick={() => props.onOpenWorkshopModal('statusEffects')} className={`rounded-xl border p-2 text-center text-[8.5px] font-bold ${flags.statusEffects ? 'border-fuchsia-300 bg-fuchsia-50 text-fuchsia-900' : 'border-slate-200 bg-white text-slate-700 hover:bg-fuchsia-50'}`}>⚡ 限时状态</button>
                    <button type="button" onClick={() => props.onOpenWorkshopModal('clues')} className={`rounded-xl border p-2 text-center text-[8.5px] font-bold ${flags.clues ? 'border-rose-300 bg-rose-50 text-rose-900' : 'border-slate-200 bg-white text-slate-700 hover:bg-rose-50'}`}>🕵️ 伏笔白板</button>
                    <button type="button" onClick={() => props.onOpenWorkshopModal('contracts')} className={`rounded-xl border p-2 text-center text-[8.5px] font-bold ${flags.contracts ? 'border-indigo-300 bg-indigo-50 text-indigo-900' : 'border-slate-200 bg-white text-slate-700 hover:bg-indigo-50'}`}>🤝 契约誓约</button>
                    <button type="button" onClick={() => props.onOpenWorkshopModal('factions')} className={`rounded-xl border p-2 text-center text-[8.5px] font-bold ${flags.factions ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-slate-200 bg-white text-slate-700 hover:bg-amber-50'}`}>🏛️ 势力声望</button>
                    <button type="button" onClick={() => props.onOpenWorkshopModal('inWorldMessages')} className={`rounded-xl border p-2 text-center text-[8.5px] font-bold ${flags.inWorldMessages ? 'border-blue-300 bg-blue-50 text-blue-900' : 'border-slate-200 bg-white text-slate-700 hover:bg-blue-50'}`}>📡 收件箱</button>
                    <button type="button" onClick={() => props.onOpenWorkshopModal('psychProfile')} className={`rounded-xl border p-2 text-center text-[8.5px] font-bold ${flags.psychProfile ? 'border-rose-300 bg-rose-50 text-rose-900' : 'border-slate-200 bg-white text-slate-700 hover:bg-rose-50'}`}>🧠 心理雷区</button>
                    <button type="button" onClick={() => props.onOpenWorkshopModal('milestones')} className={`rounded-xl border p-2 text-center text-[8.5px] font-bold ${flags.milestones ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-slate-200 bg-white text-slate-700 hover:bg-amber-50'}`}>📸 名场面册</button>
                    <button type="button" onClick={() => props.onOpenWorkshopModal('wbRecommender')} className="rounded-xl border border-indigo-200 bg-white p-2 text-center text-[8.5px] font-bold text-slate-700 hover:bg-indigo-50">📖 提炼词条</button>
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="px-1 text-[8.5px] font-black text-slate-400">文风控制 · 防套话 · 复盘</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button type="button" onClick={() => props.onOpenWorkshopModal('narrativeStyle')} className={`rounded-xl border p-2 text-center text-[8.5px] font-bold ${flags.narrativeStyle ? 'border-indigo-300 bg-indigo-50 text-indigo-900' : 'border-slate-200 bg-white text-slate-700 hover:bg-indigo-50'}`}>🎭 视角文风</button>
                    <button type="button" onClick={() => props.onOpenWorkshopModal('speechStyle')} className={`rounded-xl border p-2 text-center text-[8.5px] font-bold ${flags.speechStyle ? 'border-violet-300 bg-violet-50 text-violet-900' : 'border-slate-200 bg-white text-slate-700 hover:bg-violet-50'}`}>🗣️ 语言指纹</button>
                    <button type="button" onClick={() => props.onOpenWorkshopModal('outputBlueprint')} className={`rounded-xl border p-2 text-center text-[8.5px] font-bold ${flags.outputBlueprint ? 'border-slate-400 bg-slate-100 text-slate-900' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}>🎛️ 回复蓝图</button>
                    <button type="button" onClick={() => props.onOpenWorkshopModal('wordBan')} className={`rounded-xl border p-2 text-center text-[8.5px] font-bold ${flags.wordBan ? 'border-red-300 bg-red-50 text-red-900' : 'border-slate-200 bg-white text-slate-700 hover:bg-red-50'}`}>🚫 禁词护栏</button>
                    <button type="button" onClick={() => props.onOpenWorkshopModal('slopInspector')} className="rounded-xl border border-amber-200 bg-white p-2 text-center text-[8.5px] font-bold text-slate-700 hover:bg-amber-50">🛡️ 套话体检</button>
                    <button type="button" onClick={() => props.onOpenWorkshopModal('analytics')} className="rounded-xl border border-teal-200 bg-white p-2 text-center text-[8.5px] font-bold text-slate-700 hover:bg-teal-50">📈 创作复盘</button>
                    <button type="button" onClick={() => props.onOpenWorkshopModal('chapterCollapse')} className="rounded-xl border border-indigo-200 bg-white p-2 text-center text-[8.5px] font-bold text-slate-700 hover:bg-indigo-50">📦 章回折叠</button>
                    <button type="button" onClick={() => props.onOpenWorkshopModal('charBio')} className="rounded-xl border border-pink-200 bg-white p-2 text-center text-[8.5px] font-bold text-slate-700 hover:bg-pink-50">🪪 角色速查</button>
                    <button type="button" onClick={() => props.onOpenWorkshopModal('quoteCard')} className="rounded-xl border border-rose-200 bg-white p-2 text-center text-[8.5px] font-bold text-slate-700 hover:bg-rose-50">🖼️ 金句海报</button>
                    <button type="button" onClick={() => props.onOpenWorkshopModal('cardExtraction')} className="rounded-xl border border-purple-200 bg-white p-2 text-center text-[8.5px] font-bold text-slate-700 hover:bg-purple-50">✨ 提取新卡</button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 折叠抽屉 B：🛠️ 调试与维护 */}
          <div className="border-t border-pink-100/80 pt-2">
            <button
              type="button"
              aria-expanded={props.actionMenuDebugOpen}
              onClick={props.onToggleDebugOpen}
              className="flex w-full items-center justify-between rounded-2xl border border-slate-200/90 bg-slate-50/80 px-3 py-2 text-left transition hover:bg-slate-100/80"
            >
              <span className="text-[10px] font-black text-slate-700">{titles?.debug || '🛠️ 调试与维护 · 附件与批量'}</span>
              <span className="text-[9.5px] font-bold text-slate-400">{props.actionMenuDebugOpen ? '收起 ▴' : '展开 ▾'}</span>
            </button>
            {props.actionMenuDebugOpen && (
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                <button type="button" onClick={props.onUploadTextFileClick} className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-2 text-center text-slate-700 shadow-xs hover:bg-indigo-100">
                  <Upload className="mx-auto h-3.5 w-3.5 text-indigo-600" />
                  <span className="mt-1 block text-[8.5px] font-bold">附加文档{props.attachedTextFileCount > 0 ? ` (${props.attachedTextFileCount})` : ''}</span>
                </button>
                <button type="button" onClick={props.onUploadAudioClick} className="rounded-2xl border border-teal-200 bg-teal-50/75 p-2 text-center text-slate-700 shadow-xs hover:bg-teal-100">
                  <AudioLines className="mx-auto h-3.5 w-3.5 text-teal-600" />
                  <span className="mt-1 block text-[8.5px] font-bold">附加音频{props.attachedAudioCount > 0 ? ` (${props.attachedAudioCount})` : ''}</span>
                </button>
                <button type="button" onClick={props.onToggleFormatBar} className={`rounded-2xl border p-2 text-center shadow-xs ${props.showFormatBar ? 'border-pink-400 bg-pink-100 text-pink-900' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'}`}>
                  <Pencil className="mx-auto h-3.5 w-3.5 text-pink-500" />
                  <span className="mt-1 block text-[8.5px] font-bold">{props.showFormatBar ? '收起格式栏' : '格式快捷栏'}</span>
                </button>
                <button type="button" onClick={props.onToggleDynamicAudio} className={`rounded-2xl border p-2 text-center shadow-xs ${props.dynamicAudioEnabled ? 'border-indigo-300 bg-indigo-50 text-indigo-800' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}>
                  <Music2 className={`mx-auto h-3.5 w-3.5 ${props.dynamicAudioEnabled ? 'text-indigo-600' : 'text-slate-500'}`} />
                  <span className="mt-1 block text-[8.5px] font-bold">动态场景音</span>
                </button>
                <button type="button" onClick={props.onTranslateWholeChat} disabled={props.translateDisabled} className="rounded-2xl border border-sky-200 bg-sky-50/70 p-2 text-center text-slate-700 shadow-xs hover:bg-sky-100 disabled:opacity-40">
                  <Languages className="mx-auto h-3.5 w-3.5 text-sky-600" />
                  <span className="mt-1 block text-[8.5px] font-bold">批量翻译</span>
                </button>
                <button type="button" onClick={props.onToggleBulkSelectMode} className={`rounded-2xl border p-2 text-center shadow-xs ${props.bulkSelectMode ? 'border-pink-400 bg-pink-50 text-pink-700' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}>
                  <CheckSquare className="mx-auto h-3.5 w-3.5 text-pink-500" />
                  <span className="mt-1 block text-[8.5px] font-bold">{props.bulkSelectMode ? '退出多选' : '多选批量'}</span>
                </button>
                <button type="button" onClick={props.onOpenPromptInspector} className="rounded-2xl border border-cyan-200 bg-cyan-50/70 p-2 text-center text-slate-700 shadow-xs hover:bg-cyan-100">
                  <Eye className="mx-auto h-3.5 w-3.5 text-cyan-600" />
                  <span className="mt-1 block text-[8.5px] font-bold">实发透视</span>
                </button>
                <button type="button" onClick={props.onOpenTokenCounter} className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-2 text-center text-slate-700 shadow-xs hover:bg-indigo-100">
                  <Calculator className="mx-auto h-3.5 w-3.5 text-indigo-600" />
                  <span className="mt-1 block text-[8.5px] font-bold">Token 分析</span>
                </button>
                <button type="button" onClick={props.onOpenCardThemeModal} className={`relative rounded-2xl border p-2 text-center shadow-xs ${props.hasCardThemeOverride ? 'border-pink-400 bg-pink-50 text-pink-800' : 'border-fuchsia-200 bg-fuchsia-50/70 text-slate-700 hover:bg-fuchsia-100'}`}>
                  {props.hasCardThemeOverride && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-pink-500" />}
                  <Palette className="mx-auto h-3.5 w-3.5 text-pink-600" />
                  <span className="mt-1 block text-[8.5px] font-bold">角色皮肤</span>
                </button>
                <button type="button" onClick={props.onOpenImagineModal} className="rounded-2xl border border-pink-200 bg-gradient-to-br from-pink-50 to-violet-50 p-2 text-center text-slate-700 shadow-xs hover:from-pink-100 hover:to-violet-100">
                  <ImageIcon className="mx-auto h-3.5 w-3.5 text-pink-600" />
                  <span className="mt-1 block text-[8.5px] font-bold">多模式画图</span>
                </button>
                <button type="button" onClick={props.onOpenHardwareDiagModal} className="rounded-2xl border border-rose-200 bg-gradient-to-br from-rose-50 to-pink-50 p-2 text-center text-slate-700 shadow-xs hover:from-rose-100 hover:to-pink-100">
                  <Zap className="mx-auto h-3.5 w-3.5 text-rose-500" />
                  <span className="mt-1 block text-[8.5px] font-bold">硬件联调</span>
                </button>
                <button type="button" onClick={props.onToggleFullscreen} className={`rounded-2xl border p-2 text-center shadow-xs ${props.tavernFullscreen ? 'border-slate-800 bg-slate-900 text-white' : 'border-slate-200 bg-slate-50/80 text-slate-700 hover:bg-slate-100'}`}>
                  {props.tavernFullscreen ? <Minimize2 className="mx-auto h-3.5 w-3.5 text-pink-300" /> : <Maximize2 className="mx-auto h-3.5 w-3.5 text-slate-600" />}
                  <span className="mt-1 block text-[8.5px] font-bold">{props.tavernFullscreen ? '退出全屏' : '沉浸全屏'}</span>
                </button>
                <button type="button" onClick={props.onOpenMacroBrowser} className="rounded-2xl border border-violet-200 bg-violet-50/70 p-2 text-center text-slate-700 shadow-xs hover:bg-violet-100">
                  <Code className="mx-auto h-3.5 w-3.5 text-violet-600" />
                  <span className="mt-1 block text-[8.5px] font-bold">宏浏览器</span>
                </button>
                <button type="button" onClick={props.onOpenSlashBrowser} className="rounded-2xl border border-cyan-200 bg-cyan-50/70 p-2 text-center text-slate-700 shadow-xs hover:bg-cyan-100">
                  <Terminal className="mx-auto h-3.5 w-3.5 text-cyan-600" />
                  <span className="mt-1 block text-[8.5px] font-bold">命令浏览器</span>
                </button>
                <button type="button" onClick={props.onOpenRecentChats} className="rounded-2xl border border-amber-200 bg-amber-50/70 p-2 text-center text-slate-700 shadow-xs hover:bg-amber-100">
                  <HistoryIcon className="mx-auto h-3.5 w-3.5 text-amber-600" />
                  <span className="mt-1 block text-[8.5px] font-bold">最近续聊</span>
                </button>
                <button type="button" onClick={props.onOpenStatsBackup} className="relative rounded-2xl border border-emerald-200/80 bg-emerald-50/60 p-2 text-center text-slate-700 shadow-xs hover:bg-emerald-100/60">
                  {props.autoBackupCount > 0 && (
                    <span className="absolute right-1 top-1 rounded-full bg-emerald-500 px-1 text-[7px] font-bold text-white">{props.autoBackupCount}</span>
                  )}
                  <BarChart3 className="mx-auto h-3.5 w-3.5 text-emerald-600" />
                  <span className="mt-1 block text-[8.5px] font-bold">统计/恢复</span>
                </button>
                <button type="button" onClick={props.onOpenInjectionsModal} className="rounded-2xl border border-cyan-200 bg-cyan-50/70 p-2 text-center text-slate-700 shadow-xs hover:bg-cyan-100">
                  <Sparkles className="mx-auto h-3.5 w-3.5 text-cyan-600" />
                  <span className="mt-1 block text-[8.5px] font-bold">临时注入 ({props.promptInjectionCount})</span>
                </button>
                <button onClick={props.onOpenPromptDebugger} className={`rounded-2xl border p-2 text-center ${props.hasDebugPromptOverride ? 'bg-cyan-50 text-cyan-800 border-cyan-300 shadow-xs' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 shadow-xs'}`}>
                  <Code className={`mx-auto h-3.5 w-3.5 ${props.hasDebugPromptOverride ? 'text-cyan-600' : 'text-cyan-500'}`} />
                  <span className="mt-1 block text-[8.5px] font-bold">{props.hasDebugPromptOverride ? '调试已装载' : 'Prompt 调试'}</span>
                </button>
                <button type="button" onClick={props.onExtractHistoryReasoning} className="rounded-2xl border border-purple-200 bg-purple-50/70 p-2 text-center text-slate-700 shadow-xs hover:bg-purple-100">
                  <Brain className="mx-auto h-3.5 w-3.5 text-purple-600" />
                  <span className="mt-1 block text-[8.5px] font-bold">整理思维链</span>
                </button>
                <button type="button" onClick={props.onOpenDataMaid} className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-2 text-center text-slate-700 shadow-xs hover:bg-emerald-100">
                  <HardDrive className="mx-auto h-3.5 w-3.5 text-emerald-600" />
                  <span className="mt-1 block text-[8.5px] font-bold">空间管家</span>
                </button>
                <button type="button" onClick={props.onOpenHotkeyHelp} className="rounded-2xl border border-slate-200 bg-slate-50/90 p-2 text-center text-slate-700 shadow-xs hover:bg-slate-100">
                  <Grid2X2 className="mx-auto h-3.5 w-3.5 text-slate-600" />
                  <span className="mt-1 block text-[8.5px] font-bold">快捷键 (Alt+K)</span>
                </button>
                <button type="button" onClick={props.onClearAllTranslations} className="rounded-2xl border border-slate-200 bg-slate-50/80 p-2 text-center text-slate-700 shadow-xs hover:bg-slate-100">
                  <Trash2 className="mx-auto h-3.5 w-3.5 text-slate-500" />
                  <span className="mt-1 block text-[8.5px] font-bold">清空译文</span>
                </button>
                {props.cardScopedRegexCount > 0 && (
                  <button
                    type="button"
                    onClick={props.onToggleScopedRegexMuted}
                    className={`col-span-3 flex items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-[9.5px] font-bold shadow-xs transition-colors ${props.scopedRegexMuted ? 'border-rose-300 bg-rose-50 text-rose-800' : 'border-violet-200 bg-violet-50/70 text-violet-800 hover:bg-violet-100'}`}
                  >
                    <Braces className="h-3.5 w-3.5" />
                    <span>{props.scopedRegexMuted ? '卡内内置正则已静音（点此恢复）' : `卡内内置正则运行中 (${props.cardScopedRegexCount} 条 · 点此静音)`}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* 紧凑导出条：4 种格式一行收口 */}
          <div className="space-y-1.5 border-t border-pink-100/80 pt-2.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-[9.5px] font-black tracking-wide text-amber-700">{titles?.export || '📤 一键导出当前对话'}</span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              <button type="button" onClick={props.onExportCleanTxt} className="rounded-xl border border-amber-200 bg-amber-50/80 py-1.5 text-center text-[9px] font-bold text-amber-800 hover:bg-amber-100">纯享.txt</button>
              <button type="button" onClick={props.onExportStoryMd} className="rounded-xl border border-amber-200 bg-amber-50/60 py-1.5 text-center text-[9px] font-bold text-amber-800 hover:bg-amber-100">小说.md</button>
              <button type="button" onClick={props.onExportStoryTxt} className="rounded-xl border border-orange-200 bg-orange-50/70 py-1.5 text-center text-[9px] font-bold text-orange-800 hover:bg-orange-100">纯文.txt</button>
              <button type="button" onClick={props.onExportStoryHtml} className="rounded-xl border border-rose-200 bg-rose-50/70 py-1.5 text-center text-[9px] font-bold text-rose-800 hover:bg-rose-100">网页.html</button>
            </div>
          </div>

          {/* 底部整行：本会话锁定玩家人设 */}
          {props.playerPresets.length > 0 && (
            <div className="rounded-2xl border border-violet-200 bg-violet-50/60 px-3 py-2 text-left">
              <label className="block text-[9px] font-black text-violet-800">本会话锁定玩家人设</label>
              <select
                value={props.lockedPersonaId || ''}
                onChange={(e) => props.onChangeLockedPersonaId(e.target.value || null)}
                className="mt-1 w-full rounded-xl border border-violet-200 bg-white px-2 py-1 text-[10px] font-bold text-slate-700 outline-none"
              >
                <option value="">自动（按全局/角色绑定）</option>
                {props.playerPresets.map((p) => (
                  <option key={p.id} value={p.id}>🔒 {p.name}</option>
                ))}
              </select>
            </div>
          )}
            </>
          )}
        </div>
      )}
    </>
  );
};

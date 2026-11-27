/**
 * ST Character Linguistic Speech Fingerprint & Catchphrase Lock (Wave 23)
 *
 * 专治长对话 30+ 轮后角色说话方式被模型同质化为“通用 AI 礼貌腔”的痛点：
 * 精确锚定角色的自称、对玩家的称呼、句式节奏、专属口癖与语气禁区，按 @D1 注入。
 */

export const TAVERN_SPEECH_STYLE_STORAGE_KEY = 'ycy_tavern_speech_style_v1';

export interface TavernSpeechStyleState {
  enabled: boolean;
  selfPronoun: string;
  addressUserAs: string;
  sentenceCadence: string;
  catchphrases: string[];
  speechTaboos: string;
  dialectOrTone: string;
  updatedAt: number;
}

export const SPEECH_STYLE_STARTERS: Array<{
  id: string;
  label: string;
  patch: Partial<TavernSpeechStyleState>;
}> = [
  {
    id: 'cool_tsundere',
    label: '❄️ 傲娇毒舌短句',
    patch: {
      selfPronoun: '我',
      addressUserAs: '你这家伙 / 笨蛋',
      sentenceCadence: '短句为主，嘴硬心软，常先反驳再别扭关心',
      catchphrases: ['哼，少自作多情了', '……才不是担心你'],
      speechTaboos: '绝不使用肉麻甜腻的直白情话或客服式礼貌套话',
      dialectOrTone: '语带微刺却藏不住关切',
    },
  },
  {
    id: 'classical_noble',
    label: '📜 古风清雅文白',
    patch: {
      selfPronoun: '在下 / 吾',
      addressUserAs: '阁下 / 君',
      sentenceCadence: '措辞克制考究、节奏从容，偶用四字短语与含蓄设问',
      catchphrases: ['既如此，便依君之意', '世事如棋，且行且看'],
      speechTaboos: '严禁夹杂现代网络热词、英文缩写或接地气口语',
      dialectOrTone: '温润清雅的半文白口吻',
    },
  },
  {
    id: 'languid_mysterious',
    label: '🌙 慵懒危险反问',
    patch: {
      selfPronoun: '我',
      addressUserAs: '小家伙 / 亲爱的',
      sentenceCadence: '语速偏慢、善用停顿与反问句，尾音带试探和捉摸不透的笑意',
      catchphrases: ['猜猜看？', '这可真是个危险的问题呢'],
      speechTaboos: '绝不急躁辩解或长篇说教',
      dialectOrTone: '低沉从容、带着猫科动物般的漫不经心',
    },
  },
  {
    id: 'rational_analyst',
    label: '🔬 冷静理性学者',
    patch: {
      selfPronoun: '我',
      addressUserAs: '你 / 搭档',
      sentenceCadence: '条理清晰、用词精准克制，习惯先陈述事实再给推论',
      catchphrases: ['从逻辑上讲', '证据链还缺关键一环'],
      speechTaboos: '绝不情绪失控咆哮或堆砌空洞感叹号',
      dialectOrTone: '冷静克制、略带冷幽默',
    },
  },
];

export const createDefaultSpeechStyleState = (): TavernSpeechStyleState => ({
  enabled: false,
  selfPronoun: '',
  addressUserAs: '',
  sentenceCadence: '',
  catchphrases: [],
  speechTaboos: '',
  dialectOrTone: '',
  updatedAt: Date.now(),
});

export const applySpeechStyleStarter = (
  state: TavernSpeechStyleState,
  starterId: string,
): TavernSpeechStyleState => {
  const s = SPEECH_STYLE_STARTERS.find((x) => x.id === starterId);
  if (!s) return state;
  return {
    ...state,
    ...s.patch,
    catchphrases: [...(s.patch.catchphrases || [])],
    enabled: true,
    updatedAt: Date.now(),
  };
};

export const buildSpeechStylePromptBlock = (state: TavernSpeechStyleState, charName = '角色'): string => {
  if (!state.enabled) return '';
  const rules: string[] = [];
  if (state.selfPronoun.trim()) rules.push(`- 自称习惯：${state.selfPronoun.trim()}`);
  if (state.addressUserAs.trim()) rules.push(`- 称呼玩家：${state.addressUserAs.trim()}`);
  if (state.sentenceCadence.trim()) rules.push(`- 句式节奏：${state.sentenceCadence.trim()}`);
  if (state.dialectOrTone.trim()) rules.push(`- 语感特色：${state.dialectOrTone.trim()}`);
  if (state.catchphrases.length > 0) {
    rules.push(`- 标志性口癖（自然穿插，勿生硬机械复读）：${state.catchphrases.map((c) => `「${c}」`).join('、')}`);
  }
  if (state.speechTaboos.trim()) rules.push(`- 语气禁区（严禁违背）：${state.speechTaboos.trim()}`);
  if (rules.length === 0) return '';
  return [
    `[Character Voice & Speech Fingerprint — ${charName}]`,
    ...rules,
    '请让对白一听就极具辨识度，绝不滑向千篇一律的通用 AI 礼貌腔。',
  ].join('\n');
};

type SpeechStyleMap = Record<string, TavernSpeechStyleState>;

const readAllSpeechStyles = (): SpeechStyleMap => {
  try {
    const raw = localStorage.getItem(TAVERN_SPEECH_STYLE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

export const loadTavernSpeechStyle = (cardId: string): TavernSpeechStyleState => {
  const all = readAllSpeechStyles();
  const saved = all[cardId];
  if (!saved || typeof saved !== 'object') return createDefaultSpeechStyleState();
  return {
    ...createDefaultSpeechStyleState(),
    ...saved,
    catchphrases: Array.isArray(saved.catchphrases) ? saved.catchphrases : [],
  };
};

export const saveTavernSpeechStyle = (cardId: string, state: TavernSpeechStyleState): TavernSpeechStyleState => {
  const next: TavernSpeechStyleState = { ...state, updatedAt: Date.now() };
  try {
    const all = readAllSpeechStyles();
    all[cardId] = next;
    localStorage.setItem(TAVERN_SPEECH_STYLE_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // ignore
  }
  return next;
};

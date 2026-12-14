import { readPreference, writePreference } from '../ui/localPreferences';

export type SceneSound =
  | 'rain'
  | 'thunder'
  | 'fireplace'
  | 'sea'
  | 'heartbeat'
  | 'cafe'
  | 'night_forest'
  | 'dungeon'
  | 'music';
export type BuiltinSceneSound = Exclude<SceneSound, 'music'>;
export interface SceneAudioSettings { sound: SceneSound; volume: number }
export const SCENE_SOUNDS: Record<SceneSound, string> = {
  rain: '雨夜',
  thunder: '雷暴',
  fireplace: '壁炉',
  sea: '海边',
  heartbeat: '心跳',
  cafe: '咖啡馆',
  night_forest: '夏夜虫鸣',
  dungeon: '地牢回响',
  music: '本地音乐',
};
export const TAVERN_DYNAMIC_AUDIO_KEY = 'ycy_tavern_dynamic_audio_v1';
export const TAVERN_CUSTOM_AUDIO_RULES_KEY = 'ycy_tavern_scene_audio_rules_v1';

export interface SceneAudioKeywordRule {
  id: string;
  keyword: string;
  sound: BuiltinSceneSound;
  enabled: boolean;
}

const BUILTIN_SOUNDS = new Set<string>(['rain', 'thunder', 'fireplace', 'sea', 'heartbeat', 'cafe', 'night_forest', 'dungeon']);

export const loadSceneAudioKeywordRules = (): SceneAudioKeywordRule[] => {
  const raw = readPreference<unknown>(TAVERN_CUSTOM_AUDIO_RULES_KEY, []);
  if (!Array.isArray(raw)) return [];
  const out: SceneAudioKeywordRule[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<SceneAudioKeywordRule>;
    const keyword = String(obj.keyword || '').trim().slice(0, 40);
    const sound = String(obj.sound || '').trim();
    if (!keyword || !BUILTIN_SOUNDS.has(sound)) continue;
    out.push({
      id: String(obj.id || `sar_${out.length}`).slice(0, 48),
      keyword,
      sound: sound as BuiltinSceneSound,
      enabled: obj.enabled !== false,
    });
    if (out.length >= 30) break;
  }
  return out;
};

export const saveSceneAudioKeywordRules = (rules: SceneAudioKeywordRule[]): SceneAudioKeywordRule[] => {
  const clean = rules
    .map((r, idx) => ({
      id: String(r.id || `sar_${Date.now().toString(36)}_${idx}`).slice(0, 48),
      keyword: String(r.keyword || '').trim().slice(0, 40),
      sound: (BUILTIN_SOUNDS.has(r.sound) ? r.sound : 'rain') as BuiltinSceneSound,
      enabled: r.enabled !== false,
    }))
    .filter((r) => r.keyword.length > 0)
    .slice(0, 30);
  writePreference(TAVERN_CUSTOM_AUDIO_RULES_KEY, clean);
  return clean;
};

export const resolveSceneSoundByName = (query: string): BuiltinSceneSound | 'off' | null => {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return null;
  if (['off', 'stop', 'none', 'mute', '关闭', '停止', '静音'].includes(q)) return 'off';
  if (BUILTIN_SOUNDS.has(q)) return q as BuiltinSceneSound;
  for (const [key, label] of Object.entries(SCENE_SOUNDS)) {
    if (key === 'music') continue;
    if (label.toLowerCase() === q || label.toLowerCase().includes(q) || key.includes(q)) {
      return key as BuiltinSceneSound;
    }
  }
  return null;
};

export const isDynamicSceneAudioEnabled = (): boolean => (
  readPreference<boolean>(TAVERN_DYNAMIC_AUDIO_KEY, false) === true
);

export const setDynamicSceneAudioEnabled = (enabled: boolean): boolean => {
  const next = Boolean(enabled);
  writePreference(TAVERN_DYNAMIC_AUDIO_KEY, next);
  return next;
};

/**
 * ST `Dynamic Audio` 8 场景关键词/情绪驱动自动音轨推导：
 * 优先匹配用户自定义关键词规则，再按 8 套内置场景词典匹配最贴合氛围音轨；未明确命中返回 null。
 */
export const inferSceneSoundFromText = (
  text: string,
  customRules?: readonly SceneAudioKeywordRule[],
): BuiltinSceneSound | null => {
  const sample = String(text || '').slice(-1_200);
  if (!sample.trim()) return null;
  const rules = customRules ?? loadSceneAudioKeywordRules();
  const lower = sample.toLowerCase();
  for (const rule of rules) {
    if (!rule.enabled || !rule.keyword.trim()) continue;
    if (lower.includes(rule.keyword.trim().toLowerCase())) {
      return rule.sound;
    }
  }
  if (/(?:雷暴|惊雷|闪电|电闪雷鸣|thunderstorm|lightning|thunderclap)/i.test(sample)) {
    return 'thunder';
  }
  if (/(?:大雨|暴雨|细雨|雨夜|雨滴|雨声|雷声|雷鸣|打雷|淅淅沥沥|雨幕|屋檐滴水|rainstorm|rainfall|drizzle)/i.test(sample)) {
    return 'rain';
  }
  if (/(?:心跳加速|剧烈心跳|怦怦直跳|胸口起伏|急促喘息|耳畔呼吸|脉搏跳动|heartbeat|pounding heart)/i.test(sample)) {
    return 'heartbeat';
  }
  if (/(?:壁炉|篝火|柴火|炉火|火塘|噼啪作响|火星四溅|木炭|暖炉|fireplace|campfire|crackling fire)/i.test(sample)) {
    return 'fireplace';
  }
  if (/(?:海浪|海边|沙滩|海岸|潮汐|甲板|海风|礁石|拍打岸边|waves|ocean|seashore|beach)/i.test(sample)) {
    return 'sea';
  }
  if (/(?:咖啡馆|咖啡厅|茶室|甜品店|午后书店|杯碟轻碰|街角小店|cafe|coffee shop|bistro)/i.test(sample)) {
    return 'cafe';
  }
  if (/(?:虫鸣|蝉鸣|萤火虫|夏夜|竹林|林间夜风|山谷夜色|树影婆娑|crickets|night forest|fireflies)/i.test(sample)) {
    return 'night_forest';
  }
  if (/(?:地牢|地下室|石室|铁链|暗室|密室|冰冷石壁|回声|dungeon|cellar|chains|vault)/i.test(sample)) {
    return 'dungeon';
  }
  return null;
};
export const normalizeSceneAudioSettings = (value: unknown): SceneAudioSettings => {
  const raw = value && typeof value === 'object' ? value as Partial<SceneAudioSettings> : {};
  return { sound: raw.sound && Object.prototype.hasOwnProperty.call(SCENE_SOUNDS, raw.sound) ? raw.sound : 'rain', volume: typeof raw.volume === 'number' && Number.isFinite(raw.volume) ? Math.max(0, Math.min(1, raw.volume)) : 0.25 };
};
export const loadSceneAudioSettings = (cardId: string) => normalizeSceneAudioSettings(readPreference(`ycy_tavern_scene_audio_${cardId}`, null));
export const saveSceneAudioSettings = (cardId: string, settings: SceneAudioSettings) => writePreference(`ycy_tavern_scene_audio_${cardId}`, normalizeSceneAudioSettings(settings));
export const sceneAudioVolume = (volume: number, speaking: boolean) => normalizeSceneAudioSettings({ volume }).volume * (speaking ? 0.2 : 1);

export interface SceneMusic { cardId: string; name: string; blob: Blob }
const openMusicDatabase = (): Promise<IDBDatabase> => new Promise((resolve, reject) => {
  if (typeof indexedDB === 'undefined') { reject(new Error('当前环境不支持保存本地音乐')); return; }
  const request = indexedDB.open('ycy_tavern_scene_music', 1);
  request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains('tracks')) request.result.createObjectStore('tracks', { keyPath: 'cardId' }); };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(new Error('无法打开本地音乐库'));
  request.onblocked = () => reject(new Error('音乐库正在升级，请关闭其他页面后重试'));
});
export const validateSceneMusicFile = (file: Pick<File, 'size' | 'type' | 'name'>): string | null => {
  if (!file.size || file.size > 10 * 1024 * 1024) return '请选择不超过 10 MB 的音频文件。';
  const mime = (file.type || '').toLowerCase();
  if (!mime.startsWith('audio/') && !((mime === '' || mime === 'application/octet-stream') && /\.(mp3|m4a|wav|ogg|aac|flac)$/i.test(file.name))) return '请选择 MP3、M4A、WAV 等音频文件。';
  return null;
};
export const loadSceneMusic = async (cardId: string): Promise<SceneMusic | null> => {
  const database = await openMusicDatabase();
  return new Promise((resolve, reject) => {
    const tx = database.transaction('tracks', 'readonly');
    const request = tx.objectStore('tracks').get(cardId);
    tx.oncomplete = () => { database.close(); const record = request.result; resolve(record && record.blob instanceof Blob ? record : null); };
    tx.onerror = tx.onabort = () => { database.close(); reject(new Error('读取本地音乐失败')); };
  });
};
export const saveSceneMusic = async (cardId: string, file: File): Promise<SceneMusic> => {
  const error = validateSceneMusicFile(file);
  if (error) throw new Error(error);
  const database = await openMusicDatabase();
  const record: SceneMusic = { cardId, name: file.name.slice(0, 120), blob: file };
  return new Promise((resolve, reject) => {
    const tx = database.transaction('tracks', 'readwrite');
    tx.objectStore('tracks').put(record);
    tx.oncomplete = () => { database.close(); resolve(record); };
    tx.onerror = tx.onabort = () => { database.close(); reject(new Error('音乐未保存，本地空间可能不足')); };
  });
};

/** 每个对话独立持有，退出对话即释放；不改变 ASMR 或语音的播放器。 */
export class SceneAudioPlayer {
  private context: AudioContext | null = null;
  private bufferCache = new Map<string, AudioBuffer>();
  private gain: GainNode | null = null;
  private sources: Array<AudioScheduledSourceNode> = [];
  private audio: HTMLAudioElement | null = null;
  private objectUrl: string | null = null;
  private generation = 0;
  private speaking = false;
  private volume = 0.25;
  constructor(private onPlaying: (playing: boolean) => void, private onError: (message: string) => void) {}
  setSpeaking(speaking: boolean) { this.speaking = speaking; this.applyVolume(); }
  setVolume(volume: number) { this.volume = normalizeSceneAudioSettings({ volume }).volume; this.applyVolume(); }
  private applyVolume() {
    const value = sceneAudioVolume(this.volume, this.speaking);
    if (this.audio) this.audio.volume = value;
    if (this.context && this.gain && this.context.state !== 'closed') this.gain.gain.setTargetAtTime(value, this.context.currentTime, 0.12);
  }
  private stopActiveSources(closeContext: boolean) {
    for (const source of this.sources) { try { source.stop(); source.disconnect(); } catch {} }
    this.sources = [];
    if (this.gain) { try { this.gain.disconnect(); } catch {} this.gain = null; }
    if (this.audio) { this.audio.onerror = null; this.audio.pause(); this.audio.removeAttribute('src'); this.audio = null; }
    if (this.objectUrl) { URL.revokeObjectURL(this.objectUrl); this.objectUrl = null; }
    if (closeContext) {
      const context = this.context; this.context = null;
      this.bufferCache.clear();
      if (context && context.state !== 'closed') void context.close().catch(() => undefined);
    }
  }
  async play(settings: SceneAudioSettings, music?: SceneMusic | null) {
    this.stopActiveSources(settings.sound === 'music');
    const generation = ++this.generation;
    this.volume = normalizeSceneAudioSettings(settings).volume;
    try {
      if (settings.sound === 'music') {
        if (!music) throw new Error('请先导入一首本地音乐。');
        this.objectUrl = URL.createObjectURL(music.blob);
        const audio = new Audio(this.objectUrl);
        this.audio = audio;
        audio.loop = true;
        audio.onerror = () => { if (this.generation === generation) { this.stop(); this.onError('音频无法播放，请换用 MP3 或 M4A 文件。'); } };
        this.applyVolume();
        await audio.play();
        if (generation !== this.generation) { audio.pause(); return; }
      } else {
        const Context = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Context) throw new Error('当前环境不支持环境音播放。');
        const context = this.context && this.context.state !== 'closed' ? this.context : new Context();
        this.context = context;
        if (context.state === 'suspended') {
          await Promise.race([
            context.resume(),
            new Promise<void>((resolve) => setTimeout(resolve, 2_000)),
          ]);
        }
        if (generation !== this.generation) return;
        if (context.state !== 'running') throw new Error('音频尚未解锁，请再次点击播放。');
        const gain = context.createGain(); this.gain = gain;
        gain.connect(context.destination);
        const cacheKey = `${settings.sound}@${context.sampleRate}`;
        let buffer = this.bufferCache.get(cacheKey);
        if (!buffer) {
          buffer = context.createBuffer(1, context.sampleRate * 4, context.sampleRate);
          const data = buffer.getChannelData(0);
          let previous = 0;
          for (let index = 0; index < data.length; index++) {
            const white = Math.random() * 2 - 1;
            previous = (previous + white * 0.03) / 1.03;
            if (settings.sound === 'fireplace') {
              data[index] = previous * 2 + (Math.random() < 0.0008 ? white * 0.4 : 0);
            } else if (settings.sound === 'thunder') {
              const t = index / context.sampleRate;
              const rumble = Math.sin(t * 2.1) > 0.72 ? previous * 3.2 : previous * 0.9;
              data[index] = white * 0.2 + rumble * 0.35;
            } else if (settings.sound === 'heartbeat') {
              const beatPhase = (index / context.sampleRate) % 0.96;
              const lub = beatPhase < 0.14 ? Math.sin((beatPhase / 0.14) * Math.PI) * Math.sin(2 * Math.PI * 58 * beatPhase) : 0;
              const dub = beatPhase >= 0.24 && beatPhase < 0.36 ? Math.sin(((beatPhase - 0.24) / 0.12) * Math.PI) * Math.sin(2 * Math.PI * 48 * beatPhase) * 0.72 : 0;
              data[index] = (lub + dub) * 0.65 + previous * 0.08;
            } else if (settings.sound === 'cafe') {
              const murmur = Math.sin(index / 900) * 0.3 + 0.7;
              data[index] = previous * 1.45 * murmur + (Math.random() < 0.0002 ? white * 0.18 : 0);
            } else if (settings.sound === 'night_forest') {
              const t = index / context.sampleRate;
              const chirp = Math.sin(t * 14) > 0.55 ? Math.sin(2 * Math.PI * 4150 * t) * 0.045 : 0;
              data[index] = previous * 0.65 + chirp;
            } else if (settings.sound === 'dungeon') {
              const t = index / context.sampleRate;
              const drone = Math.sin(2 * Math.PI * 74 * t) * 0.12 + Math.sin(2 * Math.PI * 111 * t) * 0.06;
              data[index] = previous * 1.5 + drone;
            } else {
              data[index] = white * 0.22;
            }
          }
          if (this.bufferCache.size >= 8) {
            const oldestKey = this.bufferCache.keys().next().value;
            if (oldestKey !== undefined) this.bufferCache.delete(oldestKey);
          }
          this.bufferCache.set(cacheKey, buffer);
        }
        const source = context.createBufferSource(); source.buffer = buffer; source.loop = true;
        const filter = context.createBiquadFilter(); filter.type = settings.sound === 'cafe' ? 'bandpass' : 'lowpass';
        filter.frequency.value = settings.sound === 'rain' ? 1800
          : settings.sound === 'thunder' ? 1100
            : settings.sound === 'fireplace' ? 800
              : settings.sound === 'heartbeat' ? 240
                : settings.sound === 'cafe' ? 950
                  : settings.sound === 'night_forest' ? 5200
                    : settings.sound === 'dungeon' ? 380
                      : 600;
        source.connect(filter); filter.connect(gain);
        this.sources.push(source);
        if (settings.sound === 'sea' || settings.sound === 'dungeon') {
          const swell = context.createOscillator(); swell.frequency.value = settings.sound === 'dungeon' ? 0.08 : 0.12;
          const depth = context.createGain(); depth.gain.value = settings.sound === 'dungeon' ? 140 : 220;
          swell.connect(depth); depth.connect(filter.frequency);
          this.sources.push(swell); swell.start();
        }
        this.applyVolume(); source.start();
      }
      if (generation === this.generation) this.onPlaying(true);
    } catch (error) {
      if (generation !== this.generation) return;
      this.stop();
      throw error;
    }
  }
  stop() {
    this.generation++;
    this.stopActiveSources(true);
    this.onPlaying(false);
  }
}

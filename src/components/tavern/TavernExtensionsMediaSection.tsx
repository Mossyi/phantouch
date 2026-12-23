import React, { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Languages, Save, Volume2 } from 'lucide-react';
import type { TavernCharacterCard } from '../../core/tavern/tavernTypes';
import {
  TavernTranslationConfig,
  TavernTranslationQuickMode,
  applyTranslationQuickMode,
  getTranslationQuickMode,
  loadTavernTranslationConfig,
  saveTavernTranslationConfig,
} from '../../core/tavern/tavernTranslator';
import {
  TAVERN_CAPTION_PRESETS,
  type TavernCaptionPresetId,
  type TavernImageCaptionConfig,
  loadTavernImageCaptionConfig,
  saveTavernImageCaptionConfig,
} from '../../core/tavern/tavernImageCaption';
import {
  TAVERN_CUSTOM_TTS_PROVIDER_META,
  TavernCustomTtsConfig,
  TavernCustomTtsProvider,
  getCustomTtsCredentialScope,
  loadTavernCustomTtsConfig,
  saveTavernCustomTtsConfig,
  speakWithCustomTts,
  stopCustomTtsPlayback,
} from '../../core/tavern/tavernCustomTts';
import {
  loadTavernTextBlipConfig,
  playTavernTextBlip,
  saveTavernTextBlipConfig,
  type TavernBlipWaveform,
  type TavernTextBlipConfig,
} from '../../core/tavern/tavernTextBlip';

export interface TavernExtensionsMediaSectionProps {
  mode: 'translation' | 'custom_tts';
  availableCards: TavernCharacterCard[];
  flashNotice: (msg: string) => void;
}

/**
 * Wave 50 (9th Lazy-Split Slimming):
 * 从 TavernExtensionsPanel 拆分的「双语翻译 + AI 识图 + 自定义 TTS + 打字机 Blip 音效」独立懒加载分区。
 */
export const TavernExtensionsMediaSection: React.FC<TavernExtensionsMediaSectionProps> = ({
  mode,
  availableCards,
  flashNotice,
}) => {
  const isMountedRef = useRef(true);
  const [translationConfig, setTranslationConfig] = useState<TavernTranslationConfig>(() => loadTavernTranslationConfig());
  const [captionConfig, setCaptionConfig] = useState<TavernImageCaptionConfig>(() => loadTavernImageCaptionConfig());
  const [customTtsConfig, setCustomTtsConfig] = useState<TavernCustomTtsConfig>(() => loadTavernCustomTtsConfig());
  const [showTtsKey, setShowTtsKey] = useState(false);
  const [ttsTesting, setTtsTesting] = useState(false);
  const [voiceMapSearch, setVoiceMapSearch] = useState('');
  const [voiceMapShowAll, setVoiceMapShowAll] = useState(false);
  const [blipConfig, setBlipConfig] = useState<TavernTextBlipConfig>(() => loadTavernTextBlipConfig());

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      stopCustomTtsPlayback();
    };
  }, []);

  if (mode === 'translation') {
    return (
      <section className="rounded-[26px] border border-sky-200 bg-gradient-to-br from-[#f2f9ff] via-white to-[#f6f4ff] p-4 shadow-[0_12px_30px_rgba(2,132,199,0.08)]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-black text-[#124b6e]">
              <Languages className="h-4 w-4 text-sky-600" />
              内置双语翻译管线
            </h3>
            <p className="mt-1 text-[10px] leading-relaxed text-[#4f7289]">
              适合玩英文/日文角色卡，或用英文提示词获得更高 Claude/Gemini 文笔与破甲稳定性。翻译复用当前酒馆模型通道，不污染原文上下文。
            </p>
          </div>
          <label className="flex shrink-0 items-center gap-1.5 rounded-xl border border-sky-200 bg-white px-2.5 py-1.5 text-[10px] font-black text-[#124b6e]">
            <input
              type="checkbox"
              checked={translationConfig.enabled}
              onChange={(e) => setTranslationConfig((prev) => ({ ...prev, enabled: e.target.checked }))}
              className="accent-sky-600"
            />
            启用自动翻译
          </label>
        </div>

        <div className="mt-3.5 space-y-3">
          <div className="space-y-1">
            <div className="text-[10px] font-bold text-[#355c74]">快捷方向预设</div>
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  { id: 'off', label: '关闭' },
                  { id: 'incoming', label: '仅译 AI' },
                  { id: 'outgoing', label: '仅译我' },
                  { id: 'both', label: '双向互译' },
                ] as Array<{ id: TavernTranslationQuickMode; label: string }>
              ).map((preset) => {
                const activeMode = getTranslationQuickMode(translationConfig);
                const active = activeMode === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setTranslationConfig((prev) => applyTranslationQuickMode(prev, preset.id))}
                    className={`rounded-xl border py-1.5 text-[10px] font-black transition ${
                      active
                        ? 'border-sky-500 bg-sky-600 text-white shadow-xs'
                        : 'border-sky-100 bg-white text-[#355c74] hover:bg-sky-50'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="block text-[10px] font-bold text-[#355c74]">
            自动翻译玩家输入（发给 AI 前）
            <select
              value={translationConfig.translateInputTo}
              onChange={(e) => setTranslationConfig((prev) => ({ ...prev, translateInputTo: e.target.value as TavernTranslationConfig['translateInputTo'] }))}
              className="mt-1 w-full rounded-xl border border-sky-100 bg-white px-3 py-2 text-xs text-slate-800"
            >
              <option value="off">关闭（原文发送）</option>
              <option value="en">自动译为英文发送 (English)</option>
              <option value="ja">自动译为日文发送 (日本語)</option>
              <option value="ko">自动译为韩文发送 (한국어)</option>
            </select>
          </label>

          <label className="block text-[10px] font-bold text-[#355c74]">
            自动翻译 AI 回复（展示给玩家）
            <select
              value={translationConfig.translateOutputTo}
              onChange={(e) => setTranslationConfig((prev) => ({ ...prev, translateOutputTo: e.target.value as TavernTranslationConfig['translateOutputTo'] }))}
              className="mt-1 w-full rounded-xl border border-sky-100 bg-white px-3 py-2 text-xs text-slate-800"
            >
              <option value="zh-CN">自动译为简体中文</option>
              <option value="off">关闭（仅手点消息下方“译”按需翻译）</option>
            </select>
          </label>

          <label className="block text-[10px] font-bold text-[#355c74]">
            译文显示方式
            <select
              value={translationConfig.displayMode}
              onChange={(e) => setTranslationConfig((prev) => ({ ...prev, displayMode: e.target.value as TavernTranslationConfig['displayMode'] }))}
              className="mt-1 w-full rounded-xl border border-sky-100 bg-white px-3 py-2 text-xs text-slate-800"
            >
              <option value="bilingual">双语对照（原文 + 译文同屏）</option>
              <option value="translated_only">优先显示译文（可随时点击切换原文）</option>
            </select>
          </label>

          <label className="flex items-center justify-between rounded-xl border border-sky-100 bg-sky-50/40 px-3 py-2 text-[10.5px] font-bold text-[#2b4d63] cursor-pointer">
            <span>同步翻译 AI 思维链（CoT / Reasoning）</span>
            <input
              type="checkbox"
              checked={translationConfig.translateReasoning === true}
              onChange={(e) => setTranslationConfig((prev) => ({ ...prev, translateReasoning: e.target.checked }))}
              className="h-3.5 w-3.5 accent-sky-600"
            />
          </label>

          <label className="flex items-center justify-between rounded-xl border border-sky-100 bg-sky-50/40 px-3 py-2 text-[10.5px] font-bold text-[#2b4d63] cursor-pointer">
            <span>自动跳过同语种消息（防中文翻中文浪费 Token）</span>
            <input
              type="checkbox"
              checked={translationConfig.autoSkipSameLanguage !== false}
              onChange={(e) => setTranslationConfig((prev) => ({ ...prev, autoSkipSameLanguage: e.target.checked }))}
              className="h-3.5 w-3.5 accent-sky-600"
            />
          </label>

          <label className="flex items-center justify-between rounded-xl border border-sky-100 bg-sky-50/40 px-3 py-2 text-[10.5px] font-bold text-[#2b4d63] cursor-pointer">
            <span>优先复用「辅助轻量模型」执行翻译</span>
            <input
              type="checkbox"
              checked={translationConfig.useUtilityModel !== false}
              onChange={(e) => setTranslationConfig((prev) => ({ ...prev, useUtilityModel: e.target.checked }))}
              className="h-3.5 w-3.5 accent-sky-600"
            />
          </label>

          <button
            type="button"
            onClick={() => {
              const saved = saveTavernTranslationConfig(translationConfig);
              setTranslationConfig(saved);
              flashNotice(saved.enabled ? '双语翻译已启用并保存' : '双语翻译设置已保存（仍可在任意消息下点“译”手动翻译）');
            }}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-sky-600 py-2.5 text-[11px] font-black text-white shadow-sm"
          >
            <Save className="h-3.5 w-3.5" />
            保存双语翻译设置
          </button>
        </div>

        {/* ST 1.19 `extensions/caption` AI 识图自定义提示词与上下文模板 */}
        <div className="mt-4 space-y-2.5 border-t border-sky-100 pt-4">
          <div className="text-[11px] font-black text-slate-800">🖼️ AI 识图提示词与模板（ST extensions/caption）</div>
          <p className="text-[10px] text-slate-500">发送图片给角色时自动生成画面文字记忆，便于纯文本模型或长对话回溯。</p>
          <label className="block text-[10px] font-bold text-[#355c74]">
            识图风格预设
            <select
              value={captionConfig.preset}
              onChange={(e) => {
                const preset = e.target.value as TavernCaptionPresetId;
                setCaptionConfig((prev) => ({
                  ...prev,
                  preset,
                  prompt: preset === 'custom' ? prev.prompt : TAVERN_CAPTION_PRESETS[preset].prompt,
                }));
              }}
              className="mt-1 w-full rounded-xl border border-sky-100 bg-white px-3 py-2 text-xs text-slate-800"
            >
              <option value="objective">客观详述（默认）</option>
              <option value="literary">二次元 / 轻小说氛围描写</option>
              <option value="ocr">截图文字 / OCR 提取优先</option>
              <option value="custom">自定义识图 Prompt</option>
            </select>
          </label>
          <label className="block text-[10px] font-bold text-[#355c74]">
            识图指令 Prompt
            <textarea
              rows={2}
              value={captionConfig.prompt}
              onChange={(e) => setCaptionConfig((prev) => ({ ...prev, preset: 'custom', prompt: e.target.value }))}
              className="mt-1 w-full rounded-xl border border-sky-100 bg-white px-3 py-2 text-[11px] text-slate-800"
            />
          </label>
          <label className="block text-[10px] font-bold text-[#355c74]">
            上下文注入模板（必须含 {'{{caption}}'}，可选 {'{{user}}'} / {'{{char}}'}）
            <input
              type="text"
              value={captionConfig.template}
              onChange={(e) => setCaptionConfig((prev) => ({ ...prev, template: e.target.value }))}
              placeholder="[{{user}} 给 {{char}} 发了一张图片：{{caption}}]"
              className="mt-1 w-full rounded-xl border border-sky-100 bg-white px-3 py-2 font-mono text-[10.5px] text-slate-800"
            />
          </label>
          <label className="flex items-start gap-2 rounded-xl border border-sky-100 bg-sky-50/50 px-3 py-2 text-[10.5px] text-slate-700">
            <input
              type="checkbox"
              checked={Boolean(captionConfig.refineMode)}
              onChange={(e) => {
                const next = { ...captionConfig, refineMode: e.target.checked };
                setCaptionConfig(next);
                saveTavernImageCaptionConfig(next);
              }}
              className="mt-0.5 h-3.5 w-3.5 rounded accent-indigo-600"
            />
            <span>
              <span className="font-black text-slate-800">开启识图精修模式（refine_mode）</span>
              <span className="mt-0.5 block text-[9.5px] text-slate-500">
                发图或对历史旧图补配描述后，先弹出可编辑确认框微调画面细节，确认后再写入聊天与模型上下文。
              </span>
            </span>
          </label>
          <button
            type="button"
            onClick={() => {
              const saved = saveTavernImageCaptionConfig(captionConfig);
              setCaptionConfig(saved);
              flashNotice('AI 识图提示词与模板已保存');
            }}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 py-2 text-[11px] font-black text-white shadow-sm"
          >
            <Save className="h-3.5 w-3.5" />
            保存识图模板设置
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-[26px] border border-purple-200 bg-gradient-to-br from-[#faf5ff] via-white to-[#fff1f8] p-4 shadow-[0_12px_30px_rgba(147,51,234,0.08)]">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-1.5 text-sm font-black text-[#4c1d95]">
            <Volume2 className="h-4 w-4 text-purple-600" />
            自定义 TTS 与流式分句播报
          </h3>
          <p className="mt-1 text-[10px] leading-relaxed text-[#6b4d8b]">
            支持接入 GPT-SoVITS、Fish Audio、OpenAI 兼容 TTS、ElevenLabs 等外部音色，并支持在 AI 流式打字时按自然句边生成边播放语音。
          </p>
        </div>
      </div>

      <div className="mt-3.5 space-y-3">
        <label className="flex items-start gap-2 rounded-2xl border border-purple-200 bg-purple-50/70 p-2.5 text-[10.5px] text-[#4c1d95] cursor-pointer">
          <input
            type="checkbox"
            checked={customTtsConfig.streamingSpeech}
            onChange={(e) => setCustomTtsConfig((prev) => ({ ...prev, streamingSpeech: e.target.checked }))}
            className="mt-0.5 h-3.5 w-3.5 accent-purple-600"
          />
          <span>
            <strong>启用流式分句边生成边播</strong>：开启语音自动播放后，无需等待整段回复生成完毕，每写完一句台词即刻加入语音队列朗读（自动跳过思维链、状态栏与代码）。
          </span>
        </label>

        <label className="block text-[10px] font-bold text-[#58337a]">
          语音合成引擎通道
          <select
            value={customTtsConfig.provider}
            onChange={(e) => {
              const nextProvider = e.target.value as TavernCustomTtsProvider;
              const meta = TAVERN_CUSTOM_TTS_PROVIDER_META[nextProvider];
              setCustomTtsConfig((prev) => {
                const nextDraft = {
                  ...prev,
                  provider: nextProvider,
                  baseUrl: meta.defaultUrl,
                  model: meta.defaultModel,
                  voiceId: meta.defaultVoice,
                };
                return getCustomTtsCredentialScope(prev) === getCustomTtsCredentialScope(nextDraft)
                  ? nextDraft
                  : { ...nextDraft, apiKey: '', rememberApiKey: false };
              });
            }}
            className="mt-1 w-full rounded-xl border border-purple-100 bg-white px-3 py-2 text-xs text-slate-800"
          >
            {(Object.keys(TAVERN_CUSTOM_TTS_PROVIDER_META) as TavernCustomTtsProvider[]).map((prov) => (
              <option key={prov} value={prov}>
                {TAVERN_CUSTOM_TTS_PROVIDER_META[prov].label}
              </option>
            ))}
          </select>
          <span className="mt-1 block text-[9.5px] font-normal text-[#735494]">
            {TAVERN_CUSTOM_TTS_PROVIDER_META[customTtsConfig.provider].hint}
          </span>
        </label>

        {customTtsConfig.provider !== 'off' && (
          <>
            <label className="block text-[10px] font-bold text-[#58337a]">
              接口地址 (Base URL)
              <input
                value={customTtsConfig.baseUrl}
                onChange={(e) => setCustomTtsConfig((prev) => {
                  const next = { ...prev, baseUrl: e.target.value };
                  return getCustomTtsCredentialScope(prev) === getCustomTtsCredentialScope(next)
                    ? next
                    : { ...next, apiKey: '', rememberApiKey: false };
                })}
                placeholder={TAVERN_CUSTOM_TTS_PROVIDER_META[customTtsConfig.provider].defaultUrl}
                className="mt-1 w-full rounded-xl border border-purple-100 bg-white px-3 py-2 font-mono text-xs text-slate-800"
              />
            </label>

            <label className="block text-[10px] font-bold text-[#58337a]">
              API Key（本地 GPT-SoVITS 可留空）
              <div className="mt-1 flex items-center gap-1.5">
                <input
                  type={showTtsKey ? 'text' : 'password'}
                  value={customTtsConfig.apiKey}
                  onChange={(e) => setCustomTtsConfig((prev) => ({ ...prev, apiKey: e.target.value }))}
                  placeholder="sk-... / xi-api-key"
                  className="flex-1 rounded-xl border border-purple-100 bg-white px-3 py-2 font-mono text-xs text-slate-800"
                />
                <button
                  type="button"
                  onClick={() => setShowTtsKey((v) => !v)}
                  aria-label={showTtsKey ? '隐藏 API Key' : '显示 API Key'}
                  className="rounded-xl border border-purple-100 bg-white p-2 text-purple-700"
                >
                  {showTtsKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </label>

            <label className="flex items-center gap-1.5 text-[10px] font-bold text-[#58337a]">
              <input
                type="checkbox"
                checked={customTtsConfig.rememberApiKey}
                onChange={(e) => setCustomTtsConfig((prev) => ({ ...prev, rememberApiKey: e.target.checked }))}
                className="accent-purple-600"
              />
              在此设备记住 TTS API Key
            </label>

            <div className="grid grid-cols-3 gap-2">
              <label className="block text-[10px] font-bold text-[#58337a]">
                模型 ID
                <input
                  value={customTtsConfig.model}
                  onChange={(e) => setCustomTtsConfig((prev) => ({ ...prev, model: e.target.value }))}
                  placeholder="tts-1"
                  className="mt-1 w-full rounded-xl border border-purple-100 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800"
                />
              </label>
              <label className="block text-[10px] font-bold text-[#58337a]">
                {customTtsConfig.provider === 'fish_audio' ? 'Reference ID' : '音色 Voice ID'}
                <input
                  value={customTtsConfig.voiceId}
                  onChange={(e) => setCustomTtsConfig((prev) => ({ ...prev, voiceId: e.target.value }))}
                  placeholder="alloy / reference_id"
                  className="mt-1 w-full rounded-xl border border-purple-100 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800"
                />
              </label>
              <label className="block text-[10px] font-bold text-[#58337a]">
                语速 ({customTtsConfig.speed}x)
                <input
                  type="number"
                  min={0.5}
                  max={2}
                  step={0.1}
                  value={customTtsConfig.speed}
                  onChange={(e) => setCustomTtsConfig((prev) => ({ ...prev, speed: Number(e.target.value) || 1.0 }))}
                  className="mt-1 w-full rounded-xl border border-purple-100 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800"
                />
              </label>
            </div>

            {customTtsConfig.provider === 'minimax' && (
              <label className="block text-[10px] font-bold text-[#58337a]">
                MiniMax Group ID（可选，按账号要求填写）
                <input
                  value={customTtsConfig.groupId || ''}
                  onChange={(e) => setCustomTtsConfig((prev) => ({ ...prev, groupId: e.target.value }))}
                  placeholder="例如：1801234567890"
                  className="mt-1 w-full rounded-xl border border-purple-100 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800"
                />
              </label>
            )}

            {(customTtsConfig.provider === 'gpt_sovits' || customTtsConfig.provider === 'cosyvoice') && (
              <div className="space-y-2 rounded-2xl border border-purple-100 bg-white/80 p-2.5">
                <div className="grid grid-cols-[1fr_auto] gap-2">
                  <label className="block text-[10px] font-bold text-[#58337a]">
                    参考音频路径 (ref_audio_path)
                    <input
                      value={customTtsConfig.refAudioPath || ''}
                      onChange={(e) => setCustomTtsConfig((prev) => ({ ...prev, refAudioPath: e.target.value }))}
                      placeholder="例如：ref/char_happy.wav"
                      className="mt-1 w-full rounded-xl border border-purple-100 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800"
                    />
                  </label>
                  <label className="block text-[10px] font-bold text-[#58337a]">
                    语种
                    <select
                      value={customTtsConfig.textLang || 'zh'}
                      onChange={(e) => setCustomTtsConfig((prev) => ({ ...prev, textLang: e.target.value as TavernCustomTtsConfig['textLang'] }))}
                      className="mt-1 w-full rounded-xl border border-purple-100 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                    >
                      <option value="zh">中文 (zh)</option>
                      <option value="ja">日语 (ja)</option>
                      <option value="en">英语 (en)</option>
                      <option value="auto">自动 (auto)</option>
                    </select>
                  </label>
                </div>
                <label className="block text-[10px] font-bold text-[#58337a]">
                  参考音频对应文本 (prompt_text)
                  <input
                    value={customTtsConfig.promptText || ''}
                    onChange={(e) => setCustomTtsConfig((prev) => ({ ...prev, promptText: e.target.value }))}
                    placeholder="填写参考音频里说的那句话"
                    className="mt-1 w-full rounded-xl border border-purple-100 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                  />
                </label>
              </div>
            )}

            {availableCards.length > 0 && (() => {
              const q = voiceMapSearch.trim().toLowerCase();
              const sortedCards = [...availableCards].sort((a, b) => {
                const aMapped = customTtsConfig.voiceMap?.[a.id]?.trim() ? 1 : 0;
                const bMapped = customTtsConfig.voiceMap?.[b.id]?.trim() ? 1 : 0;
                return bMapped - aMapped;
              });
              const filtered = q
                ? sortedCards.filter((c) => c.name.toLowerCase().includes(q) || (c.nickname || '').toLowerCase().includes(q))
                : sortedCards;
              const displayed = voiceMapShowAll || q ? filtered : filtered.slice(0, 24);
              const hiddenCount = Math.max(0, filtered.length - displayed.length);
              return (
                <div className="space-y-2 rounded-2xl border border-purple-100 bg-white/85 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="text-[10.5px] font-black text-[#4c2479]">🎭 群聊角色声线映射表 ({availableCards.length} 张卡)</span>
                    <span className="text-[9px] text-slate-400">已映射优先 · 留空沿用默认音色</span>
                  </div>
                  {availableCards.length > 8 && (
                    <input
                      type="text"
                      data-testid="voice-map-search-input"
                      value={voiceMapSearch}
                      onChange={(e) => setVoiceMapSearch(e.target.value)}
                      placeholder={`搜索全部 ${availableCards.length} 张角色卡名…`}
                      className="w-full rounded-lg border border-purple-100 bg-purple-50/40 px-2.5 py-1 text-[10px] text-slate-700 outline-none focus:border-purple-400"
                    />
                  )}
                  <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                    {displayed.map((card) => {
                      const mappedVoice = customTtsConfig.voiceMap?.[card.id] || '';
                      return (
                        <div key={card.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] items-center gap-2">
                          <span className="truncate text-[10px] font-bold text-slate-700" title={card.name}>
                            {mappedVoice.trim() ? '🎙 ' : ''}{card.name}
                          </span>
                          <input
                            value={mappedVoice}
                            onChange={(e) => {
                              const val = e.target.value;
                              setCustomTtsConfig((prev) => {
                                const nextMap = { ...(prev.voiceMap || {}) };
                                if (val.trim()) nextMap[card.id] = val;
                                else delete nextMap[card.id];
                                return { ...prev, voiceMap: nextMap };
                              });
                            }}
                            placeholder={customTtsConfig.voiceId || '专属 Voice ID / 音色名'}
                            className="rounded-lg border border-purple-100 bg-slate-50/70 px-2 py-1 font-mono text-[10px] text-slate-700 outline-none focus:border-purple-400 focus:bg-white"
                          />
                        </div>
                      );
                    })}
                  </div>
                  {hiddenCount > 0 && (
                    <button
                      type="button"
                      data-testid="voice-map-show-all-btn"
                      onClick={() => setVoiceMapShowAll(true)}
                      className="w-full rounded-lg border border-purple-200 bg-purple-50/60 py-1 text-[9.5px] font-bold text-purple-700 hover:bg-purple-100"
                    >
                      展开全部角色卡（还有 {hiddenCount} 张）
                    </button>
                  )}
                </div>
              );
            })()}
          </>
        )}

        <div className="grid grid-cols-[auto_1fr] gap-2">
          {customTtsConfig.provider !== 'off' && (
            <button
              type="button"
              disabled={ttsTesting}
              onClick={async () => {
                setTtsTesting(true);
                try {
                  const saved = saveTavernCustomTtsConfig(customTtsConfig);
                  if (isMountedRef.current) setCustomTtsConfig(saved);
                  await speakWithCustomTts('你好呀，这是一段自定义角色语音通道连通性测试。', saved);
                  if (isMountedRef.current) flashNotice('自定义 TTS 试听播放完成');
                } catch (err) {
                  if (isMountedRef.current) flashNotice(err instanceof Error ? err.message : '自定义 TTS 试听失败');
                } finally {
                  if (isMountedRef.current) setTtsTesting(false);
                }
              }}
              className="flex items-center justify-center gap-1 rounded-xl border border-purple-200 bg-white px-3 py-2.5 text-[11px] font-black text-purple-700 hover:bg-purple-50 disabled:opacity-50"
            >
              <Volume2 className="h-3.5 w-3.5" />
              {ttsTesting ? '合成中…' : '试听测试'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              const saved = saveTavernCustomTtsConfig(customTtsConfig);
              setCustomTtsConfig(saved);
              flashNotice(
                saved.provider !== 'off'
                  ? `已启用 ${TAVERN_CUSTOM_TTS_PROVIDER_META[saved.provider].label}${saved.streamingSpeech ? '（含流式分句播报）' : ''}`
                  : `已保存语音配置${saved.streamingSpeech ? '（已启用流式分句边生成边播）' : ''}`,
              );
            }}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-purple-600 py-2.5 text-[11px] font-black text-white shadow-sm"
          >
            <Save className="h-3.5 w-3.5" />
            保存 TTS 与流式播报设置
          </button>
        </div>

        {/* Galgame 风格打字机 Blip 轻音效 */}
        <div className="mt-3 space-y-2.5 rounded-2xl border border-pink-200/80 bg-pink-50/45 p-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h5 className="text-[11px] font-black text-[#6a214b]">🎹 Galgame 打字机轻音效 (Text Blip)</h5>
              <p className="text-[9px] text-slate-500">纯 Web Audio 零素材合成，流式吐字时发出柔和轻音，不同角色自动微调专属音高。</p>
            </div>
            <label className="flex shrink-0 items-center gap-1.5 text-[10px] font-black text-pink-700">
              <input
                type="checkbox"
                checked={blipConfig.enabled}
                onChange={(e) => {
                  const next = saveTavernTextBlipConfig({ enabled: e.target.checked });
                  setBlipConfig(next);
                  if (next.enabled) playTavernTextBlip({ force: true, configOverride: next });
                }}
                className="accent-pink-600"
              />
              {blipConfig.enabled ? '已开启' : '默认关闭'}
            </label>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <label className="block text-[9.5px] font-bold text-slate-600">
              音色波形
              <select
                value={blipConfig.waveform}
                onChange={(e) => {
                  const next = saveTavernTextBlipConfig({ waveform: e.target.value as TavernBlipWaveform });
                  setBlipConfig(next);
                  playTavernTextBlip({ force: true, configOverride: next });
                }}
                className="mt-1 w-full rounded-xl border border-pink-200 bg-white px-2 py-1 text-[10.5px] text-slate-700"
              >
                <option value="sine">柔和正弦</option>
                <option value="triangle">清脆三角</option>
                <option value="square">复古方波</option>
              </select>
            </label>
            <label className="block text-[9.5px] font-bold text-slate-600">
              基准音高 ({blipConfig.basePitchHz}Hz)
              <input
                type="range"
                min={180}
                max={920}
                step={20}
                value={blipConfig.basePitchHz}
                onChange={(e) => {
                  const next = saveTavernTextBlipConfig({ basePitchHz: Number(e.target.value) });
                  setBlipConfig(next);
                }}
                className="mt-2 w-full accent-pink-500"
              />
            </label>
            <label className="block text-[9.5px] font-bold text-slate-600">
              音量 ({Math.round(blipConfig.volume * 100)}%)
              <input
                type="range"
                min={0.02}
                max={0.3}
                step={0.02}
                value={blipConfig.volume}
                onChange={(e) => {
                  const next = saveTavernTextBlipConfig({ volume: Number(e.target.value) });
                  setBlipConfig(next);
                }}
                className="mt-2 w-full accent-pink-500"
              />
            </label>
          </div>
          <button
            type="button"
            onClick={() => playTavernTextBlip({ force: true, configOverride: blipConfig })}
            className="rounded-xl border border-pink-200 bg-white px-3 py-1 text-[10px] font-bold text-pink-700 hover:bg-pink-50 active:scale-95"
          >
            🔊 试听打字轻音
          </button>
        </div>
      </div>
    </section>
  );
};

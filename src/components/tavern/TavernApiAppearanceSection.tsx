import React, { useState } from 'react';
import { Check, Sparkles } from 'lucide-react';
import { DelimitedListInput } from './DelimitedListInput';
import { exportTextFile } from '../../core/ui/exportFile';
import { getTavernTtsVoiceOptions } from '../../core/tavern/tavernVoice';
import {
  applyTavernUiThemeToGeneration,
  parseTavernUiThemeJson,
  serializeTavernUiThemeJson,
  TAVERN_BUILT_IN_UI_THEMES,
} from '../../core/tavern/tavernUiThemes';
import {
  loadTavernSttConfig,
  saveTavernSttConfig,
  type TavernSttHandsFreeConfig,
} from '../../core/tavern/tavernSpeechCommands';
import {
  isDynamicSceneAudioEnabled,
  setDynamicSceneAudioEnabled,
} from '../../core/tavern/sceneAudio';
import {
  loadTavernExternalMediaPolicy,
  saveTavernExternalMediaPolicy,
  type TavernExternalMediaPolicy,
} from '../../core/tavern/tavernExternalMedia';
import {
  playTavernReplyChime,
  type TavernChatDisplayMode,
  type TavernGenerationConfig,
  type TavernTtsNarrateMode,
} from '../../core/tavern/tavernGeneration';

export interface TavernApiAppearanceSectionProps {
  generationConfig: TavernGenerationConfig;
  setGenerationConfig: React.Dispatch<React.SetStateAction<TavernGenerationConfig>>;
  onSaveGenerationImmediate: (next: TavernGenerationConfig) => void;
  onSaveGenerationConfig: () => void;
  generationSavedToast: boolean;
  systemTtsEngine: Parameters<typeof getTavernTtsVoiceOptions>[0];
}

/**
 * Wave 49 (8th Lazy-Split Slimming):
 * 从 TavernApiTab 独立拆分的「外观排版与语音交互」子页签，仅在切换到 `appearance` 时按需加载。
 */
export const TavernApiAppearanceSection: React.FC<TavernApiAppearanceSectionProps> = ({
  generationConfig,
  setGenerationConfig,
  onSaveGenerationImmediate,
  onSaveGenerationConfig,
  generationSavedToast,
  systemTtsEngine,
}) => {
  const [uiThemeNotice, setUiThemeNotice] = useState<{ ok: boolean; message: string } | null>(null);
  const [speakerVoiceNameDraft, setSpeakerVoiceNameDraft] = useState('');
  const [speakerVoiceIdDraft, setSpeakerVoiceIdDraft] = useState('');
  const [sttHandsFree, setSttHandsFree] = useState<TavernSttHandsFreeConfig>(() => loadTavernSttConfig());
  const [sttWakeDraft, setSttWakeDraft] = useState(() => loadTavernSttConfig().wakeWords.join(', '));
  const [dynamicAudioEnabled, setDynamicAudioEnabled] = useState<boolean>(() => isDynamicSceneAudioEnabled());
  const [externalMediaPolicy, setExternalMediaPolicy] = useState<TavernExternalMediaPolicy>(() => loadTavernExternalMediaPolicy());

  return (
    <section className="rounded-3xl border border-pink-100/90 bg-white p-4 sm:p-5 shadow-[0_4px_20px_rgba(233,104,146,0.06)] text-slate-800 space-y-4">
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-pink-50 border border-pink-200 text-pink-600 shadow-sm">
          <Sparkles className="h-5 w-5" />
        </div>
        <div>
          <h4 className="text-sm font-black text-slate-800">外观排版与语音交互</h4>
          <p className="mt-0.5 text-[10.5px] leading-relaxed text-slate-500">
            集中管理聊天阅读布局、无代码视觉字号/气泡/头像样式、自定义 CSS、TTS 朗读过滤、动态场景音效与免提语音输入。
          </p>
        </div>
      </div>

      {/* 卡片 0：ST themes.js UI 外观主题预设与 JSON 导入/导出 */}
      <div data-ui-theme-presets="true" className="space-y-2 rounded-2xl border border-pink-200/80 bg-pink-50/35 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-[11px] font-black text-pink-900">🎭 外观主题方案（ST UI Themes）</span>
            <p className="text-[9.5px] text-slate-500">一键切换视觉主题或导入/导出纯外观 JSON，绝不影响模型与 API Key</p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={async () => {
                const json = serializeTavernUiThemeJson(generationConfig, '我的幻触主题');
                await exportTextFile('phantouch-ui-theme.json', json, { dialogTitle: '导出外观主题 JSON' });
                setUiThemeNotice({ ok: true, message: '已导出当前外观主题 JSON（不含 API Key 与采样器）' });
              }}
              className="rounded-lg border border-pink-200 bg-white px-2 py-1 text-[9.5px] font-bold text-pink-700 hover:bg-pink-100"
            >
              📤 导出主题 JSON
            </button>
            <label className="cursor-pointer rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[9.5px] font-bold text-indigo-700 hover:bg-indigo-50">
              📥 导入主题
              <input
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  if (file.size > 1_048_576) {
                    setUiThemeNotice({ ok: false, message: '主题 JSON 文件超过 1 MB 上限，无法导入' });
                    return;
                  }
                  try {
                    const text = await file.text();
                    const parsed = parseTavernUiThemeJson(text);
                    if (!parsed.theme) {
                      setUiThemeNotice({ ok: false, message: parsed.error || '主题导入失败' });
                      return;
                    }
                    const nextGen = applyTavernUiThemeToGeneration(generationConfig, parsed.theme);
                    setGenerationConfig(nextGen);
                    onSaveGenerationImmediate(nextGen);
                    setUiThemeNotice({ ok: true, message: `已应用导入主题「${parsed.theme.name}」` });
                  } catch {
                    setUiThemeNotice({ ok: false, message: '读取主题文件失败' });
                  }
                }}
              />
            </label>
          </div>
        </div>
        {uiThemeNotice && (
          <p className={`rounded-xl px-2.5 py-1 text-[9.5px] font-bold ${uiThemeNotice.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-600'}`}>
            {uiThemeNotice.message}
          </p>
        )}
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          {TAVERN_BUILT_IN_UI_THEMES.map((preset) => (
            <button
              key={preset.id}
              type="button"
              title={preset.description}
              onClick={() => {
                const nextGen = applyTavernUiThemeToGeneration(generationConfig, preset.theme);
                setGenerationConfig(nextGen);
                onSaveGenerationImmediate(nextGen);
                setUiThemeNotice({ ok: true, message: `已切换外观主题「${preset.name}」` });
              }}
              className="flex flex-col items-start rounded-xl border border-pink-100 bg-white px-2.5 py-2 text-left hover:border-pink-300 hover:bg-pink-50/60 transition"
            >
              <div className="flex w-full items-center justify-between gap-1">
                <span className="truncate text-[10px] font-black text-slate-800">{preset.name}</span>
                <span className="shrink-0 rounded bg-pink-100 px-1 py-0.5 text-[8px] font-bold text-pink-700">{preset.badge}</span>
              </div>
              <span className="mt-0.5 line-clamp-2 text-[8.5px] leading-snug text-slate-500">{preset.description}</span>
            </button>
          ))}
        </div>
      </div>

      {/* 卡片 1：聊天布局与无代码视觉定制 */}
      <div className="space-y-3 rounded-2xl border border-emerald-200/80 bg-emerald-50/35 p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-black text-emerald-900">🎨 聊天布局与无代码视觉定制</span>
          <button
            type="button"
            onClick={() => setGenerationConfig((prev) => ({
              ...prev,
              chatFontSize: undefined,
              chatLineHeight: undefined,
              avatarShape: undefined,
              bubbleOpacity: undefined,
              bubbleBlur: undefined,
            }))}
            className="rounded-md border border-emerald-200 bg-white px-2 py-0.5 text-[9.5px] font-bold text-emerald-700 hover:bg-emerald-50"
          >
            恢复默认排版
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="text-[10px] font-semibold text-slate-600">
            聊天布局模式 (chat_display)
            <select
              value={generationConfig.chatDisplayMode || 'bubbles'}
              onChange={(event) => setGenerationConfig((prev) => ({
                ...prev,
                chatDisplayMode: event.target.value as TavernChatDisplayMode,
              }))}
              className="mt-1 w-full rounded-lg border border-emerald-200 bg-white px-2 py-1.5 text-[10.5px] text-slate-800 outline-none focus:border-emerald-400"
            >
              <option value="bubbles">聊天气泡模式（默认）</option>
              <option value="document">小说文档平铺模式 (Document)</option>
              <option value="single">纯享单页聚焦模式 (Single · 隐藏头像)</option>
            </select>
          </label>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-1 sm:pt-4">
            <label className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={generationConfig.showMessageIds === true}
                onChange={(event) => setGenerationConfig((prev) => ({
                  ...prev,
                  showMessageIds: event.target.checked || undefined,
                }))}
                className="h-3.5 w-3.5 rounded accent-emerald-600"
              />
              楼层号 (#0/#1)
            </label>
            <label className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={generationConfig.hideChatAvatars === true}
                onChange={(event) => setGenerationConfig((prev) => ({
                  ...prev,
                  hideChatAvatars: event.target.checked || undefined,
                }))}
                className="h-3.5 w-3.5 rounded accent-emerald-600"
              />
              隐藏头像
            </label>
            <label className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={generationConfig.showTimestamps === true}
                onChange={(event) => setGenerationConfig((prev) => ({
                  ...prev,
                  showTimestamps: event.target.checked || undefined,
                }))}
                className="h-3.5 w-3.5 rounded accent-emerald-600"
              />
              时间戳 (HH:mm)
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 text-[10px]">
          <label className="space-y-0.5">
            <span className="flex justify-between font-bold text-slate-600">
              <span>正文字号</span>
              <span className="font-mono text-emerald-700">{generationConfig.chatFontSize ?? 14}px</span>
            </span>
            <input
              type="range"
              min={12}
              max={20}
              step={1}
              value={generationConfig.chatFontSize ?? 14}
              onChange={(e) => setGenerationConfig((prev) => ({ ...prev, chatFontSize: Number(e.target.value) }))}
              className="w-full accent-emerald-600"
            />
          </label>
          <label className="space-y-0.5">
            <span className="flex justify-between font-bold text-slate-600">
              <span>正文行高</span>
              <span className="font-mono text-emerald-700">{(generationConfig.chatLineHeight ?? 1.7).toFixed(2)}</span>
            </span>
            <input
              type="range"
              min={1.4}
              max={2.2}
              step={0.05}
              value={generationConfig.chatLineHeight ?? 1.7}
              onChange={(e) => setGenerationConfig((prev) => ({ ...prev, chatLineHeight: Number(e.target.value) }))}
              className="w-full accent-emerald-600"
            />
          </label>
          <label className="space-y-0.5">
            <span className="flex justify-between font-bold text-slate-600">
              <span>气泡不透明度</span>
              <span className="font-mono text-emerald-700">{generationConfig.bubbleOpacity ?? 100}%</span>
            </span>
            <input
              type="range"
              min={60}
              max={100}
              step={5}
              value={generationConfig.bubbleOpacity ?? 100}
              onChange={(e) => setGenerationConfig((prev) => ({ ...prev, bubbleOpacity: Number(e.target.value) }))}
              className="w-full accent-emerald-600"
            />
          </label>
          <label className="space-y-0.5">
            <span className="flex justify-between font-bold text-slate-600">
              <span>画布宽度（平板/宽屏）</span>
              <span className="font-mono text-emerald-700">{generationConfig.chatWidthPercent ?? 100}%</span>
            </span>
            <input
              type="range"
              min={60}
              max={100}
              step={5}
              value={generationConfig.chatWidthPercent ?? 100}
              onChange={(e) => {
                const v = Number(e.target.value);
                setGenerationConfig((prev) => ({ ...prev, chatWidthPercent: v >= 100 ? undefined : v }));
              }}
              className="w-full accent-emerald-600"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
          <div className="flex items-center gap-1.5">
            <span className="font-bold text-slate-600">正文字体:</span>
            {([
              ['system', '无衬线'],
              ['serif', '文学衬线'],
              ['mono', '等宽极客'],
            ] as const).map(([fam, label]) => (
              <button
                key={fam}
                type="button"
                onClick={() => setGenerationConfig((prev) => ({ ...prev, chatFontFamily: fam === 'system' ? undefined : fam }))}
                className={`rounded-lg px-2 py-0.5 font-bold transition ${
                  (generationConfig.chatFontFamily || 'system') === fam
                    ? 'bg-emerald-600 text-white'
                    : 'border border-emerald-200 bg-white text-slate-600 hover:bg-emerald-50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-1.5 font-bold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={generationConfig.reduceBlurEffects === true}
              onChange={(e) => setGenerationConfig((prev) => ({ ...prev, reduceBlurEffects: e.target.checked || undefined }))}
              className="h-3.5 w-3.5 rounded accent-emerald-600"
            />
            ⚡ 去毛玻璃提帧（No Blur）
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
          <div className="flex items-center gap-1.5">
            <span className="font-bold text-slate-600">头像形状:</span>
            {([
              ['circle', '圆形'],
              ['rounded', '圆角方'],
              ['portrait', '竖幅卡'],
            ] as const).map(([shape, label]) => (
              <button
                key={shape}
                type="button"
                onClick={() => setGenerationConfig((prev) => ({ ...prev, avatarShape: shape }))}
                className={`rounded-lg px-2 py-0.5 font-bold transition ${
                  (generationConfig.avatarShape || 'circle') === shape
                    ? 'bg-emerald-600 text-white'
                    : 'border border-emerald-200 bg-white text-slate-600 hover:bg-emerald-50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <label className="inline-flex items-center gap-1.5 font-bold text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={generationConfig.bubbleBlur !== false}
              onChange={(e) => setGenerationConfig((prev) => ({ ...prev, bubbleBlur: e.target.checked ? undefined : false }))}
              className="accent-emerald-600"
            />
            <span>气泡毛玻璃质感</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-emerald-200/60 pt-2 text-[10px]">
          <div className="flex items-center gap-1.5">
            <span className="font-bold text-slate-600">阅读宽度:</span>
            {([
              ['compact', '紧凑'],
              ['standard', '标准'],
              ['wide', '宽屏'],
              ['full', '全宽'],
            ] as const).map(([widthMode, label]) => (
              <button
                key={widthMode}
                type="button"
                onClick={() => setGenerationConfig((prev) => ({
                  ...prev,
                  chatMaxWidth: widthMode === 'standard' ? undefined : widthMode,
                }))}
                className={`rounded-lg px-2 py-0.5 font-bold transition ${
                  (generationConfig.chatMaxWidth || 'standard') === widthMode
                    ? 'bg-emerald-600 text-white'
                    : 'border border-emerald-200 bg-white text-slate-600 hover:bg-emerald-50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-1.5 font-bold text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={generationConfig.reducedMotion === true}
                onChange={(e) => setGenerationConfig((prev) => ({ ...prev, reducedMotion: e.target.checked || undefined }))}
                className="accent-emerald-600"
              />
              <span>减弱动效 (A11y)</span>
            </label>
            <label className="inline-flex items-center gap-1.5 font-bold text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={generationConfig.highContrast === true}
                onChange={(e) => setGenerationConfig((prev) => ({ ...prev, highContrast: e.target.checked || undefined }))}
                className="accent-emerald-600"
              />
              <span>高对比度阅读</span>
            </label>
            <label className="inline-flex items-center gap-1.5 font-bold text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={generationConfig.fastUiMode === true}
                onChange={(e) => setGenerationConfig((prev) => ({ ...prev, fastUiMode: e.target.checked || undefined }))}
                className="accent-emerald-600"
              />
              <span>⚡ 极速流畅模式 (Fast UI)</span>
            </label>
            <label className="inline-flex items-center gap-1.5 font-bold text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={generationConfig.spoilerFreeMode === true}
                onChange={(e) => setGenerationConfig((prev) => ({ ...prev, spoilerFreeMode: e.target.checked || undefined }))}
                className="accent-emerald-600"
              />
              <span>🙈 角色库防剧透 (Spoiler-Free)</span>
            </label>
            <label className="inline-flex items-center gap-1.5 font-bold text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={externalMediaPolicy.forbidExternalMedia}
                onChange={(e) => {
                  const next = saveTavernExternalMediaPolicy({
                    ...externalMediaPolicy,
                    forbidExternalMedia: e.target.checked,
                  });
                  setExternalMediaPolicy(next);
                }}
                className="accent-emerald-600"
              />
              <span>🔒 拦截正文外链图片防 IP 泄露 (forbid_external_media)</span>
            </label>
            {externalMediaPolicy.allowedCardIds.length > 0 && (
              <button
                type="button"
                onClick={() => setExternalMediaPolicy(saveTavernExternalMediaPolicy({ ...externalMediaPolicy, allowedCardIds: [] }))}
                className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-0.5 text-[9.5px] font-bold text-amber-700 hover:bg-amber-100"
              >
                清空已信任外链卡（{externalMediaPolicy.allowedCardIds.length}）
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 gap-2 pt-2 border-t border-emerald-200/60 sm:grid-cols-2">
            <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200/70 bg-white/90 px-2.5 py-1.5">
              <span className="text-[10px] font-bold text-slate-700">🎨 台词引号色 (Dialogue)</span>
              <div className="flex items-center gap-1.5">
                <input
                  type="color"
                  aria-label="台词引号颜色"
                  value={generationConfig.dialogueColor || '#c0265f'}
                  onChange={(e) => setGenerationConfig((prev) => ({ ...prev, dialogueColor: e.target.value }))}
                  className="h-5 w-6 cursor-pointer rounded border border-slate-200 bg-transparent p-0"
                />
                {generationConfig.dialogueColor && (
                  <button
                    type="button"
                    onClick={() => setGenerationConfig((prev) => ({ ...prev, dialogueColor: undefined }))}
                    className="text-[9px] font-bold text-slate-400 hover:text-rose-500"
                  >
                    重置
                  </button>
                )}
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200/70 bg-white/90 px-2.5 py-1.5">
              <span className="text-[10px] font-bold text-slate-700">🪶 旁白动作斜体色 (Italics)</span>
              <div className="flex items-center gap-1.5">
                <input
                  type="color"
                  aria-label="旁白斜体颜色"
                  value={generationConfig.italicsColor || '#4a6f94'}
                  onChange={(e) => setGenerationConfig((prev) => ({ ...prev, italicsColor: e.target.value }))}
                  className="h-5 w-6 cursor-pointer rounded border border-slate-200 bg-transparent p-0"
                />
                {generationConfig.italicsColor && (
                  <button
                    type="button"
                    onClick={() => setGenerationConfig((prev) => ({ ...prev, italicsColor: undefined }))}
                    className="text-[9px] font-bold text-slate-400 hover:text-rose-500"
                  >
                    重置
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-1 pt-1 border-t border-emerald-200/60">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={generationConfig.enableCustomCss !== false}
                onChange={(event) => setGenerationConfig((prev) => ({
                  ...prev,
                  enableCustomCss: event.target.checked ? undefined : false,
                }))}
                className="h-3.5 w-3.5 rounded accent-emerald-600"
              />
              <span>启用自定义 CSS（ST 1.20 独立开关 · 停用不丢代码）</span>
            </label>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setGenerationConfig((prev) => ({
                  ...prev,
                  enableCustomCss: undefined,
                  customCss: '.tavern-chat-root .liquid-bubble-ai {\n  line-height: 1.85;\n  letter-spacing: 0.02em;\n}',
                }))}
                className="rounded-md border border-emerald-200 bg-white px-1.5 py-0.5 text-[9px] font-bold text-emerald-700 hover:bg-emerald-50"
              >
                填入阅读示例
              </button>
              {generationConfig.customCss && (
                <button
                  type="button"
                  onClick={() => setGenerationConfig((prev) => ({ ...prev, customCss: undefined }))}
                  className="rounded-md border border-rose-200 bg-white px-1.5 py-0.5 text-[9px] font-bold text-rose-600 hover:bg-rose-50"
                >
                  清空
                </button>
              )}
            </div>
          </div>
          <textarea
            rows={3}
            maxLength={8000}
            value={generationConfig.customCss || ''}
            onChange={(event) => setGenerationConfig((prev) => ({
              ...prev,
              customCss: event.target.value || undefined,
            }))}
            placeholder=".tavern-chat-root .liquid-bubble-ai { line-height: 1.85; }"
            className={`w-full rounded-lg border border-emerald-200 bg-white p-1.5 font-mono text-[10px] text-slate-700 outline-none focus:border-emerald-400 ${
              generationConfig.enableCustomCss === false ? 'opacity-55' : ''
            }`}
          />
        </div>
      </div>

      {/* 卡片 2：TTS 语音朗读与动态场景音效 */}
      <div className="space-y-2.5 rounded-2xl border border-indigo-200/80 bg-indigo-50/35 p-3">
        <div className="text-[11px] font-black text-indigo-900">🔊 语音朗读（TTS）与动态场景音效</div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="text-[10px] font-semibold text-slate-600">
            TTS 语音朗读过滤（extensions/tts）
            <select
              value={generationConfig.ttsNarrateMode || 'all'}
              onChange={(event) => setGenerationConfig((prev) => ({
                ...prev,
                ttsNarrateMode: event.target.value as TavernTtsNarrateMode,
              }))}
              className="mt-1 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1.5 text-[10px] text-slate-800 outline-none focus:border-indigo-400"
            >
              <option value="all">朗读全文剧情与对白（默认）</option>
              <option value="dialogues_only">跳过 *动作旁白* 与括号描写</option>
              <option value="quoted_only">仅朗读引号内台词（“...” / 「...」）</option>
            </select>
          </label>
          <label className="text-[10px] font-semibold text-slate-600">
            语音朗读倍速 ({(generationConfig.ttsPlaybackRate ?? 1).toFixed(2)}x)
            <input
              type="range"
              min={0.7}
              max={1.8}
              step={0.05}
              value={generationConfig.ttsPlaybackRate ?? 1}
              onChange={(event) => {
                const v = Number(event.target.value);
                setGenerationConfig((prev) => ({
                  ...prev,
                  ttsPlaybackRate: Math.abs(v - 1) < 0.01 ? undefined : v,
                }));
              }}
              className="mt-2 w-full accent-indigo-600"
            />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <label className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={generationConfig.ttsSkipCodeblocks !== false}
              onChange={(event) => setGenerationConfig((prev) => ({
                ...prev,
                ttsSkipCodeblocks: event.target.checked ? undefined : false,
              }))}
              className="h-3.5 w-3.5 rounded accent-indigo-600"
            />
            跳过代码块
          </label>
          <label className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={generationConfig.ttsNarrateTranslatedOnly === true}
              onChange={(event) => setGenerationConfig((prev) => ({
                ...prev,
                ttsNarrateTranslatedOnly: event.target.checked || undefined,
              }))}
              className="h-3.5 w-3.5 rounded accent-indigo-600"
            />
            有译文时优先读译文
          </label>
          <label className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={generationConfig.ttsIgnoreBrackets === true || generationConfig.ttsSkipBrackets === true}
              onChange={(event) => setGenerationConfig((prev) => ({
                ...prev,
                ttsIgnoreBrackets: event.target.checked || undefined,
                ttsSkipBrackets: undefined,
              }))}
              className="h-3.5 w-3.5 rounded accent-indigo-600"
            />
            跳过括号心理/旁白
          </label>
          <label className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={generationConfig.ttsPassAsterisks === true}
              onChange={(event) => setGenerationConfig((prev) => ({
                ...prev,
                ttsPassAsterisks: event.target.checked || undefined,
              }))}
              className="h-3.5 w-3.5 rounded accent-indigo-600"
            />
            保留星号传给 TTS (pass_asterisks)
          </label>
          <label className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={generationConfig.ttsNarrateByParagraphs === true}
              onChange={(event) => setGenerationConfig((prev) => ({
                ...prev,
                ttsNarrateByParagraphs: event.target.checked || undefined,
              }))}
              className="h-3.5 w-3.5 rounded accent-indigo-600"
            />
            逐段流式播报（首段秒出声）
          </label>
          <label className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={generationConfig.ttsApplyRegex === true}
              onChange={(event) => setGenerationConfig((prev) => ({
                ...prev,
                ttsApplyRegex: event.target.checked || undefined,
              }))}
              className="h-3.5 w-3.5 rounded accent-indigo-600"
            />
            朗读前正则净化
          </label>
          {generationConfig.ttsApplyRegex && (
            <input
              type="text"
              value={generationConfig.ttsRegexPattern || ''}
              onChange={(event) => setGenerationConfig((prev) => ({
                ...prev,
                ttsRegexPattern: event.target.value.slice(0, 300) || undefined,
              }))}
              placeholder="剔除正则（如 /【[^】]+】|\\[[^\\]]+\\]/g，不改聊天正文）"
              className="w-full rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 font-mono text-[10px] text-slate-700 outline-none focus:border-indigo-400"
            />
          )}
          <div className="w-full space-y-1 rounded-xl border border-indigo-100 bg-indigo-50/35 p-2">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="text-[9.5px] font-bold text-indigo-900">🏷️ 朗读跳过标签块（skip_tags，逗号分隔）</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setGenerationConfig((prev) => ({
                    ...prev,
                    ttsSkipTags: ['status', 'ooc', 'small', 'details', 'thinking'],
                  }))}
                  className="rounded-md border border-indigo-200 bg-white px-1.5 py-0.5 text-[8.5px] font-bold text-indigo-700 hover:bg-indigo-100"
                >
                  常用预设
                </button>
                <button
                  type="button"
                  onClick={() => setGenerationConfig((prev) => ({
                    ...prev,
                    ttsSkipTags: undefined,
                  }))}
                  className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[8.5px] font-bold text-slate-600 hover:bg-slate-100"
                >
                  清空
                </button>
              </div>
            </div>
            <DelimitedListInput
              values={generationConfig.ttsSkipTags}
              splitRegex={/[,，\s]+/}
              maxItems={20}
              maxItemLength={40}
              dedupe
              transformItem={(t) => t.toLowerCase().replace(/^<|>$/g, '').replace(/[^a-z0-9_-]/g, '')}
              onChangeValues={(tags) => setGenerationConfig((prev) => ({
                ...prev,
                ttsSkipTags: tags.length > 0 ? tags : undefined,
              }))}
              placeholder="如：status, ooc, small, details（跳过标签及内部全部文字，防止读出状态栏）"
              className="w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 font-mono text-[9.5px] text-slate-700 outline-none focus:border-indigo-400"
            />
          </div>
          <label className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={generationConfig.ttsDualVoiceEnabled === true}
              onChange={(event) => setGenerationConfig((prev) => ({
                ...prev,
                ttsDualVoiceEnabled: event.target.checked || undefined,
              }))}
              className="h-3.5 w-3.5 rounded accent-indigo-600"
            />
            旁白 / 台词双音色分轨朗读
          </label>
          <span className="inline-flex items-center gap-1.5">
            <label className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={generationConfig.playMessageSound === true}
                onChange={(event) => setGenerationConfig((prev) => ({
                  ...prev,
                  playMessageSound: event.target.checked || undefined,
                }))}
                className="h-3.5 w-3.5 rounded accent-indigo-600"
              />
              回复完成轻提示音
            </label>
            <button
              type="button"
              onClick={() => { playTavernReplyChime(); }}
              className="rounded-md border border-indigo-200 bg-white px-1.5 py-0.5 text-[9px] font-bold text-indigo-700 hover:bg-indigo-50"
            >
              试听
            </button>
            {generationConfig.playMessageSound === true && (
              <label className="flex items-center gap-1 text-[9.5px] font-semibold text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={generationConfig.playSoundUnfocused === true}
                  onChange={(event) => setGenerationConfig((prev) => ({
                    ...prev,
                    playSoundUnfocused: event.target.checked || undefined,
                  }))}
                  className="h-3 w-3 rounded accent-indigo-600"
                />
                仅后台/失焦响铃
              </label>
            )}
          </span>
        </div>

        {(() => {
          const ttsVoiceOptions = getTavernTtsVoiceOptions(systemTtsEngine);
          const speakerMapEntries = Object.entries(generationConfig.ttsSpeakerVoiceMap || {});
          return (
            <div className="space-y-2 rounded-xl border border-indigo-200/70 bg-white/85 p-2.5">
              {generationConfig.ttsDualVoiceEnabled && (
                <label className="block text-[10px] font-semibold text-slate-700">
                  🎙️ 旁白专属音色（引号外旁白使用此音色，引号内台词使用角色音色）
                  {ttsVoiceOptions.length > 0 ? (
                    <select
                      value={generationConfig.ttsNarratorVoiceId || ''}
                      onChange={(e) => setGenerationConfig((prev) => ({
                        ...prev,
                        ttsNarratorVoiceId: e.target.value || undefined,
                      }))}
                      className="mt-1 w-full rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 text-[10.5px] text-slate-800"
                    >
                      <option value="">默认系统音色（未指定旁白声优）</option>
                      {ttsVoiceOptions.map((opt) => (
                        <option key={opt.id} value={opt.id}>{opt.name} · {opt.gender}（{opt.detail}）</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={generationConfig.ttsNarratorVoiceId || ''}
                      onChange={(e) => setGenerationConfig((prev) => ({
                        ...prev,
                        ttsNarratorVoiceId: e.target.value.trim().slice(0, 120) || undefined,
                      }))}
                      placeholder="输入旁白音色 ID（切换硅基流动 / 火山 TTS 后可下拉选择）"
                      className="mt-1 w-full rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 text-[10.5px] text-slate-800"
                    />
                  )}
                </label>
              )}

              <div className="space-y-1.5">
                <div className="text-[10px] font-bold text-indigo-800">
                  🎭 群聊 / 多角色分声优映射（ST voiceMap，共 {speakerMapEntries.length} 条）
                </div>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[1fr_1fr_auto]">
                  <input
                    type="text"
                    value={speakerVoiceNameDraft}
                    onChange={(e) => setSpeakerVoiceNameDraft(e.target.value)}
                    placeholder="发言角色名（如 莲 / 林汐）"
                    className="rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[10px] text-slate-800"
                  />
                  {ttsVoiceOptions.length > 0 ? (
                    <select
                      value={speakerVoiceIdDraft}
                      onChange={(e) => setSpeakerVoiceIdDraft(e.target.value)}
                      className="rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[10px] text-slate-800"
                    >
                      <option value="">选择专属声优…</option>
                      {ttsVoiceOptions.map((opt) => (
                        <option key={opt.id} value={opt.id}>{opt.name} ({opt.gender})</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={speakerVoiceIdDraft}
                      onChange={(e) => setSpeakerVoiceIdDraft(e.target.value)}
                      placeholder="音色 ID"
                      className="rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[10px] text-slate-800"
                    />
                  )}
                  <button
                    type="button"
                    disabled={!speakerVoiceNameDraft.trim() || !speakerVoiceIdDraft.trim()}
                    onClick={() => {
                      const name = speakerVoiceNameDraft.trim().slice(0, 60);
                      const voiceId = speakerVoiceIdDraft.trim().slice(0, 120);
                      if (!name || !voiceId) return;
                      setGenerationConfig((prev) => ({
                        ...prev,
                        ttsSpeakerVoiceMap: { ...(prev.ttsSpeakerVoiceMap || {}), [name]: voiceId },
                      }));
                      setSpeakerVoiceNameDraft('');
                      setSpeakerVoiceIdDraft('');
                    }}
                    className="rounded-lg bg-indigo-600 px-2.5 py-1 text-[10px] font-bold text-white disabled:opacity-40"
                  >
                    绑定
                  </button>
                </div>
                {speakerMapEntries.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {speakerMapEntries.map(([spName, vId]) => {
                      const matchedOpt = ttsVoiceOptions.find((o) => o.id === vId);
                      return (
                        <span key={spName} className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50/70 px-2 py-0.5 text-[9.5px] font-semibold text-indigo-800">
                          {spName} → {matchedOpt?.name || vId}
                          <button
                            type="button"
                            onClick={() => {
                              setGenerationConfig((prev) => {
                                const next = { ...(prev.ttsSpeakerVoiceMap || {}) };
                                delete next[spName];
                                return { ...prev, ttsSpeakerVoiceMap: Object.keys(next).length > 0 ? next : undefined };
                              });
                            }}
                            className="text-indigo-400 hover:text-rose-600"
                            aria-label={`移除 ${spName} 声优绑定`}
                          >
                            ×
                          </button>
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          );
        })()}

        <div className="rounded-xl border border-indigo-200/70 bg-white/80 p-2.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10.5px] font-black text-indigo-900">🌧️ 动态场景音效联动（ST Dynamic Audio）</div>
            <div className="text-[9.5px] text-slate-500">
              AI 回复出现雨夜、壁炉、咖啡馆、海边、森林等场景描写时自动切换环境白噪音
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              const next = setDynamicSceneAudioEnabled(!dynamicAudioEnabled);
              setDynamicAudioEnabled(next);
            }}
            className={`shrink-0 rounded-full px-3 py-1 text-[10px] font-black transition ${
              dynamicAudioEnabled
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'border border-slate-200 bg-slate-100 text-slate-600'
            }`}
          >
            {dynamicAudioEnabled ? '已开启' : '已关闭'}
          </button>
        </div>
      </div>

      {/* 卡片 3：免提语音对话增强 */}
      <div className="space-y-2 rounded-2xl border border-sky-200/90 bg-sky-50/40 p-3 text-[10px]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-black text-sky-900">🎙️ 免提语音对话增强（ST Speech Recognition）</span>
          <label className="inline-flex items-center gap-1.5 font-bold text-sky-800 cursor-pointer">
            <input
              type="checkbox"
              checked={sttHandsFree.autoSend}
              onChange={(e) => setSttHandsFree(saveTavernSttConfig({ autoSend: e.target.checked }))}
              className="accent-sky-600"
            />
            <span>识别后自动发送 (Auto-Send)</span>
          </label>
        </div>
        <label className="block font-semibold text-slate-600">
          <span>唤醒词过滤（逗号分隔，留空表示不过滤；如：小酒馆, 角色名）</span>
          <input
            type="text"
            value={sttWakeDraft}
            onChange={(e) => {
              setSttWakeDraft(e.target.value);
              const words = e.target.value.split(/[,，]+/).map((s) => s.trim()).filter(Boolean);
              setSttHandsFree(saveTavernSttConfig({ wakeWords: words }));
            }}
            placeholder="留空则所有语音均生效；填写后仅以唤醒词开头的语音触发"
            className="mt-1 w-full rounded-lg border border-sky-200 bg-white px-2 py-1.5 text-[10px] text-slate-800 outline-none focus:border-sky-400"
          />
        </label>
        <p className="text-[9.5px] text-sky-800/80">
          内置语音口令：{sttHandsFree.commandMappings.map((m) => `「${m.phrase}」→ ${m.command}`).join(' · ')}
        </p>
      </div>

      <button
        type="button"
        onClick={onSaveGenerationConfig}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-pink-500 via-rose-500 to-pink-600 py-3 text-xs font-bold text-white shadow-md shadow-pink-500/25 transition active:scale-[0.98] hover:brightness-105"
      >
        {generationSavedToast ? <Check className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />}
        {generationSavedToast ? '外观与语音设置已保存' : '保存外观与语音设置'}
      </button>
    </section>
  );
};

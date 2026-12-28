// Wave 70: Lazy extracted Quality Guard + World Info Global Scan Strategy panel from TavernApiGenerationSection.tsx
import React from 'react';
import type { TavernGenerationConfig } from '../../core/tavern/tavernGeneration';
import { DEFAULT_AUTO_SWIPE_BLACKLIST } from '../../core/tavern/tavernGeneration';
import { DEFAULT_TAVERN_QUALITY_GUARD, normalizeTavernQualityGuard } from '../../core/tavern/tavernQualityGuard';
import { DelimitedListTextarea } from './DelimitedListInput';

export interface TavernApiGenWorldInfoAndGuardPanelProps {
  activeKey: 'quality_guard' | 'world_info_scan';
  ctx: Record<string, any>;
}

export const TavernApiGenWorldInfoAndGuardPanel: React.FC<TavernApiGenWorldInfoAndGuardPanelProps> = ({ activeKey, ctx }) => {
  const {
    autoSwipeBlacklistText,
    generationConfig,
    setAutoSwipeBlacklistText,
    setGenerationConfig,
    store,
  } = ctx;
  if (activeKey === 'quality_guard') {
                    const qg = normalizeTavernQualityGuard(generationConfig.qualityGuard);
                    const updateQg = (patch: Partial<typeof DEFAULT_TAVERN_QUALITY_GUARD>) => {
                      setGenerationConfig((prev: any) => ({
                        ...prev,
                        qualityGuard: normalizeTavernQualityGuard({ ...qg, ...patch }),
                      }));
                    };
                    return (
                      <div className="sm:col-span-2 space-y-2 rounded-2xl border border-amber-200/80 bg-amber-50/40 px-3 py-2.5 text-[10px]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="flex items-center gap-1.5 text-[11px] font-black text-amber-900 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={qg.enabled}
                              onChange={(e) => updateQg({ enabled: e.target.checked })}
                              className="h-3.5 w-3.5 rounded accent-amber-600"
                            />
                            🛡️ 回复质检与拒答自动重摇护栏（Quality Guard）
                          </label>
                          <span className="text-[9px] text-amber-700">命中空回复/过短/拒答自动重摇并留档 Swipe</span>
                        </div>
                        {qg.enabled && (
                          <div className="space-y-2">
                            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                              <label className="block text-[9.5px] font-bold text-slate-600">
                                最短正文字符数
                                <input
                                  type="number"
                                  min={0}
                                  max={400}
                                  value={qg.minReplyChars}
                                  onChange={(e) => updateQg({ minReplyChars: Math.max(0, Math.min(400, Number(e.target.value) || 0)) })}
                                  className="mt-1 w-full rounded-lg border border-amber-200 bg-white px-2 py-1 text-[10px] text-slate-800"
                                />
                              </label>
                              <label className="block text-[9.5px] font-bold text-slate-600">
                                最多自动重摇次数
                                <input
                                  type="number"
                                  min={1}
                                  max={3}
                                  value={qg.maxAutoRerolls}
                                  onChange={(e) => updateQg({ maxAutoRerolls: Math.max(1, Math.min(3, Number(e.target.value) || 1)) })}
                                  className="mt-1 w-full rounded-lg border border-amber-200 bg-white px-2 py-1 text-[10px] text-slate-800"
                                />
                              </label>
                              <label className="flex items-center gap-1.5 self-end pb-1 text-[9.5px] font-bold text-slate-700 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={qg.detectRefusals}
                                  onChange={(e) => updateQg({ detectRefusals: e.target.checked })}
                                  className="h-3.5 w-3.5 rounded accent-amber-600"
                                />
                                识别常见中英拒答模板
                              </label>
                            </div>
                            <label className="block text-[9.5px] font-bold text-slate-600">
                              自定义拦截短语（每行一个，命中即触发重摇）
                              <DelimitedListTextarea
                                rows={2}
                                values={qg.customBlockPhrases}
                                maxItems={24}
                                onChangeValues={(customBlockPhrases) => updateQg({ customBlockPhrases })}
                                placeholder="例如：作为一个人工智能&#10;无法满足该请求"
                                className="mt-1 w-full rounded-xl border border-amber-200 bg-white p-2 text-[10px] text-slate-700 outline-none focus:border-amber-400"
                              />
                            </label>
                          </div>
                        )}
                      </div>
                    );
  }
  if (activeKey === 'world_info_scan') {
    return (
      <>
                <div className="mt-2 rounded-xl border border-amber-200/70 bg-amber-50/45 p-2.5 space-y-2">
                  <div className="text-[10px] font-black text-amber-900">📚 ST 1.19 世界书全局扫描策略（world-info.js）</div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <label className="block space-y-0.5 text-[9.5px] text-slate-600">
                      <span className="font-semibold text-slate-700">最少激活条数 (min_activations)</span>
                      <input
                        type="number"
                        min={0}
                        max={10}
                        value={generationConfig.worldbookMinActivations ?? 0}
                        onChange={(e) => setGenerationConfig((prev: any) => ({
                          ...prev,
                          worldbookMinActivations: Number(e.target.value) > 0 ? Number(e.target.value) : undefined,
                        }))}
                        className="w-full rounded-lg border border-amber-200 bg-white px-2 py-1 font-mono text-[10px] text-slate-700"
                      />
                    </label>
                    <label className="block space-y-0.5 text-[9.5px] text-slate-600">
                      <span className="font-semibold text-slate-700">兜底最大深度 (depth_max)</span>
                      <input
                        type="number"
                        min={0}
                        max={200}
                        value={generationConfig.worldbookMinActivationsDepthMax ?? 0}
                        onChange={(e) => setGenerationConfig((prev: any) => ({
                          ...prev,
                          worldbookMinActivationsDepthMax: Number(e.target.value) > 0 ? Number(e.target.value) : undefined,
                        }))}
                        className="w-full rounded-lg border border-amber-200 bg-white px-2 py-1 font-mono text-[10px] text-slate-700"
                      />
                    </label>
                    <label className="block space-y-0.5 text-[9.5px] text-slate-600">
                      <span className="font-semibold text-slate-700">上下文占比预算 (budget %)</span>
                      <input
                        type="number"
                        min={0}
                        max={80}
                        step={5}
                        value={generationConfig.worldbookContextPercent ?? 0}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setGenerationConfig((prev: any) => ({
                            ...prev,
                            worldbookContextPercent: v >= 5 ? Math.min(80, Math.round(v)) : undefined,
                          }));
                        }}
                        className="w-full rounded-lg border border-amber-200 bg-white px-2 py-1 font-mono text-[10px] text-slate-700"
                      />
                    </label>
                    <label className="block space-y-0.5 text-[9.5px] text-slate-600">
                      <span className="font-semibold text-slate-700">最大递归层数 (1..5)</span>
                      <input
                        type="number"
                        min={1}
                        max={5}
                        value={generationConfig.worldbookMaxRecursionSteps ?? 3}
                        onChange={(e) => setGenerationConfig((prev: any) => ({
                          ...prev,
                          worldbookMaxRecursionSteps: Number(e.target.value) || 3,
                        }))}
                        className="w-full rounded-lg border border-amber-200 bg-white px-2 py-1 font-mono text-[10px] text-slate-700"
                      />
                    </label>
                    <label className="block space-y-0.5 text-[9.5px] text-slate-600">
                      <span className="font-semibold text-slate-700">多书插入优先级</span>
                      <select
                        value={generationConfig.worldbookInsertionStrategy || 'even'}
                        onChange={(e) => setGenerationConfig((prev: any) => ({
                          ...prev,
                          worldbookInsertionStrategy: e.target.value === 'even' ? undefined : e.target.value as TavernGenerationConfig['worldbookInsertionStrategy'],
                        }))}
                        className="w-full rounded-lg border border-amber-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-700"
                      >
                        <option value="even">均衡按权重 (even)</option>
                        <option value="character_first">角色书优先 (character_first)</option>
                        <option value="global_first">全局书优先 (global_first)</option>
                      </select>
                    </label>
                  </div>
                  <div className="flex flex-wrap gap-3 pt-0.5 text-[10px] font-semibold text-slate-700">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={generationConfig.worldbookDefaultCaseSensitive === true}
                        onChange={(e) => setGenerationConfig((prev: any) => ({ ...prev, worldbookDefaultCaseSensitive: e.target.checked || undefined }))}
                        className="h-3.5 w-3.5 accent-amber-600"
                      />
                      全局默认区分大小写
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={generationConfig.worldbookDefaultMatchWholeWords === true}
                        onChange={(e) => setGenerationConfig((prev: any) => ({ ...prev, worldbookDefaultMatchWholeWords: e.target.checked || undefined }))}
                        className="h-3.5 w-3.5 accent-amber-600"
                      />
                      全局默认整词匹配
                    </label>
                    <label className="flex items-center gap-1.5 text-[10px] font-bold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={generationConfig.worldbookDefaultRecursiveScan === true}
                        onChange={(e) => setGenerationConfig((prev: any) => ({ ...prev, worldbookDefaultRecursiveScan: e.target.checked || undefined }))}
                        className="h-3.5 w-3.5 accent-amber-600"
                      />
                      全局默认递归扫描
                    </label>
                    <label
                      className="flex items-center gap-1.5 text-[10px] font-bold text-slate-700 cursor-pointer"
                      title="ST world_info_include_names：关闭后世界书关键词扫描仅看正文内容，避免角色名意外误触条目"
                    >
                      <input
                        type="checkbox"
                        checked={generationConfig.worldbookIncludeNames !== false}
                        onChange={(e) => setGenerationConfig((prev: any) => ({ ...prev, worldbookIncludeNames: e.target.checked ? undefined : false }))}
                        className="h-3.5 w-3.5 accent-amber-600"
                      />
                      扫描包含角色姓名 (include_names)
                    </label>
                  </div>
                </div>
                <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={generationConfig.smoothStreaming === true}
                    onChange={(event) => setGenerationConfig((prev: any) => ({
                      ...prev,
                      smoothStreaming: event.target.checked || undefined,
                    }))}
                    className="h-3.5 w-3.5 rounded accent-rose-500"
                  />
                  平滑打字机流式渲染（smooth_streaming：缓冲 SSE 块抖动，按帧平滑吐字）
                </label>
                {generationConfig.smoothStreaming && (
                  <div className="space-y-1.5 pl-5">
                    <label className="flex items-center gap-2 text-[10px] font-semibold text-slate-600">
                      <span>吐字速度 ({generationConfig.smoothStreamingSpeed ?? 4}/10)</span>
                      <input
                        type="range"
                        min={1}
                        max={10}
                        step={1}
                        value={generationConfig.smoothStreamingSpeed ?? 4}
                        onChange={(event) => setGenerationConfig((prev: any) => ({
                          ...prev,
                          smoothStreamingSpeed: Number(event.target.value),
                        }))}
                        className="w-32 accent-rose-500"
                      />
                    </label>
                    <label className="flex items-center gap-2 text-[10px] font-semibold text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={generationConfig.smoothStreamingNoThink === true}
                        onChange={(event) => setGenerationConfig((prev: any) => ({
                          ...prev,
                          smoothStreamingNoThink: event.target.checked || undefined,
                        }))}
                        className="h-3.5 w-3.5 rounded accent-rose-500"
                      />
                      思考过程零延迟直出，仅对正文启用平滑缓吐（smooth_streaming_no_think）
                    </label>
                  </div>
                )}
                <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={generationConfig.autoScrollToBottom !== false}
                    onChange={(event) => setGenerationConfig((prev: any) => ({
                      ...prev,
                      autoScrollToBottom: event.target.checked ? undefined : false,
                    }))}
                    className="h-3.5 w-3.5 rounded accent-rose-500"
                  />
                  流式输出时自动滚动到底部（auto_scroll_chat_to_bottom：关闭后手动翻阅不抢屏）
                </label>
                <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={generationConfig.quoteHighlight === true}
                    onChange={(event) => setGenerationConfig((prev: any) => ({
                      ...prev,
                      quoteHighlight: event.target.checked || undefined,
                    }))}
                    className="h-3.5 w-3.5 rounded accent-rose-500"
                  />
                  对话引文高亮排版（“台词”提亮着色，*旁白/动作*柔化斜体区分）
                </label>
                <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={generationConfig.autoCaptionEnabled === true}
                    onChange={(event) => setGenerationConfig((prev: any) => ({
                      ...prev,
                      autoCaptionEnabled: event.target.checked || undefined,
                    }))}
                    className="h-3.5 w-3.5 rounded accent-rose-500"
                  />
                  上传图片自动 AI 识图描述（Auto-Caption：让纯文本模型与长历史持久记住图片内容）
                </label>
                <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={generationConfig.wrapInQuotes === true}
                    onChange={(event) => setGenerationConfig((prev: any) => ({
                      ...prev,
                      wrapInQuotes: event.target.checked || undefined,
                    }))}
                    className="h-3.5 w-3.5 rounded accent-rose-500"
                  />
                  玩家纯台词自动加引号（wrap_in_quotes：自动包裹中文双引号“...”，含动作星号/斜杠命令时智能跳过）
                </label>
                <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={generationConfig.collapseNewlines === true}
                    onChange={(event) => setGenerationConfig((prev: any) => ({
                      ...prev,
                      collapseNewlines: event.target.checked || undefined,
                    }))}
                    className="h-3.5 w-3.5 rounded accent-rose-500"
                  />
                  折叠多余空行（collapse_newlines：将连续 3 个以上换行压成标准分段空行）
                </label>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200/80 bg-amber-50/55 px-2.5 py-2">
                  <label className="flex items-start gap-2 text-[10.5px] font-bold text-amber-950 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={generationConfig.allowAiReadDeviceTime === true}
                      onChange={(event) => {
                        const nextVal = event.target.checked || undefined;
                        setGenerationConfig((prev: any) => {
                          const updated = { ...prev, allowAiReadDeviceTime: nextVal };
                          store.saveGenerationConfig(updated);
                          return updated;
                        });
                      }}
                      className="mt-0.5 h-3.5 w-3.5 rounded accent-amber-600"
                    />
                    <span>
                      🕒 允许 AI 读取手机真实时间（默认关闭）
                      <span className="mt-0.5 block text-[9px] font-normal text-amber-900/80">
                        关闭时 AI 完全读不到手机当前时间/日期/星期/空闲间隔（同步屏蔽 &#123;&#123;time&#125;&#125;/&#123;&#123;date&#125;&#125;/&#123;&#123;weekday&#125;&#125;/&#123;&#123;time_UTC&#125;&#125;/&#123;&#123;idle_duration&#125;&#125; 等时间宏）；仅开启后才向 AI 注入当前手机本地时间。
                      </span>
                    </span>
                  </label>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-2.5 py-2">
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={generationConfig.pasteLongTextAsFile === true}
                      onChange={(event) => setGenerationConfig((prev: any) => ({
                        ...prev,
                        pasteLongTextAsFile: event.target.checked || undefined,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    长粘贴自动转 .txt 附件（ST paste_long_text_as_file：防移动端输入框卡顿）
                  </label>
                  {generationConfig.pasteLongTextAsFile === true && (
                    <label className="flex items-center gap-1 text-[9.5px] font-bold text-slate-600">
                      <span>阈值</span>
                      <input
                        type="number"
                        min={1000}
                        max={20000}
                        step={500}
                        value={generationConfig.pasteLongTextThreshold ?? 3000}
                        onChange={(e) => setGenerationConfig((prev: any) => ({
                          ...prev,
                          pasteLongTextThreshold: Math.max(1000, Math.min(20000, Math.round(Number(e.target.value) || 3000))),
                        }))}
                        className="w-16 rounded-lg border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-700 outline-none"
                      />
                      <span>字</span>
                    </label>
                  )}
                </div>
                <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={generationConfig.restoreUserInput === true}
                    onChange={(event) => setGenerationConfig((prev: any) => ({
                      ...prev,
                      restoreUserInput: event.target.checked || undefined,
                    }))}
                    className="h-3.5 w-3.5 rounded accent-rose-500"
                  />
                  生成中断或报错时自动把本轮输入还原回输入框（ST restore_user_input）
                </label>
                <div className="rounded-xl border border-rose-100/80 bg-rose-50/30 p-2 space-y-2">
                  <label className="flex items-center gap-2 text-[10.5px] font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={generationConfig.autoSwipeEnabled === true}
                      onChange={(event) => setGenerationConfig((prev: any) => ({
                        ...prev,
                        autoSwipeEnabled: event.target.checked || undefined,
                      }))}
                      className="h-3.5 w-3.5 rounded accent-rose-500"
                    />
                    拒答 / 过短自动重摇（auto_swipe：命中拒答词或低于最短字数时自动重新生成，最多 2 次）
                  </label>
                  {generationConfig.autoSwipeEnabled && (
                    <div className="space-y-1.5 pl-5">
                      <label className="flex items-center gap-2 text-[10px] font-semibold text-slate-600">
                        <span>最低有效字数阈值（0 = 不限制）</span>
                        <input
                          type="number"
                          min={0}
                          max={2000}
                          value={generationConfig.autoSwipeMinChars ?? 0}
                          onChange={(event) => setGenerationConfig((prev: any) => ({
                            ...prev,
                            autoSwipeMinChars: Math.max(0, Math.min(2000, Math.round(Number(event.target.value) || 0))),
                          }))}
                          className="w-20 rounded-lg border border-pink-200 bg-white px-2 py-0.5 text-[10px] font-mono text-slate-800 outline-none focus:border-pink-400"
                        />
                      </label>
                      <label className="block text-[10px] font-semibold text-slate-600">
                        <span>自定义拒答黑名单（每行或逗号分隔，留空使用内置中英拒答词库）</span>
                        <textarea
                          rows={2}
                          value={autoSwipeBlacklistText}
                          onChange={(event) => {
                            const raw = event.target.value;
                            setAutoSwipeBlacklistText(raw);
                            const list = raw
                              .split(/[\n,，]+/)
                              .map((item) => item.trim())
                              .filter(Boolean)
                              .slice(0, 40);
                            setGenerationConfig((prev: any) => ({
                              ...prev,
                              autoSwipeBlacklist: list.length > 0 ? list : undefined,
                            }));
                          }}
                          onBlur={() => setAutoSwipeBlacklistText((generationConfig.autoSwipeBlacklist || []).join('\n'))}
                          placeholder={DEFAULT_AUTO_SWIPE_BLACKLIST.slice(0, 4).join(' / ')}
                          className="mt-1 w-full rounded-lg border border-pink-200 bg-white p-1.5 text-[10px] text-slate-700 outline-none focus:border-pink-400"
                        />
                      </label>
                    </div>
                  )}
                </div>
      </>
    );
  }
  return null;
};

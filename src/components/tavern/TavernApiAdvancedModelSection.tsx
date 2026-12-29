// Wave 65 (Split 20.3): Lazy Advanced API Model Options (OpenRouter, Custom Headers/Body, Logit Bias, Utility, Caption, Key Pool)
import React, { useState } from 'react';
import { DelimitedListInput } from './DelimitedListInput';
import { INSTRUCT_TEMPLATE_META, type InstructTemplateId } from '../../core/ai/instructTemplates';
import { TAVERN_LOGIT_BIAS_PRESETS, applyLogitBiasPreset, buildLogitBiasEntries, compileLogitBiasEntries, deleteCustomLogitBiasPreset, exportLogitBiasPresetsJson, importLogitBiasPresetsJson, saveLogitBiasMetaMap, upsertCustomLogitBiasPreset } from '../../core/tavern/tavernLogitBias';
import { TavernInstructTemplate, TavernModelConfig, TavernReasoningEffort } from '../../core/tavern/tavernTypes';
import { parseFlexibleExcludeList } from '../../core/ai/nativeProviderAdapters';

export const TavernApiAdvancedModelSection: React.FC<Record<string, any>> = ({
  biasNoteDraft,
  biasTokenDraft,
  biasWeightDraft,
  config,
  customBiasPresetName,
  customBiasPresets,
  customBodyError,
  customBodyText,
  customHeadersError,
  customHeadersText,
  excludeBodyParamsText,
  logitBiasError,
  logitBiasMeta,
  logitBiasText,
  openRouterProvidersText,
  openRouterQuantizationsText,
  setBiasNoteDraft,
  setBiasTokenDraft,
  setBiasWeightDraft,
  setConfig,
  setCustomBiasPresetName,
  setCustomBiasPresets,
  setCustomBodyError,
  setCustomBodyText,
  setCustomHeadersError,
  setCustomHeadersText,
  setExcludeBodyParamsText,
  setLogitBiasError,
  setLogitBiasMeta,
  setLogitBiasText,
  setOpenRouterProvidersText,
  setOpenRouterQuantizationsText,
}) => {
  const [showBiasImportBox, setShowBiasImportBox] = useState(false);
  const [biasImportJsonDraft, setBiasImportJsonDraft] = useState('');
  const [biasImportFeedback, setBiasImportFeedback] = useState<string | null>(null);
  return (
                  <div className="space-y-3 border-t border-pink-100/80 p-3.5 bg-white/80">
                    {((config.protocol || 'openai') === 'anthropic' || (config.protocol || 'openai') === 'openai') && (
                      <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5 text-[10.5px] text-emerald-900">
                        <label className="flex items-start gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={config.enablePromptCache === true}
                            onChange={(event) => setConfig({ ...config, enablePromptCache: event.target.checked })}
                            className="mt-0.5 h-3.5 w-3.5 accent-emerald-600"
                          />
                          <span>
                            <strong>
                              {(config.protocol || 'openai') === 'anthropic'
                                ? '启用 Claude Prompt Caching（双断点滚动缓存）'
                                : '启用 Prompt Caching（OpenRouter Claude 滚动缓存 / OpenAI 24h 长效缓存）'}
                            </strong>
                            ：自动缓存系统设定与历史前缀，长对话最高节省 70%~90% 输入费用并加速首字响应。
                          </span>
                        </label>
                        {config.enablePromptCache === true && (
                          <div className="flex flex-wrap items-center gap-2 pl-5 text-[10px]">
                            <span className="font-bold text-emerald-800">缓存保活 TTL：</span>
                            {(['5m', '1h'] as const).map((ttl) => (
                              <button
                                key={ttl}
                                type="button"
                                onClick={() => setConfig({ ...config, promptCacheTtl: ttl })}
                                className={`rounded-lg px-2 py-0.5 font-bold transition ${
                                  (config.promptCacheTtl || '5m') === ttl
                                    ? 'bg-emerald-600 text-white shadow-xs'
                                    : 'bg-white text-emerald-700 border border-emerald-200'
                                }`}
                              >
                                {ttl === '1h'
                                  ? ((config.protocol || 'openai') === 'openai' ? '长效保活（Claude 1h / OpenAI 24h）' : '1 小时（长停顿 RP 推荐）')
                                  : '5 分钟（默认）'}
                              </button>
                            ))}
                            <label className="ml-auto inline-flex items-center gap-1 text-[9.5px] font-bold text-emerald-800">
                              <span>滚动深度</span>
                              <input
                                type="number"
                                min={0}
                                max={10}
                                value={config.cachingAtDepth ?? 2}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  setConfig({ ...config, cachingAtDepth: raw === '' ? undefined : Math.min(10, Math.max(0, Math.round(Number(raw) || 0))) });
                                }}
                                title="ST cachingAtDepth：第 2 个滚动缓存断点所在对话深度（默认 2，0=仅缓存末条）"
                                className="w-11 rounded-lg border border-emerald-200 bg-white px-1.5 py-0.5 text-center font-mono text-[10px] text-emerald-900"
                              />
                            </label>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/50 p-2.5">
                      <span className="block text-[10px] font-black text-indigo-800">ST 1.19 渠道进阶能力</span>
                      <label className="flex items-start gap-2 text-[10.5px] text-indigo-900 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={config.enableWebSearch === true}
                          onChange={(event) => setConfig({ ...config, enableWebSearch: event.target.checked || undefined })}
                          className="mt-0.5 h-3.5 w-3.5 accent-indigo-600"
                        />
                        <span><strong>原生联网搜索 (Web Search)</strong>：Gemini 自动启用 Google Search 引用、Claude 挂载 web_search、OpenRouter 挂载 web 插件。</span>
                      </label>
                      {(config.protocol || 'openai') === 'openai' && (
                        <div className="space-y-1.5 pl-5 text-[10px] text-indigo-900">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold">OpenAI 服务层级 (service_tier):</span>
                            <select
                              value={config.openAiServiceTier || ''}
                              onChange={(e) => setConfig({ ...config, openAiServiceTier: (e.target.value || undefined) as any })}
                              className="rounded-lg border border-indigo-200 bg-white px-2 py-0.5 text-[10px] font-bold text-indigo-900"
                            >
                              <option value="">默认不发送</option>
                              <option value="auto">auto（自动）</option>
                              <option value="default">default（标准）</option>
                              <option value="flex">flex（弹性省 50% 费用）</option>
                              <option value="priority">priority（低延迟优先）</option>
                            </select>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold">输出上限参数名 (token_limit_parameter):</span>
                            <select
                              value={config.openAiTokenLimitParameter || 'auto'}
                              onChange={(e) => setConfig({ ...config, openAiTokenLimitParameter: e.target.value === 'auto' ? undefined : e.target.value as any })}
                              className="rounded-lg border border-indigo-200 bg-white px-2 py-0.5 text-[10px] font-bold text-indigo-900"
                            >
                              <option value="auto">auto（按模型自动识别）</option>
                              <option value="max_tokens">强制 max_tokens</option>
                              <option value="max_completion_tokens">强制 max_completion_tokens</option>
                            </select>
                          </div>
                          {config.enablePromptCache === true && (
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold">OpenAI 缓存亲和键 (prompt_cache_key):</span>
                              <input
                                type="text"
                                value={config.openAiPromptCacheKey || ''}
                                onChange={(e) => setConfig({ ...config, openAiPromptCacheKey: e.target.value.trim().slice(0, 64) || undefined })}
                                placeholder="可选，如 my-rp-session"
                                className="w-40 rounded-lg border border-indigo-200 bg-white px-2 py-0.5 font-mono text-[10px] text-indigo-900"
                              />
                            </div>
                          )}
                        </div>
                      )}
                      {(config.protocol || 'openai') === 'gemini' && (
                        <div className="space-y-1.5 pl-5 text-[10px] text-indigo-900">
                          <label className="flex items-start gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={config.enableGeminiUrlContext === true}
                              onChange={(event) => setConfig({ ...config, enableGeminiUrlContext: event.target.checked || undefined })}
                              className="mt-0.5 h-3.5 w-3.5 accent-indigo-600"
                            />
                            <span><strong>Gemini URL Context 网页直读</strong>：允许 Gemini 2.5/3 直接抓取并阅读对话中粘贴的网页链接（无工具调用时生效）。</span>
                          </label>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold">Gemini 多模态分辨率 (mediaResolution):</span>
                            <select
                              value={config.geminiMediaResolution || ''}
                              onChange={(e) => setConfig({ ...config, geminiMediaResolution: (e.target.value || undefined) as any })}
                              className="rounded-lg border border-indigo-200 bg-white px-2 py-0.5 text-[10px] font-bold text-indigo-900"
                            >
                              <option value="">默认（跟随模型）</option>
                              <option value="low">low（省 ~70% 图片 Token）</option>
                              <option value="medium">medium（均衡）</option>
                              <option value="high">high（高清细节）</option>
                            </select>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold">Gemini 内联生图画幅 (aspectRatio):</span>
                            <select
                              value={config.requestImageAspectRatio || ''}
                              onChange={(e) => setConfig({ ...config, requestImageAspectRatio: (e.target.value || undefined) as any })}
                              className="rounded-lg border border-indigo-200 bg-white px-2 py-0.5 text-[10px] font-bold text-indigo-900"
                            >
                              <option value="">默认画幅</option>
                              <option value="1:1">1:1（方形）</option>
                              <option value="16:9">16:9（横屏场景 CG）</option>
                              <option value="9:16">9:16（竖屏角色立绘）</option>
                              <option value="4:3">4:3</option>
                              <option value="3:4">3:4</option>
                            </select>
                          </div>
                        </div>
                      )}
                      <label className="flex items-start gap-2 text-[10.5px] text-indigo-900 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={config.enableToolCalling === true && config.protocol !== 'text_completion'}
                          disabled={config.protocol === 'text_completion'}
                          onChange={(event) => setConfig({ ...config, enableToolCalling: event.target.checked || undefined })}
                          className="mt-0.5 h-3.5 w-3.5 accent-indigo-600"
                        />
                        <span><strong>酒馆原生 Tool Calling</strong>{config.protocol === 'text_completion' ? '（文本补全不支持）' : ''}：允许模型在回复前主动掷骰、读写剧情变量或检索世界书/资料库（纯文本安全隔离，不触碰硬件）。</span>
                      </label>
                      {config.enableToolCalling === true && config.protocol !== 'text_completion' && (
                        <div className="flex flex-wrap items-center gap-2 pl-5 text-[10px] text-indigo-900">
                          <span className="font-bold">最大工具递归轮次 (ST 1.18):</span>
                          <input
                            type="range"
                            min={1}
                            max={10}
                            step={1}
                            value={config.toolRecursionLimit ?? 5}
                            onChange={(event) => setConfig({ ...config, toolRecursionLimit: Number(event.target.value) })}
                            className="w-24 accent-indigo-600"
                          />
                          <span className="rounded bg-indigo-100 px-1.5 py-0.5 font-mono font-black text-indigo-800">
                            {config.toolRecursionLimit ?? 5} 轮
                          </span>
                        </div>
                      )}
                      {((config.protocol || 'openai') === 'openai' || config.protocol === 'text_completion') && (
                        <label className="flex items-start gap-2 text-[10.5px] text-indigo-900 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={config.enableLogprobs === true}
                            onChange={(event) => setConfig({ ...config, enableLogprobs: event.target.checked || undefined })}
                            className="mt-0.5 h-3.5 w-3.5 accent-indigo-600"
                          />
                          <span><strong>请求逐词 Logprobs 概率</strong>：OpenAI 兼容接口返回候选词概率，可在历史回复菜单查看 Token 概率热力图（不支持时自动降级）。</span>
                        </label>
                      )}
                      {(config.protocol || 'openai') === 'openai' && (
                        <div className="mt-1 grid grid-cols-1 gap-2 border-t border-indigo-200/70 pt-2 sm:grid-cols-2">
                          <label className="block text-[10px] font-bold text-indigo-900">
                            OpenRouter Middle-Out 压缩
                            <select
                              value={config.openRouterMiddleOut || 'auto'}
                              onChange={(event) => setConfig({ ...config, openRouterMiddleOut: event.target.value as 'auto' | 'on' | 'off' })}
                              className="mt-1 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[10.5px] font-semibold text-slate-800"
                            >
                              <option value="auto">自动（默认）</option>
                              <option value="on">强制开启 middle-out（防超长 400）</option>
                              <option value="off">明确关闭 (transforms: [])</option>
                            </select>
                          </label>
                          <label className="block text-[10px] font-bold text-indigo-900">
                            OpenRouter 首选供应商顺序 (order)
                            <input
                              type="text"
                              value={openRouterProvidersText}
                              onChange={(event) => {
                                const raw = event.target.value;
                                setOpenRouterProvidersText(raw);
                                const list = raw.split(/[,，]+/).map((s) => s.trim()).filter(Boolean);
                                setConfig((prev: any) => ({ ...prev, openRouterProviders: list.length > 0 ? list : undefined }));
                              }}
                              onBlur={() => setOpenRouterProvidersText((config.openRouterProviders || []).join(', '))}
                              placeholder="例如：Anthropic, Google"
                              className="mt-1 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[10.5px] text-slate-800"
                            />
                          </label>
                          <label className="block text-[10px] font-bold text-indigo-900">
                            OpenRouter 屏蔽供应商黑名单 (ignore)
                            <DelimitedListInput
                              values={config.openRouterIgnoreProviders}
                              splitRegex={/[,，]+/}
                              maxItems={16}
                              maxItemLength={48}
                              onChangeValues={(list) => setConfig((prev: any) => ({ ...prev, openRouterIgnoreProviders: list.length > 0 ? list : undefined }))}
                              placeholder="例如：Azure, Novita"
                              className="mt-1 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[10.5px] text-slate-800"
                            />
                          </label>
                          <label className="block text-[10px] font-bold text-indigo-900">
                            OpenRouter 严格白名单供应商 (only)
                            <DelimitedListInput
                              values={config.openRouterOnlyProviders}
                              splitRegex={/[,，]+/}
                              maxItems={12}
                              maxItemLength={48}
                              onChangeValues={(list) => setConfig((prev: any) => ({ ...prev, openRouterOnlyProviders: list.length > 0 ? list : undefined }))}
                              placeholder="留空不限；如：Anthropic, Google"
                              className="mt-1 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[10.5px] text-slate-800"
                            />
                          </label>
                          <label className="block text-[10px] font-bold text-indigo-900">
                            OpenRouter 路由排序策略 (sort)
                            <select
                              value={config.openRouterSort || ''}
                              onChange={(event) => setConfig({ ...config, openRouterSort: (event.target.value || undefined) as any })}
                              className="mt-1 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[10.5px] font-semibold text-slate-800"
                            >
                              <option value="">默认（均衡）</option>
                              <option value="price">price（优先低价）</option>
                              <option value="throughput">throughput（优先高吞吐）</option>
                              <option value="latency">latency（优先低首字延迟）</option>
                            </select>
                          </label>
                          <label className="block text-[10px] font-bold text-indigo-900">
                            OpenRouter 隐私数据留存 (data_collection)
                            <select
                              value={config.openRouterDataCollection || ''}
                              onChange={(event) => setConfig({ ...config, openRouterDataCollection: (event.target.value || undefined) as any })}
                              className="mt-1 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[10.5px] font-semibold text-slate-800"
                            >
                              <option value="">默认（由账号设定）</option>
                              <option value="deny">deny（零数据留存 ZDR · 隐私优先）</option>
                              <option value="allow">allow（允许留存以解锁更多节点）</option>
                            </select>
                          </label>
                          <label className="block text-[10px] font-bold text-indigo-900 sm:col-span-2">
                            OpenRouter 多模型自动故障转移列表 (models)
                            <DelimitedListInput
                              values={config.openRouterFallbackModels}
                              splitRegex={/[,，\n]+/}
                              maxItems={5}
                              maxItemLength={120}
                              onChangeValues={(list) => setConfig((prev: any) => ({ ...prev, openRouterFallbackModels: list.length > 0 ? list : undefined }))}
                              placeholder="主模型 429/5xx 时按顺序自动回退，如：anthropic/claude-sonnet-4, google/gemini-2.5-pro"
                              className="mt-1 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 font-mono text-[10.5px] text-slate-800"
                            />
                          </label>
                          <label className="block text-[10px] font-bold text-indigo-900">
                            OpenRouter 量化精度筛选 (quantizations)
                            <input
                              type="text"
                              value={openRouterQuantizationsText}
                              onChange={(event) => {
                                const raw = event.target.value;
                                setOpenRouterQuantizationsText(raw);
                                const list = raw
                                  .split(/[,，\s]+/)
                                  .map((s) => s.trim().toLowerCase())
                                  .filter((s) => /^[a-z0-9_-]{2,16}$/.test(s))
                                  .slice(0, 8);
                                setConfig((prev: any) => ({ ...prev, openRouterQuantizations: list.length > 0 ? list : undefined }));
                              }}
                              onBlur={() => setOpenRouterQuantizationsText((config.openRouterQuantizations || []).join(', '))}
                              placeholder="例如：fp8, bf16, fp16"
                              className="mt-1 w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[10.5px] font-mono text-slate-800"
                            />
                          </label>
                          <label className="flex items-center gap-1.5 text-[10px] font-bold text-indigo-900 cursor-pointer pt-3">
                            <input
                              type="checkbox"
                              checked={config.openRouterAllowFallbacks !== false}
                              onChange={(event) => setConfig({
                                ...config,
                                openRouterAllowFallbacks: event.target.checked ? undefined : false,
                              })}
                              className="h-3.5 w-3.5 rounded accent-indigo-600"
                            />
                            首选供应商不可用时允许自动回退 (allow_fallbacks)
                          </label>
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-[10.5px] font-bold text-slate-700">思考强度 (reasoning_effort)</label>
                        <select
                          value={config.reasoningEffort || ''}
                          onChange={(event) => setConfig({ ...config, reasoningEffort: (event.target.value || undefined) as TavernReasoningEffort | undefined })}
                          className="mt-1 w-full rounded-xl border border-pink-100 bg-white px-2.5 py-1.5 text-[11px] text-slate-800 outline-none focus:border-pink-400"
                        >
                          <option value="">默认（模型自定）</option>
                          <option value="none">关闭 (none)</option>
                          <option value="minimal">极简 (minimal)</option>
                          <option value="low">低 (low)</option>
                          <option value="medium">中 (medium)</option>
                          <option value="high">高 (high)</option>
                          <option value="xhigh">极高 (xhigh)</option>
                          <option value="max">极限 (max · Claude/Opus)</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-[10.5px] font-bold text-slate-700">思考 Token 预算 (Claude/Gemini)</label>
                        <input
                          type="number"
                          min={0}
                          max={32768}
                          step={512}
                          value={config.thinkingBudget ?? ''}
                          onChange={(event) => setConfig({ ...config, thinkingBudget: event.target.value ? Number(event.target.value) : undefined })}
                          placeholder="留空默认，如 4096"
                          className="mt-1 w-full rounded-xl border border-pink-100 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-800 outline-none focus:border-pink-400"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-[10.5px] font-bold text-slate-700">回复详略度 (verbosity · GPT-5)</label>
                        <select
                          value={config.verbosity || 'auto'}
                          onChange={(event) => setConfig({ ...config, verbosity: event.target.value === 'auto' ? undefined : event.target.value as TavernModelConfig['verbosity'] })}
                          className="mt-1 w-full rounded-xl border border-pink-100 bg-white px-2.5 py-1.5 text-[11px] text-slate-800 outline-none focus:border-pink-400"
                        >
                          <option value="auto">默认 (auto)</option>
                          <option value="low">精简 (low)</option>
                          <option value="medium">适中 (medium)</option>
                          <option value="high">详尽 (high)</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-[10.5px] font-bold text-slate-700">发图识图分辨率 (省 Token)</label>
                        <select
                          value={config.requestImageResolution || 'auto'}
                          onChange={(event) => setConfig({ ...config, requestImageResolution: event.target.value === 'auto' ? undefined : event.target.value as TavernModelConfig['requestImageResolution'] })}
                          className="mt-1 w-full rounded-xl border border-pink-100 bg-white px-2.5 py-1.5 text-[11px] text-slate-800 outline-none focus:border-pink-400"
                        >
                          <option value="auto">自动 (auto)</option>
                          <option value="low">省流低清 (~85 tok/图)</option>
                          <option value="high">高清细节 (high)</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-2">
                      <div>
                        <label className="text-[10px] font-bold text-slate-600">Top-K</label>
                        <input
                          type="number"
                          min={1}
                          max={500}
                          value={config.topK ?? ''}
                          onChange={(event) => setConfig({ ...config, topK: event.target.value ? Number(event.target.value) : undefined })}
                          placeholder="默认"
                          className="mt-1 w-full rounded-xl border border-pink-100 bg-white px-2 py-1.5 font-mono text-[11px] text-slate-800 outline-none focus:border-pink-400"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-slate-600">Min-P</label>
                        <input
                          type="number"
                          min={0}
                          max={1}
                          step={0.01}
                          value={config.minP ?? ''}
                          onChange={(event) => setConfig({ ...config, minP: event.target.value ? Number(event.target.value) : undefined })}
                          placeholder="0.05"
                          className="mt-1 w-full rounded-xl border border-pink-100 bg-white px-2 py-1.5 font-mono text-[11px] text-slate-800 outline-none focus:border-pink-400"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-slate-600">重复惩罚</label>
                        <input
                          type="number"
                          min={0.5}
                          max={2}
                          step={0.05}
                          value={config.repetitionPenalty ?? ''}
                          onChange={(event) => setConfig({ ...config, repetitionPenalty: event.target.value ? Number(event.target.value) : undefined })}
                          placeholder="1.05"
                          className="mt-1 w-full rounded-xl border border-pink-100 bg-white px-2 py-1.5 font-mono text-[11px] text-slate-800 outline-none focus:border-pink-400"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-slate-600">Seed</label>
                        <input
                          type="number"
                          min={0}
                          max={2147483647}
                          step={1}
                          value={config.seed ?? ''}
                          onChange={(event) => setConfig({ ...config, seed: event.target.value !== '' ? Number(event.target.value) : undefined })}
                          placeholder="随机"
                          className="mt-1 w-full rounded-xl border border-pink-100 bg-white px-2 py-1.5 font-mono text-[11px] text-slate-800 outline-none focus:border-pink-400"
                        />
                      </div>
                    </div>

                    {((config.protocol || 'openai') === 'openai' || config.protocol === 'text_completion') && (
                      <div className="grid grid-cols-1 gap-2.5">
                        <div>
                          <label className="text-[10.5px] font-bold text-slate-700">Text Completion / Instruct 模板（本地模型可选）</label>
                          <select
                            value={config.instructTemplate || 'off'}
                            onChange={(event) => setConfig({
                              ...config,
                              instructTemplate: (event.target.value === 'off' ? undefined : event.target.value) as TavernInstructTemplate | undefined,
                            })}
                            className="mt-1 w-full rounded-xl border border-pink-100 bg-white px-2.5 py-1.5 text-[11px] text-slate-800 outline-none focus:border-pink-400"
                          >
                            {(Object.keys(INSTRUCT_TEMPLATE_META) as InstructTemplateId[]).map((tplId) => (
                              <option key={tplId} value={tplId}>
                                {INSTRUCT_TEMPLATE_META[tplId].label}
                              </option>
                            ))}
                          </select>
                          <p className="mt-1 text-[9.5px] text-slate-500">
                            {INSTRUCT_TEMPLATE_META[(config.instructTemplate || 'off') as InstructTemplateId]?.hint}
                          </p>
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-[10.5px] font-bold text-slate-700">Logit Bias 词元权重（ST 1.19 logit-bias.js，压制口癖 / 强化特定 Token ID）</label>
                          {(() => {
                            let parsedEntries: Array<[string, number]> = [];
                            try {
                              const parsed = logitBiasText.trim() ? JSON.parse(logitBiasText) : {};
                              if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                                parsedEntries = Object.entries(parsed)
                                  .filter(([, v]) => Number.isFinite(Number(v)))
                                  .map(([k, v]) => [k, Math.max(-100, Math.min(100, Number(v)))]);
                              }
                            } catch {
                              parsedEntries = [];
                            }
                            const activeMap: Record<string, number> = {};
                            for (const [k, v] of parsedEntries) activeMap[k] = v;
                            const visualEntries = buildLogitBiasEntries(activeMap, logitBiasMeta);
                            const commitVisualEntries = (nextEntries: typeof visualEntries) => {
                              const compiled = compileLogitBiasEntries(nextEntries);
                              const savedMeta = saveLogitBiasMetaMap(compiled.metaMap);
                              setLogitBiasMeta(savedMeta);
                              setLogitBiasText(compiled.activeMap ? JSON.stringify(compiled.activeMap) : '');
                              setLogitBiasError(null);
                            };
                            return (
                              <>
                                <div className="flex flex-wrap items-center gap-1">
                                  <span className="text-[9px] font-bold text-slate-500">内置预设：</span>
                                  {TAVERN_LOGIT_BIAS_PRESETS.map((preset) => (
                                    <button
                                      key={preset.id}
                                      type="button"
                                      title={preset.description}
                                      onClick={() => commitVisualEntries(applyLogitBiasPreset(visualEntries, preset.id))}
                                      className="rounded-lg border border-violet-200 bg-violet-50 px-2 py-0.5 text-[9px] font-bold text-violet-700 hover:bg-violet-100 transition"
                                    >
                                      + {preset.name}
                                    </button>
                                  ))}
                                </div>
                                <div className="space-y-1 rounded-xl border border-violet-100 bg-violet-50/40 p-2">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <input
                                      type="text"
                                      value={customBiasPresetName}
                                      onChange={(e) => setCustomBiasPresetName(e.target.value.slice(0, 40))}
                                      placeholder="把当前偏置列表另存为命名方案…"
                                      className="min-w-[140px] flex-1 rounded-lg border border-violet-200 bg-white px-2 py-1 text-[9.5px] text-slate-800 outline-none focus:border-violet-400"
                                    />
                                    <button
                                      type="button"
                                      disabled={!customBiasPresetName.trim() || visualEntries.filter((e) => e.enabled).length === 0}
                                      onClick={() => {
                                        const next = upsertCustomLogitBiasPreset(customBiasPresets, customBiasPresetName, visualEntries);
                                        setCustomBiasPresets(next);
                                        setCustomBiasPresetName('');
                                      }}
                                      className="rounded-lg bg-violet-600 px-2.5 py-1 text-[9.5px] font-bold text-white disabled:opacity-40"
                                    >
                                      保存方案
                                    </button>
                                    {customBiasPresets.length > 0 && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (typeof navigator !== 'undefined' && navigator.clipboard) {
                                            void navigator.clipboard.writeText(exportLogitBiasPresetsJson(customBiasPresets));
                                          }
                                        }}
                                        className="rounded-lg border border-violet-200 bg-white px-2 py-1 text-[9.5px] font-bold text-violet-700 hover:bg-violet-50"
                                      >
                                        复制 JSON
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setShowBiasImportBox((prev) => !prev);
                                        setBiasImportFeedback(null);
                                      }}
                                      className="rounded-lg border border-violet-200 bg-white px-2 py-1 text-[9.5px] font-bold text-slate-600 hover:bg-violet-50"
                                    >
                                      {showBiasImportBox ? '收起导入' : '导入'}
                                    </button>
                                  </div>
                                  {showBiasImportBox && (
                                    <div className="space-y-1.5 rounded-xl border border-violet-200 bg-white p-2">
                                      <textarea
                                        rows={3}
                                        value={biasImportJsonDraft}
                                        onChange={(e) => setBiasImportJsonDraft(e.target.value)}
                                        placeholder="粘贴词元偏置方案 JSON..."
                                        className="w-full rounded-lg border border-violet-200 bg-violet-50/30 px-2 py-1.5 font-mono text-[10px] text-slate-700 outline-none focus:border-violet-400"
                                      />
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="text-[9.5px] font-bold text-rose-600">{biasImportFeedback || ''}</span>
                                        <div className="flex items-center gap-1.5">
                                          <button
                                            type="button"
                                            onClick={() => { setShowBiasImportBox(false); setBiasImportFeedback(null); }}
                                            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[9.5px] font-bold text-slate-500"
                                          >
                                            取消
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              const raw = biasImportJsonDraft.trim();
                                              if (!raw) { setBiasImportFeedback('请先粘贴 JSON 内容'); return; }
                                              const res = importLogitBiasPresetsJson(customBiasPresets, raw);
                                              if (!res.ok) {
                                                setBiasImportFeedback(res.error || 'JSON 格式无效');
                                                return;
                                              }
                                              setCustomBiasPresets(res.presets);
                                              setBiasImportJsonDraft('');
                                              setBiasImportFeedback(null);
                                              setShowBiasImportBox(false);
                                            }}
                                            className="rounded-lg bg-violet-600 px-2.5 py-1 text-[9.5px] font-black text-white hover:bg-violet-700"
                                          >
                                            确认导入
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  )}
                                  {customBiasPresets.length > 0 && (
                                    <div className="flex flex-wrap gap-1 pt-0.5">
                                      {customBiasPresets.map((preset: any) => (
                                        <span key={preset.id} className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2 py-0.5 text-[9px] font-bold text-indigo-800">
                                          <button
                                            type="button"
                                            title={`点击替换为方案「${preset.name}」（${preset.entries.length} 条）`}
                                            onClick={() => commitVisualEntries(applyLogitBiasPreset(visualEntries, preset.id, customBiasPresets, true))}
                                            className="hover:underline"
                                          >
                                            ★ {preset.name} ({preset.entries.length})
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              if (typeof window !== 'undefined' && typeof window.confirm === 'function' && !window.confirm(`确定删除偏置方案「${preset.name}」吗？`)) return;
                                              setCustomBiasPresets(deleteCustomLogitBiasPreset(customBiasPresets, preset.id));
                                            }}
                                            className="text-slate-400 hover:text-rose-600"
                                            aria-label={`删除偏置方案 ${preset.name}`}
                                          >
                                            ×
                                          </button>
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <input
                                    type="text"
                                    value={biasTokenDraft}
                                    onChange={(e) => setBiasTokenDraft(e.target.value)}
                                    placeholder="Token ID (如 12345)"
                                    className="w-28 rounded-lg border border-pink-100 bg-white px-2 py-1 font-mono text-[10px] text-slate-800 outline-none focus:border-pink-400"
                                  />
                                  <input
                                    type="number"
                                    min={-100}
                                    max={100}
                                    step={5}
                                    value={biasWeightDraft}
                                    onChange={(e) => setBiasWeightDraft(e.target.value)}
                                    placeholder="-100..100"
                                    className="w-16 rounded-lg border border-pink-100 bg-white px-2 py-1 font-mono text-[10px] text-slate-800 outline-none focus:border-pink-400"
                                  />
                                  <input
                                    type="text"
                                    value={biasNoteDraft}
                                    onChange={(e) => setBiasNoteDraft(e.target.value)}
                                    placeholder="备注（如：降套话词）"
                                    maxLength={40}
                                    className="min-w-[96px] flex-1 rounded-lg border border-pink-100 bg-white px-2 py-1 text-[10px] text-slate-700 outline-none focus:border-pink-400"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const tok = biasTokenDraft.trim();
                                      const w = Number(biasWeightDraft);
                                      if (!tok || !Number.isFinite(w)) return;
                                      const clamped = Math.max(-100, Math.min(100, Math.round(w * 10) / 10));
                                      const filtered = visualEntries.filter((e) => e.token !== tok);
                                      commitVisualEntries([
                                        ...filtered,
                                        { id: `lb_${tok}`, token: tok, weight: clamped, note: biasNoteDraft.trim(), enabled: true },
                                      ]);
                                      setBiasTokenDraft('');
                                      setBiasNoteDraft('');
                                    }}
                                    className="rounded-lg bg-pink-500 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-pink-600 transition"
                                  >
                                    + 添加
                                  </button>
                                </div>
                                {visualEntries.length > 0 && (
                                  <div className="space-y-1.5 rounded-xl border border-pink-100 bg-slate-50/70 p-2">
                                    {visualEntries.map((entry) => (
                                      <div
                                        key={entry.token}
                                        className={`flex flex-wrap items-center gap-1.5 rounded-lg border px-2 py-1 ${
                                          entry.enabled ? 'border-pink-100 bg-white' : 'border-slate-200 bg-slate-100/70 opacity-60'
                                        }`}
                                      >
                                        <input
                                          type="checkbox"
                                          checked={entry.enabled}
                                          onChange={(e) => commitVisualEntries(
                                            visualEntries.map((item) => (item.token === entry.token ? { ...item, enabled: e.target.checked } : item)),
                                          )}
                                          className="h-3 w-3 accent-pink-500"
                                          title="启用/暂停该偏置"
                                        />
                                        <span className="font-mono text-[10px] font-black text-slate-700">{entry.token}</span>
                                        <input
                                          type="range"
                                          min={-100}
                                          max={100}
                                          step={1}
                                          value={entry.weight}
                                          onChange={(e) => commitVisualEntries(
                                            visualEntries.map((item) => (item.token === entry.token ? { ...item, weight: Number(e.target.value) } : item)),
                                          )}
                                          className="w-20 accent-pink-500"
                                        />
                                        <span className={`w-10 text-right font-mono text-[9.5px] font-black ${entry.weight < 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                                          {entry.weight > 0 ? `+${entry.weight}` : entry.weight}
                                        </span>
                                        <input
                                          type="text"
                                          value={entry.note}
                                          onChange={(e) => commitVisualEntries(
                                            visualEntries.map((item) => (item.token === entry.token ? { ...item, note: e.target.value } : item)),
                                          )}
                                          placeholder="备注"
                                          maxLength={40}
                                          className="min-w-[70px] flex-1 rounded border border-slate-100 bg-slate-50 px-1.5 py-0.5 text-[9.5px] text-slate-600 outline-none focus:border-pink-300 focus:bg-white"
                                        />
                                        <button
                                          type="button"
                                          onClick={() => commitVisualEntries(visualEntries.filter((item) => item.token !== entry.token))}
                                          aria-label={`移除 ${entry.token}`}
                                          className="rounded px-1 text-[11px] font-bold text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                        >
                                          ×
                                        </button>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </>
                            );
                          })()}
                          <input
                            value={logitBiasText}
                            onChange={(event) => {
                              setLogitBiasText(event.target.value);
                              setLogitBiasError(null);
                            }}
                            placeholder='或直接输入 JSON：{"12345": -100, "6789": 15}'
                            className="w-full rounded-xl border border-pink-100 bg-slate-50/70 px-2.5 py-1.5 font-mono text-[10.5px] text-slate-800 outline-none focus:border-pink-400 focus:bg-white"
                          />
                          {logitBiasError && <p className="mt-1 text-[10px] font-bold text-rose-600">{logitBiasError}</p>}
                        </div>

                        <div className="rounded-xl border border-pink-100 bg-pink-50/40 p-2.5 space-y-2">
                          <div className="text-[10.5px] font-bold text-pink-700">
                            本地模型前沿防复读采样器（DRY / XTC / 动态温度 / CFG，仅填写时附带）
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            <div>
                              <label className="text-[9.5px] font-bold text-slate-600">DRY 惩罚倍率</label>
                              <input
                                type="number"
                                min={0}
                                max={5}
                                step={0.1}
                                value={config.dryMultiplier ?? ''}
                                onChange={(e) => setConfig({ ...config, dryMultiplier: e.target.value ? Number(e.target.value) : undefined })}
                                placeholder="0.8"
                                className="mt-0.5 w-full rounded-lg border border-pink-100 bg-white px-2 py-1 font-mono text-[10.5px] text-slate-800 outline-none focus:border-pink-400"
                              />
                            </div>
                            <div>
                              <label className="text-[9.5px] font-bold text-slate-600">DRY 底数</label>
                              <input
                                type="number"
                                min={1}
                                max={4}
                                step={0.05}
                                value={config.dryBase ?? ''}
                                onChange={(e) => setConfig({ ...config, dryBase: e.target.value ? Number(e.target.value) : undefined })}
                                placeholder="1.75"
                                className="mt-0.5 w-full rounded-lg border border-pink-100 bg-white px-2 py-1 font-mono text-[10.5px] text-slate-800 outline-none focus:border-pink-400"
                              />
                            </div>
                            <div>
                              <label className="text-[9.5px] font-bold text-slate-600">DRY 容忍长度</label>
                              <input
                                type="number"
                                min={1}
                                max={20}
                                step={1}
                                value={config.dryAllowedLength ?? ''}
                                onChange={(e) => setConfig({ ...config, dryAllowedLength: e.target.value ? Number(e.target.value) : undefined })}
                                placeholder="2"
                                className="mt-0.5 w-full rounded-lg border border-pink-100 bg-white px-2 py-1 font-mono text-[10.5px] text-slate-800 outline-none focus:border-pink-400"
                              />
                            </div>
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            <div>
                              <label className="text-[9.5px] font-bold text-slate-600">XTC 触发概率</label>
                              <input
                                type="number"
                                min={0}
                                max={1}
                                step={0.05}
                                value={config.xtcProbability ?? ''}
                                onChange={(e) => setConfig({ ...config, xtcProbability: e.target.value ? Number(e.target.value) : undefined })}
                                placeholder="0.5"
                                className="mt-0.5 w-full rounded-lg border border-pink-100 bg-white px-2 py-1 font-mono text-[10.5px] text-slate-800 outline-none focus:border-pink-400"
                              />
                            </div>
                            <div>
                              <label className="text-[9.5px] font-bold text-slate-600">XTC 概率阈值</label>
                              <input
                                type="number"
                                min={0}
                                max={0.5}
                                step={0.01}
                                value={config.xtcThreshold ?? ''}
                                onChange={(e) => setConfig({ ...config, xtcThreshold: e.target.value ? Number(e.target.value) : undefined })}
                                placeholder="0.1"
                                className="mt-0.5 w-full rounded-lg border border-pink-100 bg-white px-2 py-1 font-mono text-[10.5px] text-slate-800 outline-none focus:border-pink-400"
                              />
                            </div>
                            <div>
                              <label className="text-[9.5px] font-bold text-slate-600">CFG Scale</label>
                              <input
                                type="number"
                                min={1}
                                max={10}
                                step={0.1}
                                value={config.cfgScale ?? ''}
                                onChange={(e) => setConfig({ ...config, cfgScale: e.target.value ? Number(e.target.value) : undefined })}
                                placeholder="1.0"
                                className="mt-0.5 w-full rounded-lg border border-pink-100 bg-white px-2 py-1 font-mono text-[10.5px] text-slate-800 outline-none focus:border-pink-400"
                              />
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            <label className="flex items-center gap-1.5 text-[10px] font-bold text-slate-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={config.dynamicTemperature === true}
                                onChange={(e) => setConfig({ ...config, dynamicTemperature: e.target.checked })}
                                className="rounded accent-pink-500"
                              />
                              <span>启用动态温度 (DynTemp)</span>
                            </label>
                            {config.dynamicTemperature && (
                              <div className="flex items-center gap-1.5 text-[10px]">
                                <input
                                  type="number"
                                  min={0}
                                  max={2}
                                  step={0.05}
                                  value={config.minTemp ?? ''}
                                  onChange={(e) => setConfig({ ...config, minTemp: e.target.value ? Number(e.target.value) : undefined })}
                                  placeholder="min 0.2"
                                  className="w-16 rounded-lg border border-pink-100 bg-white px-1.5 py-0.5 font-mono text-[10px]"
                                />
                                <span>~</span>
                                <input
                                  type="number"
                                  min={0}
                                  max={5}
                                  step={0.05}
                                  value={config.maxTemp ?? ''}
                                  onChange={(e) => setConfig({ ...config, maxTemp: e.target.value ? Number(e.target.value) : undefined })}
                                  placeholder="max 1.5"
                                  className="w-16 rounded-lg border border-pink-100 bg-white px-1.5 py-0.5 font-mono text-[10px]"
                                />
                              </div>
                            )}
                          </div>
                          {(config.cfgScale ?? 1) > 1 && (
                            <input
                              type="text"
                              value={config.negativePrompt ?? ''}
                              onChange={(e) => setConfig({ ...config, negativePrompt: e.target.value || undefined })}
                              placeholder="CFG 负面提示词（Negative Prompt，例如：不要重复、不要总结）"
                              className="w-full rounded-lg border border-pink-100 bg-white px-2 py-1 text-[10.5px] text-slate-800 outline-none focus:border-pink-400"
                            />
                          )}
                          <div className="border-t border-pink-100/70 pt-2 space-y-2">
                            <div className="text-[9.5px] font-black text-slate-600">本地/发烧采样器（llama.cpp / KoboldCPP / TabbyAPI）</div>
                            <div className="grid grid-cols-3 gap-2">
                              <div>
                                <label className="text-[9.5px] text-slate-500">Top-n-Sigma</label>
                                <input
                                  type="number" min={0} max={5} step={0.1}
                                  value={config.topNSigma ?? ''}
                                  onChange={(e) => setConfig({ ...config, topNSigma: e.target.value ? Number(e.target.value) : undefined })}
                                  placeholder="关"
                                  className="mt-0.5 w-full rounded-lg border border-pink-100 bg-white px-2 py-1 font-mono text-[10px]"
                                />
                              </div>
                              <div>
                                <label className="text-[9.5px] text-slate-500">Typical-P</label>
                                <input
                                  type="number" min={0} max={1} step={0.05}
                                  value={config.typicalP ?? ''}
                                  onChange={(e) => setConfig({ ...config, typicalP: e.target.value ? Number(e.target.value) : undefined })}
                                  placeholder="1.0"
                                  className="mt-0.5 w-full rounded-lg border border-pink-100 bg-white px-2 py-1 font-mono text-[10px]"
                                />
                              </div>
                              <div>
                                <label className="text-[9.5px] text-slate-500">Top-A</label>
                                <input
                                  type="number" min={0} max={1} step={0.05}
                                  value={config.topA ?? ''}
                                  onChange={(e) => setConfig({ ...config, topA: e.target.value ? Number(e.target.value) : undefined })}
                                  placeholder="0"
                                  className="mt-0.5 w-full rounded-lg border border-pink-100 bg-white px-2 py-1 font-mono text-[10px]"
                                />
                              </div>
                              <div>
                                <label className="text-[9.5px] text-slate-500">TFS-Z</label>
                                <input
                                  type="number" min={0} max={1} step={0.05}
                                  value={config.tfsZ ?? ''}
                                  onChange={(e) => setConfig({ ...config, tfsZ: e.target.value ? Number(e.target.value) : undefined })}
                                  placeholder="1.0"
                                  className="mt-0.5 w-full rounded-lg border border-pink-100 bg-white px-2 py-1 font-mono text-[10px]"
                                />
                              </div>
                              <div>
                                <label className="text-[9.5px] text-slate-500">Smoothing</label>
                                <input
                                  type="number" min={0} max={2} step={0.05}
                                  value={config.smoothingFactor ?? ''}
                                  onChange={(e) => setConfig({ ...config, smoothingFactor: e.target.value ? Number(e.target.value) : undefined })}
                                  placeholder="0"
                                  className="mt-0.5 w-full rounded-lg border border-pink-100 bg-white px-2 py-1 font-mono text-[10px]"
                                />
                              </div>
                              <div>
                                <label className="text-[9.5px] text-slate-500">Mirostat</label>
                                <select
                                  value={config.mirostatMode ?? 0}
                                  onChange={(e) => {
                                    const m = Number(e.target.value);
                                    setConfig({ ...config, mirostatMode: m === 1 || m === 2 ? m : undefined });
                                  }}
                                  className="mt-0.5 w-full rounded-lg border border-pink-100 bg-white px-1.5 py-1 text-[10px]"
                                >
                                  <option value={0}>关闭</option>
                                  <option value={1}>Mirostat 1</option>
                                  <option value={2}>Mirostat 2</option>
                                </select>
                              </div>
                            </div>
                            {(config.mirostatMode === 1 || config.mirostatMode === 2) && (
                              <div className="grid grid-cols-2 gap-2">
                                <input
                                  type="number" min={0} max={10} step={0.5}
                                  value={config.mirostatTau ?? ''}
                                  onChange={(e) => setConfig({ ...config, mirostatTau: e.target.value ? Number(e.target.value) : undefined })}
                                  placeholder="Mirostat Tau (默认 5.0)"
                                  className="w-full rounded-lg border border-pink-100 bg-white px-2 py-1 font-mono text-[10px]"
                                />
                                <input
                                  type="number" min={0} max={1} step={0.05}
                                  value={config.mirostatEta ?? ''}
                                  onChange={(e) => setConfig({ ...config, mirostatEta: e.target.value ? Number(e.target.value) : undefined })}
                                  placeholder="Mirostat Eta (默认 0.1)"
                                  className="w-full rounded-lg border border-pink-100 bg-white px-2 py-1 font-mono text-[10px]"
                                />
                              </div>
                            )}
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="text"
                                value={config.drySequenceBreakers ?? ''}
                                onChange={(e) => setConfig({ ...config, drySequenceBreakers: e.target.value || undefined })}
                                placeholder='DRY 断句符（可选，如 ["\n", ":", "*"]）'
                                className="min-w-[180px] flex-1 rounded-lg border border-pink-100 bg-white px-2 py-1 font-mono text-[10px]"
                              />
                              <label className="flex items-center gap-1.5 text-[10px] font-bold text-slate-700 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={config.banEosToken === true}
                                  onChange={(e) => setConfig({ ...config, banEosToken: e.target.checked || undefined })}
                                  className="rounded accent-pink-500"
                                />
                                禁用 EOS (ban_eos)
                              </label>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    <div>
                      <label className="text-[10.5px] font-bold text-slate-700">自定义请求头 JSON / YAML（ST 1.20 Custom Headers，可选）</label>
                      <textarea
                        rows={2}
                        value={customHeadersText}
                        onChange={(event) => {
                          setCustomHeadersText(event.target.value);
                          setCustomHeadersError(null);
                        }}
                        placeholder='支持 JSON 或 YAML，例如：HTTP-Referer: https://example.com'
                        className="mt-1 w-full rounded-xl border border-pink-100 bg-slate-50/70 px-2.5 py-2 font-mono text-[10.5px] text-slate-800 outline-none focus:border-pink-400 focus:bg-white"
                      />
                      {customHeadersError && <p className="mt-1 text-[10px] font-bold text-rose-600">{customHeadersError}</p>}
                    </div>

                    <div>
                      <label className="text-[10.5px] font-bold text-slate-700">自定义额外请求体 JSON / YAML（ST 1.20 支持点分路径深合并，可选）</label>
                      <textarea
                        rows={3}
                        value={customBodyText}
                        onChange={(event) => {
                          setCustomBodyText(event.target.value);
                          setCustomBodyError(null);
                        }}
                        placeholder='支持 JSON 或 YAML，例如：generationConfig.thinkingConfig.thinkingLevel: high'
                        className="mt-1 w-full rounded-xl border border-pink-100 bg-slate-50/70 px-2.5 py-2 font-mono text-[10.5px] text-slate-800 outline-none focus:border-pink-400 focus:bg-white"
                      />
                      {customBodyError && <p className="mt-1 text-[10px] font-bold text-rose-600">{customBodyError}</p>}
                    </div>
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-[10.5px] font-bold text-slate-700">请求体排除参数黑名单 (exclude_body_params)</label>
                        <button
                          type="button"
                          onClick={() => {
                            const presetExclude = ['temperature', 'top_p', 'frequency_penalty', 'presence_penalty'];
                            setExcludeBodyParamsText(presetExclude.join(', '));
                            setConfig({
                              ...config,
                              excludeBodyParams: presetExclude,
                            });
                          }}
                          className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-0.5 text-[9.5px] font-bold text-amber-700 hover:bg-amber-100"
                        >
                          一键适配 o1/o3/推理站
                        </button>
                      </div>
                      <input
                        type="text"
                        value={excludeBodyParamsText}
                        onChange={(event) => {
                          const raw = event.target.value;
                          setExcludeBodyParamsText(raw);
                          const list = parseFlexibleExcludeList(raw);
                          setConfig((prev: any) => ({ ...prev, excludeBodyParams: list.length > 0 ? list : undefined }));
                        }}
                        onBlur={() => setExcludeBodyParamsText((config.excludeBodyParams || []).join(', '))}
                        placeholder="逗号分隔或 YAML 列表，例如：temperature, top_p, provider.quantizations"
                        className="mt-1 w-full rounded-xl border border-pink-100 bg-slate-50/70 px-2.5 py-1.5 font-mono text-[10.5px] text-slate-800 outline-none focus:border-pink-400 focus:bg-white"
                      />
                    </div>
                  </div>
  );
};

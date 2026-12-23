import React, { useEffect, useRef, useState } from 'react';
import { Brain, Eye, EyeOff, Save } from 'lucide-react';
import { LLMClient } from '../../core/ai/llmClient';
import { parseCustomModelApiBaseUrl, parseLocalNetworkApiBaseUrl } from '../../core/apiBaseUrl';
import { loadChatWorldbookIds, TavernStore } from '../../core/tavern/tavernData';
import {
  TavernVectorConfig,
  buildVectorSummaryPrompt,
  clearAllTavernVectorCacheAsync,
  clearTavernVectorIndex,
  collectWorldbookVectorCandidates,
  DEFAULT_VECTOR_SUMMARY_PROMPT,
  fetchOpenAIEmbeddings,
  getTavernVectorCacheStatsAsync,
  getTavernVectorIndexStats,
  loadTavernVectorConfig,
  saveTavernVectorConfig,
  vectorizeChatMessagesBatch,
  vectorizeWorldbookEntriesBatch,
  type TavernVectorIndexStats,
} from '../../core/tavern/tavernVectorMemory';
import { loadTavernWorldbooks } from '../../core/tavern/tavernWorldbooks';
import { useAppStore } from '../../store/useAppStore';

export const getVectorCredentialScope = (baseUrl: string): string => {
  const trimmed = String(baseUrl || '').trim();
  if (!trimmed) return '';
  const normalized = parseLocalNetworkApiBaseUrl(trimmed) || parseCustomModelApiBaseUrl(trimmed);
  if (!normalized) return trimmed.toLowerCase();
  try {
    return new URL(normalized).origin.toLowerCase();
  } catch {
    return normalized.toLowerCase();
  }
};

export interface TavernExtensionsVectorSectionProps {
  flashNotice: (msg: string) => void;
}

/**
 * Wave 50 (9th Lazy-Split Slimming):
 * 从 TavernExtensionsPanel 拆分的「向量语义记忆 (Embedding RAG)」独立懒加载分区，仅在打开向量配置页签时按需加载。
 */
export const TavernExtensionsVectorSection: React.FC<TavernExtensionsVectorSectionProps> = ({ flashNotice }) => {
  const isMountedRef = useRef(true);
  const [vectorConfig, setVectorConfig] = useState<TavernVectorConfig>(() => loadTavernVectorConfig());
  const [showVectorKey, setShowVectorKey] = useState(false);
  const [vectorStats, setVectorStats] = useState<TavernVectorIndexStats | null>(null);
  const [vectorizing, setVectorizing] = useState(false);
  const [testingEmbedding, setTestingEmbedding] = useState(false);
  const [vectorProgress, setVectorProgress] = useState<{
    done: number;
    total: number;
    newlyEmbedded: number;
    summarized?: number;
    stage?: 'scanning' | 'summarizing' | 'embedding';
  } | null>(null);
  const vectorizeControllerRef = useRef<AbortController | null>(null);

  const refreshVectorStats = async () => {
    const activeId = TavernStore.getInstance().getActiveCard()?.id;
    const stats = await getTavernVectorIndexStats(activeId);
    if (isMountedRef.current) setVectorStats(stats);
  };

  useEffect(() => {
    isMountedRef.current = true;
    void refreshVectorStats();
    return () => {
      isMountedRef.current = false;
      vectorizeControllerRef.current?.abort();
    };
  }, []);

  const handleSaveVectorConfig = () => {
    const saved = saveTavernVectorConfig(vectorConfig);
    setVectorConfig(saved);
    flashNotice(saved.enabled ? '向量语义记忆已启用并保存' : '向量语义记忆配置已保存');
  };

  return (
    <section className="rounded-[26px] border border-emerald-200 bg-gradient-to-br from-[#f2fdf7] via-white to-[#effaf9] p-4 shadow-[0_12px_30px_rgba(16,120,90,0.08)]">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-1.5 text-sm font-black text-[#185947]">
            <Brain className="h-4 w-4 text-emerald-600" />
            向量语义记忆 (Embedding RAG)
          </h3>
          <p className="mt-1 text-[10px] leading-relaxed text-[#4c7568]">
            使用 OpenAI 兼容 <code>/embeddings</code> 接口（如硅基流动 <code>BAAI/bge-m3</code>、OpenAI <code>text-embedding-3-small</code> 或本地 Ollama），配合 IndexedDB 本地缓存，自动从长对话历史中召回语义最相关的旧剧情片段。
          </p>
        </div>
        <label className="flex shrink-0 items-center gap-1.5 rounded-xl border border-emerald-200 bg-white px-2.5 py-1.5 text-[10px] font-black text-[#185947]">
          <input
            type="checkbox"
            checked={vectorConfig.enabled}
            onChange={(e) => setVectorConfig((prev) => ({ ...prev, enabled: e.target.checked }))}
            className="accent-emerald-600"
          />
          启用
        </label>
      </div>

      <div className="mt-3.5 space-y-2.5">
        <label className="block text-[10px] font-bold text-[#3f675b]">
          Embedding API Base URL
          <input
            value={vectorConfig.baseUrl}
            onChange={(e) => {
              const nextBaseUrl = e.target.value;
              const sameScope = getVectorCredentialScope(vectorConfig.baseUrl) === getVectorCredentialScope(nextBaseUrl);
              if (!sameScope && vectorConfig.apiKey.trim()) {
                flashNotice('Embedding API 域名已变更，为防密钥泄露已自动清空旧 Key，请重新填写');
              }
              setVectorConfig((prev) => {
                const next = { ...prev, baseUrl: nextBaseUrl };
                const prevSameScope = getVectorCredentialScope(prev.baseUrl) === getVectorCredentialScope(nextBaseUrl);
                return prevSameScope
                  ? next
                  : { ...next, apiKey: '', rememberApiKey: false };
              });
            }}
            placeholder="https://api.siliconflow.cn/v1"
            className="mt-1 w-full rounded-xl border border-emerald-100 bg-white px-3 py-2 font-mono text-xs"
          />
        </label>

        <label className="block text-[10px] font-bold text-[#3f675b]">
          Embedding 模型名
          <input
            value={vectorConfig.model}
            onChange={(e) => setVectorConfig((prev) => ({ ...prev, model: e.target.value }))}
            placeholder="BAAI/bge-m3"
            className="mt-1 w-full rounded-xl border border-emerald-100 bg-white px-3 py-2 font-mono text-xs"
          />
        </label>

        <label className="block text-[10px] font-bold text-[#3f675b]">
          API Key（本地 Ollama 可留空）
          <div className="mt-1 flex items-center gap-1.5">
            <input
              type={showVectorKey ? 'text' : 'password'}
              value={vectorConfig.apiKey}
              onChange={(e) => setVectorConfig((prev) => ({ ...prev, apiKey: e.target.value }))}
              placeholder="sk-..."
              className="min-w-0 flex-1 rounded-xl border border-emerald-100 bg-white px-3 py-2 font-mono text-xs"
            />
            <button
              type="button"
              onClick={() => setShowVectorKey((v) => !v)}
              aria-label={showVectorKey ? '隐藏 API Key' : '显示 API Key'}
              className="rounded-xl border border-emerald-100 bg-white p-2 text-emerald-700"
            >
              {showVectorKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </label>

        <label className="flex items-center gap-1.5 text-[10px] font-bold text-[#3f675b]">
          <input
            type="checkbox"
            checked={vectorConfig.rememberApiKey}
            onChange={(e) => setVectorConfig((prev) => ({ ...prev, rememberApiKey: e.target.checked }))}
            className="accent-emerald-600"
          />
          持久化记住 Embedding API Key（否则仅本次会话有效）
        </label>

        <div className="grid grid-cols-2 gap-2.5">
          <label className="block text-[10px] font-bold text-[#3f675b]">
            召回条数 (Top-K: {vectorConfig.topK})
            <input
              type="number"
              min={1}
              max={8}
              value={vectorConfig.topK}
              onChange={(e) => setVectorConfig((prev) => ({ ...prev, topK: Number(e.target.value) || 3 }))}
              className="mt-1 w-full rounded-xl border border-emerald-100 bg-white px-3 py-2 text-xs"
            />
          </label>
          <label className="block text-[10px] font-bold text-[#3f675b]">
            最低相似度阈值 ({vectorConfig.minScore})
            <input
              type="number"
              min={0.05}
              max={0.95}
              step={0.05}
              value={vectorConfig.minScore}
              onChange={(e) => setVectorConfig((prev) => ({ ...prev, minScore: Number(e.target.value) || 0.35 }))}
              className="mt-1 w-full rounded-xl border border-emerald-100 bg-white px-3 py-2 text-xs"
            />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <label className="block text-[9.5px] font-bold text-[#3f675b]">
            分块大小 (0=整条)
            <input
              type="number"
              min={0}
              max={2000}
              step={50}
              value={vectorConfig.chunkSize}
              onChange={(e) => setVectorConfig((prev) => ({ ...prev, chunkSize: Number(e.target.value) || 0 }))}
              className="mt-1 w-full rounded-xl border border-emerald-100 bg-white px-2.5 py-1.5 text-xs"
            />
          </label>
          <label className="block text-[9.5px] font-bold text-[#3f675b]">
            分块重叠 % (0-30)
            <input
              type="number"
              min={0}
              max={30}
              step={2}
              value={vectorConfig.chunkOverlap}
              onChange={(e) => setVectorConfig((prev) => ({ ...prev, chunkOverlap: Math.min(30, Math.max(0, Math.round(Number(e.target.value) || 0))) }))}
              className="mt-1 w-full rounded-xl border border-emerald-100 bg-white px-2.5 py-1.5 text-xs"
            />
          </label>
          <label className="block text-[9.5px] font-bold text-[#3f675b]">
            跳过最近 N 条
            <input
              type="number"
              min={0}
              max={30}
              step={1}
              value={vectorConfig.protectRecent}
              onChange={(e) => setVectorConfig((prev) => ({ ...prev, protectRecent: Math.max(0, Number(e.target.value) || 0) }))}
              className="mt-1 w-full rounded-xl border border-emerald-100 bg-white px-2.5 py-1.5 text-xs"
            />
          </label>
          <label className="block text-[9.5px] font-bold text-[#3f675b]">
            查询拼接条数
            <input
              type="number"
              min={1}
              max={6}
              step={1}
              value={vectorConfig.queryMessages}
              onChange={(e) => setVectorConfig((prev) => ({ ...prev, queryMessages: Math.max(1, Math.min(6, Number(e.target.value) || 2)) }))}
              className="mt-1 w-full rounded-xl border border-emerald-100 bg-white px-2.5 py-1.5 text-xs"
            />
          </label>
        </div>
        <label className="flex items-center gap-2 text-[10px] font-bold text-[#3f675b] cursor-pointer">
          <input
            type="checkbox"
            checked={vectorConfig.includeWorldInfo === true}
            onChange={(e) => setVectorConfig((prev) => ({ ...prev, includeWorldInfo: e.target.checked }))}
            className="h-3.5 w-3.5 accent-emerald-600"
          />
          召回的语义片段也参与世界书关键词触发（ST include_wi）
        </label>

        {/* Wave 48: ST extensions/vectors 混合权重、注入位置与缓存管理 */}
        <div className="space-y-2 rounded-2xl border border-teal-200/80 bg-teal-50/40 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[10px] font-black text-teal-900">🎛️ 混合检索权重、注入位置与向量缓存</span>
            <button
              type="button"
              disabled={vectorizing}
              onClick={async () => {
                const stats = await getTavernVectorCacheStatsAsync();
                if (!window.confirm(`当前向量缓存共 ${stats.indexedDbEntries} 条（内存热缓存 ${stats.memoryEntries} 条），确定一键清空？`)) return;
                const ok = await clearAllTavernVectorCacheAsync();
                if (ok) {
                  if (isMountedRef.current) setVectorProgress(null);
                  await refreshVectorStats();
                }
                if (isMountedRef.current) {
                  flashNotice(ok ? '🧹 已清空全部向量缓存，下次对话将按最新配置重新计算嵌入' : '清空向量缓存失败');
                }
              }}
              className="rounded-lg border border-rose-200 bg-white px-2 py-0.5 text-[9px] font-bold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
            >
              🧹 清空向量缓存
            </button>
          </div>
          <label className="block text-[9.5px] font-bold text-teal-900">
            <div className="flex items-center justify-between">
              <span>BM25 词法权重（专有名词精确度 vs 纯语义）</span>
              <span className="font-mono text-teal-700">{Math.round((vectorConfig.hybridBm25Weight ?? 0.2) * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={0.8}
              step={0.05}
              value={vectorConfig.hybridBm25Weight ?? 0.2}
              onChange={(e) => setVectorConfig((prev) => ({ ...prev, hybridBm25Weight: Number(e.target.value) }))}
              className="mt-1 w-full accent-teal-600"
            />
          </label>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <label className="text-[9.5px] font-bold text-teal-900">
              召回片段注入位置
              <select
                value={vectorConfig.insertPosition || 'system_top'}
                onChange={(e) => {
                  const v = e.target.value;
                  setVectorConfig((prev) => ({
                    ...prev,
                    insertPosition: v === 'in_chat' || v === 'before_an' || v === 'after_an' ? v : 'system_top',
                  }));
                }}
                className="mt-1 w-full rounded-xl border border-teal-200 bg-white px-2 py-1 text-[10px] text-slate-800"
              >
                <option value="system_top">顶部记忆区（默认）</option>
                <option value="in_chat">对话流内深度注入 (@D)</option>
                <option value="before_an">作者注释前 (Before AN)</option>
                <option value="after_an">作者注释后 (After AN)</option>
              </select>
            </label>
            {vectorConfig.insertPosition === 'in_chat' && (
              <>
                <label className="text-[9.5px] font-bold text-teal-900">
                  注入深度 (@D0–20)
                  <input
                    type="number"
                    min={0}
                    max={20}
                    value={vectorConfig.insertDepth ?? 2}
                    onChange={(e) => setVectorConfig((prev) => ({
                      ...prev,
                      insertDepth: Math.min(20, Math.max(0, Math.round(Number(e.target.value) || 0))),
                    }))}
                    className="mt-1 w-full rounded-xl border border-teal-200 bg-white px-2 py-1 font-mono text-[10px] text-slate-800"
                  />
                </label>
                <label className="text-[9.5px] font-bold text-teal-900">
                  注入消息角色
                  <select
                    value={vectorConfig.insertRole || 'system'}
                    onChange={(e) => setVectorConfig((prev) => ({
                      ...prev,
                      insertRole: e.target.value === 'user' || e.target.value === 'assistant' ? e.target.value : 'system',
                    }))}
                    className="mt-1 w-full rounded-xl border border-teal-200 bg-white px-2 py-1 text-[10px] text-slate-800"
                  >
                    <option value="system">System</option>
                    <option value="user">User</option>
                    <option value="assistant">Assistant</option>
                  </select>
                </label>
              </>
            )}
          </div>
          <label className="block text-[9.5px] font-bold text-teal-900">
            自定义注入模板（可选，含 <code>{'{{text}}'}</code> 占位符）
            <input
              type="text"
              maxLength={300}
              value={vectorConfig.insertTemplate || ''}
              onChange={(e) => setVectorConfig((prev) => ({ ...prev, insertTemplate: e.target.value }))}
              placeholder="留空用默认；如 Past events:\n{{text}}"
              className="mt-1 w-full rounded-xl border border-teal-200 bg-white px-2.5 py-1 font-mono text-[10px] text-slate-800"
            />
          </label>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 pt-1 border-t border-teal-200/60">
            <label className="text-[9px] font-bold text-teal-900">
              DataBank TopK
              <input
                type="number"
                min={1}
                max={8}
                value={vectorConfig.dataBankTopK ?? 3}
                onChange={(e) => setVectorConfig((prev) => ({ ...prev, dataBankTopK: Math.min(8, Math.max(1, Math.round(Number(e.target.value) || 3))) }))}
                className="mt-0.5 w-full rounded-lg border border-teal-200 bg-white px-2 py-1 font-mono text-[10px]"
              />
            </label>
            <label className="text-[9px] font-bold text-teal-900">
              DB 查询条数
              <input
                type="number"
                min={1}
                max={8}
                value={vectorConfig.dataBankQueryMessages ?? 3}
                onChange={(e) => setVectorConfig((prev) => ({ ...prev, dataBankQueryMessages: Math.min(8, Math.max(1, Math.round(Number(e.target.value) || 3))) }))}
                className="mt-0.5 w-full rounded-lg border border-teal-200 bg-white px-2 py-1 font-mono text-[10px]"
              />
            </label>
            <label className="text-[9px] font-bold text-teal-900">
              DB 注入深度 @D
              <input
                type="number"
                min={0}
                max={20}
                value={vectorConfig.dataBankInsertDepth ?? 2}
                onChange={(e) => setVectorConfig((prev) => ({ ...prev, dataBankInsertDepth: Math.min(20, Math.max(0, Math.round(Number(e.target.value) || 0))) }))}
                className="mt-0.5 w-full rounded-lg border border-teal-200 bg-white px-2 py-1 font-mono text-[10px]"
              />
            </label>
            <label className="text-[9px] font-bold text-teal-900">
              DB 注入角色
              <select
                value={vectorConfig.dataBankInsertRole || 'system'}
                onChange={(e) => setVectorConfig((prev) => ({ ...prev, dataBankInsertRole: e.target.value === 'user' || e.target.value === 'assistant' ? e.target.value : 'system' }))}
                className="mt-0.5 w-full rounded-lg border border-teal-200 bg-white px-2 py-1 text-[10px]"
              >
                <option value="system">System</option>
                <option value="user">User</option>
                <option value="assistant">Assistant</option>
              </select>
            </label>
          </div>
        </div>

        {/* ST 1.19 世界书向量语义触发（Vectorized World Info） */}
        <div className="space-y-2 rounded-2xl border border-violet-200/80 bg-violet-50/45 p-3">
          <label className="flex items-center justify-between gap-2 text-[10.5px] font-black text-violet-900 cursor-pointer">
            <span>🧠 启用世界书向量语义触发（ST Vectorized World Info）</span>
            <input
              type="checkbox"
              checked={vectorConfig.worldInfoEnabled === true}
              onChange={(e) => setVectorConfig((prev) => ({ ...prev, worldInfoEnabled: e.target.checked }))}
              className="h-3.5 w-3.5 accent-violet-600"
            />
          </label>
          <p className="text-[9px] text-violet-800/85">
            未命中字面关键词时，通过稠密向量余弦相似度 + BM25（可选 Rerank）自动唤起语义相关的世界书条目，自动复用上方 Embedding 通道与 IndexedDB 缓存。
          </p>
          {vectorConfig.worldInfoEnabled && (
            <div className="space-y-2 pt-1">
              <label className="flex items-center gap-2 text-[9.5px] font-bold text-violet-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={vectorConfig.worldInfoForAll === true}
                  onChange={(e) => setVectorConfig((prev) => ({ ...prev, worldInfoForAll: e.target.checked }))}
                  className="h-3.5 w-3.5 accent-violet-600"
                />
                对全部已启用世界书条目生效（全局语义兜底，不限于单独勾选「向量语义」的条目 · ST enabled_for_all）
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block text-[9.5px] font-bold text-violet-800">
                  单轮最多激活条数 (1-15)
                  <input
                    type="number"
                    min={1}
                    max={15}
                    value={vectorConfig.worldInfoMaxEntries ?? 5}
                    onChange={(e) => setVectorConfig((prev) => ({ ...prev, worldInfoMaxEntries: Math.min(15, Math.max(1, Number(e.target.value) || 5)) }))}
                    className="mt-1 w-full rounded-xl border border-violet-100 bg-white px-2.5 py-1.5 font-mono text-[10px]"
                  />
                </label>
                <label className="block text-[9.5px] font-bold text-violet-800">
                  语义相似度阈值 (0.05-0.95)
                  <input
                    type="number"
                    step={0.05}
                    min={0.05}
                    max={0.95}
                    value={vectorConfig.worldInfoMinScore ?? 0.3}
                    onChange={(e) => setVectorConfig((prev) => ({ ...prev, worldInfoMinScore: Math.min(0.95, Math.max(0.05, Number(e.target.value) || 0.3)) }))}
                    className="mt-1 w-full rounded-xl border border-violet-100 bg-white px-2.5 py-1.5 font-mono text-[10px]"
                  />
                </label>
              </div>
            </div>
          )}
        </div>

        {/* 混合检索 BM25 + Embedding + Rerank 二次精排 */}
        <div className="space-y-2 rounded-2xl border border-emerald-200/80 bg-emerald-50/45 p-3">
          <label className="flex items-center justify-between gap-2 text-[10.5px] font-black text-emerald-900 cursor-pointer">
            <span>🎯 启用 Rerank 二次精排（BM25 + 向量混合后重排）</span>
            <input
              type="checkbox"
              checked={vectorConfig.rerankEnabled === true}
              onChange={(e) => setVectorConfig((prev) => ({ ...prev, rerankEnabled: e.target.checked }))}
              className="h-3.5 w-3.5 accent-emerald-600"
            />
          </label>
          <p className="text-[9px] text-emerald-800/80">兼容硅基流动 `/v1/rerank`、Cohere、Jina 与本地 BGE-Reranker。同源域名时留空 Key 会自动复用上方 Embedding Key。</p>
          {vectorConfig.rerankEnabled && (
            <div className="space-y-2 pt-1">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="block text-[9.5px] font-bold text-[#3f675b]">
                  Rerank 接口地址
                  <input
                    type="text"
                    value={vectorConfig.rerankBaseUrl ?? ''}
                    onChange={(e) => {
                      const nextUrl = e.target.value;
                      setVectorConfig((prev) => {
                        const sameScope = getVectorCredentialScope(prev.rerankBaseUrl || '') === getVectorCredentialScope(nextUrl);
                        return sameScope
                          ? { ...prev, rerankBaseUrl: nextUrl }
                          : { ...prev, rerankBaseUrl: nextUrl, rerankApiKey: '', rerankRememberApiKey: false };
                      });
                    }}
                    placeholder="https://api.siliconflow.cn/v1"
                    className="mt-1 w-full rounded-xl border border-emerald-100 bg-white px-2.5 py-1.5 font-mono text-[10px]"
                  />
                </label>
                <label className="block text-[9.5px] font-bold text-[#3f675b]">
                  Rerank 模型 ID
                  <input
                    type="text"
                    value={vectorConfig.rerankModel ?? ''}
                    onChange={(e) => setVectorConfig((prev) => ({ ...prev, rerankModel: e.target.value }))}
                    placeholder="BAAI/bge-reranker-v2-m3"
                    className="mt-1 w-full rounded-xl border border-emerald-100 bg-white px-2.5 py-1.5 font-mono text-[10px]"
                  />
                </label>
              </div>
              <label className="block text-[9.5px] font-bold text-[#3f675b]">
                独立 Rerank API Key（同域名可留空复用）
                <input
                  type="password"
                  value={vectorConfig.rerankApiKey || ''}
                  onChange={(e) => setVectorConfig((prev) => ({ ...prev, rerankApiKey: e.target.value }))}
                  placeholder="留空则同域名复用上方 Key"
                  className="mt-1 w-full rounded-xl border border-emerald-100 bg-white px-2.5 py-1.5 font-mono text-[10px]"
                />
              </label>
              <label className="flex items-center gap-2 text-[9.5px] font-bold text-[#3f675b] cursor-pointer">
                <input
                  type="checkbox"
                  checked={vectorConfig.rerankRememberApiKey === true}
                  onChange={(e) => setVectorConfig((prev) => ({ ...prev, rerankRememberApiKey: e.target.checked }))}
                  className="h-3.5 w-3.5 accent-emerald-600"
                />
                在此设备记住独立 Rerank Key
              </label>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-teal-200/80 bg-teal-50/50 p-3 space-y-2">
          <label className="flex items-center justify-between gap-2 text-[10.5px] font-black text-[#145547]">
            <span>🧠 入库前先提炼事实摘要（ST vectors.summarize）</span>
            <input
              type="checkbox"
              checked={vectorConfig.summarizeBeforeEmbed === true}
              onChange={(e) => setVectorConfig((prev) => ({ ...prev, summarizeBeforeEmbed: e.target.checked }))}
              className="h-3.5 w-3.5 accent-teal-600"
            />
          </label>
          <p className="text-[9px] text-teal-800/80">
            超过阈值的长对话在批量向量化入库前，先由当前聊天模型浓缩为客观事实摘要再做 Embedding，可显著减少长篇修辞噪音、提升语义召回精准度。
          </p>
          {vectorConfig.summarizeBeforeEmbed && (
            <div className="space-y-2 pt-1">
              <label className="block text-[9.5px] font-bold text-[#3f675b]">
                摘要触发字数阈值（80..2000 字）
                <input
                  type="number"
                  min={80}
                  max={2000}
                  step={20}
                  value={vectorConfig.summarizeThreshold ?? 240}
                  onChange={(e) => setVectorConfig((prev) => ({
                    ...prev,
                    summarizeThreshold: Math.min(2000, Math.max(80, Number(e.target.value) || 240)),
                  }))}
                  className="mt-1 w-full rounded-xl border border-teal-200 bg-white px-3 py-1.5 font-mono text-xs text-slate-800"
                />
              </label>
              <label className="block text-[9.5px] font-bold text-[#3f675b]">
                摘要提示词
                <textarea
                  rows={2}
                  value={vectorConfig.summarizePrompt ?? DEFAULT_VECTOR_SUMMARY_PROMPT}
                  onChange={(e) => setVectorConfig((prev) => ({ ...prev, summarizePrompt: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-teal-200 bg-white px-3 py-1.5 text-[10.5px] text-slate-800"
                />
              </label>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={handleSaveVectorConfig}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-[11px] font-black text-white shadow-sm"
        >
          <Save className="h-3.5 w-3.5" />
          保存向量语义记忆配置
        </button>

        <div className="rounded-2xl border border-emerald-200/80 bg-white/90 p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-[10.5px] font-black text-[#145547]">📦 向量索引运维（Vectorize All &amp; 缓存管理）</div>
              <div className="text-[9.5px] text-slate-500">
                {vectorStats
                  ? `全局已索引 ${vectorStats.totalEntries} 块 · 当前角色 ${vectorStats.cardEntries} 块 · 约 ${Math.max(1, Math.round(vectorStats.approxBytes / 1024))} KB`
                  : '正在统计 IndexedDB 向量缓存…'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void refreshVectorStats()}
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[9.5px] font-bold text-emerald-700 hover:bg-emerald-100"
            >
              刷新统计
            </button>
          </div>

          {vectorProgress && vectorProgress.total > 0 && (
            <div className="space-y-1">
              <div className="flex justify-between text-[9.5px] font-bold text-emerald-800">
                <span>
                  {vectorProgress.stage === 'summarizing'
                    ? '正在提炼摘要'
                    : vectorProgress.stage === 'scanning'
                      ? '正在校验缓存'
                      : '向量化进度'}
                  ：{vectorProgress.done} / {vectorProgress.total}
                </span>
                <span>
                  新增 {vectorProgress.newlyEmbedded} 块
                  {vectorProgress.summarized ? ` · 摘要 ${vectorProgress.summarized} 条` : ''}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-emerald-100">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all"
                  style={{ width: `${Math.min(100, Math.round((vectorProgress.done / Math.max(1, vectorProgress.total)) * 100))}%` }}
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1.5">
            {vectorizing ? (
              <button
                type="button"
                onClick={() => vectorizeControllerRef.current?.abort()}
                className="rounded-xl bg-rose-500 px-3 py-1.5 text-[10px] font-black text-white shadow-xs"
              >
                取消全量向量化
              </button>
            ) : (
              <button
                type="button"
                onClick={async () => {
                  if (vectorizing) return;
                  const store = TavernStore.getInstance();
                  const activeCard = store.getActiveCard();
                  if (!activeCard) return flashNotice('未找到当前角色卡');
                  const saved = saveTavernVectorConfig(vectorConfig);
                  setVectorConfig(saved);
                  vectorizeControllerRef.current?.abort();
                  const controller = new AbortController();
                  vectorizeControllerRef.current = controller;
                  setVectorizing(true);
                  try {
                    const history = (await store.getSessionAsync(activeCard.id)) || [];
                    if (!isMountedRef.current || controller.signal.aborted) return;
                    setVectorProgress({ done: 0, total: history.length, newlyEmbedded: 0 });
                    const llmSysCfg = useAppStore.getState().llmConfig;
                    const tavernModelCfg = store.getTavernModelConfig();
                    const useCustomSum = tavernModelCfg.provider === 'custom';
                    const summarizeFn = saved.summarizeBeforeEmbed
                      ? async (rawText: string, sig?: AbortSignal) => {
                          const promptPack = buildVectorSummaryPrompt(rawText, saved.summarizePrompt);
                          const client = new LLMClient(
                            {
                              ...llmSysCfg,
                              apiKey: useCustomSum ? tavernModelCfg.apiKey : llmSysCfg.apiKey,
                              baseUrl: useCustomSum ? tavernModelCfg.baseUrl : llmSysCfg.baseUrl,
                              model: useCustomSum ? tavernModelCfg.model : llmSysCfg.model,
                              temperature: 0.2,
                              selectedPersonaId: 'custom',
                            },
                            {
                              hardwareToolsEnabled: false,
                              generation: {
                                topP: 0.7,
                                maxTokens: 220,
                                historyMessages: 2,
                                protocol: useCustomSum ? tavernModelCfg.protocol : undefined,
                                customHeaders: useCustomSum ? tavernModelCfg.customHeaders : undefined,
                                excludeBodyParams: useCustomSum ? tavernModelCfg.excludeBodyParams : undefined,
                              },
                            },
                          );
                          const reply = await client.sendMessage(
                            [
                              { id: 'vec_sum_usr', role: 'user', content: promptPack.userPrompt, timestamp: Date.now() },
                            ],
                            undefined,
                            promptPack.systemPrompt,
                            sig,
                          );
                          return String(reply?.reply || '').trim();
                        }
                      : undefined;
                    const res = await vectorizeChatMessagesBatch(
                      activeCard.id,
                      history,
                      saved,
                      (p) => { if (isMountedRef.current) setVectorProgress(p); },
                      controller.signal,
                      summarizeFn ? { summarizeFn } : undefined,
                    );
                    if (!isMountedRef.current) return;
                    flashNotice(`🚀 向量化完成：共 ${res.totalChunks} 块（新增 ${res.newlyEmbedded}，命中缓存 ${res.alreadyCached}${res.summarizedCount > 0 ? `，摘要提炼 ${res.summarizedCount} 条` : ''}）`);
                    await refreshVectorStats();
                  } catch (err) {
                    if (isMountedRef.current && !(err instanceof DOMException && err.name === 'AbortError')) {
                      flashNotice(err instanceof Error ? err.message : '批量向量化失败');
                    }
                  } finally {
                    if (vectorizeControllerRef.current === controller) vectorizeControllerRef.current = null;
                    if (isMountedRef.current) setVectorizing(false);
                  }
                }}
                className="rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 px-3 py-1.5 text-[10px] font-black text-white shadow-xs active:scale-95"
              >
                🚀 一键全量向量化当前角色历史
              </button>
            )}
            {!vectorizing && (
              <button
                type="button"
                onClick={async () => {
                  if (vectorizing) return;
                  const store = TavernStore.getInstance();
                  const activeCard = store.getActiveCard();
                  const saved = saveTavernVectorConfig(vectorConfig);
                  setVectorConfig(saved);
                  const candidates = collectWorldbookVectorCandidates(
                    activeCard,
                    loadTavernWorldbooks(),
                    {
                      chatBoundWorldbookIds: activeCard ? loadChatWorldbookIds(activeCard.id) : [],
                      includeAllEntries: saved.worldInfoForAll === true,
                    },
                  );
                  if (candidates.length === 0) {
                    return flashNotice(saved.worldInfoForAll
                      ? '当前暂无已启用的非蓝灯世界书条目可索引'
                      : '当前没有勾选「向量语义激活」的词条（可勾选上方「对全部世界书条目生效」或先在世界书里标记词条）');
                  }
                  vectorizeControllerRef.current?.abort();
                  const controller = new AbortController();
                  vectorizeControllerRef.current = controller;
                  setVectorizing(true);
                  try {
                    setVectorProgress({ done: 0, total: candidates.length, newlyEmbedded: 0 });
                    const res = await vectorizeWorldbookEntriesBatch(
                      candidates,
                      saved,
                      (p) => { if (isMountedRef.current) setVectorProgress(p); },
                      controller.signal,
                    );
                    if (!isMountedRef.current) return;
                    flashNotice(`🧠 世界书向量预索引完成：共 ${res.totalEntries} 条（新增 ${res.newlyEmbedded}，命中缓存 ${res.alreadyCached}）`);
                    await refreshVectorStats();
                  } catch (err) {
                    if (isMountedRef.current && !(err instanceof DOMException && err.name === 'AbortError')) {
                      flashNotice(err instanceof Error ? err.message : '世界书向量预索引失败');
                    }
                  } finally {
                    if (vectorizeControllerRef.current === controller) vectorizeControllerRef.current = null;
                    if (isMountedRef.current) setVectorizing(false);
                  }
                }}
                className="rounded-xl border border-violet-300 bg-violet-50 px-3 py-1.5 text-[10px] font-black text-violet-800 hover:bg-violet-100 active:scale-95"
              >
                🧠 一键预索引当前世界书向量
              </button>
            )}
            <button
              type="button"
              data-testid="vector-ping-btn"
              disabled={vectorizing || testingEmbedding}
              onClick={async () => {
                setTestingEmbedding(true);
                const startedAt = Date.now();
                try {
                  const saved = saveTavernVectorConfig(vectorConfig);
                  setVectorConfig(saved);
                  const vecs = await fetchOpenAIEmbeddings(['向量连通性探针测试'], saved);
                  const dim = vecs[0]?.length || 0;
                  if (dim === 0) throw new Error('服务未返回有效向量数组');
                  if (isMountedRef.current) {
                    flashNotice(`✅ Embedding 连通正常：维度 ${dim}d · 延迟 ${Date.now() - startedAt}ms`);
                  }
                } catch (err) {
                  if (isMountedRef.current) {
                    flashNotice(`❌ Embedding 测试失败：${err instanceof Error ? err.message : '网络或凭证异常'}`);
                  }
                } finally {
                  if (isMountedRef.current) setTestingEmbedding(false);
                }
              }}
              className="rounded-xl border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-[10px] font-black text-emerald-800 hover:bg-emerald-100 disabled:opacity-40"
            >
              {testingEmbedding ? '测试中…' : '🔌 测试 Embedding 连通性'}
            </button>
            <button
              type="button"
              disabled={vectorizing}
              onClick={async () => {
                const activeCard = TavernStore.getInstance().getActiveCard();
                if (!activeCard) return;
                if (!window.confirm(`确定清空「${activeCard.name}」的已计算向量索引吗？清空后需重新消耗 Embedding 额度重建。`)) return;
                const removed = await clearTavernVectorIndex(activeCard.id);
                setVectorProgress(null);
                flashNotice(`已清空「${activeCard.name}」的 ${removed} 条向量索引`);
                await refreshVectorStats();
              }}
              className="rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[10px] font-bold text-amber-800 hover:bg-amber-100 disabled:opacity-40"
            >
              清空当前角色索引
            </button>
            <button
              type="button"
              disabled={vectorizing}
              onClick={async () => {
                if (!window.confirm('确定清空全部角色的向量索引与世界书缓存吗？清空后重新索引将产生新的 Embedding 调用费用。')) return;
                const removed = await clearTavernVectorIndex();
                setVectorProgress(null);
                flashNotice(`已清空全部 ${removed} 条向量索引缓存`);
                await refreshVectorStats();
              }}
              className="rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[10px] font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-40"
            >
              清空全部缓存
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};

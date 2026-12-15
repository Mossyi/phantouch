import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { useScrollIntoView } from './useScrollIntoView';
import { useOverlayBack } from './useOverlayBack';
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { Braces, Brain, Check, Code2, Download, FileUp, FlaskConical, Languages, MessageSquarePlus, Pencil, Plus, Puzzle, Save, Trash2, Volume2, X } from 'lucide-react';
import type { TavernEcosystemSection } from './TavernExtensionsPanel';

const LazyTavernExtensionsPanel = lazy(() =>
  import('./TavernExtensionsPanel').then((m) => ({ default: m.TavernExtensionsPanel })),
);
import {
  MAX_TAVERN_TEXT_RULES,
  TavernTextRule,
  TavernTextRuleTarget,
  applyTavernTextRules,
  createTavernTextRule,
  loadTavernTextRules,
  normalizeTavernTextRules,
  saveTavernTextRules,
  validateTavernRegexPattern,
} from '../../core/tavern/tavernTextRules';

const targetLabel: Record<TavernTextRuleTarget, string> = {
  user_prompt: '发送给 AI',
  assistant_output: 'AI 回复',
  tts: '语音朗读',
};

type RulesSubTab = 'rules' | TavernEcosystemSection;

const SUB_TABS: Array<{ id: RulesSubTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'rules', label: '文本规则', icon: Braces },
  { id: 'plugins', label: 'ST 插件', icon: Puzzle },
  { id: 'st_regex', label: 'ST 正则', icon: Code2 },
  { id: 'quick_replies', label: '快捷回复', icon: MessageSquarePlus },
  { id: 'vector', label: '向量记忆', icon: Brain },
  { id: 'translation', label: '双语翻译', icon: Languages },
  { id: 'custom_tts', label: '语音 TTS', icon: Volume2 },
];

export const TavernTextRulesTab: React.FC = () => {
  const [subTab, setSubTab] = useState<RulesSubTab>('rules');
  const [rules, setRules] = useState<TavernTextRule[]>(() => loadTavernTextRules());
  const [draft, setDraft] = useState<TavernTextRule | null>(null);
  const [previewText, setPreviewText] = useState('');
  const [previewTarget, setPreviewTarget] = useState<TavernTextRuleTarget>('assistant_output');
  const [notice, setNotice] = useState('');
  const [ruleSearch, setRuleSearch] = useState('');
  const [ruleTargetFilter, setRuleTargetFilter] = useState<'all' | TavernTextRuleTarget>('all');
  const fileRef = useRef<HTMLInputElement>(null);
  const draftRef = useScrollIntoView<HTMLElement>(draft?.id ?? null);
  const closeDraftWithGuard = () => {
    if (draft) {
      const existing = rules.find((rule) => rule.id === draft.id);
      const isDirty = existing
        ? (
            draft.name !== existing.name
            || draft.pattern !== existing.pattern
            || draft.replacement !== existing.replacement
            || draft.mode !== existing.mode
            || draft.priority !== existing.priority
            || draft.enabled !== existing.enabled
            || draft.ignoreCase !== existing.ignoreCase
          )
        : Boolean(draft.name.trim() || draft.pattern.trim() || draft.replacement.trim());
      if (isDirty && typeof window !== 'undefined' && typeof window.confirm === 'function' && !window.confirm('当前文本规则草稿有未保存修改，确定放弃并关闭吗？')) {
        return;
      }
    }
    setDraft(null);
  };
  useOverlayBack(() => closeDraftWithGuard(), Boolean(draft) && subTab === 'rules');
  // 提示条自动消失的定时器：卸载时清理，并在新提示到来时重置，避免上一条的定时器提前清掉新提示。
  const noticeTimerRef = useRef<number | null>(null);
  useEffect(() => () => {
    if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
  }, []);

  const commit = (nextValue: TavernTextRule[], message = '') => {
    const next = normalizeTavernTextRules(nextValue);
    if (!saveTavernTextRules(next)) {
      setNotice('本地存储失败，规则未保存');
      return false;
    }
    setRules(next);
    if (message) setNotice(message);
    if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => {
      noticeTimerRef.current = null;
      setNotice('');
    }, 2200);
    return true;
  };

  const saveDraft = () => {
    if (!draft) return;
    if (!draft.name.trim() || !draft.pattern.trim()) return setNotice('请填写规则名称和查找内容');
    if (draft.targets.length === 0) return setNotice('请至少选择一个应用范围');
    const regexError = draft.mode === 'regex' ? validateTavernRegexPattern(draft.pattern) : null;
    if (regexError) return setNotice(regexError);
    const exists = rules.some((rule) => rule.id === draft.id);
    const next = exists ? rules.map((rule) => rule.id === draft.id ? draft : rule) : [...rules, draft];
    if (commit(next, exists ? '文本规则已更新' : '文本规则已创建')) setDraft(null);
  };

  const toggleTarget = (target: TavernTextRuleTarget) => {
    if (!draft) return;
    setDraft({ ...draft, targets: draft.targets.includes(target) ? draft.targets.filter((item) => item !== target) : [...draft.targets, target] });
  };

  const removeRule = (rule: TavernTextRule) => {
    if (!window.confirm(`确定删除文本规则“${rule.name}”吗？`)) return;
    commit(rules.filter((item) => item.id !== rule.id), '规则已删除');
  };

  const exportRules = async () => {
    const content = JSON.stringify({ format: 'yiciyuan_tavern_text_rules', version: 1, rules }, null, 2);
    const filename = `yiciyuan-text-rules-${new Date().toISOString().slice(0, 10)}.json`;
    try {
      if (Capacitor.isNativePlatform()) {
        const saved = await Filesystem.writeFile({ path: filename, data: content, encoding: Encoding.UTF8, directory: Directory.Cache });
        await Share.share({ title: '导出酒馆文本规则', files: [saved.uri] });
      } else {
        const url = URL.createObjectURL(new Blob([content], { type: 'application/json;charset=utf-8' }));
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = filename;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      setNotice('文本规则已导出');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '导出失败');
    }
  };

  const importRules = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > 1_000_000) throw new Error('规则文件不能超过 1 MB');
      const parsed = JSON.parse(await file.text());
      const imported = normalizeTavernTextRules(parsed?.rules ?? parsed);
      if (imported.length === 0) throw new Error('文件中没有有效文本规则');
      const byId = new Map(rules.map((rule) => [rule.id, rule]));
      const baseStamp = Date.now().toString(36);
      imported.forEach((rule, index) => {
        let id = rule.id;
        if (byId.has(id)) {
          const baseExt = `_${baseStamp}_${index}`;
          id = `${rule.id.slice(0, Math.max(1, 160 - baseExt.length))}${baseExt}`;
          let suffix = 1;
          while (byId.has(id)) {
            const ext = `_${baseStamp}_${index}_${suffix++}`;
            id = `${rule.id.slice(0, Math.max(1, 160 - ext.length))}${ext}`;
          }
        }
        if (byId.size < MAX_TAVERN_TEXT_RULES) byId.set(id, { ...rule, id });
      });
      const addedCount = Math.max(0, byId.size - rules.length);
      commit([...byId.values()], `已导入 ${addedCount} 条规则`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '规则导入失败');
    } finally {
      event.target.value = '';
    }
  };

  const preview = applyTavernTextRules(previewText, draft ? [draft] : rules, previewTarget);
  const filteredRules = rules.filter((rule) => {
    if (ruleTargetFilter !== 'all' && !rule.targets.includes(ruleTargetFilter)) return false;
    const q = ruleSearch.trim().toLowerCase();
    if (!q) return true;
    return rule.name.toLowerCase().includes(q)
      || rule.pattern.toLowerCase().includes(q)
      || rule.replacement.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-4 text-[#263247]">
      <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200/90 bg-white/90 p-1.5 shadow-sm">
        {SUB_TABS.map(({ id, label, icon: Icon }) => {
          const active = subTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`flex flex-1 min-w-[78px] items-center justify-center gap-1 rounded-xl px-2.5 py-2 text-[10px] font-black transition ${
                active
                  ? 'bg-[#214d65] text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {subTab !== 'rules' ? (
        <Suspense fallback={<div className="rounded-2xl border border-slate-200 bg-white/80 py-10 text-center text-xs font-bold text-slate-400">正在加载扩展面板…</div>}>
          <LazyTavernExtensionsPanel section={subTab} />
        </Suspense>
      ) : (
        <>
          <input ref={fileRef} type="file" accept=".json,application/json" onChange={importRules} className="hidden" />
      <section className="rounded-[26px] border border-cyan-200 bg-gradient-to-br from-[#f3fdff] via-white to-[#f6fbf7] p-4 shadow-[0_12px_30px_rgba(20,75,86,0.08)]">
        <div className="flex items-start justify-between gap-3"><div><h3 className="flex items-center gap-1.5 text-sm font-black text-[#214d65]"><Braces className="h-4 w-4 text-cyan-600" />文本处理规则</h3><p className="mt-1 text-[10px] leading-relaxed text-[#557586]">自动整理发送内容、AI 回复或 TTS 文本。规则只做替换，不能执行代码或控制硬件。</p></div><button type="button" disabled={rules.length >= MAX_TAVERN_TEXT_RULES} onClick={() => { if (draft && (draft.name.trim() || draft.pattern.trim())) { if (!window.confirm('当前正在编辑的规则尚未保存，确定要放弃并新建吗？')) return; } setDraft(createTavernTextRule()); }} className="flex shrink-0 items-center gap-1 rounded-xl bg-[#167b91] px-3 py-2 text-[10px] font-black text-white disabled:opacity-40"><Plus className="h-3.5 w-3.5" />新建</button></div>
        <div className="mt-3 grid grid-cols-2 gap-2"><button type="button" onClick={() => fileRef.current?.click()} className="flex items-center justify-center gap-1 rounded-xl border border-cyan-100 bg-white py-2 text-[9px] font-black text-[#236379]"><FileUp className="h-3.5 w-3.5" />导入规则</button><button type="button" onClick={() => void exportRules()} disabled={rules.length === 0} className="flex items-center justify-center gap-1 rounded-xl border border-cyan-100 bg-white py-2 text-[9px] font-black text-[#236379] disabled:opacity-40"><Download className="h-3.5 w-3.5" />导出全部</button></div>
        <div className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-[9px] leading-relaxed text-amber-800">安全限制：正则仅支持有上限的重复次数，不允许无界 <code>*</code>/<code>+</code>、后向断言或执行脚本。AI 回复规则在硬件决策完成后才应用。</div>
        {notice && <div className="mt-2 flex items-center gap-1 rounded-xl bg-emerald-50 px-3 py-2 text-[9px] font-bold text-emerald-700"><Check className="h-3 w-3" />{notice}</div>}
      </section>

      {draft && <section ref={draftRef} className="scroll-mt-3 space-y-3 rounded-2xl border-2 border-cyan-300 bg-[#f8feff] p-3.5"><div className="flex items-center justify-between"><h4 className="text-xs font-black text-[#214d65]">{rules.some((rule) => rule.id === draft.id) ? '编辑' : '新建'}文本规则</h4><button type="button" aria-label="关闭文本规则编辑" onClick={closeDraftWithGuard}><X className="h-4 w-4" /></button></div><input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} maxLength={100} placeholder="规则名称" className="w-full rounded-xl border border-cyan-100 bg-white p-2.5 text-xs font-bold" /><div className="grid grid-cols-2 gap-2"><label className="text-[9px] font-bold text-[#557586]">匹配模式<select value={draft.mode} onChange={(event) => setDraft({ ...draft, mode: event.target.value as TavernTextRule['mode'] })} className="mt-1 w-full rounded-xl border border-cyan-100 bg-white p-2.5 text-xs"><option value="literal">普通文字</option><option value="regex">安全正则</option></select></label><label className="text-[9px] font-bold text-[#557586]">优先级<input type="number" min="1" max="100" value={draft.priority} onChange={(event) => setDraft({ ...draft, priority: Number(event.target.value) })} className="mt-1 w-full rounded-xl border border-cyan-100 bg-white p-2.5 text-xs" /></label></div><label className="block text-[9px] font-bold text-[#557586]">查找内容<input value={draft.pattern} onChange={(event) => setDraft({ ...draft, pattern: event.target.value })} maxLength={200} placeholder={draft.mode === 'regex' ? '例如：(猫|小猫){1,2}' : '需要替换的文字'} className="mt-1 w-full rounded-xl border border-cyan-100 bg-white p-2.5 font-mono text-xs" /></label><label className="block text-[9px] font-bold text-[#557586]">替换为<textarea value={draft.replacement} onChange={(event) => setDraft({ ...draft, replacement: event.target.value })} maxLength={2000} rows={3} placeholder="留空表示删除；正则可使用 $1、$2 引用捕获内容" className="mt-1 w-full resize-y rounded-xl border border-cyan-100 bg-white p-2.5 text-xs" /></label><div><span className="text-[9px] font-bold text-[#557586]">应用范围</span><div className="mt-1.5 grid grid-cols-3 gap-1.5">{(['user_prompt', 'assistant_output', 'tts'] as TavernTextRuleTarget[]).map((target) => <label key={target} className={`flex items-center justify-center gap-1 rounded-xl border px-1 py-2 text-[8px] font-black ${draft.targets.includes(target) ? 'border-cyan-400 bg-cyan-50 text-[#16657a]' : 'border-slate-200 bg-white text-slate-500'}`}><input type="checkbox" checked={draft.targets.includes(target)} onChange={() => toggleTarget(target)} className="accent-cyan-600" />{targetLabel[target]}</label>)}</div></div><div className="flex flex-wrap gap-3 text-[9px] font-bold text-[#557586]"><label className="flex items-center gap-1.5"><input type="checkbox" checked={draft.enabled} onChange={(event) => setDraft({ ...draft, enabled: event.target.checked })} className="accent-cyan-600" />保存后启用</label><label className="flex items-center gap-1.5"><input type="checkbox" checked={draft.ignoreCase} onChange={(event) => setDraft({ ...draft, ignoreCase: event.target.checked })} className="accent-cyan-600" />忽略大小写</label></div>{draft.mode === 'regex' && draft.pattern && validateTavernRegexPattern(draft.pattern) && <p className="rounded-lg bg-rose-50 px-2.5 py-2 text-[9px] font-bold text-rose-600">{validateTavernRegexPattern(draft.pattern)}</p>}<button type="button" onClick={saveDraft} className="flex w-full items-center justify-center gap-1 rounded-xl bg-[#167b91] py-2.5 text-[10px] font-black text-white"><Save className="h-3.5 w-3.5" />保存规则</button></section>}

      <section className="rounded-2xl border border-indigo-100 bg-indigo-50/40 p-3.5"><div className="flex items-center gap-1.5 text-xs font-black text-[#3e4c78]"><FlaskConical className="h-4 w-4" />规则试运行</div><div className="mt-2 grid grid-cols-[1fr_auto] gap-2"><textarea value={previewText} onChange={(event) => setPreviewText(event.target.value)} rows={3} placeholder="输入一段文本预览替换结果" className="min-w-0 resize-y rounded-xl border border-indigo-100 bg-white p-2.5 text-[10px]" /><select value={previewTarget} onChange={(event) => setPreviewTarget(event.target.value as TavernTextRuleTarget)} className="rounded-xl border border-indigo-100 bg-white px-2 text-[9px] font-bold text-[#3e4c78]">{Object.entries(targetLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>{previewText && <div className="mt-2 rounded-xl bg-white p-2.5 text-[9px] leading-relaxed text-[#526173]"><div className="flex justify-between gap-2 border-b border-indigo-50 pb-1.5"><span>命中 {preview.appliedRuleIds.length} 条规则</span>{preview.errors.length > 0 && <span className="text-rose-600">{preview.errors.length} 条无效规则已跳过</span>}</div><pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap font-sans">{preview.text || '（替换结果为空）'}</pre></div>}</section>

      <section className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <h4 className="text-xs font-black text-[#214d65]">已保存规则 ({filteredRules.length}/{rules.length} · 上限 {MAX_TAVERN_TEXT_RULES})</h4>
          {rules.length > 0 && (
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={ruleSearch}
                onChange={(e) => setRuleSearch(e.target.value)}
                placeholder="筛选规则名 / 表达式…"
                className="w-36 rounded-lg border border-cyan-100 bg-white px-2 py-1 text-[10px] text-[#214d65] outline-none focus:border-cyan-400"
              />
              <select
                value={ruleTargetFilter}
                onChange={(e) => setRuleTargetFilter(e.target.value as 'all' | TavernTextRuleTarget)}
                aria-label="按应用范围筛选规则"
                className="rounded-lg border border-cyan-100 bg-white px-1.5 py-1 text-[9.5px] font-bold text-[#236379] outline-none"
              >
                <option value="all">全部范围</option>
                <option value="user_prompt">发送给 AI</option>
                <option value="assistant_output">AI 回复</option>
                <option value="tts">语音朗读</option>
              </select>
            </div>
          )}
        </div>
        {filteredRules.map((rule) => (
          <article key={rule.id} className={`rounded-2xl border p-3.5 ${rule.enabled ? 'border-cyan-200 bg-white' : 'border-slate-200 bg-slate-50 opacity-65'}`}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1">
                  <h5 className="text-[11px] font-black text-[#214d65]">{rule.name}</h5>
                  <span className="rounded bg-cyan-50 px-1.5 py-0.5 text-[8px] font-bold text-cyan-700">{rule.mode === 'regex' ? '正则' : '文字'}</span>
                  <span className="rounded bg-slate-50 px-1.5 py-0.5 text-[8px] font-bold text-slate-500">优先级 {rule.priority}</span>
                </div>
                <p className="mt-2 truncate font-mono text-[9px] text-[#526173]">{rule.pattern} → {rule.replacement || '（删除）'}</p>
                <div className="mt-2 flex flex-wrap gap-1">{rule.targets.map((target) => <span key={target} className="rounded-md bg-[#edfafe] px-1.5 py-0.5 text-[8px] font-bold text-[#236379]">{targetLabel[target]}</span>)}</div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  role="switch"
                  aria-checked={rule.enabled}
                  onClick={() => commit(rules.map((item) => item.id === rule.id ? { ...item, enabled: !item.enabled } : item))}
                  aria-label={`${rule.enabled ? '停用' : '启用'} ${rule.name}`}
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                    rule.enabled ? 'bg-emerald-500' : 'bg-slate-300'
                  }`}
                >
                  <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${rule.enabled ? 'translate-x-4' : 'translate-x-1'}`} />
                </button>
                <button type="button" onClick={() => setDraft({ ...rule, targets: [...rule.targets] })} aria-label={`编辑 ${rule.name}`} className="rounded-lg border border-cyan-100 bg-white p-1.5 text-[#236379]"><Pencil className="h-3.5 w-3.5" /></button>
                <button type="button" onClick={() => removeRule(rule)} aria-label={`删除 ${rule.name}`} className="rounded-lg border border-rose-100 bg-white p-1.5 text-rose-500"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            </div>
          </article>
        ))}
        {rules.length === 0 && !draft && <div className="rounded-2xl border border-dashed border-cyan-200 bg-white p-7 text-center text-[10px] text-[#6f8791]">还没有文本规则。新建后可先在试运行区确认效果。</div>}
        {rules.length > 0 && filteredRules.length === 0 && <div className="rounded-2xl border border-dashed border-cyan-200 bg-white p-5 text-center text-[10px] text-[#6f8791]">没有匹配当前筛选条件的文本规则。</div>}
      </section>
        </>
      )}
    </div>
  );
};

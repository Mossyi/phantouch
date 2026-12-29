import React, { useState } from 'react';
import { MessageBookmark, findMessageIds, highlightMessage } from '../../core/tavern/messageFinder';
import { immersiveBodyText } from '../../core/tavern/immersiveEnvelope';
export function ArchiveMessageMatches({ messages, query }: { messages: Array<{ id: string; content: string; role: string }>; query: string }) {
  const [index, setIndex] = useState(0);
  const ids = findMessageIds(messages, query), cursor = Math.min(index, Math.max(0, ids.length - 1)), message = messages.find(m => m.id === ids[cursor]);
  if (!message) return null;
  return <details className="mt-2 rounded-xl border border-[var(--line)] bg-white p-2 text-xs"><summary className="cursor-pointer font-bold">查看命中消息（{ids.length} 条，只读）</summary><div className="flex gap-2 my-2"><button className="ui-button-secondary" disabled={!cursor} onClick={() => setIndex(cursor - 1)}>上一条</button><span>{cursor + 1}/{ids.length}</span><button className="ui-button-secondary" disabled={cursor + 1 >= ids.length} onClick={() => setIndex(cursor + 1)}>下一条</button></div><p className="ui-muted">原存档第 {messages.findIndex(m => m.id === message.id) + 1} 条 · {message.role === 'user' ? '我' : '角色'}</p><p className="mt-1 max-h-52 overflow-y-auto whitespace-pre-wrap break-words">{highlightMessage(immersiveBodyText(message.content), query).map((part, i) => part.hit ? <mark key={i} className="bg-amber-200 text-slate-950">{part.text}</mark> : part.text)}</p></details>;
}
export function MessageFinderPanel({
  messages,
  query,
  onQuery,
  onLocate,
  previewMessage,
  bookmarks,
  onRemove,
  onClose,
  onReplaceAll,
  onExportBookmarks,
}: {
  messages: Array<{ id: string; content: string; role?: string }>;
  query: string;
  onQuery: (query: string) => void;
  onLocate: (id: string) => void;
  previewMessage?: { id: string; content: string };
  bookmarks: MessageBookmark[];
  onRemove: (bookmark: MessageBookmark) => void;
  onClose: () => void;
  onExportBookmarks?: () => void;
  onReplaceAll?: (
    findText: string,
    replaceText: string,
    options: { caseSensitive: boolean; scope: 'all' | 'user' | 'assistant' },
  ) => Promise<{ matchedMessages: number; totalReplacements: number; error?: string }>;
}) {
  const [tab, setTab] = useState<'search' | 'bookmarks'>('search'), [cursor, setCursor] = useState(0);
  const [roleFilter, setRoleFilter] = useState<'all' | 'assistant' | 'user'>('all');
  const [localInput, setLocalInput] = useState(query);
  const [showReplace, setShowReplace] = useState(false);
  const [replaceInput, setReplaceInput] = useState('');
  const [replaceScope, setReplaceScope] = useState<'all' | 'user' | 'assistant'>('all');
  const [replaceCaseSensitive, setReplaceCaseSensitive] = useState(false);
  const [replaceResult, setReplaceResult] = useState<string | null>(null);
  const [replacing, setReplacing] = useState(false);
  const replacingRef = React.useRef(false);
  const debounceTimerRef = React.useRef<any>(null);

  React.useEffect(() => {
    setLocalInput(query);
  }, [query]);

  React.useEffect(() => () => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
  }, []);

  const handleInputChange = (val: string) => {
    setLocalInput(val);
    setCursor(0);
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => {
      onQuery(val);
    }, 180);
  };

  const filteredMessages = React.useMemo(() => (
    roleFilter === 'all'
      ? messages
      : messages.filter((m) => (roleFilter === 'user' ? m.role === 'user' : m.role !== 'user'))
  ), [messages, roleFilter]);
  const messageIndexById = React.useMemo(() => {
    const map = new Map<string, { floor: number; msg: { id: string; content: string; role?: string } }>();
    messages.forEach((m, idx) => map.set(m.id, { floor: idx + 1, msg: m }));
    return map;
  }, [messages]);
  const matches = findMessageIds(filteredMessages, query), index = Math.min(cursor, Math.max(0, matches.length - 1));
  const jump = (next: number) => { if (!matches.length) return; const position = (next + matches.length) % matches.length; setCursor(position); onLocate(matches[position]); };
  const buildMatchSnippet = (content: string, q: string): string => {
    const plain = immersiveBodyText(content).replace(/\s+/g, ' ').trim();
    const needle = q.trim().toLowerCase();
    if (!needle) return plain.slice(0, 96);
    const pos = plain.toLowerCase().indexOf(needle);
    if (pos < 0) return plain.slice(0, 96);
    const start = Math.max(0, pos - 24);
    const end = Math.min(plain.length, pos + needle.length + 48);
    return `${start > 0 ? '…' : ''}${plain.slice(start, end)}${end < plain.length ? '…' : ''}`;
  };
  return (
    <section role="dialog" aria-modal="true" aria-label="搜索和收藏" className="flex max-h-full w-full max-w-md flex-col gap-2.5 overflow-hidden rounded-3xl border border-pink-300 bg-white p-3 text-xs shadow-[0_16px_36px_rgba(15,23,42,0.22)] text-slate-800">
      <div className="flex shrink-0 items-center gap-1.5 border-b border-slate-100 pb-2">
        <button
          type="button"
          className={`px-3 py-1.5 rounded-xl font-bold transition-colors ${tab === 'search' ? 'bg-pink-50 text-pink-600 border border-pink-200' : 'text-slate-600 hover:bg-slate-50'}`}
          onClick={() => setTab('search')}
        >
          搜索消息
        </button>
        <button
          type="button"
          className={`px-3 py-1.5 rounded-xl font-bold transition-colors ${tab === 'bookmarks' ? 'bg-pink-50 text-pink-600 border border-pink-200' : 'text-slate-600 hover:bg-slate-50'}`}
          onClick={() => setTab('bookmarks')}
        >
          收藏（{bookmarks.length}）
        </button>
        <button
          type="button"
          className="ml-auto px-2.5 py-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 font-bold"
          onClick={onClose}
        >
          关闭
        </button>
      </div>

      {tab === 'search' && (
          <div className="shrink-0 space-y-1.5">
            <input
              autoFocus={!previewMessage}
              aria-label="搜索当前对话"
              className="w-full shrink-0 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 placeholder-slate-400 outline-none focus:border-pink-400 focus:bg-white transition-all"
              maxLength={100}
              placeholder="搜索当前对话，回车定位；存档请在存档库搜索"
              value={localInput}
              onChange={(e) => handleInputChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                if (e.key === 'Enter') {
                  if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
                  onQuery(localInput);
                  const freshMatches = findMessageIds(filteredMessages, localInput);
                  if (freshMatches.length > 0) {
                    const nextPos = localInput === query ? index : 0;
                    const clamped = Math.min(nextPos, freshMatches.length - 1);
                    setCursor(clamped);
                    onLocate(freshMatches[clamped]);
                  }
                }
              }}
            />
            <div className="flex items-center gap-1" role="group" aria-label="按发言角色筛选">
              {([
                { id: 'all', label: '全部' },
                { id: 'assistant', label: '角色' },
                { id: 'user', label: '我' },
              ] as const).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => {
                    setRoleFilter(pill.id);
                    setCursor(0);
                  }}
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold transition ${
                    roleFilter === pill.id
                      ? 'bg-pink-500 text-white shadow-xs'
                      : 'border border-slate-200 bg-slate-50 text-slate-600 hover:border-pink-200 hover:text-pink-600'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      {previewMessage && (
        <div key={previewMessage.id} className="mb-2 rounded-xl border border-pink-100 px-2.5 py-2">
          <h4 className="font-bold">定位结果 · 单消息模式</h4>
          <p className="mt-1 max-h-28 overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere]">
            {highlightMessage(immersiveBodyText(previewMessage.content), query).map((part, i) =>
              part.hit ? <mark key={i} className="bg-amber-200 text-slate-950">{part.text}</mark> : part.text)}
          </p>
        </div>
      )}
      {tab === 'search' ? (
        <>
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <div className="flex gap-1.5">
              <button
                type="button"
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-pink-50 hover:text-pink-600 disabled:opacity-40"
                disabled={!matches.length}
                onClick={() => jump(index - 1)}
              >
                上一条
              </button>
              <button
                type="button"
                className="rounded-xl bg-pink-500 px-3 py-1.5 text-[11px] font-bold text-white shadow-sm hover:bg-pink-600 disabled:opacity-40"
                disabled={!matches.length}
                onClick={() => jump(index)}
              >
                定位
              </button>
              <button
                type="button"
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-pink-50 hover:text-pink-600 disabled:opacity-40"
                disabled={!matches.length}
                onClick={() => jump(index + 1)}
              >
                下一条
              </button>
            </div>
            <div className="flex items-center gap-2">
              {onReplaceAll && (
                <button
                  type="button"
                  onClick={() => {
                    setShowReplace((prev) => !prev);
                    setReplaceResult(null);
                  }}
                  className={`rounded-lg border px-2 py-1 text-[10px] font-bold transition ${
                    showReplace
                      ? 'border-amber-300 bg-amber-50 text-amber-700'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-amber-200 hover:text-amber-700'
                  }`}
                >
                  批量替换
                </button>
              )}
              <span className="font-mono text-[11px] text-slate-500">
                {matches.length ? index + 1 : 0} / {matches.length}
              </span>
            </div>
          </div>
          {onReplaceAll && showReplace && (
            <div className="mt-1 space-y-2 rounded-2xl border border-amber-200/80 bg-amber-50/40 p-2.5">
              <input
                aria-label="替换为"
                className="w-full rounded-xl border border-amber-200 bg-white px-3 py-1.5 text-xs text-slate-800 placeholder-slate-400 outline-none focus:border-amber-400"
                maxLength={200}
                placeholder="替换为（留空则删除命中文字，替换前自动保存备份）"
                value={replaceInput}
                onChange={(e) => {
                  setReplaceInput(e.target.value);
                  setReplaceResult(null);
                }}
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-600">
                  <select
                    aria-label="替换范围"
                    value={replaceScope}
                    onChange={(e) => setReplaceScope(e.target.value as 'all' | 'user' | 'assistant')}
                    className="rounded-lg border border-amber-200 bg-white px-2 py-1 text-[10px] font-bold text-slate-700 outline-none"
                  >
                    <option value="all">全部消息</option>
                    <option value="assistant">仅角色回复</option>
                    <option value="user">仅我的消息</option>
                  </select>
                  <label className="flex items-center gap-1 cursor-pointer select-none font-semibold">
                    <input
                      type="checkbox"
                      checked={replaceCaseSensitive}
                      onChange={(e) => setReplaceCaseSensitive(e.target.checked)}
                      className="h-3 w-3 rounded accent-amber-500"
                    />
                    区分大小写
                  </label>
                </div>
                <button
                  type="button"
                  disabled={replacing || !localInput.trim()}
                  onClick={async () => {
                    const findText = localInput.trim();
                    if (!findText || replacingRef.current) return;
                    replacingRef.current = true;
                    setReplacing(true);
                    setReplaceResult(null);
                    try {
                      const res = await onReplaceAll(findText, replaceInput, {
                        caseSensitive: replaceCaseSensitive,
                        scope: replaceScope,
                      });
                      setReplaceResult(res.error ?? (res.totalReplacements > 0
                        ? '已替换 ' + res.matchedMessages + ' 条消息中共 ' + res.totalReplacements + ' 处（可在误删恢复中撤销）'
                        : '当前范围内未命中可替换文本'));
                    } catch {
                      setReplaceResult('批量替换失败，请重试');
                    } finally {
                      replacingRef.current = false;
                      setReplacing(false);
                    }
                  }}
                  className="rounded-xl bg-amber-500 px-3 py-1 text-[10.5px] font-black text-white shadow-xs hover:bg-amber-600 disabled:opacity-40"
                >
                  {replacing ? '正在保存…' : '全部替换'}
                </button>
              </div>
              {replaceResult && (
                <p className="text-[10px] font-bold text-amber-800">{replaceResult}</p>
              )}
            </div>
          )}
          {query.trim() && matches.length > 0 && (
            <div className="mt-2 space-y-1 pr-0.5" role="list" aria-label="命中消息片段清单">
              {matches.slice(0, 60).map((matchId, matchIdx) => {
                const entry = messageIndexById.get(matchId);
                if (!entry) return null;
                const isSelected = matchIdx === index;
                const snippet = buildMatchSnippet(entry.msg.content, query);
                return (
                  <button
                    key={matchId}
                    type="button"
                    role="listitem"
                    onClick={() => {
                      setCursor(matchIdx);
                      onLocate(matchId);
                    }}
                    className={`w-full rounded-xl border px-2.5 py-1.5 text-left transition ${
                      isSelected
                        ? 'border-pink-300 bg-pink-50/80 shadow-xs'
                        : 'border-slate-100 bg-slate-50/70 hover:border-pink-200 hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[9.5px] font-bold">
                      <span className="font-mono text-pink-600">#{entry.floor}</span>
                      <span className="text-slate-400">
                        {entry.msg.role === 'user' ? '我' : '角色'}
                      </span>
                    </div>
                    <p className="mt-0.5 line-clamp-2 break-words text-[10.5px] leading-relaxed text-slate-700">
                      {highlightMessage(snippet, query).map((part, i) =>
                        part.hit ? <mark key={i} className="rounded bg-amber-200 px-0.5 text-slate-950">{part.text}</mark> : part.text)}
                    </p>
                  </button>
                );
              })}
              {matches.length > 60 && (
                <p className="py-1 text-center text-[10px] text-slate-400">
                  已显示前 60 条命中，可使用上一条/下一条遍历全部 {matches.length} 条
                </p>
              )}
            </div>
          )}
        </>
      ) : (
        <div className="space-y-2 pr-1">
          {bookmarks.length > 0 && onExportBookmarks && (
            <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50/70 px-2.5 py-1.5">
              <span className="text-[10px] font-bold text-amber-800">共收藏 {bookmarks.length} 条剧情高光</span>
              <button
                type="button"
                onClick={onExportBookmarks}
                className="rounded-lg bg-amber-500 px-2.5 py-1 text-[10px] font-black text-white shadow-xs hover:bg-amber-600"
              >
                📤 导出高光 (.md)
              </button>
            </div>
          )}
          {!bookmarks.length && (
            <p className="py-4 text-center text-xs text-slate-400">
              消息长按或菜单中点“收藏”，即可在此快捷查看重要内容。
            </p>
          )}
          {bookmarks.map((b) => {
            const available = messages.some((m) => m.id === b.id);
            return (
              <div key={b.id} className="rounded-2xl border border-slate-100 bg-slate-50/80 p-2.5 text-xs">
                <details>
                  <summary className="cursor-pointer truncate font-bold text-slate-700">
                    {b.role === 'user' ? '我' : '角色'}：{b.content.slice(0, 70)}
                  </summary>
                  <p className="mt-1.5 whitespace-pre-wrap break-words rounded-xl bg-white p-2 text-slate-600 border border-slate-100">
                    {b.content}
                  </p>
                </details>
                <div className="mt-2 flex items-center justify-between">
                  <button
                    type="button"
                    className="rounded-lg bg-pink-50 px-2.5 py-1 text-[10px] font-bold text-pink-600 hover:bg-pink-100 disabled:opacity-40"
                    disabled={!available}
                    onClick={() => onLocate(b.id)}
                  >
                    定位原消息
                  </button>
                  <button
                    type="button"
                    className="rounded-lg px-2 py-1 text-[10px] font-bold text-slate-400 hover:text-rose-600"
                    onClick={() => onRemove(b)}
                  >
                    取消收藏
                  </button>
                </div>
                {!available && (
                  <p className="mt-1 text-[10px] text-slate-400">原消息不在当前会话中，仍保留收藏时的文字快照。</p>
                )}
              </div>
            );
          })}
        </div>
      )}
      </div>
    </section>
  );
}

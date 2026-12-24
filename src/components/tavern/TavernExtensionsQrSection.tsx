// Wave 67: Lazy extracted sub-view from TavernExtensionsPanel.tsx
import React from 'react';
import { BUILT_IN_QR_STARTER_PACKS, MAX_QUICK_REPLY_SETS, duplicateQuickReplySet, installBuiltInQuickReplyPack, moveQuickReplyItem } from '../../core/tavern/tavernQuickReplies';
import { Check, Copy, Download, FileUp, Layers, MessageSquarePlus, Pencil, Plus, Save, Trash2, X } from 'lucide-react';
import { TavernStore } from '../../core/tavern/tavernData';
import { readPersistedTavernActiveBranchId } from '../../core/tavern/tavernBranchMemory';

export interface TavernExtensionsQrSectionProps {
  ctx: Record<string, any>;
}

export const TavernExtensionsQrSection: React.FC<TavernExtensionsQrSectionProps> = ({ ctx }) => {
  const {
    availableCards,
    bindingSetId,
    cloneQrItem,
    commitQrSets,
    editingQrDraft,
    flashNotice,
    handleAddQuickReplyButton,
    handleExportQuickReplySet,
    handleImportQuickReplies,
    handleRemoveQuickReplyItem,
    handleSaveQrItemDraft,
    handleToggleQrSetCardBinding,
    newQrLabel,
    newQrMessage,
    newQrPreventAuto,
    openQrDraftSafely,
    qrDraftBaselineRef,
    qrFileRef,
    qrSets,
    setBindingSetId,
    setEditingQrDraft,
    setNewQrLabel,
    setNewQrMessage,
    setNewQrPreventAuto,
    setNotice,
  } = ctx;
  return (
    <>
          <input ref={qrFileRef} type="file" accept=".json,application/json" onChange={handleImportQuickReplies} className="hidden" />
          <section className="rounded-[26px] border border-amber-200 bg-gradient-to-br from-[#fffbeb] via-white to-[#fff5f5] p-4 shadow-[0_12px_30px_rgba(180,83,9,0.07)]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-black text-[#78350f]">
                  <MessageSquarePlus className="h-4 w-4 text-amber-500" />
                  Quick Replies 快捷回复栏
                </h3>
                <p className="mt-1 text-[10px] leading-relaxed text-[#92613b]">
                  兼容 SillyTavern Quick Replies <code>.json</code> 导入，也可直接新建常用快捷按钮，显示在酒馆聊天输入框上方一键触发。
                </p>
              </div>
              <button
                type="button"
                onClick={() => qrFileRef.current?.click()}
                className="flex shrink-0 items-center gap-1 rounded-xl bg-amber-500 px-3 py-2 text-[10px] font-black text-white shadow-sm"
              >
                <FileUp className="h-3.5 w-3.5" />
                导入 ST QR
              </button>
            </div>

            <div className="mt-3 space-y-2 rounded-2xl border border-amber-100 bg-white/90 p-3">
              <div className="text-[10px] font-black text-[#78350f]">快速新建快捷按钮</div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[140px_1fr]">
                <input
                  value={newQrLabel}
                  onChange={(e) => setNewQrLabel(e.target.value)}
                  maxLength={40}
                  placeholder="按钮名（如：推进剧情）"
                  className="rounded-xl border border-amber-100 bg-white px-2.5 py-2 text-xs font-bold"
                />
                <input
                  value={newQrMessage}
                  onChange={(e) => setNewQrMessage(e.target.value)}
                  maxLength={4000}
                  placeholder="点击后发送的文本或 /setvar 指令"
                  className="rounded-xl border border-amber-100 bg-white px-2.5 py-2 text-xs"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-1.5 text-[10px] font-bold text-[#78350f]">
                  <input
                    type="checkbox"
                    checked={newQrPreventAuto}
                    onChange={(e) => setNewQrPreventAuto(e.target.checked)}
                    className="accent-amber-500"
                  />
                  仅填入输入框不自动发送
                </label>
                <button
                  type="button"
                  onClick={handleAddQuickReplyButton}
                  className="flex items-center gap-1 rounded-xl bg-[#78350f] px-3 py-1.5 text-[10px] font-black text-white"
                >
                  <Plus className="h-3 w-3" />
                  添加按钮
                </button>
              </div>
            </div>
            <div className="mt-3 rounded-2xl border border-amber-100 bg-amber-50/50 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-black text-[#78350f]">🎁 官方开箱套装（零脚本门槛一键安装）</span>
                <span className="text-[9px] text-[#92613b]">自动启用并出现在聊天栏上方</span>
              </div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                {BUILT_IN_QR_STARTER_PACKS.map((pack) => {
                  const installed = qrSets.some((s: any) => s.name.trim() === pack.name.trim());
                  return (
                    <button
                      key={pack.id}
                      type="button"
                      disabled={installed}
                      onClick={() => {
                        const res = installBuiltInQuickReplyPack(qrSets, pack.id);
                        if (!res.installed) {
                          flashNotice(
                            res.reason === 'limit'
                              ? '快捷回复组已达数量上限，请先删除旧组再安装'
                              : `套装「${pack.name}」已安装`,
                          );
                          return;
                        }
                        commitQrSets(res.sets, `已安装官方快捷套装「${res.packName}」`);
                      }}
                      className={`rounded-xl border p-2 text-left transition ${
                        installed
                          ? 'border-emerald-200 bg-emerald-50/70 opacity-75'
                          : 'border-amber-200 bg-white hover:border-amber-400 hover:bg-amber-50/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-black text-slate-800">{pack.name}</span>
                        <span className={`rounded px-1.5 py-0.5 text-[8px] font-black ${installed ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'}`}>
                          {installed ? '已安装' : `+${pack.items.length} 钮`}
                        </span>
                      </div>
                      <p className="mt-1 text-[9px] leading-snug text-slate-500">{pack.description}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          <section className="space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <h4 className="text-xs font-black text-[#78350f]">快捷回复集 ({qrSets.length}/{MAX_QUICK_REPLY_SETS})</h4>
            </div>
            {qrSets.map((set: any) => (
              <article
                key={set.id}
                className={`rounded-2xl border p-3.5 ${set.enabled ? 'border-amber-200 bg-white' : 'border-slate-200 bg-slate-50 opacity-60'}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-center gap-1.5">
                    <Layers className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                    <h5 className="min-w-0 truncate text-xs font-black text-[#78350f]">{set.name}</h5>
                    <span className="shrink-0 whitespace-nowrap rounded bg-amber-50 px-1.5 py-0.5 text-[8px] font-bold text-amber-700">{set.items.length} 个按钮</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setBindingSetId(bindingSetId === set.id ? null : set.id)}
                      className="rounded-lg border border-amber-200 bg-amber-50/70 px-2 py-1 text-[9px] font-black text-amber-800"
                    >
                      {set.boundCardIds?.length ? `绑定 ${set.boundCardIds.length} 角色` : '全局生效'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const res = duplicateQuickReplySet(qrSets, set.id);
                        if (!res.duplicated) {
                          setNotice(res.reason === 'limit' ? `最多保留 ${MAX_QUICK_REPLY_SETS} 个快捷回复集` : '未找到目标集合');
                          return;
                        }
                        commitQrSets(res.sets, `已克隆快捷回复集「${res.duplicated.name}」`);
                      }}
                      title="克隆一份副本（方便按角色独立微调）"
                      aria-label={`克隆 ${set.name}`}
                      className="rounded-lg border border-amber-200 bg-white p-1.5 text-amber-700 hover:bg-amber-50"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleExportQuickReplySet(set)}
                      title="导出为 SillyTavern Quick Replies JSON"
                      aria-label={`导出 ${set.name}`}
                      className="rounded-lg border border-amber-200 bg-white p-1.5 text-amber-700 hover:bg-amber-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        commitQrSets(
                          qrSets.map((item: any) => (item.id === set.id ? { ...item, enabled: !item.enabled } : item)),
                          `${set.name} 已${set.enabled ? '停用' : '启用'}`,
                        )
                      }
                      aria-label={`${set.enabled ? '停用' : '启用'} ${set.name}`}
                      className={`rounded-lg border p-1.5 ${set.enabled ? 'border-emerald-200 bg-emerald-50 text-emerald-600' : 'border-slate-200 bg-white text-slate-400'}`}
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!window.confirm(`确定删除快捷回复集「${set.name}」吗？`)) return;
                        if (commitQrSets(qrSets.filter((item: any) => item.id !== set.id), '快捷回复集已删除')) {
                          setEditingQrDraft((prev: any) => (prev?.setId === set.id ? null : prev));
                          setBindingSetId((prev: any) => (prev === set.id ? null : prev));
                        }
                      }}
                      aria-label={`删除 ${set.name}`}
                      className="rounded-lg border border-rose-100 bg-white p-1.5 text-rose-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-amber-50/50 px-2.5 py-1.5 text-[9.5px] font-bold text-amber-900">
                  <label className="flex cursor-pointer items-center gap-1" title="ST QuickReplySet disableSend：点击该集合任意按钮时仅填入输入框，不自动发送">
                    <input
                      type="checkbox"
                      checked={Boolean(set.disableSend)}
                      onChange={(e) =>
                        commitQrSets(
                          qrSets.map((item: any) => (item.id === set.id ? { ...item, disableSend: e.target.checked || undefined, updatedAt: Date.now() } : item)),
                        )
                      }
                      className="accent-amber-600"
                    />
                    仅填入不发送
                  </label>
                  <label className="flex cursor-pointer items-center gap-1" title="ST QuickReplySet injectInput：点击按钮时将输入框已有草稿与快捷回复文本自动合并">
                    <input
                      type="checkbox"
                      checked={Boolean(set.injectInput)}
                      onChange={(e) =>
                        commitQrSets(
                          qrSets.map((item: any) => (item.id === set.id ? { ...item, injectInput: e.target.checked || undefined, updatedAt: Date.now() } : item)),
                        )
                      }
                      className="accent-amber-600"
                    />
                    合并输入草稿
                  </label>
                  <label className="flex cursor-pointer items-center gap-1" title="ST QuickReplySet placeBeforeInput：与合并草稿/仅填入配合，将快捷文本放在草稿前面">
                    <input
                      type="checkbox"
                      checked={Boolean(set.placeBeforeInput)}
                      onChange={(e) =>
                        commitQrSets(
                          qrSets.map((item: any) => (item.id === set.id ? { ...item, placeBeforeInput: e.target.checked || undefined, updatedAt: Date.now() } : item)),
                        )
                      }
                      className="accent-amber-600"
                    />
                    快捷文本前置
                  </label>
                </div>
                {bindingSetId === set.id && (
                  <div className="mt-2 space-y-2 rounded-xl border border-amber-100 bg-amber-50/40 p-2.5">
                    <div>
                      <div className="text-[9px] font-bold text-amber-900">选择限定生效的角色（都不勾 = 全部角色通用）：</div>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {availableCards.map((card: any) => {
                          const checked = Boolean(set.boundCardIds?.includes(card.id));
                          return (
                            <button
                              key={card.id}
                              type="button"
                              onClick={() => handleToggleQrSetCardBinding(set.id, card.id)}
                              className={`rounded-lg border px-2 py-0.5 text-[9px] font-bold transition ${
                                checked
                                  ? 'border-amber-500 bg-amber-500 text-white'
                                  : 'border-amber-200 bg-white text-amber-800 hover:bg-amber-50'
                              }`}
                            >
                              {card.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="border-t border-amber-200/60 pt-2">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="text-[9px] font-bold text-amber-900">限定聊天分支 (boundSessionKeys · Chat QR)：</span>
                        <button
                          type="button"
                          onClick={async () => {
                            const activeCard = TavernStore.getInstance().getActiveCard();
                            if (!activeCard?.id) {
                              flashNotice('当前未选中角色，无法绑定当前会话');
                              return;
                            }
                            const branchId = await readPersistedTavernActiveBranchId(activeCard.id).catch(() => undefined);
                            const sessKey = branchId ? `${activeCard.id}_${branchId}` : activeCard.id;
                            const prevKeys = set.boundSessionKeys || [];
                            const nextKeys = prevKeys.includes(sessKey)
                              ? prevKeys.filter((k: any) => k !== sessKey)
                              : [...prevKeys, sessKey];
                            commitQrSets(
                              qrSets.map((item: any) => (
                                item.id === set.id
                                  ? { ...item, boundSessionKeys: nextKeys.length > 0 ? nextKeys : undefined, updatedAt: Date.now() }
                                  : item
                              )),
                              prevKeys.includes(sessKey) ? `已解除当前会话绑定` : `已绑定到当前会话 (${activeCard.name})`,
                            );
                          }}
                          className="rounded-lg border border-amber-300 bg-white px-2 py-0.5 text-[9px] font-bold text-amber-800 hover:bg-amber-100"
                        >
                          + 切换绑定当前会话
                        </button>
                      </div>
                      {set.boundSessionKeys && set.boundSessionKeys.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {set.boundSessionKeys.map((sk: any) => (
                            <span key={sk} className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-100/80 px-1.5 py-0.5 font-mono text-[8.5px] text-amber-900">
                              {sk}
                              <button
                                type="button"
                                onClick={() => {
                                  const nextKeys = (set.boundSessionKeys || []).filter((k: any) => k !== sk);
                                  commitQrSets(
                                    qrSets.map((item: any) => (
                                      item.id === set.id
                                        ? { ...item, boundSessionKeys: nextKeys.length > 0 ? nextKeys : undefined, updatedAt: Date.now() }
                                        : item
                                    )),
                                    '已移除会话绑定',
                                  );
                                }}
                                className="text-amber-700 hover:text-rose-600"
                              >
                                ×
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {set.items.map((item: any, itemIdx: any) => {
                    const isEditing = editingQrDraft?.setId === set.id && editingQrDraft.item.id === item.id;
                    const hasHooks = Boolean(item.executeOnStartup || item.executeOnUser || item.executeOnAi || item.executeBeforeGeneration || item.executeOnChatChange || item.executeOnNewChat || item.executeOnGroupMemberDraft || item.automationId);
                    return (
                      <span
                        key={item.id}
                        title={item.title ? `${item.title}\n${item.message}` : item.message}
                        className={`inline-flex items-center gap-1 rounded-full border pl-2.5 pr-1.5 py-1 text-[9px] font-bold transition ${
                          isEditing
                            ? 'border-amber-500 bg-amber-100 text-amber-950'
                            : item.isHidden
                            ? 'border-dashed border-slate-300 bg-slate-50 text-slate-600'
                            : 'border-amber-100 bg-amber-50/70 text-[#78350f]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => openQrDraftSafely(isEditing ? null : { setId: set.id, item: cloneQrItem(item) })}
                          className="inline-flex items-center gap-1 text-left hover:underline"
                          title="点击编辑此快捷回复按钮与生命周期触发器"
                        >
                          <span>{item.label}</span>
                          {item.preventAutoExecute && <span className="text-[8px] text-amber-600">（预填）</span>}
                          {item.isHidden && <span className="text-[8px] text-slate-400">（隐形）</span>}
                          {hasHooks && <span className="text-[8px] text-emerald-600">⚡</span>}
                        </button>
                        {set.items.length > 1 && (
                          <>
                            <button
                              type="button"
                              disabled={itemIdx === 0}
                              onClick={() => {
                                const res = moveQuickReplyItem(qrSets, set.id, item.id, 'up');
                                if (res.moved) commitQrSets(res.sets);
                              }}
                              title="前移按钮顺序"
                              aria-label={`前移快捷按钮 ${item.label}`}
                              className="rounded-full px-1 text-[9px] font-black text-amber-600 hover:bg-amber-200/70 disabled:opacity-30"
                            >
                              ‹
                            </button>
                            <button
                              type="button"
                              disabled={itemIdx === set.items.length - 1}
                              onClick={() => {
                                const res = moveQuickReplyItem(qrSets, set.id, item.id, 'down');
                                if (res.moved) commitQrSets(res.sets);
                              }}
                              title="后移按钮顺序"
                              aria-label={`后移快捷按钮 ${item.label}`}
                              className="rounded-full px-1 text-[9px] font-black text-amber-600 hover:bg-amber-200/70 disabled:opacity-30"
                            >
                              ›
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => openQrDraftSafely(isEditing ? null : {
                            setId: set.id,
                            item: cloneQrItem(item),
                          })}
                          aria-label={`编辑快捷按钮 ${item.label}`}
                          className="rounded-full p-0.5 text-amber-600 hover:bg-amber-200/70"
                        >
                          <Pencil className="h-2.5 w-2.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const removed = handleRemoveQuickReplyItem(set.id, item.id);
                            if (removed && isEditing) {
                              qrDraftBaselineRef.current = '';
                              setEditingQrDraft(null);
                            }
                          }}
                          aria-label={`删除快捷按钮 ${item.label}`}
                          className="rounded-full p-0.5 text-amber-500 hover:bg-rose-100 hover:text-rose-600"
                        >
                          <X className="h-2.5 w-2.5" />
                        </button>
                      </span>
                    );
                  })}
                </div>
                {editingQrDraft && editingQrDraft.setId === set.id && (
                  <div className="mt-2.5 space-y-2 rounded-2xl border border-amber-300 bg-amber-50/50 p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-black text-amber-900">编辑快捷按钮 · {editingQrDraft.item.label || '未命名'}</span>
                      <button
                        type="button"
                        onClick={() => openQrDraftSafely(null)}
                        className="rounded-lg p-1 text-amber-700 hover:bg-amber-100"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                      <input
                        value={editingQrDraft.item.label}
                        onChange={(e) => setEditingQrDraft((prev: any) => prev ? { ...prev, item: { ...prev.item, label: e.target.value } } : null)}
                        placeholder="按钮显示名称"
                        maxLength={40}
                        className="rounded-xl border border-amber-200 bg-white px-2.5 py-1.5 text-[10.5px] text-slate-800 outline-none"
                      />
                      <input
                        value={editingQrDraft.item.automationId || ''}
                        onChange={(e) => setEditingQrDraft((prev: any) => prev ? { ...prev, item: { ...prev.item, automationId: e.target.value } } : null)}
                        placeholder="世界书联动 Automation ID（可选）"
                        maxLength={80}
                        className="rounded-xl border border-amber-200 bg-white px-2.5 py-1.5 text-[10.5px] text-slate-800 outline-none"
                      />
                    </div>
                    <textarea
                      rows={3}
                      value={editingQrDraft.item.message}
                      onChange={(e) => setEditingQrDraft((prev: any) => prev ? { ...prev, item: { ...prev.item, message: e.target.value } } : null)}
                      placeholder="点击或触发时执行的文本 / STscript 管道脚本"
                      maxLength={4000}
                      className="w-full resize-y rounded-xl border border-amber-200 bg-white p-2 font-mono text-[10px] text-slate-800 outline-none"
                    />
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[9.5px] font-bold text-amber-900">
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(editingQrDraft.item.preventAutoExecute)}
                          onChange={(e) => setEditingQrDraft((prev: any) => prev ? { ...prev, item: { ...prev.item, preventAutoExecute: e.target.checked || undefined } } : null)}
                          className="accent-amber-600"
                        />
                        仅预填不发送
                      </label>
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(editingQrDraft.item.isHidden)}
                          onChange={(e) => setEditingQrDraft((prev: any) => prev ? { ...prev, item: { ...prev.item, isHidden: e.target.checked || undefined } } : null)}
                          className="accent-amber-600"
                        />
                        隐形后台脚本
                      </label>
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(editingQrDraft.item.executeOnStartup)}
                          onChange={(e) => setEditingQrDraft((prev: any) => prev ? { ...prev, item: { ...prev.item, executeOnStartup: e.target.checked || undefined } } : null)}
                          className="accent-emerald-600"
                        />
                        开局自动执行
                      </label>
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(editingQrDraft.item.executeOnUser)}
                          onChange={(e) => setEditingQrDraft((prev: any) => prev ? { ...prev, item: { ...prev.item, executeOnUser: e.target.checked || undefined } } : null)}
                          className="accent-emerald-600"
                        />
                        玩家发送后执行
                      </label>
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(editingQrDraft.item.executeOnAi)}
                          onChange={(e) => setEditingQrDraft((prev: any) => prev ? { ...prev, item: { ...prev.item, executeOnAi: e.target.checked || undefined } } : null)}
                          className="accent-emerald-600"
                        />
                        AI 回复后执行
                      </label>
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(editingQrDraft.item.executeOnChatChange)}
                          onChange={(e) => setEditingQrDraft((prev: any) => prev ? { ...prev, item: { ...prev.item, executeOnChatChange: e.target.checked || undefined } } : null)}
                          className="accent-emerald-600"
                        />
                        切换对话时执行
                      </label>
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(editingQrDraft.item.executeOnNewChat)}
                          onChange={(e) => setEditingQrDraft((prev: any) => prev ? { ...prev, item: { ...prev.item, executeOnNewChat: e.target.checked || undefined } } : null)}
                          className="accent-emerald-600"
                        />
                        重开新对话时执行
                      </label>
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(editingQrDraft.item.executeBeforeGeneration)}
                          onChange={(e) => setEditingQrDraft((prev: any) => prev ? { ...prev, item: { ...prev.item, executeBeforeGeneration: e.target.checked || undefined } } : null)}
                          className="accent-emerald-600"
                        />
                        生成前自动执行
                      </label>
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(editingQrDraft.item.executeOnGroupMemberDraft)}
                          onChange={(e) => setEditingQrDraft((prev: any) => prev ? { ...prev, item: { ...prev.item, executeOnGroupMemberDraft: e.target.checked || undefined } } : null)}
                          className="accent-emerald-600"
                        />
                        群聊成员草拟时执行
                      </label>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[9.5px] font-bold text-slate-600">
                      <span>按钮配色：</span>
                      {(['amber', 'pink', 'violet', 'sky', 'emerald', 'rose'] as const).map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setEditingQrDraft((prev: any) => prev ? { ...prev, item: { ...prev.item, color: c } } : null)}
                          className={`rounded-full border px-2 py-0.5 text-[9px] font-bold transition ${
                            (editingQrDraft.item.color || 'amber') === c
                              ? 'border-slate-700 bg-slate-800 text-white'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                    <div className="space-y-1.5 rounded-xl border border-amber-200/80 bg-white/85 p-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[9.5px] font-black text-amber-900">
                          二级嵌套子菜单（ST contextList · {editingQrDraft.item.children?.length || 0}/16）
                        </span>
                        <button
                          type="button"
                          onClick={() => setEditingQrDraft((prev: any) => {
                            if (!prev) return null;
                            const cur = prev.item.children || [];
                            if (cur.length >= 16) return prev;
                            return {
                              ...prev,
                              item: {
                                ...prev.item,
                                children: [...cur, { id: `qrsub_${Date.now().toString(36)}_${cur.length}`, label: '', message: '' }],
                              },
                            };
                          })}
                          className="shrink-0 whitespace-nowrap rounded-lg border border-amber-200 bg-amber-50 px-2 py-0.5 text-[9px] font-bold text-amber-800 hover:bg-amber-100"
                        >
                          + 添加子项
                        </button>
                      </div>
                      {(editingQrDraft.item.children || []).map((child: any, cIdx: any) => (
                        <div key={child.id || cIdx} className="flex items-center gap-1">
                          <input
                            value={child.label}
                            onChange={(e) => setEditingQrDraft((prev: any) => {
                              if (!prev) return null;
                              const nextChildren = (prev.item.children || []).map((c: any, i: any) => (i === cIdx ? { ...c, label: e.target.value.slice(0, 40) } : c));
                              return { ...prev, item: { ...prev.item, children: nextChildren } };
                            })}
                            placeholder="子按钮名"
                            className="w-24 rounded-lg border border-amber-200 bg-white px-2 py-1 text-[9.5px]"
                          />
                          <input
                            value={child.message}
                            onChange={(e) => setEditingQrDraft((prev: any) => {
                              if (!prev) return null;
                              const nextChildren = (prev.item.children || []).map((c: any, i: any) => (i === cIdx ? { ...c, message: e.target.value.slice(0, 4000) } : c));
                              return { ...prev, item: { ...prev.item, children: nextChildren } };
                            })}
                            placeholder="发送内容或 /命令"
                            className="min-w-0 flex-1 rounded-lg border border-amber-200 bg-white px-2 py-1 font-mono text-[9.5px]"
                          />
                          <button
                            type="button"
                            onClick={() => setEditingQrDraft((prev: any) => {
                              if (!prev) return null;
                              const nextChildren = (prev.item.children || []).filter((_: any, i: any) => i !== cIdx);
                              return { ...prev, item: { ...prev.item, children: nextChildren.length > 0 ? nextChildren : undefined } };
                            })}
                            aria-label="删除子项"
                            className="shrink-0 rounded p-1 text-rose-500 hover:bg-rose-50"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                      {qrSets.length > 1 && (
                        <div className="mt-2 border-t border-amber-100 pt-2 space-y-1">
                          <div className="text-[9px] font-bold text-amber-800">
                            🔗 ST 级联引用快捷集（contextList.set · 点击时在子菜单展开目标集的按钮）
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {qrSets
                              .filter((s: any) => s.id !== editingQrDraft.setId)
                              .map((otherSet: any) => {
                                const curRefs = editingQrDraft.item.contextSets || [];
                                const matchedRef = curRefs.find((r: any) => r.set.trim().toLowerCase() === otherSet.name.trim().toLowerCase());
                                return (
                                  <div
                                    key={otherSet.id}
                                    className={`inline-flex items-center gap-1 rounded-lg border px-1.5 py-0.5 text-[9px] ${
                                      matchedRef ? 'border-amber-400 bg-amber-50 text-amber-900' : 'border-slate-200 bg-white text-slate-600'
                                    }`}
                                  >
                                    <label className="flex items-center gap-1 cursor-pointer font-bold">
                                      <input
                                        type="checkbox"
                                        checked={Boolean(matchedRef)}
                                        onChange={(e) => setEditingQrDraft((prev: any) => {
                                          if (!prev) return null;
                                          const prevRefs = prev.item.contextSets || [];
                                          const nextRefs = e.target.checked
                                            ? [...prevRefs.filter((r: any) => r.set.trim().toLowerCase() !== otherSet.name.trim().toLowerCase()), { set: otherSet.name }]
                                            : prevRefs.filter((r: any) => r.set.trim().toLowerCase() !== otherSet.name.trim().toLowerCase());
                                          return {
                                            ...prev,
                                            item: { ...prev.item, contextSets: nextRefs.length > 0 ? nextRefs : undefined },
                                          };
                                        })}
                                        className="accent-amber-600 rounded"
                                      />
                                      {otherSet.name}
                                    </label>
                                    {matchedRef && (
                                      <label className="flex items-center gap-0.5 border-l border-amber-200 pl-1 text-[8.5px] font-semibold text-amber-700 cursor-pointer" title="开启 isChained：点击子项前自动先执行父按钮指令">
                                        <input
                                          type="checkbox"
                                          checked={Boolean(matchedRef.isChained)}
                                          onChange={(e) => setEditingQrDraft((prev: any) => {
                                            if (!prev) return null;
                                            const nextRefs = (prev.item.contextSets || []).map((r: any) => (
                                              r.set.trim().toLowerCase() === otherSet.name.trim().toLowerCase()
                                                ? { ...r, isChained: e.target.checked || undefined }
                                                : r
                                            ));
                                            return { ...prev, item: { ...prev.item, contextSets: nextRefs } };
                                          })}
                                          className="accent-violet-600 rounded"
                                        />
                                        链式
                                      </label>
                                    )}
                                  </div>
                                );
                              })}
                          </div>
                        </div>
                      )}
                    </div>
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => openQrDraftSafely(null)}
                        className="whitespace-nowrap rounded-xl border border-amber-200 bg-white px-3 py-1.5 text-[10px] font-bold text-slate-600"
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveQrItemDraft}
                        className="inline-flex items-center gap-1 whitespace-nowrap rounded-xl bg-[#78350f] px-3 py-1.5 text-[10px] font-black text-white"
                      >
                        <Save className="h-3 w-3" />
                        保存按钮
                      </button>
                    </div>
                  </div>
                )}
              </article>
            ))}
            {qrSets.length === 0 && (
              <div className="rounded-2xl border border-dashed border-amber-200 bg-white p-7 text-center text-[10px] text-slate-500">
                还没有快捷回复按钮。可直接在上方新建，或导入 SillyTavern 的 Quick Replies JSON 文件。
              </div>
            )}
          </section>
        </>
  );
};

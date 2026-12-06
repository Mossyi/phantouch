import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';
import { build, transformSync } from 'esbuild';
import { IDBFactory } from 'fake-indexeddb';

const root = resolve(process.env.TAVERN_AUDIT_ROOT || process.cwd());
const bundle = await build({
  stdin: {
    contents: [
      'tavernGeneration', 'tavernBranchMemory', 'signInCodeEngine', 'tavernData', 'tavernMemory',
      'tavernChatBackups', 'tavernChatRepository', 'tavernJsonl', 'tavernSwipeGallery', 'tavernMessageEditHistory',
    ].map(name => "export * from './src/core/tavern/" + name + "';").join('\n'),
    resolveDir: root,
  },
  bundle: true, format: 'esm', platform: 'node', write: false, logLevel: 'silent',
});
const api = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));
const source = ts.createSourceFile('TavernChatTab.tsx', readFileSync(resolve(root,'src/components/tavern/TavernChatTab.tsx'),'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
function handler(name, bindings) {
  let declaration;
  function scan(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(source) === name) declaration = node;
    if (!declaration) node.forEachChild(scan);
  }
  scan(source);
  assert.ok(declaration?.initializer, name);
  const { code } = transformSync('const handler = '+declaration.initializer.getText(source), { loader: 'ts', target: 'es2022' });
  return new Function(...Object.keys(bindings), code+'\nreturn handler;')(...Object.values(bindings));
}
const noop = () => {};
function setupStorage() {
  globalThis.indexedDB = new IDBFactory();
  const values = new Map();
  globalThis.localStorage = {
    get length() { return values.size; },
    key(index) { return [...values.keys()][index] ?? null; },
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); },
  };
}
const baseBindings = () => ({
  resolveTavernUserMessageEdit: api.resolveTavernUserMessageEdit, MAX_TAVERN_CHAT_ARCHIVES: api.MAX_TAVERN_CHAT_ARCHIVES,
  isTavernModelHistoryMessage: api.isTavernModelHistoryMessage, tavernMessagesFitStorage: api.tavernMessagesFitStorage,
  memoryEpochRef: {current:0}, composerTextEpochRef:{current:0}, input: '你好', isLoading: false, isLoadingRef: { current: false },
  branchCommitBusyRef: { current: false }, requestControllerRef: { current: null }, isTavernSlashScript: () => false,
  attachedImages: [], attachedTextFiles: [], attachedAudios: [], isOOCMode: false, userScrolledUpRef: {current:true},
  branchReadyRef: {current: true}, branchHydrationRef: { current: Promise.resolve() },
  activeCard: {id:'first'}, activeCardIdRef: {current:'first'}, messages: [], messagesRef: {current: []},
  store: { getGenerationConfig: () => ({ autoCaptionEnabled: true }), getTavernModelConfig: () => ({}), saveSessionAsync: noop },
  resolveCardGenerationConfig: cfg => cfg, memoryState: {},
  resolveCardEffectiveModelConfig: (_id, config) => ({config}),
  resolveCardEffectiveJailbreakConfig: (_id, config) => ({config}),
  loadTavernJailbreakConfig: () => ({}), loadGlobalStRegexScripts: () => [],
  loadTavernReasoningTemplateConfig: () => ({}),
  getTavernProfileRegexScripts: () => [], withTavernProfileGeneration: cfg => cfg,
  useAppStore: { getState: () => ({llmConfig: {}}) },
  buildRichMacroContext: noop, chatVariables: {}, expandTavernMacros: text => text, llmConfig: {},
  formatMessageWithTextAttachments: text => text,
  setIsLoading: noop, setPendingAutoSwipe: noop, streamingReplyRef: {current:''}, setStreamingReply: noop, resetStreamingReply: noop,
  groupAutoMode: false, scopedRegexMuted: false,
  createMessageId: () => 'msg', setAttachedImages: noop, setAttachedTextFiles: noop, setInput: noop,
  setShowQuickMenu: noop, setShowActionMenu: noop, debugPromptOverride: null,
  showFeatureNotice: noop,
});

test('群聊入口实际写入一条玩家消息并启动一次群回复', async () => {
  const bindings = { ...baseBindings(), isGroupScene: true };
  const messages = [], scenes = [];
  bindings.setMessages = value => messages.push(value);
  bindings.selectGroupSpeakers = () => [{id:'speaker'}];
  bindings.appendSafeSceneReplies = (...args) => { scenes.push(args); };
  bindings.handleGroupSend = handler('handleGroupSend', bindings);
  await handler('handleSend', bindings)();
  assert.equal(messages.length, 1);
  assert.equal(messages[0][0].content, '你好');
  assert.equal(scenes.length, 1);
});

test('识图期间连点只请求一次，切卡后旧请求不落盘、不释放新请求', async () => {
  const bindings = { ...baseBindings(), isGroupScene: false, attachedImages: ['image'] };
  const calls = [], writes = [];
  let finish;
  const pending = new Promise(resolve => { finish = resolve; });
  bindings.generateTavernImageCaption = (...args) => { calls.push(args); return pending; };
  bindings.setMessages = value => writes.push(value);
  // Older code attempts main generation; no provider call is permitted in this fixture.
  bindings.loadTavernTextRules = () => { throw new Error('stale invocation entered generation'); };
  const send = handler('handleSend', bindings);
  const p1 = send(), p2 = send();
  const newOwner = new AbortController();
  bindings.requestControllerRef.current = newOwner;
  bindings.activeCardIdRef.current = 'second';
  finish('图片摘要');
  await Promise.allSettled([p1,p2]);
  assert.equal(calls.length, 1);
  assert.ok(calls[0][3] instanceof AbortSignal);
  assert.equal(writes.length, 0);
  assert.equal(bindings.requestControllerRef.current, newOwner);
});

test('分叉只清理子分支，原线保留后续楼层绑定的记忆', () => {
  const history = [{id:'first',role:'assistant',content:'first'},{id:'later',role:'assistant',content:'later'}];
  const state = api.setActiveStoryPlay(api.migrateLegacyBranchMemory({},history), {
    results: [], memories: [{id:'memo',title:'later',sourceMessageId:'later',excerpt:'later',createdAt:1}],
  });
  const child = api.forkBranchSession(state,history.slice(0,1));
  assert.equal(api.activeBranchSession(child).storyPlay.memories.length, 0);
  assert.equal(child.sessions.find(session => session.sessionId === state.activeSessionId).storyPlay.memories[0]?.sourceMessageId, 'later');
});

test('备份包含剧情便签，合并不覆盖已有内容，覆盖恢复能还原合法字段', async () => {
  setupStorage();
  const key = 'ycy_tavern_notepad_v1_audit_card';
  const note = { content:'便签内容', injectToPrompt:true, depth:4, role:'assistant', updatedAt:20 };
  localStorage.setItem(key, JSON.stringify(note));
  localStorage.setItem('ycy_tavern_notepad_v1_../bad', JSON.stringify(note));
  const encoded = await api.SignInCodeEngine.generateCompleteBackup('tavern',true);
  const snap = JSON.parse(encoded).snapshot;
  assert.deepEqual(snap[key]?.value, note);
  assert.equal(snap['ycy_tavern_notepad_v1_../bad'], undefined);
  localStorage.setItem(key, JSON.stringify({...note,content:'本机便签'}));
  assert.equal(api.SignInCodeEngine.restoreFromCode(encoded, {extended:true,mode:'merge'}).success, true);
  assert.equal(JSON.parse(localStorage.getItem(key)).content, '本机便签');
  assert.equal(api.SignInCodeEngine.restoreFromCode(encoded, {extended:true,mode:'overwrite'}).success, true);
  assert.deepEqual(JSON.parse(localStorage.getItem(key)), note);
});

test('多重 Markdown 整理不改代码围栏、空行、行内代码或已转义字符', () => {
  const fenced = "```js\r\nconst value = '* x *';\r\n\r\n\r\n\r\nconst y = '_';\r\n```\r\n";
  const inline = "`` * x * ` _ ``";
  const process = text => api.applyCollapseNewlines(api.applyMarkdownEscapeStrings(api.fixGeneratedMarkdown(text),'* _'));
  assert.equal(process(fenced), fenced);
  assert.equal(process(inline), inline);
  assert.equal(process('~~~~js\n* keep *\n'), '~~~~js\n* keep *\n~~~~');
  assert.equal(api.applyMarkdownEscapeStrings('\\* x *','*'), '\\* x \\*');
  assert.equal(api.fixGeneratedMarkdown('* x *'), '*x*');
});

test('全局统计纳入只有 IndexedDB 副本的会话', async () => {
  setupStorage();
  const id = 'audit_cold_card';
  await api.saveTavernSessionRecord(id, [{id:'audit_msg',role:'user',content:'持久记录'}]);
  const store = api.TavernStore.getInstance();
  assert.equal(store.getSession(id), null);
  const cards = [{id,name:'角色'}];
  const stats = typeof api.computeGlobalTavernStatsAsync === 'function'
    ? await api.computeGlobalTavernStatsAsync(cards, id => store.getSessionAsync(id))
    : api.computeGlobalTavernStats(cards,id => store.getSession(id));
  assert.equal(stats.totalMessages, 1);
  assert.equal(stats.activeChattedCards, 1);
});

test('三种酒馆弹窗提供可滚动内容区，统计接入系统返回栈', () => {
  const modals = readFileSync(resolve(root,'src/components/tavern/TavernChatToolsModals.tsx'),'utf8');
  for (const name of ['TavernStatsAndBackupModal','TavernNotepadModal','TavernInsertMessageModal']) {
    const section = modals.split('export const '+name)[1]?.split(/\nexport (?:interface|const) /)[0];
    assert.ok(section?.includes('min-h-0') && section?.includes('max-h-[85dvh]') && section?.includes('data-allow-scroll="true"'),name);
  }
  assert.ok(source.text.includes('useOverlayBack(() => setStatsBackupModal'));
});

test('单聊须先读取冷存储，再基于完整历史组装 prompt', async () => {
  const bindings = { ...baseBindings(), isGroupScene: false };
  let finish, historyAtPrep;
  const hydration = new Promise(resolve => { finish = resolve; });
  Object.assign(bindings, {
    branchHydrationRef: {current:hydration}, branchLibraryRef: {current:{activeSessionId:'session'}},
    buildRichMacroContext: (history) => { if (history.some(m => m.id === 'msg')) historyAtPrep = history.map(m => m.id); },
    loadTavernTextRules: () => [], loadGlobalStRegexScripts: () => [],
    getActivePresetRegexScripts: () => [], loadTavernJailbreakConfig: () => ({}), jailbreakModelId: 'fake',
    formatImageCaptionsForContext: () => '', applyTavernTextRules: text => ({text}), immersiveHistoryText: text => text,
    applyStRegexScripts: text => text, setMessages: noop, noteMemorySourcesChanged: noop,
    runAutoQuickReplies: () => { throw new Error('fixture stop after preparing turn'); },
  });
  const send = handler('handleSend', bindings);
  const pending = send().catch(noop);
  bindings.messagesRef.current = [{id:'prior',role:'assistant',content:'已加载的历史'}];
  finish();
  await pending;
  assert.deepEqual(historyAtPrep, ['prior','msg']);
});

test('分叉存档等待期间切换角色，不写入另一角色的当前对话', async () => {
  const history = [{id:'root',role:'assistant',content:'root'}, {id:'tail',role:'user',content:'tail'}];
  const bindings = {...baseBindings(), messagesRef:{current:history}, branchLibraryRef:{current:api.migrateLegacyBranchMemory({},history)}};
  const archives = [], writes = [];
  let finish;
  Object.assign(bindings, {
    activeArchiveId:null, recordAutoBackupBeforeMutation:async () => true, archiveBranchSnapshot:api.archiveBranchSnapshot,
    forkBranchSession:api.forkBranchSession, commitLibrary:() => true,
    setMessages: value=>writes.push(value), setActiveArchiveId:noop, refreshArchives:noop, setAssistantMessageMenu:noop,
  });
  bindings.store.saveChatArchiveAsync = (...args) => {
    archives.push(args);
    return archives.length === 1 ? new Promise(resolve => { finish = resolve; }) : {id:'second_archive'};
  };
  const pending = handler('forkBranchFromMessage',bindings)(history[0]);
  await Promise.resolve();
  assert.equal(typeof finish, 'function');
  bindings.activeCardIdRef.current = 'other';
  finish({id:'first_archive'});
  await pending;
  assert.equal(archives.length,1);
  assert.equal(writes.length,0);
});

test('不能恢复分支状态时不替换当前聊天', async () => {
  const old = [{id:'old',role:'user',content:'原聊天'}];
  const bindings = {...baseBindings(), messagesRef:{current:old}, branchLibraryRef:{current:{}}, confirm:()=>true};
  const writes = [];
  Object.assign(bindings, {
    restoreBranchSnapshot:noop, commitActiveConversation:async ()=>false, recordAutoBackupBeforeMutation:async ()=>true, setRegeneratingMessageId:noop, setContinuingMessageId:noop,
    suggestionControllerRef:{current:null}, aiImageControllerRef:{current:null},
    bumpMemoryEpoch:noop, setMessages: value=>writes.push(value), setActiveArchiveId:noop, setShowArchives:noop,
  });
  assert.equal(await handler('restoreArchive',bindings)({id:'arch',cardId:'first',title:'存档',messages:[{id:'archmsg',role:'assistant',content:'档案'}]}), false);
  assert.equal(bindings.messagesRef.current,old);
  assert.equal(writes.length,0);
});

test('自动续写和自动换条共用同一队列，换条优先且校验当前分支', () => {
  const begin = source.text.indexOf('// A single queue owns follow-ups.');
  assert.ok(begin >= 0);
  const end = source.text.indexOf('// ST 1.19 `keyboard.js`',begin);
  const snippet = source.text.slice(begin,end);
  const reply = {id:'reply',role:'assistant',content:'待换条'};
  const calls = [];
  const bindings = {
    useEffect: effect=>effect(), activeCard:{id:'first'}, messages:[reply],
    pendingAutoSwipe: {cardId:'first',sessionId:'current',messageId:'reply',remaining:1,kind:'swipe'},
    isLoading:false,isLoadingRef:{current:false},regeneratingMessageId:null,continuingMessageId:null,requestControllerRef:{current:null},
    branchLibraryRef:{current:{activeSessionId:'current'}}, store:{getGenerationConfig:()=>({autoSwipeEnabled:true,autoContinueEnabled:true})},
    evaluateAutoSwipeTrigger:()=>({triggered:true}), immersiveBodyText: text=>text, isSentenceTruncated:()=>true,
    regenerateAssistantMessage:()=>{calls.push('swipe');},continueAssistantMessage:()=>{calls.push('continue');},setPendingAutoSwipe:noop,
  };
  const run = () => new Function(...Object.keys(bindings),snippet)(...Object.values(bindings));
  run();
  bindings.branchLibraryRef.current.activeSessionId = 'other';
  run();
  assert.deepEqual(calls,['swipe']);
});

test('二轮：同角色两次并发存档都能读取，后续改名和删除互不回滚', async () => {
  setupStorage();
  const store = api.TavernStore.getInstance();
  const id = 'audit_archive_parallel';
  const messages = [{ id:'archive_msg', role:'user',content:'剧情记录' }];
  const [first,second] = await Promise.all([
    store.saveChatArchiveAsync(id,messages,'save','存档 A'),
    store.saveChatArchiveAsync(id,messages,'save','存档 B'),
  ]);
  assert.ok(first && second);
  assert.deepEqual((await store.getChatArchivesAsync(id)).map(a=>a.title).sort(),['存档 A','存档 B']);
  const [renamed, deleted] = await Promise.all([
    store.renameChatArchiveAsync(id,first.id,'改名 A'),
    store.deleteChatArchiveAsync(id,second.id),
  ]);
  assert.ok(renamed && deleted);
  assert.deepEqual((await store.getChatArchivesAsync(id)).map(a=>a.title), ['改名 A']);
});

test('二轮：明确删空的会话写入两层存储，冷加载不会找回旧消息', async () => {
  setupStorage();
  const store = api.TavernStore.getInstance();
  const id = 'audit_empty_session';
  assert.equal(await store.saveSessionAsync(id,[{id:'former',role:'user',content:'已删除'}]),true);
  assert.equal(await store.saveSessionAsync(id,[]),true);
  assert.deepEqual(store.getSession(id),[]);
  assert.deepEqual(await store.getSessionAsync(id),[]);
  localStorage.removeItem('ycy_tavern_chat_'+id);
  localStorage.removeItem('ycy_tavern_session_updated_'+id);
  assert.deepEqual(await store.getSessionAsync(id),[]);
  assert.equal(await store.getSessionAsync('audit_empty_never_written'),null);
});

test('二轮：群聊在等模型时删除或编辑历史，旧返回不能覆盖最新消息', async () => {
  const initial = [{id:'original',role:'user',content:'旧正文'}];
  const edited = [{id:'original',role:'user',content:'改过的正文'}];
  const bindings = {...baseBindings(), messagesRef:{current:initial}, branchLibraryRef:{current:null}};
  const written = [], shown = [];
  let finish;
  const waiting = new Promise(resolve=>{finish=resolve;});
  Object.assign(bindings, {
    immersiveStory:false, groupParticipants:[{id:'actor1'},{id:'actor2'}],
    prepareSceneEcosystemContext:()=>({ cleanedHistory:initial, currentVariables:{}, depthEntries:[] }),
    buildTavernDataBankContext:()=>({context:''}), resolveSpeakerModelConfig:noop, generateSafeSceneReply:()=>waiting,
    applyMvuVariableUpdates:()=>({changedKeys:[]}), deduceTavernEmotion:()=>({emotion:'neutral'}),
    setMessages: value => shown.push(typeof value==='function'?value(bindings.messagesRef.current):value),
    maybeAutoUpdateMemory:noop, autoSpeakTavernReplies:noop,
    BountyQuestEngine:{getInstance:()=>({incrementProgress:noop})},
  });
  bindings.store.saveSessionAsync = (...args)=>{written.push(args);};
  bindings.store.touchCardLastChatted = noop;
  const pending = handler('appendSafeSceneReplies',bindings)(initial,bindings.groupParticipants);
  bindings.messagesRef.current=edited;
  finish('旧上下文生成的一条回复');
  await pending;
  assert.deepEqual(shown,[]);
  assert.deepEqual(written,[]);
  assert.equal(bindings.requestControllerRef.current,null);
});

test('二轮：防误删快照写满时不返回假成功', () => {
  setupStorage();
  globalThis.indexedDB = undefined;
  localStorage.setItem = () => { throw new DOMException('full','QuotaExceededError'); };
  const saved = api.saveTavernAutoBackup('audit_quota_bak','防误删',[{id:'msg',role:'user',content:'正文'}]);
  assert.equal(saved,null);
  assert.deepEqual(api.loadTavernAutoBackups('audit_quota_bak'),[]);
});

test('二轮：覆盖误删快照前若无法再备份当前聊天，保留当前正文', async () => {
  const messages = [{id:'now',role:'user',content:'当前聊天'}];
  const backup = {cardId:'first',sessionId:'main',reason:'已有快照',messageCount:1,messages:[{id:'old',role:'user',content:'旧聊天'}]};
  let commits=0;
  const bindings = {...baseBindings(),messagesRef:{current:messages},window:{confirm:()=>true},recordAutoBackupBeforeMutation:()=>null,
    branchLibraryRef:{current:{activeSessionId:'main'}},canRestoreTavernAutoBackupInPlace:api.canRestoreTavernAutoBackupInPlace,
    commitActiveConversation:()=>{commits++;return true;}};
  const shown=[];
  bindings.setMessages = value => shown.push(value);
  assert.equal(await handler('handleRestoreAutoBackup',bindings)(backup),false);
  assert.equal(commits,0);
  assert.equal(bindings.messagesRef.current,messages);
  assert.deepEqual(shown,[]);
});

test('二轮：编辑玩家消息前原线存档失败时，不截掉现有对话', async () => {
  const history = [{id:'u1',role:'user',content:'原首句'},{id:'assistant',role:'assistant',content:'原回复'}];
  const bindings = {...baseBindings(),messages:history,messagesRef:{current:history},branchLibraryRef:{current:{activeSessionId:'original'}}};
  const writes=[];
  Object.assign(bindings,{
    editingMessage:{id:'u1',content:'编辑后的首句'}, isGroupScene:false, applyStRegexScripts:text=>text, saveArchive:async()=>null, window:{confirm:()=>false},
    captureHistoryWrite:()=>({history,library:bindings.branchLibraryRef.current,stillCurrent:()=>true}),
    commitActiveConversation:()=>{throw new Error('archiving failed; cannot commit');},
    forkBranchSession:()=>({}), setMessages:value=>writes.push(value),
    setEditingMessage:noop, getMessageSpeaker:()=>({id:'actor'}), appendSafeSceneReplies:noop,
  });
  await handler('commitMessageEdit',bindings)();
  assert.deepEqual(writes,[]);
  assert.equal(bindings.messagesRef.current,history);
});

test('二轮：单聊等待期间裁剪消息，不再用原上下文继续请求', async () => {
  const bindings = {...baseBindings(),isGroupScene:false,memoryEpochRef:{current:0}};
  let entered, finish, reachedWorldbook=false;
  const waitForHook = new Promise(resolve=>{entered=resolve;});
  const waitForReply = new Promise(resolve=>{finish=resolve;});
  Object.assign(bindings,{
    branchHydrationRef:{current:Promise.resolve()}, branchLibraryRef:{current:null},
    loadTavernTextRules:()=>[], loadGlobalStRegexScripts:()=>[], getActivePresetRegexScripts:()=>[],
    loadTavernJailbreakConfig:()=>({}), jailbreakModelId:'example',
    formatImageCaptionsForContext:()=>'', applyTavernTextRules:text=>({text}),
    applyStRegexScripts:text=>text, getStRegexScriptsForStoredMessage:scripts=>scripts, setMessages:noop,
    runAutoQuickReplies:()=>{entered(); return waitForReply;},
    loadTavernWorldbooks:()=>{reachedWorldbook=true; throw Error('end fixture');},
  });
  const sending = handler('handleSend',bindings)();
  await Promise.race([
    waitForHook,
    sending.then(() => { throw new Error('发送在进入等待钩子前提前结束'); }),
  ]);
  bindings.memoryEpochRef.current += 1;
  bindings.messagesRef.current=[];
  finish();
  await sending;
  assert.equal(reachedWorldbook,false);
});

test('群聊正常等待时连续写入两位角色发言，保留同一条玩家消息', async () => {
  const initial = [{id:'original',role:'user',content:'玩家发言'}];
  const bindings = {...baseBindings(), messagesRef:{current:initial},branchLibraryRef:{current:null}};
  const expectedSpeakers=[{id:'actor1'},{id:'actor2'}];
  const written=[];
  Object.assign(bindings,{
    immersiveStory:false, groupParticipants:expectedSpeakers,
    prepareSceneEcosystemContext:(_speaker,history)=>({cleanedHistory:history,currentVariables:{},depthEntries:[]}),
    immersiveHistoryText:text=>text, buildTavernDataBankContext:()=>({context:''}), resolveSpeakerModelConfig:noop,
    generateSafeSceneReply:async speaker=>'角色 '+speaker.id,
    applyMvuVariableUpdates:()=>({changedKeys:[]}), deduceTavernEmotion:()=>({emotion:'neutral'}),
    createMessageId: (()=>{let i=0;return ()=>String(++i);})(),
    BountyQuestEngine:{getInstance:()=>({incrementProgress:noop})},maybeAutoUpdateMemory:noop,autoSpeakTavernReplies:noop,
    setMessages:noop,
  });
  bindings.store.saveSessionAsync=(_card,messages)=>written.push(messages);
  bindings.store.touchCardLastChatted=noop;
  await handler('appendSafeSceneReplies',bindings)(initial,expectedSpeakers);
  assert.deepEqual(written.at(-1).map(message=>message.content), ['玩家发言','角色 actor1','角色 actor2']);
});

test('三轮：较早的大聊天写完时，不移除后来保存的小聊天缓存', async () => {
  setupStorage();
  const store = api.TavernStore.getInstance();
  const id = 'audit_round3_large_small';
  const older = Array.from({length:6}, (_,i)=>({id:'older'+i,role:'assistant',content:'旧'.repeat(30_000)}));
  const newer = [{id:'newer',role:'assistant',content:'较新的对话'}];
  assert.deepEqual(await Promise.all([store.saveSessionAsync(id,older),store.saveSessionAsync(id,newer)]),[true,true]);
  assert.equal(store.getSession(id)?.[0]?.id,'newer');
  assert.equal((await store.getSessionAsync(id))?.[0]?.id,'newer');
});

test('三轮：读取本地旧缓存期间保存更新，读取结果和数据库都不能被旧快照回写', async () => {
  setupStorage();
  const store = api.TavernStore.getInstance();
  const id = 'audit_round3_read_race';
  assert.equal(store.saveSession(id,[{id:'old',role:'user',content:'旧缓存'}]),true);
  const reading = store.getSessionAsync(id);
  assert.equal(await store.saveSessionAsync(id,[{id:'new',role:'user',content:'最新缓存'}]),true);
  assert.equal((await reading)?.[0]?.id,'new');
  assert.equal((await api.loadTavernSessionRecord(id))?.messages[0]?.id,'new');
});

test('三轮：导入含空位和重复候选的聊天时，换条文字和各自思维链仍对应', () => {
  const entry={ id:'swipe',role:'assistant',content:'最后一条',timestamp:1,
    candidateReplies:['先前',null,'先前','最后一条'],activeCandidateIndex:3,
    swipeInfo:[{thinking:'第一条的思维链'},null,{thinking:'重复项'}, {thinking:'最后一条的思维链'}],
  };
  const m = api.normalizeTavernMessages([entry])[0];
  assert.deepEqual(m.candidateReplies,['先前','最后一条']);
  assert.equal(m.activeCandidateIndex,1);
  assert.deepEqual(m.swipeInfo?.map(x=>x?.thinking),['第一条的思维链','最后一条的思维链']);
  assert.equal(api.normalizeTavernMessages([m])[0].activeCandidateIndex,1);
});

test('三轮：编辑超出上限的候选后旧候选和新候选的思维链不会串位', async () => {
  const candidates = Array.from({length:12},(_,i)=>'候选'+i);
  const history = [{id:'ai',role:'assistant',content:'候选11',candidateReplies:candidates,activeCandidateIndex:11,thinking:'思维链11',
    swipeInfo:candidates.map((_,i)=>({thinking:'思维链'+i}))}];
  const bindings={...baseBindings(),messages:history,messagesRef:{current:history},branchLibraryRef:{current:null}};
  let actual;
  Object.assign(bindings,{
    editingMessage:{id:'ai',content:'手改回复'}, transformImmersiveBody:(_value,fn)=>fn(), sanitizeTavernVisibleContent:text=>text,
    applyStRegexScripts:text=>text, activeStRegexScripts:[], loadGlobalStRegexScripts:()=>[], getActivePresetRegexScripts:()=>[],
    loadTavernJailbreakConfig:()=>({}), jailbreakModelId:'fake',
    getMessageSpeaker:()=>({id:'actor'}), deduceTavernEmotion:()=>({emotion:'neutral'}), setEditingMessage:noop,
    captureHistoryWrite:()=>({history,library:{},stillCurrent:()=>true}),
    commitActiveConversation:async(_library,rows)=>{actual=rows;return true;},
    activateTavernSwipe:api.activateTavernSwipe,getActiveTavernSwipeIndex:api.getActiveTavernSwipeIndex,
    tavernMessagesFitStorage:api.tavernMessagesFitStorage,recordMessageEditSnapshot:api.recordMessageEditSnapshot,
  });
  await handler('commitMessageEdit',bindings)();
  assert.deepEqual(actual[0].candidateReplies,[...candidates.slice(1),'手改回复']);
  assert.deepEqual(actual[0].swipeInfo.map(x=>x?.thinking),[...candidates.slice(1).map((_,i)=>'思维链'+(i+1)),undefined]);
  assert.equal(actual[0].thinking,undefined);
});

test('三轮：后台导入等待期间切换角色，不得把导入记忆放进新角色', async () => {
  const history = [{id:'m',role:'user',content:'原对话'}];
  const library = api.migrateLegacyBranchMemory({},history);
  const bindings = {...baseBindings(),branchLibraryRef:{current:library},normalizeBranchLibrary:()=>library};
  let finish, started;
  const importing = new Promise(resolve=>{finish=resolve;});
  const waiting = new Promise(resolve=>{started=resolve;});
  const commits=[];
  Object.assign(bindings,{
    mergeImportedBranchLibrary:()=>library, commitLibrary:lib=>commits.push(lib), refreshArchives:noop,
  });
  bindings.store.importChatArchivesAsync=()=>{started();return importing;};
  const body=JSON.stringify({archives:[{id:'archive'}],branchLibrary:library});
  const file={size:body.length,name:'库.json',text:async()=>body};
  const pending=handler('importChatLibrary',bindings)({currentTarget:{files:[file],value:'x'}});
  await waiting;
  bindings.activeCardIdRef.current='second';
  finish({imported:1,skipped:0});
  await pending;
  assert.deepEqual(commits,[]);
});

test('三轮：SillyTavern JSONL 的空候选槽位不会错配思维链，导出重导后也保留对应', () => {
  const imported = api.parseSillyTavernJsonl(JSON.stringify({
    mes:'后续',swipes:['第一条',null,'第一条','后续'],swipe_id:3,
    swipe_info:[{extra:{reasoning:'第一条推理'}},{},{extra:{reasoning:'重复项'}},{extra:{reasoning:'后续推理',token_count:32}}],
  }));
  const m=imported.messages[0];
  assert.equal(m.activeCandidateIndex,1);
  assert.deepEqual(m.candidateReplies,['第一条','后续']);
  assert.deepEqual(m.swipeInfo?.map(row=>row?.thinking),['第一条推理','后续推理']);
  assert.equal(m.swipeInfo?.[1]?.usage?.completionTokens,32);
  const roundtrip=api.parseSillyTavernJsonl(api.exportSillyTavernJsonl({name:'角色'},'玩家',imported.messages));
  assert.deepEqual(roundtrip.messages[0].swipeInfo?.map(row=>row?.thinking),['第一条推理','后续推理']);
});


import test from 'node:test';
import { createRequire } from 'node:module';
const require=createRequire(process.cwd()+'/package.json');
const assert=require('node:assert/strict'), fs=require('node:fs'), ts=require('typescript'), {buildSync}=require('esbuild');
const {IDBFactory}=require('fake-indexeddb');
const modules=['tavernChatBackups','tavernChatRepository','tavernData','tavernMemory'];
const {outputFiles:[bundled]}=buildSync({stdin:{contents:modules.map(n=>'export * from "./src/core/tavern/'+n+'.ts";').join('\n'),
 resolveDir:process.cwd(),loader:'ts'},platform:'node',bundle:true,format:'cjs',write:false,logLevel:'error'});
const chat=ts.createSourceFile('TavernChatTab.tsx',fs.readFileSync('src/components/tavern/TavernChatTab.tsx','utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
function findNode(matches) {
 let found;
 function visit(node) {if(matches(node)) found=node;if(!found) node.forEachChild(visit);}
 visit(chat);return found;
}
function extract(name){
 return findNode(node=>ts.isVariableDeclaration(node)&&node.name.getText(chat)===name)?.initializer;
}
function bind(node,scope){
 assert(node);
 const js=ts.transpileModule('const fn='+node.getText(chat),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
 return new Function(...Object.keys(scope),js+'; return fn;')(...Object.values(scope));
}
function fixture(t) {
 const prevStorage=globalThis.localStorage, prevIdb=globalThis.indexedDB;
 const values=new Map();
 globalThis.indexedDB=new IDBFactory();
 globalThis.localStorage={get length(){return values.size;},key:i=>[...values.keys()][i]??null,getItem:k=>values.get(k)??null,
  setItem:(k,v)=>values.set(k,String(v)),removeItem:k=>values.delete(k)};
 t.after(()=>{if(prevStorage) globalThis.localStorage=prevStorage;else delete globalThis.localStorage;
  if(prevIdb) globalThis.indexedDB=prevIdb;else delete globalThis.indexedDB;});
 const m={exports:{}};new Function('require','module','exports',bundled.text)(require,m,m.exports);
 return m.exports;
}
const card={id:'recovery_fixture',name:'Fixture'},noop=()=>{};
const row=(id,role,content)=>({id,role,content,timestamp:1700000000000});
const history=(prefix)=>[row(prefix+'_u','user',prefix+' user'),row(prefix+'_a','assistant',prefix+' reply')];
const snapshot=(sessionId,rows)=>({id:'bak_'+sessionId,cardId:card.id,sessionId,reason:'before',createdAt:1700000000000,messageCount:rows.length,messages:rows});
async function seedCold(api,sessionId='branch',rows=history('saved')){
 const snap=snapshot(sessionId,rows),key='ycy_tavern_auto_backups_'+card.id;
 assert.equal(await api.saveTavernKvBlob(key,JSON.stringify([snap]),snap.createdAt),true);
 assert.deepEqual(api.loadTavernAutoBackups(card.id),[]);
 return snap;
}
function runStartup(api,{syncSession='branch',persistedSession=syncSession,archives=[],withBackups}={}){
 const initialMessages=[row('init_first_mes','assistant','Opening')], nextLibrary={activeSessionId:syncSession};
 const hydrated={activeSessionId:persistedSession};const displayed=[], saved=[], applied=[];
 const refs={branchLibraryRef:{current:nextLibrary},messagesRef:{current:initialMessages},activeCardIdRef:{current:card.id},branchReadyRef:{current:false}};
 const then=findNode(n=>ts.isCallExpression(n)&&n.expression.getText(chat)==='store.getSessionAsync(activeCard.id).then');
 const scope={...api,...refs,nextLibrary,initialMessages,activeCard:card,userName:'Player',saved:null,
  store:{getChatArchivesAsync:async()=>archives,getMemory:()=>({}),commitConversationSnapshot:async(id,rows,_library,owns)=>{assert(owns());saved.push({id,rows});return true;}},
  loadTavernAutoBackups:withBackups ? ()=>withBackups : api.loadTavernAutoBackups,
  loadTavernAutoBackupsAsync:withBackups ? async()=>withBackups : api.loadTavernAutoBackupsAsync,
  enrichInitialGreetingCandidates:xs=>xs,
  readPersistedTavernActiveBranchId:async()=>persistedSession,loadBranchLibraryAsync:async()=>hydrated,reconcileBranchLibrary:lib=>lib,activeBranchSession:()=>({}),
  normalizeTavernVariables:()=>({}),resolveCardInitVariables:()=>({}),sessionHydratedCardIdRef:{current:null},
  lastLoadedMessagesRef:{current:null},skipNextSaveRef:{current:false},userScrolledUpRef:{current:true},
  applyBranchLibrary:lib=>{refs.branchLibraryRef.current=lib;applied.push(lib.activeSessionId);},
  setMessages:rows=>displayed.push(rows),
  showFeatureNotice:noop, setFeatureNotice:noop,
 };
 return {pending:bind(then?.arguments[0],scope)(null),displayed,saved,applied,refs};
}
test('recoverable IndexedDB-only backup appears in the list on a cold start and a stale load cannot cross cards',async t=>{
 const api=fixture(t);
 const snap=await seedCold(api);
 const scope={...api,activeCard:card,activeCardIdRef:{current:card.id},setAutoBackups:x=>rows=x,
  setAutoBackupsLoadState:noop,loadTavernGroupChatSettings:noop,setGroupChatSettings:noop,
  loadTavernObjectives:noop,setObjectivesState:noop,setShowObjectivesModal:noop,setShowPersonaSwitcher:noop,exitBulkSelect:noop,setSwipeGridMessageId:noop};
 let rows=[];
 const effect=extract('syncAutoBackups')?.arguments[0] ?? findNode(n=>ts.isCallExpression(n)&&n.expression.getText(chat)==='useEffect'
  && n.arguments[0]?.getText(chat).includes('setGroupChatSettings(loadTavernGroupChatSettings(activeCard.id))'))?.arguments[0];
 const updates=[];
 let done;const received=new Promise(r=>done=r);
 const dispose=bind(effect,{...scope,setAutoBackups:x=>{rows=x;if(x.length)done();}})();
 let timer; await Promise.race([received,new Promise(r=>{timer=setTimeout(r,160);})]);clearTimeout(timer);
 assert.deepEqual(rows.map(x=>x.id),[snap.id]);
 dispose?.();
 let settle;
 const pending=new Promise(r=>settle=r);
 const stale=bind(effect,{...scope,loadTavernAutoBackupsAsync:()=>pending,setAutoBackups:x=>updates.push(x)})();
 const updateCount=updates.length;
 scope.activeCardIdRef.current='other';
 stale?.();settle([snap]);await Promise.resolve();await Promise.resolve();
 assert.equal(updates.length,updateCount);
});
test('missing session is restored from its cold IndexedDB backup before an empty greeting wins',async t=>{
 const api=fixture(t);const snap=await seedCold(api);
 const state=runStartup(api);
 await state.pending;
 assert.deepEqual(state.saved,[{id:card.id,rows:snap.messages}]);
 assert.deepEqual(state.displayed,[snap.messages]);
});
test('startup recovery only picks backups for the authoritative branch, never the stale synchronous branch',async t=>{
 const api=fixture(t),old=snapshot('old_branch',history('OLD')),found=snapshot('new_branch',history('NEW'));
 const state=runStartup(api,{syncSession:'old_branch',persistedSession:'new_branch',withBackups:[old,found]});
 await state.pending;
 assert.deepEqual({saved:state.saved[0]?.rows,displayed:state.displayed[0],applied:state.applied},
  {saved:found.messages,displayed:found.messages,applied:['new_branch']});
});
test('oversized backup cannot silently truncate itself or replace the current conversation',async t=>{
 const api=fixture(t);const current=history('current'), over=snapshot('branch',[row('large','assistant','A'.repeat(200001))]);
 assert.equal(api.tavernMessagesFitStorage(over.messages),false);
 let backupCalls=0,commitCalls=0,notice='',confirms=0;
 const restore=bind(extract('handleRestoreAutoBackup'),{...api,activeCard:card,activeCardIdRef:{current:card.id},
  branchLibraryRef:{current:{activeSessionId:'branch'}},branchReadyRef:{current:true},messagesRef:{current:current},
  requestControllerRef:{current:null},isLoadingRef:{current:false},memoryEpochRef:{current:1},
  window:{confirm:()=>{confirms++;return true;}},commitActiveConversation:async()=>{commitCalls++;return true;},
  recordAutoBackupBeforeMutation:async()=>{backupCalls++;return true;},showFeatureNotice:x=>notice=x,setPendingAutoSwipe:noop,resetStreamingReply:noop});
 assert.deepEqual({result:await restore(over),backupCalls,commitCalls,confirms,notice},
  {result:false,backupCalls:0,commitCalls:0,confirms:0,notice:'快照超出当前聊天存储上限，未替换当前对话'});
});
test('diagnostic-only messages remain in the transcript but not the model history or long-term summary',t=>{
 const api=fixture(t);
 const rows=[
  row('real_a','assistant','真实回复'),
  row('msg_err_123_a','assistant','（酒馆连接异常: transport offline。请检查配置）'),
  row('scene_error_124_a','assistant','（多人酒馆连接异常：retry failed）'),
  row('msg_err_125_a','assistant','这是重抽成功的真实回复'),
  row('msg_partial_126_a','assistant','收到的流式正文'),
  row('from_user','user','（酒馆连接异常: 这是用户引用的文本）'),
 ];
 const budget=bind(extract('buildBudgetedHistory'),{...api,buildTavernContextWindow:({messages})=>({messages}),
  authorNoteState:{}, immersiveHistoryText:x=>x,injectTavernAuthorNote:xs=>xs,activeCard:card});
 const kept=budget(rows,'',{},256).map(m=>m.id), before=rows.length;
 const summary=api.buildTavernMemorySummaryRequest(card.name,rows,{});
 assert.deepEqual({kept,before,count:summary.pendingCount,injected:/transport offline|retry failed/.test(summary.prompt)},
  {kept:['real_a','msg_err_125_a','msg_partial_126_a','from_user'],before:6,count:4,injected:false});
});

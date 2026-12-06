
import test from 'node:test';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const fs=require('node:fs'),p=require('node:path'),assert=require('node:assert/strict'),req=createRequire(p.resolve('package.json'));
const {buildSync}=req('esbuild'),ts=req('typescript');
const modules={data:'tavernData',branch:'tavernBranchMemory',ed:'tavernMessageEditHistory',memory:'tavernMemory',backs:'tavernChatBackups',jsonl:'tavernJsonl'};
const {outputFiles:[out]}=buildSync({stdin:{contents:Object.entries(modules).map(([key,file])=>'export * as '+key+' from "./src/core/tavern/'+file+'.ts";').join('\n'),resolveDir:process.cwd(),loader:'ts'},platform:'node',bundle:true,format:'cjs',write:false,logLevel:'error'});
const m={exports:{}};new Function('require','module','exports',out.text)(req,m,m.exports);const {data,branch,ed,memory,backs,jsonl}=m.exports;
const chat=fs.readFileSync('src/components/tavern/TavernChatTab.tsx','utf8');
const ast=ts.createSourceFile('TavernChatTab.tsx',chat,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const handler=(name,scope)=>{let expr;function walk(n){if(ts.isVariableDeclaration(n)&&n.name.getText(ast)===name)expr=n.initializer;if(!expr)n.forEachChild(walk);}walk(ast);assert(expr,name);
 const s=ts.transpileModule('const f='+expr.getText(ast),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
 return new Function(...Object.keys(scope),s+';return f;')(...Object.values(scope));};
let requests=0;globalThis.fetch=()=>{requests++;throw Error('offline fixture');};
const map=new Map();let failKey='';
globalThis.localStorage={get length(){return map.size;},key:i=>[...map.keys()][i]??null,getItem:k=>map.get(k)??null,setItem:(k,v)=>{if(k===failKey)throw new DOMException('quota','QuotaExceededError');map.set(k,String(v));},removeItem:k=>map.delete(k)};
const store=data.TavernStore.getInstance(), msg=(id,role,content)=>({id,role,content,timestamp:1700000000000}),noop=()=>{};
const cardFor=(id)=>{const card={id,name:'Offline Fixture',source:'imported_json',firstMessage:'Greeting'};store.addCard(card);return card;};
function make(card,rows,opening='Greeting'){
 const refs={activeCardIdRef:{current:card.id},messagesRef:{current:rows},branchLibraryRef:{current:branch.migrateLegacyBranchMemory({},rows)},memoryEpochRef:{current:0},
   branchReadyRef:{current:true},branchCommitBusyRef:{current:false},requestControllerRef:{current:null},isLoadingRef:{current:false},branchHydrationRef:{current:Promise.resolve()}};
 let spoken=0,shown,notice,archives;
 const scope={...refs,activeCard:card,store,confirm:()=>true,window:{confirm:()=>true},activeArchiveId:null,isLoading:false,
  resetStreamingReply:noop,setIsLoading:noop,setRegeneratingMessageId:noop,setContinuingMessageId:noop,setPendingAutoSwipe:noop,
  suggestionControllerRef:{current:null},aiImageControllerRef:{current:null},immersiveStory:false,activeBranchSession:branch.activeBranchSession,
  buildInitialGreetingMessage:()=>msg('init_first_mes','assistant',opening),startFreshBranchSession:branch.startFreshBranchSession,
  resolveCardInitVariables:()=>({}),updateChatVariables:noop,setInput:noop,setAttachedImages:noop,setShowActionMenu:noop,setActiveArchiveId:noop,
  runAutoQuickReplies:noop,showFeatureNotice:x=>{notice=x;},refreshArchives:async()=>{archives=await store.getChatArchivesAsync(card.id);},
  archiveBranchSnapshot:branch.archiveBranchSnapshot,recordAutoBackupBeforeMutation:async(reason,history)=>Boolean(await backs.saveTavernAutoBackupAsync(card.id,reason,history,refs.branchLibraryRef.current.activeSessionId)),
  setMessages:x=>{shown=typeof x==='function'?x(refs.messagesRef.current):x;},applyBranchLibrary:x=>{refs.branchLibraryRef.current=x;},
  reconcileBranchLibrary:branch.reconcileBranchLibrary,bumpMemoryEpoch:()=>{refs.memoryEpochRef.current++;},
  setBulkSelectedIds:noop,setBulkSelectMode:noop,noteMemorySourcesChanged:noop,chatVariables:{},isGroupScene:false,
  applyStRegexScripts:x=>x,tavernMessagesFitStorage:data.tavernMessagesFitStorage,
  MAX_TAVERN_CHAT_ARCHIVES:data.MAX_TAVERN_CHAT_ARCHIVES,resolveTavernUserMessageEdit:ed.resolveTavernUserMessageEdit,
  recordMessageEditSnapshot:ed.recordMessageEditSnapshot,forkBranchSession:branch.forkBranchSession,commitLibrary:()=>true,
  setEditingMessage:noop,getMessageSpeaker:()=>card,appendSafeSceneReplies:async()=>{spoken++;},
  computeSummarizedHidePlan:memory.computeSummarizedHidePlan,applyHideSummarizedMessages:memory.applyHideSummarizedMessages,
  restoreHiddenSummarizedMessages:memory.restoreHiddenSummarizedMessages,
 };
 scope.saveArchive=handler('saveArchive',scope);
 scope.commitActiveConversation=handler('commitActiveConversation',scope);
 if(chat.includes('const captureHistoryWrite ='))scope.captureHistoryWrite=handler('captureHistoryWrite',scope);
 return {scope,refs,get spoken(){return spoken;},get shown(){return shown;},get notice(){return notice;}};
}
async function setup(id,rows,opening){const card=cardFor(id);assert(await store.saveSessionAsync(card.id,rows));return Object.assign(make(card,await store.getSessionAsync(card.id),opening),{card});}




const opening=msg('g','assistant','Hello');
const u=msg('user_retry','user','Old text');
const completed=msg('real','assistant','First group member replied');
const fail=msg('scene_error_1_a','assistant','（多人酒馆连接异常：连接失败）');
const part=msg('msg_partial_2_a','assistant','Some words\n\n（⚠️ 以上内容在生成中断前已接收）');
const newText='Edited text';
async function run(id, sequel, opts={}){
 const v=await setup(id,[opening,u,...sequel]);
 if(opts.full){
  const archived=Array.from({length:data.MAX_TAVERN_CHAT_ARCHIVES},(_,i)=>({
   id:'archive_'+i,title:'Saved '+i,cardId:id,kind:'save',createdAt:1700000000000+i,updatedAt:1700000000000+i,messages:[opening,u],
  }));
  assert.equal(await store.replaceChatArchivesFromSyncAsync(id,archived),true);
 }
 const existing=await store.getChatArchivesAsync(id), session=v.refs.branchLibraryRef.current.activeSessionId, retryCalls=[], inline=[];
 const original=v.refs.messagesRef.current; let archive=0, backup=0, confirmation=0, editor={id:u.id,content:newText};
 const edit=handler('commitMessageEdit',{
  ...v.scope, editingMessage:editor,resolveTavernUserMessageEdit:ed.resolveTavernUserMessageEdit,
  groupParticipants:[v.card],window:{confirm:()=>{confirmation++;return true;}},
  saveArchive:async(...args)=>{archive++;return v.scope.saveArchive(...args);},
  recordAutoBackupBeforeMutation:async(...args)=>{backup++;return v.scope.recordAutoBackupBeforeMutation(...args);},
  setEditingMessage:next=>{editor=typeof next==='function'?next(editor):next;},
  appendSafeSceneReplies:async(rows)=>{
   const persisted=await store.getSessionAsync(id);
   retryCalls.push({rows:rows.map(x=>x.content),persisted:persisted.map(x=>x.content),branch:v.refs.branchLibraryRef.current.activeSessionId});
  },
 });
 failKey=opts.backupFail?'ycy_tavern_auto_backups_'+id:opts.archiveFail?'ycy_tavern_archives_'+id:'';
 try{await edit(note=>inline.push(note));}finally{failKey='';}
 return {archive,backup,confirmation,existing,retryCalls,session,inline,editor,original,
  archived:await store.getChatArchivesAsync(id),persisted:await store.getSessionAsync(id),snapshots:await backs.loadTavernAutoBackupsAsync(id)};
}
test('the latest failed group turn uses one click and no ordinary archive, even with 40 existing archives',async()=>{
 const out=await run('onetap_group',[completed,fail],{full:true});
 assert.deepEqual([out.archive,out.backup,out.confirmation],[0,1,0]);
 assert.deepEqual(out.retryCalls,[{rows:['Hello',newText],persisted:['Hello',newText],branch:out.session}]);
 assert.deepEqual(out.archived,out.existing);
 assert.equal(out.snapshots[0].sessionId,out.session);
 assert.deepEqual(out.snapshots[0].messages.map(x=>x.content),out.original.map(x=>x.content));
 assert.equal(requests,0);
});
test('a failure notice alone is retried in place without a snapshot; received partial text is backed up',async()=>{
 const notice=await run('onetap_notice',[fail]);
 const body=await run('onetap_partial',[part,fail]);
 for(const out of [notice,body]){
  assert.deepEqual([out.archive,out.confirmation],[0,0]);assert.equal(out.retryCalls[0].branch,out.session);
 }
 assert.equal(notice.backup,0);assert.equal(body.backup,1);
 assert.equal(body.snapshots[0].messages[2].content,part.content);
});
test('when the retry backup cannot be written, it leaves the editor open and reports the reason inline',async()=>{
 const out=await run('onetap_backup_failure',[completed,fail],{backupFail:true});
 assert.deepEqual([out.archive,out.backup,out.confirmation,out.retryCalls.length],[0,1,0,0]);
 assert.equal(out.editor.content,newText);
 assert.deepEqual(out.persisted.map(x=>x.content),out.original.map(x=>x.content));
 assert.match(out.inline[0]||'',/备份写入失败/);
});
test('historical rewrite with a later user turn still requires a real archive and gives distinct errors',async()=>{
 const later=msg('later_u','user','A later user message');
 const storageFull=await run('onetap_archive_full',[completed,later,fail],{full:true});
 const writeFailed=await run('onetap_archive_failed',[completed,later,fail],{archiveFail:true});
 for(const out of [storageFull,writeFailed]){
  assert.deepEqual([out.archive,out.backup,out.confirmation,out.retryCalls.length],[1,0,0,0]);
  assert.equal(out.editor.content,newText);
  assert.deepEqual(out.persisted.map(x=>x.content),out.original.map(x=>x.content));
 }
 assert.match(storageFull.inline[0]||'',/档案库已满.*40/);
 assert.match(writeFailed.inline[0]||'',/本地存档写入失败/);
});
test('a successful assistant reply after an earlier error still forks into a different branch',async()=>{
 const regenerated=msg('scene_error_1_a','assistant','A real regenerated reply');
 const out=await run('onetap_real_reply',[regenerated]);
 assert.deepEqual([out.archive,out.backup,out.confirmation,out.retryCalls.length],[1,0,0,1]);
 assert.notEqual(out.retryCalls[0].branch,out.session);
 assert.equal(out.archived[0].messages.at(-1).content,regenerated.content);
});
test('the edit sheet distinguishes retry and history, shows errors and copy, and ignores repeat taps',async()=>{
 const React=req('react'),render=req('react-dom/server').renderToStaticMarkup;
 const opts={open:true,isAssistant:false,content:newText,editUndoCount:0,onChangeContent:noop,onUndoEdit:noop,onCommit:noop,onClose:noop};
 const {outputFiles:[view]}=buildSync({entryPoints:['src/components/tavern/TavernChatInlineModals.tsx'],platform:'node',format:'cjs',
  external:['react','react-dom'],bundle:true,write:false,logLevel:'error'});
 const exp={exports:{}};
 new Function('require','module','exports',view.text)(id=>id==='react-dom'?{createPortal:content=>content}:req(id),exp,exp.exports);
 const prior=globalThis.document;
 globalThis.document={body:{}};
 try {
  const update=props=>render(React.createElement(exp.exports.TavernEditMessageModal,{...opts,...props}));
  const retry=update({retryLatest:true}), history=update({retryLatest:false}), error=update({retryLatest:true,saveError:'备份写入失败'});
  assert.match(retry,/保存并重发/);assert.doesNotMatch(retry,/保存并重写/);
  assert.match(history,/保存并重写/);assert.match(error,/role="alert"/);assert.match(error,/复制修改/);
 } finally { if(prior)globalThis.document=prior;else delete globalThis.document; }
 let release,starts=0;
 const locked=new Promise(resolve=>{release=resolve;});
 const pending={current:false}, states=[];
 const submit=handler('submitMessageEdit',{messageEditBusyRef:pending,setMessageEditFailure:noop,
  setMessageEditBusy:next=>states.push(next),commitMessageEdit:async()=>{starts++;await locked;}});
 const first=submit();
 await submit();
 assert.equal(starts,1);
 release(); await first;
 assert.deepEqual(states,[true,false]);
});

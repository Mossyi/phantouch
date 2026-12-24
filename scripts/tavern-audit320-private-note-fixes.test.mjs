// Use real command parsing, source handlers, and the production store with offline fixtures.
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);

const fs=require('node:fs'),p=require('node:path'),assert=require('node:assert/strict'),test=require('node:test'),req=require('node:module').createRequire(p.resolve('package.json'));
const {buildSync}=req('esbuild'),ts=req('typescript');
const modules={data:'tavernData',branch:'tavernBranchMemory',ed:'tavernMessageEditHistory',memory:'tavernMemory',backs:'tavernChatBackups',swipe:'tavernSwipeGallery',slash:'tavernSlashCommands',jsonl:'tavernJsonl'};
const {outputFiles:[out]}=buildSync({stdin:{contents:Object.entries(modules).map(([key,file])=>'export * as '+key+' from "./src/core/tavern/'+file+'.ts";').join('\n'),resolveDir:process.cwd(),loader:'ts'},platform:'node',bundle:true,format:'cjs',write:false,logLevel:'error'});
const m={exports:{}};new Function('require','module','exports',out.text)(req,m,m.exports);const {data,branch,ed,memory,backs,swipe,slash,jsonl}=m.exports;
const chat=(fs.readFileSync('src/components/tavern/TavernChatTab.tsx','utf8') + '\n' + fs.readFileSync('src/components/tavern/tavernSlashExecutor.ts','utf8'));
const ast=ts.createSourceFile('TavernChatTab.tsx',chat,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const handler=(name,scope,kind='var')=>{let expr;function walk(n){if(kind==='var'&&ts.isVariableDeclaration(n)&&n.name.getText(ast)===name)expr=n.initializer;
 if(kind==='prop'&&ts.isPropertyAssignment(n)&&n.name.getText(ast)===name)expr=n.initializer;
 if(kind==='manualSys'&&ts.isPropertyAssignment(n)&&n.name.getText(ast)===name&&n.parent.properties.some(p=>p.name?.getText(ast)==='annotateMessage'))expr=n.initializer;
 if(kind==='noteEdit'&&ts.isPropertyAssignment(n)&&n.name.getText(ast)===name&&n.initializer.getText(ast).includes('openSlashInputDialog'))expr=n.initializer;
 if(kind==='jsx'&&ts.isJsxAttribute(n)&&n.name.getText(ast)===name&&ts.isJsxExpression(n.initializer))expr=n.initializer.expression;
 if(!expr)n.forEachChild(walk);}walk(ast);assert(expr,name);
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
  createMessageId:()=> 'inserted',transformImmersiveBody:(_text,fn)=>fn(),sanitizeTavernVisibleContent:x=>x,deduceTavernEmotion:()=>({emotion:'neutral'}),
  applyStRegexScripts:x=>x,tavernMessagesFitStorage:data.tavernMessagesFitStorage,
  recordMessageEditSnapshot:ed.recordMessageEditSnapshot,forkBranchSession:branch.forkBranchSession,commitLibrary:()=>true,
  setEditingMessage:noop,setSwipeGridMessageId:noop,aiImageGeneratingId:null,regeneratingMessageId:null,continuingMessageId:null,editingMessage:null,
  activateTavernSwipe:swipe.activateTavernSwipe,getActiveTavernSwipeIndex:swipe.getActiveTavernSwipeIndex,deleteSingleSwipeAt:swipe.deleteSingleSwipeAt,undoMessageEditSnapshot:ed.undoMessageEditSnapshot,getMessageSpeaker:()=>card,appendSafeSceneReplies:async()=>{spoken++;},
  computeSummarizedHidePlan:memory.computeSummarizedHidePlan,applyHideSummarizedMessages:memory.applyHideSummarizedMessages,
  restoreHiddenSummarizedMessages:memory.restoreHiddenSummarizedMessages,
 };
 for(const name of ['startNewConversation','saveMessageCheckpoint','deleteAssistantCandidate','commitHistoryRemoval']){
  if(chat.includes('const '+name+' ='))scope[name]=handler(name,scope);
 }
 scope.saveArchive=handler('saveArchive',scope);
 scope.commitActiveConversation=handler('commitActiveConversation',scope);
 if(chat.includes('const captureHistoryWrite ='))scope.captureHistoryWrite=handler('captureHistoryWrite',scope);
 for(const name of ['saveArchive','commitActiveConversation','commitHistoryRemoval','startNewConversation','saveMessageCheckpoint','deleteAssistantCandidate']){
  if(chat.includes('const '+name+' ='))scope[name]=handler(name,scope);
 }
 return {scope,refs,get spoken(){return spoken;},get shown(){return shown;},get notice(){return notice;}};
}
async function setup(id,rows,opening){const card=cardFor(id);assert(await store.saveSessionAsync(card.id,rows));return Object.assign(make(card,await store.getSessionAsync(card.id),opening),{card});}

const execute=slash.executeTavernSlashScript;
const baseHost=(options={})=>({getVariables:()=>({}),updateVariables:noop,flushVariables:noop,notice:noop,sendMessage:noop,insertSystemNote:noop,impersonate:noop,continueLast:noop,setHideRecent:noop,...options});
async function privateFallback(){
 const notes=[],sent=[],notice=[],privateNotes=[];
 const fallback=await execute('/comment offline-private | /send',baseHost({insertSystemNote:txt=>{notes.push(txt);},sendMessage:txt=>{sent.push(txt);},notice:t=>notice.push(t)}));
 const normal=await execute('/comment kept-local | /send',baseHost({insertComment:txt=>{privateNotes.push(txt);},sendMessage:txt=>{sent.push(txt);}}));
 return {notes,sent,notice,reason:fallback.abortedReason,privateNotes,normalPipe:normal.pipe};
}
async function badIndex(){
 const calls=[],notices=[];
 const host=baseHost({annotateMessage:(index,note)=>{calls.push([index,note]);return 'ok';},notice:t=>notices.push(t)});
 for(const script of ['/annotate id=oops text','/annotate id="" empty','/annotate id=1.5 decimal','/annotate id=0 first','/annotate latest']){
   await execute(script,host);
 }
 return {calls,notices};
}
async function noteFixture(mode,kind){
 const f=await setup('notes-'+mode+'-'+kind,[{...msg('original','assistant','ordinary'),privateNote:'before'}]);
 const cardId=f.card.id;store.setActiveCard(cardId);
 const ownerId=f.refs.branchLibraryRef.current.activeSessionId;
 const scope={...f.scope,slashOwnerBranchId:ownerId,createMessageId:prefix=>prefix+'-new',
  window:{prompt:()=>mode==='clear'?'':mode==='long'?'x'.repeat(501):'after'},
  openSlashInputDialog:async()=>mode==='clear'?'':mode==='long'?'x'.repeat(501):'after'};
 if(chat.includes('const isSlashNoteScopeCurrent ='))scope.isSlashNoteScopeCurrent=handler('isSlashNoteScopeCurrent',scope);
 if(chat.includes('const persistScopedNoteMutation ='))scope.persistScopedNoteMutation=handler('persistScopedNoteMutation',scope);
 if(chat.includes('const appendScopedSlashNote ='))scope.appendScopedSlashNote=handler('appendScopedSlashNote',scope);
 if(chat.includes('const updateScopedPrivateNote ='))scope.updateScopedPrivateNote=handler('updateScopedPrivateNote',scope);
 if(mode==='stale')f.refs.branchLibraryRef.current={...f.refs.branchLibraryRef.current,activeSessionId:'different-branch'};
 if(mode==='quota')failKey='ycy_tavern_chat_'+cardId;
 let outcome;
 try{
   if(kind==='slash-private')outcome=await handler('insertComment',scope,'prop')('local note');
   if(kind==='narration')outcome=await handler('insertSystemNote',scope,'manualSys')('narration');
   if(kind==='annotation')outcome=await handler('annotateMessage',scope,'prop')(-1,'after');
   if(kind==='edit')outcome=await handler('onEditPrivateNote',scope,'noteEdit')(scope.messagesRef.current[0]);
 }finally{failKey='';}
 const saved=await store.getSessionAsync(cardId);
 return {outcome,notice:f.notice,shown:scope.messagesRef.current.length,saved:saved.length,first:scope.messagesRef.current[0].privateNote,
  persisted:saved[0].privateNote,hidden:saved[1]?.hiddenFromAi};
}
async function autoHost(mode){
 const f=await setup('notes-auto-'+mode,[msg('original','assistant','ordinary')]);
 store.setActiveCard(f.card.id);
 const writes=[],origins=[],notices=[];
 const scripted=mode==='switched'?['/setvar key=example fake | /sys old-branch']:['/db-list'];
 const getScripts=()=>scripted.map(message=>({message}));
 let moved=false;
 const scope={...f.scope,autoQrRunningRef:{current:false},useCallback:x=>x,mergeTavernVariables:(a,b)=>({...a,...b}),normalizeTavernVariables:x=>x??{},
  getAutoQuickRepliesForTrigger:getScripts,getQuickRepliesByAutomationIds:getScripts,loadTavernQuickReplySets:()=>[],
  isTavernSlashScript:slash.isTavernSlashScript,runTavernHardwareSlashCommand:noop,updateChatVariables:x=>{writes.push(x);},
  createMessageId:prefix=>prefix+'-auto',showFeatureNotice:v=>notices.push(v),
  handleSlashDataBankOp:(_action,_payload,origin)=>{origins.push(origin);return {ok:origin.cardId===f.card.id,output:origin.cardId===f.card.id?'scope matched':'scope missing'};},
  executeTavernSlashScript:async (script,host)=>{
    if(mode==='switched'&&!moved){moved=true;await Promise.resolve();f.refs.branchLibraryRef.current={...f.refs.branchLibraryRef.current,activeSessionId:'changed'};}
    return execute(script,host);
  },
 };
 if(chat.includes('const isSlashNoteScopeCurrent ='))scope.isSlashNoteScopeCurrent=handler('isSlashNoteScopeCurrent',scope);
 if(chat.includes('const persistScopedNoteMutation ='))scope.persistScopedNoteMutation=handler('persistScopedNoteMutation',scope);
 if(chat.includes('const appendScopedSlashNote ='))scope.appendScopedSlashNote=handler('appendScopedSlashNote',scope);
 const run=handler(mode==='world'?'runAutomationQuickReplies':'runAutoQuickReplies',scope);
 await run(mode==='world'?['test']:'startup');
 const saved=await store.getSessionAsync(f.card.id);
 return {writes,origins,notices,saved:saved.length};
}

test('private /comment never degrades to narration or produces implicit /send text',async()=>{
 const state=await privateFallback();
 assert.deepEqual(state.notes,[]);
 assert.deepEqual(state.sent,[]);
 assert.match(state.reason,/不支持私人批注/);
 assert.deepEqual(state.privateNotes,['kept-local']);
 assert.equal(state.normalPipe,'');
});
test('annotate rejects non-integer or explicit empty message indices rather than editing another message', async()=>{
 const state=await badIndex();
 assert.deepEqual(state.calls,[[0,'first'],[-1,'latest']]);
 assert.ok(state.notices.some(value=>value.includes('必须为整数')));
});
test('delayed narration and private comments stay in their originating branch',async()=>{
 for(const kind of ['narration','slash-private','annotation']){
  const state=await noteFixture('stale',kind);
  assert.match(typeof state.outcome==='string'?state.outcome:state.outcome?.error,/分支已切换/);
  assert.deepEqual([state.shown,state.saved,state.persisted],[1,1,'before']);
 }
});
test('failed persistence never changes visible notes, overlong input preserves the old note, and success remains private',async()=>{
 const privateNote=await noteFixture('quota','slash-private');
 assert.match(privateNote.outcome,/注记保存失败/);
 assert.deepEqual([privateNote.shown,privateNote.saved],[1,1]);
 const edit=await noteFixture('quota','edit');
 assert.match(edit.notice,/注记保存失败/);
 assert.deepEqual([edit.first,edit.persisted],['before','before']);
 const annotate=await noteFixture('quota','annotation');
 assert.match(annotate.outcome?.error,/注记保存失败/);
 assert.equal(annotate.first,'before');
 const long=await noteFixture('long','edit');
 assert.match(long.notice,/最多 500/);
 assert.equal(long.persisted,'before');
 const ok=await noteFixture('success','slash-private');
 assert.deepEqual([ok.shown,ok.saved,ok.hidden],[2,2,true]);
 const clear=await noteFixture('clear','edit');
 assert.deepEqual([clear.first,clear.persisted],[undefined,undefined]);
});
test('delayed startup quick replies do not write variables or append narration to another branch',async()=>{
 const state=await autoHost('switched');
 assert.deepEqual(state.writes,[]);
 assert.equal(state.saved,1);
 assert.ok(state.notices.some(value=>value.includes('分支已切换')));
});
test('both automatic Data Bank hosts forward the originating card and session together',async()=>{
 for(const mode of ['life','world']){
  const state=await autoHost(mode);
  const [origin]=state.origins;
  assert.equal(origin.cardId,'notes-auto-'+mode);
  assert.ok(origin.sessionKey.startsWith(origin.cardId+'_'));
  assert.deepEqual(state.notices,['scope matched']);
 }
 assert.equal(requests,0);
});

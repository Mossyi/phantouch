// Test the real transfer payload, source callback and durable store without network I/O.
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);

const fs=require('node:fs'),p=require('node:path'),assert=require('node:assert/strict'),test=require('node:test'),req=require('node:module').createRequire(p.resolve('package.json'));
const {buildSync}=req('esbuild'),ts=req('typescript');
const modules={data:'tavernData',branch:'tavernBranchMemory',ed:'tavernMessageEditHistory',memory:'tavernMemory',backs:'tavernChatBackups',swipe:'tavernSwipeGallery',slash:'tavernSlashCommands',jsonl:'tavernJsonl',transfer:'tavernChatTransfer'};
const {outputFiles:[out]}=buildSync({stdin:{contents:Object.entries(modules).map(([key,file])=>'export * as '+key+' from "./src/core/tavern/'+file+'.ts";').join('\n'),resolveDir:process.cwd(),loader:'ts'},platform:'node',bundle:true,format:'cjs',write:false,logLevel:'error'});
const m={exports:{}};new Function('require','module','exports',out.text)(req,m,m.exports);const {data,branch,ed,memory,backs,swipe,slash,jsonl,transfer}=m.exports;
const chat=(fs.readFileSync('src/components/tavern/TavernChatTab.tsx','utf8') + '\n' + fs.readFileSync('src/components/tavern/TavernChatModalsHost.tsx','utf8'));
const ast=ts.createSourceFile('TavernChatTab.tsx',chat,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const handler=(name,scope,kind='var')=>{let expr;function walk(n){if(kind==='var'&&ts.isVariableDeclaration(n)&&n.name.getText(ast)===name)expr=n.initializer;
 if(kind==='prop'&&ts.isPropertyAssignment(n)&&n.name.getText(ast)===name)expr=n.initializer;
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

function names(){
 const p=transfer.buildTransferredChatPayload({
  sourceCard:{id:'source',name:'Ann',nickname:'Mary'},targetCard:{id:'target',name:'$&Ann'},
  messages:[msg('name','assistant','Mary meets Ann')],memorySummary:'Mary and Ann',
 });
 return [p.messages[0].content,p.memorySummary];
}
function speakers(){
 const p=transfer.buildTransferredChatPayload({
  sourceCard:{id:'source',name:'Source'},targetCard:{id:'target',name:'Target'},
  messages:[{...msg('swipes','assistant','A'),speakerCardId:'source',candidateReplies:['A','B','C'],activeCandidateIndex:0,swipeInfo:[{speakerCardId:'source',pinned:true},{speakerCardId:'other',thinking:'unchanged'},{speakerCardId:'source',thinking:'source alternate'}]}],
 });
 const row=p.messages[0]; return {current:row.speakerCardId,slots:row.swipeInfo.map(m=>m.speakerCardId),switched:swipe.activateTavernSwipe(row,1).speakerCardId,back:swipe.activateTavernSwipe(row,2).speakerCardId};
}
async function transferFixture(mode){
 const f=await setup('from-'+mode,[msg('src-'+mode,'assistant','source story')]);
 const target=cardFor('to-'+mode);
 const existing=[msg('old-'+mode,'assistant','old story'),msg('last-'+mode,'user','old ending')];
 assert(await store.saveSessionAsync(target.id,existing));
 const old=branch.setActiveSessionVariables(branch.migrateLegacyBranchMemory({summary:'old world'},existing),{old:'retain only in old branch',shared:'old'});
 assert(await branch.saveBranchLibraryAsync(target.id,old));
 store.setActiveCard(f.card.id);
 const fscope={...f.scope,messages:f.refs.messagesRef.current,loadBranchLibraryAsync:branch.loadBranchLibraryAsync,
   saveBranchLibraryAsync:branch.saveBranchLibraryAsync,archiveBranchSnapshot:branch.archiveBranchSnapshot,
   startFreshBranchSession:branch.startFreshBranchSession,activeBranchSession:branch.activeBranchSession,
   projectBranchMemory:branch.projectBranchMemory,replaceActiveBranchMemory:branch.replaceActiveBranchMemory,
   setActiveSessionVariables:branch.setActiveSessionVariables,
 };
 const call=handler('onConfirmTransfer',fscope,'jsx');
 let params={targetCard:target,messages:[msg('xfer-'+mode,'assistant','new story')],rewrittenMessages:0};
 if(mode==='vars')params.variables={shared:'new'};
 if(mode==='oversize')params.messages=[msg('over','assistant','x'.repeat(200001))];
 if(mode==='backup')failKey='ycy_tavern_archives_'+target.id;
 if(mode==='quota')failKey='ycy_tavern_chat_'+target.id;
 if(mode==='race') {
  const real=store.saveChatArchiveAsync;
  store.saveChatArchiveAsync=async function(...args){
   const result=await real.apply(this,args);
   assert(await store.saveSessionAsync(target.id,[msg('racing','assistant','newer independent edit')]));
   return result;
  };
 }
 let result,error;
 const rollbackOverride=mode==='race'?Object.getPrototypeOf(store).saveChatArchiveAsync:null;
 try {result=await call(params);}
 catch(e){error=e.message;}
 finally{
  failKey='';
  if(rollbackOverride) delete store.saveChatArchiveAsync;
 }
 const session=await store.getSessionAsync(target.id);
 const targetLibrary=await branch.loadBranchLibraryAsync(target.id,null,session);
 const active=branch.activeBranchSession(targetLibrary);
 const archives=await store.getChatArchivesAsync(target.id);
 return {
  result,error,notice:f.notice,content:session[0]?.content?.length>300?String(session[0].content.length):session[0]?.content,
  storedArchiveCount:archives.length,backupFull:archives[0]?.messageStorage==='full',backupScope:archives[0]?.branchMemory?.sessionId===old.activeSessionId,
  oldBranchSelected:targetLibrary.activeSessionId===old.activeSessionId,variables:active.variables,summary:active.summary,
  oldVariables:targetLibrary.sessions.find(s=>s.sessionId===old.activeSessionId)?.variables,
 };
}
function modalRange(){
 const source=fs.readFileSync('src/components/tavern/TavernChatDiscoveryModals.tsx','utf8');
 const ast=ts.createSourceFile('TavernChatDiscoveryModals.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 const decl=ast.statements.flatMap(s=>s.declarationList?.declarations??[]).find(d=>d.name.getText(ast)==='TavernChatTransferModal');
 assert(decl);
 const effects=[];
 function walk(n){
  if(ts.isCallExpression(n)&&n.expression.getText(ast)==='useEffect')effects.push(n.getText(ast));
  n.forEachChild(walk);
 }
 walk(decl.initializer);
 assert(effects.length);
 const deps=[];
 let start=1,end=10;
 const scope={open:true,messages:Array(10),targetCardId:'target',targetOptions:[{id:'target'}],firstTargetId:'target',targetExists:true,
  setStartFloor:x=>{start=x;},setEndFloor:x=>{end=x;},setTargetCardId:x=>{scope.targetCardId=x;},
 };
 function rerender(){
  let i=0;
  scope.useEffect=(fn,values)=>{const j=i++;if(!deps[j]||!values.every((v,k)=>Object.is(v,deps[j][k]))){deps[j]=values;fn();}};
  for(const expr of effects){
   const js=ts.transpileModule(expr,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
   new Function(...Object.keys(scope),js)(...Object.values(scope));
  }
 }
 rerender();start=3;end=6;scope.targetOptions=[{id:'target'}];rerender();
 return [start,end];
}

test('transfer substitutes display names once and treats replacement metacharacters as literal text',()=>{
 assert.deepEqual(names(),['$&Ann meets $&Ann','$&Ann and $&Ann']);
});
test('transferred candidates redirect source speaker IDs without changing other group speakers',()=>{
 assert.deepEqual(speakers(),{current:'target',slots:['target','other','target'],switched:'other',back:'target'});
});
test('failed target backup or a newer target write stops the replacement',async()=>{
 const failed=await transferFixture('backup');
 assert.match(failed.result,/备份未能完整保存/);
 assert.equal(failed.content,'old story');
 assert.equal(failed.storedArchiveCount,0);
 const race=await transferFixture('race');
 assert.match(race.result,/会话发生变化/);
 assert.equal(race.content,'newer independent edit');
 assert.equal(race.oldBranchSelected,true);
});
test('target save failure and storage truncation never report success',async()=>{
 const failed=await transferFixture('quota');
 assert.match(failed.result,/保存失败/);
 assert.equal(failed.content,'old story');
 assert.equal(failed.oldBranchSelected,true);
 assert.equal(failed.notice,undefined);
 const oversize=await transferFixture('oversize');
 assert.match(oversize.result,/无法完整保存/);
 assert.equal(oversize.content,'old story');
 assert.equal(oversize.storedArchiveCount,0);
});
test('successful transfer preserves the target branch archive and isolates transferred variables',async()=>{
 const state=await transferFixture('vars');
 assert.equal(state.result,null);
 assert.equal(state.content,'new story');
 assert.equal(state.oldBranchSelected,false);
 assert.deepEqual(state.variables,{shared:'new'});
 assert.deepEqual(state.oldVariables,{old:'retain only in old branch',shared:'old'});
 assert.deepEqual([state.storedArchiveCount,state.backupFull,state.backupScope],[1,true,true]);
 assert.equal(requests,0);
});
test('a parent rerender with the same target cards keeps the selected floor range',()=>{
 assert.deepEqual(modalRange(),[3,6]);
});

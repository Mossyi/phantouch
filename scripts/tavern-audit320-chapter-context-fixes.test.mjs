// Exercise the source summary and pin callbacks against a real store with offline fixture transports.
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);

const fs=require('node:fs'),p=require('node:path'),assert=require('node:assert/strict'),test=require('node:test'),req=require('node:module').createRequire(p.resolve('package.json'));
const {buildSync}=req('esbuild'),ts=req('typescript');
const modules={data:'tavernData',branch:'tavernBranchMemory',ed:'tavernMessageEditHistory',memory:'tavernMemory',backs:'tavernChatBackups',swipe:'tavernSwipeGallery',slash:'tavernSlashCommands',jsonl:'tavernJsonl',context:'tavernContext'};
const {outputFiles:[out]}=buildSync({stdin:{contents:Object.entries(modules).map(([key,file])=>'export * as '+key+' from "./src/core/tavern/'+file+'.ts";').join('\n'),resolveDir:process.cwd(),loader:'ts'},platform:'node',bundle:true,format:'cjs',write:false,logLevel:'error'});
const m={exports:{}};new Function('require','module','exports',out.text)(req,m,m.exports);const {data,branch,ed,memory,backs,swipe,slash,jsonl,context}=m.exports;
const chat=((fs.readFileSync('src/components/tavern/TavernChatTab.tsx','utf8') + '\n' + fs.readFileSync('src/components/tavern/TavernChatModalsHost.tsx','utf8')) + '\n' + fs.readFileSync('src/components/tavern/tavernSlashExecutor.ts','utf8'));
const ast=ts.createSourceFile('TavernChatTab.tsx',chat,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const handler=(name,scope,kind='var')=>{let expr;function walk(n){if(kind==='var'&&ts.isVariableDeclaration(n)&&n.name.getText(ast)===name)expr=n.initializer;
 if(kind==='prop'&&ts.isPropertyAssignment(n)&&n.name.getText(ast)===name)expr=n.initializer;
 if(kind==='ui-pin'&&ts.isPropertyAssignment(n)&&n.name.getText(ast)===name&&(n.initializer.getText(ast).includes('nextPinned')||n.initializer.getText(ast).includes('toggleScopedContextPin')))expr=n.initializer;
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

function summaryPrompt(){
 const src=[
   msg('intro','user','Public start'),{...msg('hidden','assistant','HIDDEN TEXT'),hiddenFromAi:true},
   msg('aside','system','System-only side note'),msg('end','assistant','Public ending'),
 ];
 return backs.buildChapterCollapsePrompt(src,1,4,'Character','Player');
}
function pinProtection(){
 const src=[
   {...msg('pinned','assistant','Required detail'),pinnedToContext:true},
   msg('regular','user','Visible prose'),
   {...msg('attachment','user',''),images:['data:image/png;base64,AAAA']},
 ];
 const state=backs.applyChapterCollapseToMessages(src,1,3,'Public summary',true);
 return {hidden:state.messages.filter(x=>x.hiddenFromAi).map(x=>x.id),count:state.hiddenCount,image:state.messages[2].images?.length};
}
function oldContext(){
 const old=backs.applyChapterCollapseToMessages([msg('old','assistant','Old chapter')],1,1,'DURABLE CHAPTER',true);
 const messages=[
   ...old.messages,{...msg('pin-sys','system','MANUAL SYSTEM PIN'),pinnedToContext:true},
   ...Array.from({length:48},(_,i)=>msg('fresh-'+i,i%2===0?'user':'assistant','Fresh '+i)),
 ];
 const result=context.buildTavernContextWindow({messages,systemPrompt:'System',generation:{historyMessages:8,contextWindowTokens:4096,maxTokens:500}});
 return {summary:result.messages.some(x=>x.content.includes('DURABLE CHAPTER')),systemPin:result.messages.some(x=>x.id==='pin-sys'),last:result.messages.at(-1)?.id,overflow:result.hardOverflow};
}
async function collapseFixture(mode){
 const initial=[{...msg('chapter','assistant','Original'),...(mode==='hidden'?{hiddenFromAi:true}:{})},msg('more','user','Follow-up')];
 const f=await setup('collapse-'+mode,initial);store.setActiveCard(f.card.id);
 let modelCalls=0,backups=0,closing=0,abort;
 const scope={...f.scope,chapterCollapseControllerRef:{current:null},setCollapsingChapter:noop,setShowChapterCollapseModal:()=>{closing++;},
  buildChapterCollapsePrompt:backs.buildChapterCollapsePrompt,applyChapterCollapseToMessages:backs.applyChapterCollapseToMessages,
  stripThinkingArtifacts:x=>x,sanitizeTavernVisibleContent:x=>x,trackAuxController:()=>noop,
  recordAutoBackupBeforeMutation:async (...args)=>{backups++;return f.scope.recordAutoBackupBeforeMutation(...args);},
  runTavernTextModel:async (_system,_user,signal)=>{
    modelCalls++;
    if(mode==='stale'){
      const next=[msg('new-branch','assistant','New branch story')];
      f.refs.branchLibraryRef.current=branch.startFreshBranchSession(f.refs.branchLibraryRef.current);
      f.refs.messagesRef.current=next;
      assert(await store.saveSessionAsync(f.card.id,next));
    }
    if(mode==='cancel'){
      const controller=scope.chapterCollapseControllerRef.current;
      if(chat.includes('const closeChapterCollapseModal =')) handler('closeChapterCollapseModal',scope)();
      else controller?.abort();
      abort=signal.aborted;
    }
    return 'Selected summary';
  },
 };
 if(chat.includes('const persistScopedNoteMutation ='))scope.persistScopedNoteMutation=handler('persistScopedNoteMutation',scope);
 if(mode==='quota')failKey='ycy_tavern_chat_'+f.card.id;
 try{await handler('onRunCollapse',scope,'jsx')(1,mode==='hidden'?1:2,true);}finally{failKey='';}
 return {modelCalls,backups,closing,abort,notice:f.notice,
  shown:f.refs.messagesRef.current.map(x=>x.role+':'+x.content),
  persisted:(await store.getSessionAsync(f.card.id)).map(x=>x.role+':'+x.content)};
}
async function malformedPin(){
 const indices=[],notices=[];
 const host={getVariables:()=>({}),updateVariables:noop,notice:t=>notices.push(t),sendMessage:noop,insertSystemNote:noop,impersonate:noop,continueLast:noop,setHideRecent:noop,
  toggleMessageContextPin:index=>{indices.push(index);return 'ok';}};
 for(const text of ['/pin-context invalid','/pin-context id=""','/pin-context 2.5','/pin-context -1','/pin-context']) await slash.executeTavernSlashScript(text,host);
 return {indices,notices};
}
async function pinFixture(mode,fromUi=false){
 const f=await setup('pin-'+mode+'-'+fromUi,[{...msg('old','assistant','First'),...(mode==='hidden'||mode==='legacyHidden'?{hiddenFromAi:true}:{}),...(mode==='legacyHidden'?{pinnedToContext:true}:{})}]);store.setActiveCard(f.card.id);
 const scope={...f.scope, slashOwnerBranchId:f.refs.branchLibraryRef.current.activeSessionId};
 for(const name of ['isSlashNoteScopeCurrent','persistScopedNoteMutation','toggleScopedContextPin'])if(chat.includes('const '+name+' ='))scope[name]=handler(name,scope);
 if(mode==='stale')f.refs.branchLibraryRef.current=branch.startFreshBranchSession(f.refs.branchLibraryRef.current);
 if(mode==='quota')failKey='ycy_tavern_chat_'+f.card.id;
 let result;
 try{result=await handler(fromUi?'onToggleContextPin':'toggleMessageContextPin',scope,fromUi?'ui-pin':'prop')(fromUi?scope.messagesRef.current[0]:-1);}
 finally{failKey='';}
 const durable=await store.getSessionAsync(f.card.id);
 return {result,notice:f.notice,ui:!!scope.messagesRef.current[0].pinnedToContext,saved:!!durable[0].pinnedToContext,hidden:!!durable[0].hiddenFromAi};
}

test('chapter summaries omit AI-hidden text and use the actual floor numbers after filtering',()=>{
 const prompt=summaryPrompt();
 assert.equal(prompt.sourceCount,2);
 assert.match(prompt.userPrompt,/#1 Player：Public start/);
 assert.match(prompt.userPrompt,/#4 Character：Public ending/);
 assert.doesNotMatch(prompt.userPrompt,/HIDDEN TEXT|System-only side note/);
});
test('chapter compression does not hide explicitly pinned or unrepresented attachment-only originals',()=>{
 assert.deepEqual(pinProtection(),{hidden:['regular'],count:1,image:1});
});
test('new chapter summaries and explicitly pinned system notes are eligible past the ordinary history window',()=>{
 assert.deepEqual(oldContext(),{summary:true,systemPin:true,last:'fresh-47',overflow:false});
});
test('chapter compression avoids wrong-branch writes, confirms durable commits, and cancels late results',async()=>{
 const late=await collapseFixture('stale');
 assert.deepEqual([late.shown,late.persisted],[['assistant:New branch story'],['assistant:New branch story']]);
 assert.equal(late.backups,0);
 assert.match(late.notice,/对话已变化/);
 const quota=await collapseFixture('quota');
 assert.match(quota.notice,/章回保存失败/);
 assert.equal(quota.closing,0);
 assert.deepEqual(quota.shown,quota.persisted);
 assert.equal(quota.persisted.length,2);
 const hidden=await collapseFixture('hidden');
 assert.deepEqual([hidden.modelCalls,hidden.backups,hidden.persisted.length],[0,0,2]);
 const cancelled=await collapseFixture('cancel');
 assert.deepEqual([cancelled.abort,cancelled.closing,cancelled.backups,cancelled.persisted.length],[true,1,0,2]);
 const normal=await collapseFixture('success');
 assert.deepEqual([normal.modelCalls,normal.closing,normal.backups,normal.persisted.length],[1,1,1,3]);
 assert.match(normal.persisted[2],/Selected summary/);
});
test('context pin commands reject malformed explicit floor indices without toggling a different message',async()=>{
 const r=await malformedPin();
 assert.deepEqual(r.indices,[-1,-1]);
 assert.ok(r.notices.some(x=>x.includes('必须为整数')));
});
test('context-pinning is scoped, durable, and does not override hidden status',async()=>{
 const failed=await pinFixture('quota',true);
 assert.deepEqual([failed.ui,failed.saved],[false,false]);
 assert.match(failed.notice,/钉选保存失败/);
 const hidden=await pinFixture('hidden');
 assert.deepEqual([hidden.saved,hidden.hidden],[false,true]);
 assert.match(hidden.result?.error,/已对 AI 隐藏/);
 const late=await pinFixture('stale');
 assert.deepEqual([late.ui,late.saved],[false,false]);
 assert.match(late.result?.error,/已切换/);
 const clearLegacy=await pinFixture('legacyHidden');
 assert.deepEqual([clearLegacy.ui,clearLegacy.saved,clearLegacy.hidden],[false,false,true]);
 const good=await pinFixture('success');
 assert.deepEqual([good.ui,good.saved],[true,true]);
 assert.equal(requests,0);
});

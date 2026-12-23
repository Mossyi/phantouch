import fs from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
const requireHere=createRequire(import.meta.url);
const ts=requireHere('typescript'), {buildSync}=requireHere('esbuild');
const modules={data:'tavernData',backups:'tavernChatBackups',branches:'tavernBranchMemory',translator:'tavernTranslator',sanitizer:'tavernTextSanitizer',snapshots:'tavernWorkspaceSnapshots',jb:'tavernJailbreak',swipe:'tavernSwipeGallery',jsonl:'tavernJsonl',db:'tavernDataBank',memory:'tavernMemory'};
const {outputFiles:[out]}=buildSync({stdin:{contents:Object.entries(modules).map(([k,v])=>'export * as '+k+' from "./src/core/tavern/'+v+'.ts";').join('\n'),resolveDir:process.cwd(),loader:'ts'},platform:'node',bundle:true,format:'cjs',write:false,logLevel:'error'});
const m={exports:{}};new Function('require','module','exports',out.text)(requireHere,m,m.exports);
const {data,backups,branches,translator,sanitizer,snapshots,jb,swipe,jsonl,db,memory}=m.exports;
const chat=(fs.readFileSync('src/components/tavern/TavernChatTab.tsx','utf8') + '\n' + fs.readFileSync('src/components/tavern/tavernSlashExecutor.ts','utf8')), api=((fs.readFileSync('src/components/tavern/TavernApiTab.tsx','utf8') + '\n' + fs.readFileSync('src/components/tavern/TavernApiGenerationSection.tsx','utf8')) + '\n' + fs.readFileSync('src/components/tavern/TavernApiGenAdvancedPanels.tsx','utf8')), dbUi=fs.readFileSync('src/components/tavern/TavernDataBankPanel.tsx','utf8');
const trans=(code)=>ts.transpileModule(code,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
const AsyncFn=Object.getPrototypeOf(async function(){}).constructor;
const run=(code,env,useAsync=false)=>new (useAsync?AsyncFn:Function)(...Object.keys(env),trans(code))(...Object.values(env));
function handler(source,name,env) {
 const tree=ts.createSourceFile('fixture.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);let expr;
 function visit(node){if(!expr&&ts.isVariableDeclaration(node)&&node.name.getText(tree)===name)expr=node.initializer;if(!expr)node.forEachChild(visit);}
 visit(tree);assert(expr,name);return run('const selected = '+expr.getText(tree)+';\nreturn selected;',env);
}
const contents=new Map();
let failWrite=()=>false;
globalThis.localStorage={get length(){return contents.size},key:i=>[...contents.keys()][i]??null,getItem:k=>contents.get(k)??null,setItem(k,v){if(failWrite(k))throw new DOMException('fixture quota','QuotaExceededError');contents.set(k,String(v));},removeItem:k=>contents.delete(k)};
const noop=()=>{};
const msg=(id,role,content)=>({id,role,content,timestamp:1700000000000});
const card={id:'audit_fixtures',name:'Fixture',source:'imported_json'};
await test('explicitly deleted history and saved greeting stay intact; only a missing session can recover',async()=>{
 const store=data.TavernStore.getInstance();store.addCard(card);
 const previous=[msg('prior_user','user','Ordinary fixture message'),msg('prior_answer','assistant','Fixture answer')];
 const library=branches.migrateLegacyBranchMemory({},previous);
 assert(await backups.saveTavernAutoBackupAsync(card.id,'before bulk delete',previous,library.activeSessionId));
 assert(await store.saveSessionAsync(card.id,previous));
 const messagesRef={current:previous};
 let displayed,notice;
 await handler(chat,'handleBulkDeleteSelected',{
  activeCard:card,activeCardIdRef:{current:card.id},branchLibraryRef:{current:library},messagesRef,memoryEpochRef:{current:0},
  branchReadyRef:{current:true},branchCommitBusyRef:{current:false},isLoadingRef:{current:false},requestControllerRef:{current:null},
  bulkSelectedIds:previous.map(row=>row.id),window:{confirm:()=>true},setBulkSelectedIds:noop,setBulkSelectMode:noop,
  recordAutoBackupBeforeMutation:async (reason,rows)=>Boolean(await backups.saveTavernAutoBackupAsync(card.id,reason,rows,library.activeSessionId)),
  commitActiveConversation:async (current,next,guard)=>{
   if(!await store.commitConversationSnapshot(card.id,next,current,guard))return false;
   messagesRef.current=next;displayed=next;return true;
  },
  showFeatureNotice:msg=>{notice=msg;},
 })();
 const persisted=await store.getSessionAsync(card.id);
 assert.deepEqual(displayed,[]);assert.match(notice,/已批量删除 2/);
 assert.deepEqual(persisted,[]);
 const a=chat.indexOf('      let hydratedMessages = repositoryMessages !== null');
 const b=chat.indexOf('      if (hydratedMessages && messagesRef.current === initialMessages)',a);
 assert(a>=0&&b>a);
 const nextLibrary=library;
 const originalView=[];
 let written;
 const scope={repositoryMessages:persisted,enrichInitialGreetingCandidates:x=>x,activeCard:card,userName:'User',saved:persisted,nextLibrary,
  activeCardIdRef:{current:card.id},branchLibraryRef:{current:nextLibrary},loadTavernAutoBackupsAsync:backups.loadTavernAutoBackupsAsync,
  readPersistedTavernActiveBranchId:branches.readPersistedTavernActiveBranchId,tavernMessagesFitStorage:data.tavernMessagesFitStorage,showFeatureNotice:noop,
  canRestoreTavernAutoBackupInPlace:backups.canRestoreTavernAutoBackupInPlace,
  initialMessages:originalView,messagesRef:{current:originalView},loadBranchLibraryAsync:async()=>nextLibrary,
  store:{getChatArchivesAsync:async()=>[],getMemory:()=>({}),commitConversationSnapshot:(id,rows,branch,owns)=>{assert(owns());written=store.commitConversationSnapshot(id,rows,branch,owns);return written;}}};
 const recovered=await run(chat.slice(a,b)+'\nreturn hydratedMessages;',scope,true);
 assert.deepEqual(recovered,[]);assert.equal(written,undefined);
 assert.deepEqual(await store.getSessionAsync(card.id),[]);
 const greeting=[msg('g','assistant','New opening')];
 assert.deepEqual(await run(chat.slice(a,b)+'\nreturn hydratedMessages;',{...scope,repositoryMessages:greeting,saved:greeting},true),greeting);
 assert.equal(written,undefined);
 const realRecovery=await run(chat.slice(a,b)+'\nreturn hydratedMessages;',{...scope,repositoryMessages:null,saved:null},true);
 assert.deepEqual(realRecovery.map(x=>x.id),previous.map(x=>x.id));assert.equal(await written,true);
});
await test('only submitted composer state is consumed after the caption await',async()=>{
 const a=chat.indexOf('    const submittedTextEpoch = composerTextEpochRef.current',chat.indexOf('  const handleSend ='));
 const marker="if (!forcedPrompt && composerTextEpochRef.current === submittedTextEpoch) setInput('');";
 const b=chat.indexOf(marker,a);
 assert(a>=0&&b>a);
 const end=b+marker.length;
 let release,showCaption;
 const caption=new Promise(r=>{release=r;});const captionStarted=new Promise(r=>{showCaption=r;});
 const draft={text:'first turn',images:['first-image'],audio:[],docs:[]};
 let committed=[];
 const removeSubmittedComposerItems=handler(chat,'removeSubmittedComposerItems',{});
 const composerTextEpochRef={current:0};
 const scope={composerTextEpochRef,removeSubmittedComposerItems,attachedImages:draft.images,attachedTextFiles:[],attachedAudios:[],hasAttachedAudios:false,activeCard:card,activeCardIdRef:{current:card.id},
  turnRegex:[],currentJailbreakConfig:{},activeModelId:'fixture',scopedRegexMuted:false,preGenCfg:{autoCaptionEnabled:true},isOOC:false,
  finalContent:'first turn',isSilentEmptyAdvance:false,userName:'User',chatVariables:{},forcedPrompt:undefined,
  isTavernModelHistoryMessage:memory.isTavernModelHistoryMessage,buildRichMacroContext:noop,expandTavernMacros:x=>x,createMessageId:x=>x,branchLibraryRef:{current:{activeSessionId:'main'}},
  branchHydrationRef:{current:Promise.resolve()},memoryEpochRef:{current:0},requestControllerRef:{current:null},isLoadingRef:{current:false},
  setIsLoading:noop,setPendingAutoSwipe:noop,resetStreamingReply:noop,messagesRef:{current:[]},tavernModelConfig:{provider:'system'},turnSystemConfig:{},
  generateTavernImageCaption:()=>{showCaption();return caption;},loadTavernImageCaptionConfig:()=>({refineMode:false}),
  loadTavernTextRules:()=>[],getActivePresetRegexScripts:()=>[],formatImageCaptionsForContext:()=>'',applyTavernTextRules:x=>({text:x}),
  applyStRegexScripts:x=>x,getStRegexScriptsForStoredMessage:x=>x,setAttachedImages:x=>{draft.images=x(draft.images);},setAttachedTextFiles:x=>{draft.docs=x(draft.docs);},setAttachedAudios:x=>{draft.audio=x(draft.audio);},
  setMessages:noop,setInput:x=>{draft.text=x;},store:{saveSessionAsync:(_,rows)=>{committed=rows;return Promise.resolve(true);}}};
 const sending=run(chat.slice(a,end)+'\n} catch (error) { throw error; }',scope,true);
 await captionStarted;
 composerTextEpochRef.current++;
 draft.text='next turn draft';draft.images=['first-image','next-image'];draft.docs=['next.txt'];draft.audio=['next.wav'];
 release('caption');await sending;
 assert.equal(committed[0].content,'first turn');assert.deepEqual(committed[0].images,['first-image']);
 assert.deepEqual(draft,{text:'next turn draft',images:['next-image'],audio:['next.wav'],docs:['next.txt']});
 assert.deepEqual(removeSubmittedComposerItems(['same','same','new'],['same']),['same','new']);
 assert.deepEqual(removeSubmittedComposerItems(['one'],['one']),[]);
 assert.match(chat,/onPaste=\{handlePaste\}/);
 return {sentBody:committed[0].content,sentImages:committed[0].images,draftBeforeRelease:'next turn draft',draftAfter:draft};
});
await test('single and batch translations cannot write to a replaced candidate',async()=>{
 for(const name of ['translateSingleMessage','translateWholeChat']){
  for(const change of [true,false]){
   const original={...msg('same_id','assistant','First candidate'),candidateReplies:['First candidate','Second candidate'],activeCandidateIndex:0};
   const refs={messagesRef:{current:[original]},activeCardIdRef:{current:card.id},branchLibraryRef:{current:{activeSessionId:'main'}}};
   let release,started;const pending=new Promise(r=>{release=r;});const gate=new Promise(r=>{started=r;});let saved,success;
   const operation=handler(chat,name,{...refs,translatingMessageId:null,isLoading:false,activeCard:card,immersiveBodyText:x=>x,
    trackAuxController:()=>noop,setTranslatingMessageId:noop,buildTavernTranslationPrompt:translator.buildTavernTranslationPrompt,
    runTavernTextModel:()=>{started();return pending;},cleanTranslatedOutput:translator.cleanTranslatedOutput,stripThinkingArtifacts:sanitizer.stripThinkingArtifacts,
    isTavernTranslationSourceCurrent:translator.isTavernTranslationSourceCurrent,
    loadTavernTranslationConfig:()=>({translateReasoning:false}),showFeatureNotice:noop,setMessages:noop,
    startTavernBackgroundTask:()=>1,updateTavernBackgroundTask:noop,finishTavernBackgroundTask:(_id,_state,x)=>{success=x;},
    store:{saveSessionAsync:(_,rows)=>{saved=rows;return Promise.resolve(true);}}});
   const translating=operation(original);
   await gate;
   if(change)refs.messagesRef.current=[swipe.activateTavernSwipe(original,1)];
   release('第一条候选的翻译');await translating;
   if(change){
    assert.equal(saved,undefined);assert.equal(refs.messagesRef.current[0].content,'Second candidate');
    if(name==='translateWholeChat')assert.match(success,/0\/1/);
   }else{assert.equal(saved[0].content,'First candidate');assert.equal(saved[0].translatedContent,'第一条候选的翻译');}
  }
 }
});
await test('thinking duration survives session candidates and both JSONL shapes',async()=>{
 const stored=data.TavernStore.getInstance();
 const m={...msg('switch','assistant','A'),thinking:'A rationale',thinkingDurationMs:1900,candidateReplies:['A','B'],activeCandidateIndex:0,
  swipeInfo:[{thinking:'A rationale',thinkingDurationMs:1900},{thinking:'B rationale',thinkingDurationMs:5300}]};
 const onScreen=swipe.activateTavernSwipe(m,1);
 assert.equal(onScreen.thinkingDurationMs,5300);
 assert(await stored.saveSessionAsync(card.id,[m]));
 const back=swipe.activateTavernSwipe((await stored.getSessionAsync(card.id))[0],1);
 assert.equal(back.thinkingDurationMs,5300);
 const variants=jsonl.parseSillyTavernJsonl(jsonl.exportSillyTavernJsonl(card,'User',[m])).messages[0];
 assert.equal(swipe.activateTavernSwipe(variants,1).thinkingDurationMs,5300);
 const single={...msg('single','assistant','Single reply'),thinking:'Rationale',thinkingDurationMs:2300};
 const exported=jsonl.exportSillyTavernJsonl(card,'User',[single]);
 const imported=jsonl.parseSillyTavernJsonl(exported).messages[0];
 assert.equal(imported.thinkingDurationMs,2300);
 assert.equal(data.normalizeTavernThinkingDurationMs(-10),undefined);
 assert.equal(data.normalizeTavernThinkingDurationMs(9e9),3_600_000);
 return {candidateBeforeSave:onScreen.thinkingDurationMs,candidateAfterRead:back.thinkingDurationMs??null,singleBeforeExport:single.thinkingDurationMs,singleAfterImport:imported.thinkingDurationMs??null};
});
await test('workspace save confirms durability and retains unsaved fields on quota failure',()=>{
 const upsert=api.indexOf('const result = tryUpsertTavernWorkspaceSnapshot(workspaceSnapshots,');
 const start=api.lastIndexOf('const jb = loadTavernJailbreakConfig();',upsert);
 const end=api.indexOf('HapticEngine.successTada();',start)+'HapticEngine.successTada();'.length;
 assert(start>=0&&end>start);
 let notice,nextList,draftName='Fixture Draft',draftNote='Keep this note';
 const bindings={loadTavernJailbreakConfig:jb.loadTavernJailbreakConfig,loadTavernTranslationConfig:translator.loadTavernTranslationConfig,
   tryUpsertTavernWorkspaceSnapshot:snapshots.tryUpsertTavernWorkspaceSnapshot,workspaceSnapshots:[],wsNameDraft:draftName,wsNoteDraft:draftNote,
   generationConfig:{},setWorkspaceSnapshots:x=>{nextList=x;},setWsNotice:x=>{notice=x;},setWsNameDraft:x=>{draftName=x;},setWsNoteDraft:x=>{draftNote=x;},HapticEngine:{successTada:noop}};
 failWrite=k=>k===snapshots.TAVERN_WORKSPACE_SNAPSHOTS_KEY;
 try{run(api.slice(start,end),bindings);}finally{failWrite=()=>false;}
 assert.equal(nextList,undefined);assert.equal(localStorage.getItem(snapshots.TAVERN_WORKSPACE_SNAPSHOTS_KEY),null);
 assert.equal(draftName,'Fixture Draft');assert.equal(draftNote,'Keep this note');assert.doesNotMatch(notice,/已保存/);
 run(api.slice(start,end),bindings);
 assert.equal(nextList.length,1);assert.equal(snapshots.loadTavernWorkspaceSnapshots()[0].note,'Keep this note');
 assert.equal(draftName,'');assert.equal(draftNote,'');assert.match(notice,/已保存/);
});
await test('Data Bank rejects oversized or ambiguous backups before touching stored documents',async()=>{
 const count=db.MAX_DATA_BANK_CHUNKS_PER_DOC;
 const chunks=Array.from({length:count},(_,i)=>({id:'chunk_'+i,index:i,text:'Plain note '+i}));
 const doc={id:'ordinary_document',title:'Notes',enabled:true,chunks};
 const oversized={...doc,chunks:[...chunks,{id:'extra',text:'extra'}]};
 const overlong={...doc,chunks:[{...chunks[0],text:'x'.repeat(2001)}]};
 for(const [docs,message] of [[[oversized],/160/],[[overlong],/2000/],[[doc,doc],/重复文档/]]){
  const raw=JSON.stringify({docs});
  const parsed=db.parseTavernDataBankBackupJson(raw);
  assert.match(parsed.error,message);
  assert.deepEqual(parsed.docs,[]);
  let committed=false,notice='';
  await handler(dbUi,'handleImportDataBankBackup',{MAX_TAVERN_RICH_DOC_BYTES:12*1024*1024,parseTavernDataBankBackupJson:db.parseTavernDataBankBackupJson,
   mergeTavernDataBankDocs:db.mergeTavernDataBankDocs,commitDataBank:async()=>{committed=true;return true;},onNotify:x=>{notice=x;}})({target:{files:[{size:Buffer.byteLength(raw),text:async()=>raw}],value:'fixture.json'}});
  assert(!committed);
  assert.match(notice,message);
 }
 const boundary={...doc,chunks:[{...chunks[0],text:'x'.repeat(2000)},...chunks.slice(1)]};
 const result=db.parseTavernDataBankBackupJson(JSON.stringify({docs:[boundary]}));
 assert.equal(result.error,undefined);
 assert.equal(result.docs[0].chunks.length,count);
 assert.equal(result.docs[0].chunks[0].text.length,2000);
 assert.equal(db.parseTavernDataBankBackupJson(db.exportTavernDataBankBackupJson(result.docs)).docs[0].chunks.length,count);
});

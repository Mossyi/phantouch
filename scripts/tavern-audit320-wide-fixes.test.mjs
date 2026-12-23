// Shipped conversation, archive, character, worldbook and Data Bank code with offline fixtures.
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);

const fs=require('node:fs'),p=require('node:path'),assert=require('node:assert/strict'),test=require('node:test'),req=require('node:module').createRequire(p.resolve('package.json'));
const {buildSync}=req('esbuild'),ts=req('typescript');
const modules={data:'tavernData',branch:'tavernBranchMemory',ed:'tavernMessageEditHistory',memory:'tavernMemory',backs:'tavernChatBackups',swipe:'tavernSwipeGallery',slash:'tavernSlashCommands',jsonl:'tavernJsonl',context:'tavernContext',cards:'tavernCardParser',wb:'tavernWorldbooks',db:'tavernDataBank'};
const {outputFiles:[out]}=buildSync({stdin:{contents:Object.entries(modules).map(([key,file])=>'export * as '+key+' from "./src/core/tavern/'+file+'.ts";').join('\n'),resolveDir:process.cwd(),loader:'ts'},platform:'node',bundle:true,format:'cjs',write:false,logLevel:'error'});
const m={exports:{}};new Function('require','module','exports',out.text)(req,m,m.exports);const {data,branch,ed,memory,backs,swipe,slash,jsonl,context,cards,wb,db}=m.exports;
const chat=(fs.readFileSync('src/components/tavern/TavernChatTab.tsx','utf8') + '\n' + fs.readFileSync('src/components/tavern/tavernSlashExecutor.ts','utf8'));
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

function mediaBudget(){
 const history=[{...msg('new','user','image turn'),images:['image placeholder']}];
 const win=context.buildTavernContextWindow({systemPrompt:'',messages:history,generation:{contextWindowTokens:4096,maxTokens:3900,historyMessages:8},runtimeReserveTokens:0});
 return {selected:win.messages.map(x=>x.id),budget:win.inputBudgetTokens,historyTokens:win.historyTokens,hardOverflow:win.hardOverflow};
}
function redline(){
 const messages=[msg('first','assistant','老'.repeat(100)),msg('system','system','解'.repeat(960)),msg('last','user','Latest')];
 const generation={contextWindowTokens:4096,maxTokens:3700,historyMessages:8};
 const cutoff=context.computeTavernContextCutoffMessageId(messages,generation,0,0);
 const window=context.buildTavernContextWindow({systemPrompt:'',messages,generation,runtimeReserveTokens:0});
 const included=window.messages.filter(m=>m.role!=='system').map(m=>m.id);
 return {included,reported:cutoff.includedCount,dropped:cutoff.droppedCount,line:cutoff.firstIncludedMessageId,historyTokens:cutoff.historyTokens,realHistoryTokens:window.historyTokens};
}
async function archive(mode){
 const f=await setup('wide-archive-'+mode,[msg('base','assistant','Original story')]);store.setActiveCard(f.card.id);
 let savedCount=0;
 const queued=[];
 const scope={...f.scope,
  activeArchiveId: mode==='missing'?'missing-in-store':null,
  archives: mode==='missing'?[{id:'missing-in-store',title:'Removed elsewhere'}]:[],
  slashOwnerBranchId:f.refs.branchLibraryRef.current.activeSessionId,
  buildAutoChatTitlePrompt:backs.buildAutoChatTitlePrompt,
  parseAutoChatTitleReply:backs.parseAutoChatTitleReply,
  trackAuxController:()=>noop,archiveBranchSnapshot:branch.archiveBranchSnapshot,
  runTavernTextModel:async()=>{
   if(mode==='stale'){
    const next=[msg('other','assistant','Differently scoped story')];
    f.refs.branchLibraryRef.current=branch.startFreshBranchSession(f.refs.branchLibraryRef.current);
    f.refs.messagesRef.current=next;
    assert(await store.saveSessionAsync(f.card.id,next));
   }
   return '风铃下的旧钥匙';
  },
 };
 if(chat.includes('const isSlashNoteScopeCurrent ='))scope.isSlashNoteScopeCurrent=handler('isSlashNoteScopeCurrent',scope);
 if(chat.includes('const saveScopedArchiveTitle ='))scope.saveScopedArchiveTitle=handler('saveScopedArchiveTitle',scope);
 const saved=store.saveChatArchiveAsync.bind(store);
 store.saveChatArchiveAsync=(...args)=>{savedCount++;const p=saved(...args);queued.push(p);return p;};
 if(mode==='quota')failKey='ycy_tavern_archives_'+f.card.id;
 let notice;
 try{
   notice=mode==='missing'
     ? await handler('manageChatNameOp',scope,'prop')({action:'set',title:'New title'})
     : await handler('autoGenerateBranchTitle',scope,'prop')();
   await Promise.all(queued);
 }finally{failKey='';delete store.saveChatArchiveAsync;}
 const archives=await store.getChatArchivesAsync(f.card.id);
 return {notice,savedCount,archive:archives.map(x=>({title:x.title,content:x.messages[0]?.content,full:x.messageStorage==='full',branch:x.branchMemory?.sessionId===scope.slashOwnerBranchId}))};
}
const pixel='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMB/aj+wrkAAAAASUVORK5CYII=';
async function charxRoundTrip(presetAvatar, withExpression=true){
 const avatar=presetAvatar??'https://fixture.invalid/portrait.png';
 const original={id:'fixture',name:'Cross-module fixture',description:'Fixture',personality:'',scenario:'',firstMessage:'Welcome',source:'imported_json',tag:'',avatar,v3Assets:{scene_night:pixel},...(withExpression?{expressions:{smile:pixel}}:{})};
 const bytes=cards.TavernCardParser.exportCharxCard(original,[]);
 const parsed=await cards.TavernCardParser.parseZipCardBundle(bytes);
 return {avatar:parsed.card?.avatar,keys:Object.keys(parsed.card?.v3Assets??{}),bg:parsed.card?.v3Assets?.scene_night===pixel,smile:!!parsed.card?.expressions?.smile};
}
function worldbookImport(){
 const long='A'.repeat(160),old=wb.createTavernWorldbook('Original'), incoming=wb.createTavernWorldbook('Incoming');
 old.id=long; incoming.id=long;
 const core=wb.createTavernWorldbookEntry(); core.id='B'.repeat(160);core.name='First';core.content='World detail';core.keywords=['world'];
 old.entries=[core];
 incoming.entries=[{...core,name:'New name'}];
 const result=wb.applyWorldbookImportWithStrategy([old],[incoming],'keep_both');
 const unique=wb.normalizeTavernWorldbooks(result.books).map(x=>x.name).sort();
 const same={...incoming,name:'Original'};
 const merge=wb.applyWorldbookImportWithStrategy([old],[same],'merge_entries');
 const names=wb.normalizeTavernWorldbooks(merge.books)[0].entries.map(x=>x.name).sort();
 const full={...old,entries:Array.from({length:wb.MAX_TAVERN_WORLDBOOK_ENTRIES},(_,i)=>({...core,id:'e'+i,name:'Entry '+i}))};
 const capacity=wb.applyWorldbookImportWithStrategy([full],[same],'merge_entries');
 return {unique,names,accepted:capacity.importedBookCount,acceptedEntries:capacity.totalIncomingEntries,skipped:capacity.skippedEntryCount};
}
function scopedDb(){
 const {doc:made}=db.createTavernDataBankDocChecked('Scoped','Reference material', {scope:'chat',boundCardIds:['card_a'],boundSessionKey:'card_a_next'});
 const corrupt=db.normalizeDataBankDocs([{...made,scope:'chat',boundCardIds:[],boundSessionKey:''}])[0];
 return {corruptScope:db.resolveDataBankDocScope(corrupt),asPublic:db.isDataBankDocActiveForContext(corrupt,'unrelated','other'),
  crossCard:db.isDataBankDocActiveForContext(made,'card','card_a_next'),
  own:db.isDataBankDocActiveForContext(made,'card_a','card_a_next'),
  createsUnbound:!!db.createTavernDataBankDocChecked('Missing','Reference material',{scope:'chat'}).doc,
  moveScope:db.moveDataBankDocScope([made],made.id,'chat',{})[0].scope};
}
async function longDb(){
 const cardId='c'.repeat(160), key=cardId+'_'+'s'.repeat(80);
 const {doc}=db.createTavernDataBankDocChecked('Long key','alpha text [[cut]] beta text',{scope:'chat',boundCardIds:[cardId],boundSessionKey:key,forceChunkDelimiter:'[[cut]]'});
 assert(doc);
 assert(await db.saveTavernDataBankDocsAsync([doc]));
 const loaded=db.loadTavernDataBankDocs()[0];
 return {before:doc.boundSessionKey?.length,after:loaded.boundSessionKey?.length,active:db.isDataBankDocActiveForContext(loaded,cardId,key),delim:loaded.forceChunkDelimiter};
}

test('context budget rejects a required image that cannot fit instead of selecting it beyond budget',()=>{
 const state=mediaBudget();
 assert.equal(state.hardOverflow,true);
 assert.deepEqual(state.selected,[]);
 assert.ok(state.historyTokens<=state.budget);
});
test('the red line tracks the same budget selection as the context builder',()=>{
 const result=redline();
 assert.deepEqual(result.included,['last']);
 assert.equal(result.included.length,result.reported);
 assert.deepEqual([result.dropped,result.line],[1,'last']);
 assert.equal(result.historyTokens,result.realHistoryTokens);
});
test('a failed archive rename never creates a replacement archive as a fallback',async()=>{
 const state=await archive('missing');
 assert.equal(state.savedCount,0);
 assert.deepEqual(state.archive,[]);
 assert.match(state.notice,/重命名保存失败/);
});
test('AI archive titles cannot save into a changed branch or report quota failure as success',async()=>{
 const stale=await archive('stale');
 assert.match(stale.notice,/对话已变化/);
 assert.equal(stale.savedCount,0);
 assert.deepEqual(stale.archive,[]);
 const quota=await archive('quota');
 assert.match(quota.notice,/未能完整保存/);
 assert.deepEqual(quota.archive,[]);
 const ok=await archive('ok');
 assert.match(ok.notice,/已完整保存/);
 assert.deepEqual(ok.archive,[{title:'风铃下的旧钥匙',content:'Original story',full:true,branch:true}]);
});
test('charx round-trip preserves a remote/default avatar, expressions and declared non-icon assets independently',async()=>{
 assert.deepEqual(await charxRoundTrip(),{avatar:'https://fixture.invalid/portrait.png',keys:['scene_night'],bg:true,smile:true});
 assert.deepEqual(await charxRoundTrip(undefined,false),{avatar:'https://fixture.invalid/portrait.png',keys:['scene_night'],bg:true,smile:false});
 assert.deepEqual(await charxRoundTrip('🎴',false),{avatar:'🎴',keys:['scene_night'],bg:true,smile:false});
 assert.equal((await charxRoundTrip(pixel,false)).avatar,pixel);
});
test('worldbook import can keep long colliding IDs in both books and entries, and reports exhausted capacity',()=>{
 assert.deepEqual(worldbookImport(),{unique:['Incoming','Original'],names:['First','New name'],accepted:0,acceptedEntries:0,skipped:1});
});
test('malformed chat-scoped Data Bank records are closed and owner IDs are checked in addition to the session key',()=>{
 assert.deepEqual(scopedDb(),{corruptScope:'chat',asPublic:false,crossCard:false,own:true,createsUnbound:false,moveScope:'chat'});
});
test('long Data Bank branch keys and custom split delimiters round-trip through persistence',async()=>{
 assert.deepEqual(await longDb(),{before:241,after:241,active:true,delim:'[[cut]]'});
 assert.equal(requests,0);
});

async function panelMigration(withBranch){
 const f=await setup('wide-panel-'+withBranch,[msg('start','assistant','Story')]);
 const doc=db.createTavernDataBankDocChecked('Fixture','Panel migration content',{scope:'global'}).doc;
 assert(doc);
 if(withBranch) assert(await branch.saveBranchLibraryAsync(f.card.id,f.refs.branchLibraryRef.current));
 const src=fs.readFileSync('src/components/tavern/TavernDataBankPanel.tsx','utf8');
 const ast=ts.createSourceFile('TavernDataBankPanel.tsx',src,ts.ScriptTarget.ES2022,true,ts.ScriptKind.TSX);
 function extract(name,isAttribute=false){
  let found;
  function visit(n){
   if(!isAttribute&&ts.isVariableDeclaration(n)&&n.name.getText(ast)===name)found=n.initializer;
   if(isAttribute&&ts.isJsxAttribute(n)&&n.name.getText(ast)==='onChange'){
    const expr=n.initializer.expression;
    if(/moveDataBankDocScope|moveDocToScope/.test(expr?.getText(ast)??''))found=expr;
   }
   if(!found)n.forEachChild(visit);
  }visit(ast);return found?.getText(ast);
 }
 let state=[doc],called=0;
 const notices=[];
 const scope={
  doc, dbBindCardId:f.card.id, activeCardForMove:f.card, TavernStore:{getInstance:()=>store},
  loadBranchLibrary:branch.loadBranchLibrary, readPersistedTavernActiveBranchId:branch.readPersistedTavernActiveBranchId,
  moveDataBankDocScope:db.moveDataBankDocScope,
  onNotify:text=>notices.push(text),
  commitDataBank:async(fn,text)=>{called++;state=fn(state);if(text)notices.push(text);return true;},
 };
 function get(expr){
  assert(expr);
  const j=ts.transpileModule('const result='+expr,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
  return new Function(...Object.keys(scope),j+';return result;')(...Object.values(scope));
 }
 if(extract('resolveLiveSessionKey')){
  scope.resolveLiveSessionKey=get(extract('resolveLiveSessionKey'));
  scope.activeSessionKeyForMove=get(extract('activeSessionKeyForMove'));
 }
 if(extract('moveDocToScope'))scope.moveDocToScope=get(extract('moveDocToScope'));
 await get(extract('onChange',true))({target:{value:'chat'}});
 const realBranch=withBranch?f.refs.branchLibraryRef.current.activeSessionId:undefined;
 return {called,state:state[0].scope,notice:notices.at(-1),matches:!!realBranch&&state[0].boundSessionKey===f.card.id+'_'+realBranch,
  bogus:!!state[0].boundSessionKey&&!realBranch};
}

test('Data Bank panel never binds documents to an unsaved synthetic branch ID',async()=>{
 const ghost=await panelMigration(false);
 assert.deepEqual([ghost.called,ghost.state,ghost.bogus],[0,'global',false]);
 assert.match(ghost.notice,/没有已保存的分支/);
 const stored=await panelMigration(true);
 assert.deepEqual([stored.called,stored.state,stored.matches],[1,'chat',true]);
});

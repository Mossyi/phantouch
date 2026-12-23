
import test from 'node:test';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const fs=require('node:fs'),p=require('node:path'),assert=require('node:assert/strict'),req=createRequire(p.resolve('package.json'));
const {buildSync}=req('esbuild'),ts=req('typescript');
const modules={data:'tavernData',branch:'tavernBranchMemory',ed:'tavernMessageEditHistory',memory:'tavernMemory',backs:'tavernChatBackups',swipe:'tavernSwipeGallery',slash:'tavernSlashCommands',jsonl:'tavernJsonl'};
const {outputFiles:[out]}=buildSync({stdin:{contents:Object.entries(modules).map(([key,file])=>'export * as '+key+' from "./src/core/tavern/'+file+'.ts";').join('\n'),resolveDir:process.cwd(),loader:'ts'},platform:'node',bundle:true,format:'cjs',write:false,logLevel:'error'});
const m={exports:{}};new Function('require','module','exports',out.text)(req,m,m.exports);const {data,branch,ed,memory,backs,swipe,slash,jsonl}=m.exports;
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
  MAX_TAVERN_MESSAGE_THINKING_CHARS:40000,createMessageId:()=> 'inserted',transformImmersiveBody:(_text,fn)=>fn(),sanitizeTavernVisibleContent:x=>x,deduceTavernEmotion:()=>({emotion:'neutral'}),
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

const pic='data:image/png;base64,YQ==';
const flash={url:pic,caption:'Scene note',isBurned:false,kind:'generated'};
test('AI edit stores a text-only candidate and retains original metadata and all pinned candidates',async()=>{
 const v=await setup('edit_ai_media',[{...msg('a','assistant','Original'),images:[pic],thinking:'Old think',thinkingDurationMs:2400}]);
 const edit=handler('commitMessageEdit',{...v.scope,editingMessage:{id:'a',content:'New text'}});
 failKey='ycy_tavern_chat_'+v.card.id;
 try{
   await edit();
   assert.equal(v.shown,undefined);assert.match(v.notice,/编辑未能保存/);
   assert.equal((await store.getSessionAsync(v.card.id))[0].content,'Original');
 }finally{failKey='';}
 await edit();
 const [merged]=await store.getSessionAsync(v.card.id);
 assert.equal(merged.content,'New text');assert.equal(merged.images,undefined);assert.equal(merged.thinkingDurationMs,undefined);
 assert.deepEqual(merged.swipeInfo[0].images,[pic]);assert.equal(merged.swipeInfo[0].thinkingDurationMs,2400);
 const older=swipe.activateTavernSwipe(merged,0);
 assert.deepEqual(older.images,[pic]);assert.equal(older.thinking,'Old think');assert.equal(older.thinkingDurationMs,2400);
 const replies=Array.from({length:12},(_,i)=>'Saved '+i);
 const pinned=await setup('pinned_edit',[{...msg('p','assistant',replies[0]),candidateReplies:replies,activeCandidateIndex:0,swipeInfo:replies.map(()=>({pinned:true}))}]);
 await handler('commitMessageEdit',{...pinned.scope,editingMessage:{id:'p',content:'New text'}})();
 assert.equal(pinned.shown,undefined);assert.match(pinned.notice,/均已置顶/);
 assert.deepEqual((await store.getSessionAsync(pinned.card.id))[0].candidateReplies,replies);
 console.log('AI edit: quota failure preserves the original; new slot has no stale image/timer; pinned candidates remain.');
});

test('JSONL retains translations, edit history and local scene image',async()=>{
 const v=cardFor('json_ext');
 const history=[{content:'Old draft',editedAt:1700000000001}];
 const row={...msg('x','assistant','Original'),translatedContent:'Translated body',translatedThinking:'Translated thought',
   editHistory:history,flashImage:{...flash,downloadUrl:'data:image/png;base64,Yg=='}};
 const raw=jsonl.exportSillyTavernJsonl(v,'User',[row]);
 assert(!raw.includes('Yg=='));
 const [read]=jsonl.parseSillyTavernJsonl(raw).messages;
 assert.equal(read.translatedContent,'Translated body');assert.equal(read.translatedThinking,'Translated thought');
 assert.deepEqual(read.editHistory,history);assert.deepEqual(read.flashImage,flash);
 assert(await store.saveSessionAsync(v.id,[read]));
 const [durable]=await store.getSessionAsync(v.id);
 assert.deepEqual(durable.editHistory,history);assert.deepEqual(durable.flashImage,flash);
 const [sceneOnly]=jsonl.parseSillyTavernJsonl(JSON.stringify({mes:'',extra:{ycy_v1:{flashImage:flash}}})).messages;
 assert.equal(sceneOnly.content,'（发送了场景图）');
 assert.equal(jsonl.parseSillyTavernJsonl(JSON.stringify({mes:'Text',extra:{ycy_v1:{editHistory:[{content:'Not a snapshot',editedAt:'wrong'}]}}})).messages[0].editHistory,undefined);
 console.log('JSONL: translation, undo, and scene image round-trip through durable storage.');
});

test('JSONL deliberately hidden rows remain hidden, ordinary system rows remain active',()=>{
 const input=[
   {name:'System',role:'system',is_system:true,mes:'Explicit system note'},
   {name:'System',is_system:true,mes:'Named legacy system note'},
   {name:'Character',is_system:true,mes:'Hidden legacy turn'},
   {is_system:true,mes:'Ambiguous legacy hidden turn'},
   {name:'System',role:'system',is_system:true,mes:'Explicitly hidden',extra:{is_hidden:true}},
 ];
 const read=jsonl.parseSillyTavernJsonl(input.map(x=>JSON.stringify(x)).join('\n')).messages;
 assert.deepEqual(read.map(x=>[x.role,x.hiddenFromAi??false]),[
   ['system',false],['system',false],['assistant',true],['system',true],['system',true],
 ]);
 console.log('System import: explicit system notes stay visible to context; explicitly hidden rows stay hidden.');
});

test('JSONL converts numeric seconds and preserves millisecond timestamps',()=>{
 const n=1700000000;
 const input=[n,String(n),n*1000,String(n*1000)].map((v,i)=>({mes:'Fixture '+i,send_date:v}));
 const read=jsonl.parseSillyTavernJsonl(input.map(x=>JSON.stringify(x)).join('\n')).messages;
 assert.deepEqual(read.map(x=>x.timestamp),Array(4).fill(n*1000));
 console.log('Timestamp import: numeric/string seconds and milliseconds resolve to the same instant.');
});

test('insertion keeps system role, refuses oversize or failed store, and preserves modal draft on failure',async()=>{
 const v=await setup('anchor',[msg('original','assistant','A reply')]);
 const insert=handler('insertMessageAtAnchor',v.scope);
 const payload={role:'system',content:'Scene note'};
 failKey='ycy_tavern_chat_'+v.card.id;
 try {
   assert.equal(await insert('original','before',payload),false);
   assert.equal(v.shown,undefined);assert.match(v.notice,/插入未能保存/);
   assert.deepEqual((await store.getSessionAsync(v.card.id)).map(x=>x.id),['original']);
 }finally{failKey='';}
 assert.equal(await insert('original','before',{...payload,content:'a'.repeat(200001)}),false);
 assert.equal(await insert('original','before',payload),true);
 assert.equal(v.shown[0].role,'system');
 assert.equal((await store.getSessionAsync(v.card.id))[0].role,'system');
 const modals=fs.readFileSync('src/components/tavern/TavernChatToolsModals.tsx','utf8');
 assert.match(modals,/if \(await onConfirm\(\{ role, content: text\.trim\(\) \}\)\) onClose\(\);/);
 console.log('Insert: commit failure retains editor, oversize rejected, successful system row stays system.');
});

test('clearing reasoning clears active timing and translation, not other candidates',async()=>{
 const v=await setup('reasoning',[{...msg('a','assistant','Text'),candidateReplies:['Text','Alt'],activeCandidateIndex:0,
   thinking:'Current reason',thinkingDurationMs:4500,translatedThinking:'Stale translation',
   swipeInfo:[{thinking:'Current reason',thinkingDurationMs:4500},{thinking:'Other reasoning',thinkingDurationMs:2000}]}]);
 const edit=handler('handleEditMessageThinking',v.scope);
 const run=(raw,key,operation,notice)=>slash.executeTavernSlashScript(raw,{[key]:operation,notice,getVariables:()=>({})});
 const latest=handler('setLastReasoning',{...v.scope,handleEditMessageThinking:edit},'prop');
 const notice=[];
 failKey='ycy_tavern_chat_'+v.card.id;
 try{
  const res=await run('/reasoning-set New text','setLastReasoning',latest,x=>notice.push(x));
  assert.equal(res.pipe,'');assert.match(notice.at(-1),/未能保存/);
  assert.equal((await store.getSessionAsync(v.card.id))[0].thinking,'Current reason');
 }finally{failKey='';}
 assert.equal(await edit('a','x'.repeat(40001)),false);
 const perRow=handler('editMessageReasoning',{...v.scope,handleEditMessageThinking:edit},'prop');
 const result=await run('/mes-edit-reasoning id=0 clear','editMessageReasoning',perRow,noop);
 assert.match(result.pipe,/已清空/);
 const [after]=await store.getSessionAsync(v.card.id);
 assert.equal(after.thinking,undefined);
 assert.equal(after.thinkingDurationMs,undefined);
 assert.equal(after.translatedThinking,undefined);
 assert.equal(after.swipeInfo[0],undefined);
 assert.equal(after.swipeInfo[1].thinking,'Other reasoning');
 assert.equal(after.swipeInfo[1].thinkingDurationMs,2000);
 console.log('Reasoning: active metadata clears atomically; other candidate untouched; slash failure is honest.');
});
test.after(()=>assert.equal(requests,0));

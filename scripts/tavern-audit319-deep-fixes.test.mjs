
import test from 'node:test';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const fs=require('node:fs'),p=require('node:path'),assert=require('node:assert/strict'),req=createRequire(p.resolve('package.json'));
const {buildSync}=req('esbuild'),ts=req('typescript');
const modules={data:'tavernData',branch:'tavernBranchMemory',ed:'tavernMessageEditHistory',memory:'tavernMemory',backs:'tavernChatBackups'};
const {outputFiles:[out]}=buildSync({stdin:{contents:Object.entries(modules).map(([key,file])=>'export * as '+key+' from "./src/core/tavern/'+file+'.ts";').join('\n'),resolveDir:process.cwd(),loader:'ts'},platform:'node',bundle:true,format:'cjs',write:false,logLevel:'error'});
const m={exports:{}};new Function('require','module','exports',out.text)(req,m,m.exports);const {data,branch,ed,memory,backs}=m.exports;
const chat=(fs.readFileSync('src/components/tavern/TavernChatTab.tsx','utf8') + '\n' + fs.readFileSync('src/components/tavern/TavernChatModalsHost.tsx','utf8'));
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

const pic='data:image/png;base64,YQ==';
test('starting a new chat keeps the lone real turn and archives long originals without loss',async()=>{
 const only=await setup('new_lone',[msg('only','user','A genuine first turn')]);
 await handler('startNewConversation',only.scope)();
 const one=await store.getChatArchivesAsync(only.card.id);
 assert.equal(one.length,1);
 assert.equal(one[0].messages[0].id,'only');
 assert.equal(one[0].messageStorage,'full');
 assert.deepEqual((await store.getSessionAsync(only.card.id)).map(x=>x.id),['init_first_mes']);
 const multi=await setup('new_many',[{...msg('old','user','字'.repeat(35000)+'TAIL'),images:[pic]},msg('reply','assistant','A reply')]);
 await handler('startNewConversation',multi.scope)();
 const [archive]=await store.getChatArchivesAsync(multi.card.id);
 assert.equal(archive.messages[0].content.length,35004);assert.deepEqual(archive.messages[0].images,[pic]);
 const pristine=await setup('new_pristine',[msg('init_first_mes','assistant','Greeting')]);
 await handler('startNewConversation',pristine.scope)();
 assert.equal((await store.getChatArchivesAsync(pristine.card.id)).length,0);
 const refused=await setup('new_refused',[msg('actual','user','Do not lose this')]);
 await handler('startNewConversation',{...refused.scope,saveArchive:async()=>null})();
 assert.equal((await store.getSessionAsync(refused.card.id))[0].id,'actual');
 assert.match(refused.notice,/已保留当前对话/);
 console.log('New chat: sole turn archived; 35,004 characters and local image preserved; failed archival leaves old chat.');
});

test('a blank opening starts a durable empty conversation rather than a fake row',async()=>{
 const v=await setup('new_blank',[msg('old','user','A valid prior conversation')],'   ');
 const before=v.refs.branchLibraryRef.current.activeSessionId;
 await handler('startNewConversation',v.scope)();
 assert.notEqual(v.refs.branchLibraryRef.current.activeSessionId,before);
 assert.deepEqual(await store.getSessionAsync(v.card.id),[]);
 assert.deepEqual(v.shown,[]);
 assert.match(v.notice,/发送第一条消息/);
 assert.equal((await store.getChatArchivesAsync(v.card.id))[0].messages[0].id,'old');
 console.log('Blank greeting: branch changed, session persisted as [], original archived.');
});

test('editing a player turn preserves the original and waits for a durable fork before generation',async()=>{
 const v=await setup('edit_fork',[msg('user','user','Old player text'),{...msg('last','assistant','字'.repeat(35000)+'TAIL'),images:[pic]}]);
 const edit=handler('commitMessageEdit',{...v.scope,editingMessage:{id:'user',content:'Changed player text'}});
 const before=v.refs.branchLibraryRef.current.activeSessionId;
 failKey='ycy_tavern_chat_'+v.card.id;
 try{
  await edit();
  assert.equal(v.spoken,0);
  assert.equal(v.shown,undefined);assert.equal(v.refs.branchLibraryRef.current.activeSessionId,before);
  assert.equal((await store.getSessionAsync(v.card.id))[0].content,'Old player text');
  const [arch]=await store.getChatArchivesAsync(v.card.id);
  assert.equal(arch.messages[1].content.length,35004);
  assert.deepEqual(arch.messages[1].images,[pic]);
  assert.match(v.notice,/未能保存/);
 } finally {failKey='';}
 await edit();
 assert.equal(v.spoken,1);
 assert.notEqual(v.refs.branchLibraryRef.current.activeSessionId,before);
 assert.equal((await store.getSessionAsync(v.card.id))[0].content,'Changed player text');
 console.log('Player edit: disk failure starts no generation; retry stores branch before generating.');
});

test('visibility changes reflect durable storage for bulk, single and summarized floors',async()=>{
 const rows=Array.from({length:7},(_,i)=>msg('floor_'+i,i%2?'assistant':'user','Fixture '+i));
 const v=await setup('visibility_fail',rows);
 const bulk=handler('handleBulkHideSelected',{...v.scope,bulkSelectedIds:['floor_0']});
 failKey='ycy_tavern_chat_'+v.card.id;
 try{
  await bulk(true);
  assert.equal(v.shown,undefined);
  assert.match(v.notice,/可见性未能保存/);
  assert.notEqual((await store.getSessionAsync(v.card.id))[0].hiddenFromAi,true);
 }finally{failKey='';}
 await bulk(true);
 assert.equal((await store.getSessionAsync(v.card.id))[0].hiddenFromAi,true);
 const single=handler('toggleHideMessageFromAi',v.scope);
 await single('floor_0');assert.notEqual((await store.getSessionAsync(v.card.id))[0].hiddenFromAi,true);
 const summarized=handler('handleHideSummarizedFloors',{...v.scope,memoryState:{summarizedThroughMessageId:'floor_6'}});
 await summarized();
 assert.equal((await store.getSessionAsync(v.card.id))[0].hiddenFromAi,true);
 const restore=handler('handleRestoreHiddenFloors',v.scope);
 failKey='ycy_tavern_chat_'+v.card.id;
 try {
  await restore();assert.equal((await store.getSessionAsync(v.card.id))[0].hiddenFromAi,true);
  assert.match(v.notice,/可见性未能保存/);
 } finally {failKey='';}
 await restore();
 assert.notEqual((await store.getSessionAsync(v.card.id))[0].hiddenFromAi,true);
 console.log('Visibility: failed updates are not announced; successful hide/unhide survives reload.');
});

test('edit undo stack survives session persistence with bounded valid entries',async()=>{
 const card=cardFor('edit_undo');
 const prior=msg('answer','assistant','Original version');
 const next={...prior,content:'New version',editHistory:ed.recordMessageEditSnapshot(prior,'New version')};
 assert(await store.saveSessionAsync(card.id,[next]));
 const [loaded]=await store.getSessionAsync(card.id);
 const restored=ed.undoMessageEditSnapshot(loaded);
 assert.equal(restored.restored,true);
 assert.equal(restored.nextMsg.content,'Original version');
 assert(await store.saveSessionAsync(card.id,[restored.nextMsg]));
 assert.equal((await store.getSessionAsync(card.id))[0].content,'Original version');
 const candidates=Array.from({length:8},(_,i)=>({content:'Revision '+i,editedAt:i+1}));
 assert.equal(data.normalizeTavernMessages([{...prior,editHistory:candidates}])[0].editHistory.length,5);
 const invalid=data.normalizeTavernMessages([{...prior,editHistory:[{content:'Malformed',editedAt:'invalid'},...candidates.slice(-2)]}])[0];
 assert.deepEqual(invalid.editHistory,candidates.slice(-2));
 console.log('Undo: previous version remains recoverable after durable session reload.');
});
test.after(()=>assert.equal(requests,0));

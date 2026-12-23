
import test from 'node:test';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const fs=require('node:fs'),p=require('node:path'),assert=require('node:assert/strict'),req=createRequire(p.resolve('package.json'));
const {buildSync}=req('esbuild'),ts=req('typescript');
const modules={data:'tavernData',branch:'tavernBranchMemory',ed:'tavernMessageEditHistory',memory:'tavernMemory',backs:'tavernChatBackups',swipe:'tavernSwipeGallery',slash:'tavernSlashCommands'};
const {outputFiles:[out]}=buildSync({stdin:{contents:Object.entries(modules).map(([key,file])=>'export * as '+key+' from "./src/core/tavern/'+file+'.ts";').join('\n'),resolveDir:process.cwd(),loader:'ts'},platform:'node',bundle:true,format:'cjs',write:false,logLevel:'error'});
const m={exports:{}};new Function('require','module','exports',out.text)(req,m,m.exports);const {data,branch,ed,memory,backs,swipe,slash}=m.exports;
const chat=((fs.readFileSync('src/components/tavern/TavernChatTab.tsx','utf8') + '\n' + fs.readFileSync('src/components/tavern/TavernChatModalsHost.tsx','utf8')) + '\n' + fs.readFileSync('src/components/tavern/tavernSlashExecutor.ts','utf8'));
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
  applyStRegexScripts:x=>x,tavernMessagesFitStorage:data.tavernMessagesFitStorage,
  recordMessageEditSnapshot:ed.recordMessageEditSnapshot,forkBranchSession:branch.forkBranchSession,commitLibrary:()=>true,
  setEditingMessage:noop,setAssistantMessageMenu:noop,setSwipeGridMessageId:noop,aiImageGeneratingId:null,regeneratingMessageId:null,continuingMessageId:null,editingMessage:null,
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
const tick=()=>new Promise(r=>setImmediate(r));
const ids=rows=>rows.map(x=>x.id);
const runSlash=(source,key,operation)=>slash.executeTavernSlashScript(source,{[key]:operation,notice:noop,getVariables:()=>({})});
const swipeMessage=()=>({...msg('swipe','assistant','Current edit'),candidateReplies:['Original reply','Current edit','Other option'],activeCandidateIndex:1,
 thinking:'Current think',images:['https://example.invalid/current.png'],swipeInfo:[{thinking:'Original think',images:[pic]}, {thinking:'Current think'}, {pinned:true}],
 editHistory:[{content:'Original reply',editedAt:1700000000001}]});

test('/newchat reports cancellation and awaits a successful snapshot before responding',async()=>{
 const v=await setup('slash_new',[msg('old','user','Original')]);
 const cancelled=handler('startNewConversation',{...v.scope,confirm:()=>false});
 const res=await runSlash('/newchat','startNewChat',handler('startNewChat',{...v.scope,startNewConversation:cancelled},'prop'));
 assert.match(res.pipe,/未开启/);
 assert.deepEqual(ids(await store.getSessionAsync(v.card.id)),['old']);
 let finish,done=false;
 const waiting=handler('startNewConversation',{...v.scope,saveArchive:()=>new Promise(r=>{finish=r;})});
 const pending=runSlash('/newchat','startNewChat',handler('startNewChat',{...v.scope,startNewConversation:waiting},'prop')).then(r=>{done=true;return r;});
 await tick();assert(!done);assert.equal(typeof finish,'function');
 finish(null);assert.match((await pending).pipe,/未开启/);
 assert.deepEqual(ids(await store.getSessionAsync(v.card.id)),['old']);
 const success=await runSlash('/newchat','startNewChat',handler('startNewChat',v.scope,'prop'));
 assert.match(success.pipe,/已开启/);
 assert.deepEqual(ids(await store.getSessionAsync(v.card.id)),['init_first_mes']);
 console.log('New-chat command: confirmation, save failure and success return distinct, honest outcomes.');
});

test('checkpoint waits for durable save and stores complete text, image and anchor',async()=>{
 const v=await setup('checkpoint',[{...msg('img','user','字'.repeat(35000)+'END!'),images:[pic]}]);
 const checkpoint=handler('createCheckpoint',v.scope,'prop');
 failKey='ycy_tavern_archives_'+v.card.id;
 try{
  const failed=await runSlash('/checkpoint failed','createCheckpoint',checkpoint);
  assert.match(failed.pipe,/未保存/);
  assert.equal((await store.getChatArchivesAsync(v.card.id)).length,0);
 }finally{failKey='';}
 const result=await runSlash('/checkpoint audit','createCheckpoint',checkpoint);
 assert.match(result.pipe,/已保存检查点/);
 const [arch]=await store.getChatArchivesAsync(v.card.id);
 assert.equal(arch.messages[0].content.length,35004);
 assert.deepEqual(arch.messages[0].images,[pic]);
 assert.equal(arch.sourceMessageId,'img');
 assert.equal(arch.messageStorage,'full');
 assert.deepEqual(ids(await store.getSessionAsync(v.card.id)),['img']);
 console.log('Checkpoint: failed writes report failure; successful write retains 35,004 chars, local image and anchor.');
});

test('undo retains the newer swipe and activates the old reply with its own metadata',async()=>{
 const v=await setup('undo_variants',[swipeMessage()]);
 const undo=handler('handleUndoMessageEdit',v.scope);
 failKey='ycy_tavern_chat_'+v.card.id;
 try{
  await undo('swipe');
  assert.equal(v.shown,undefined);
  assert.equal((await store.getSessionAsync(v.card.id))[0].activeCandidateIndex,1);
  assert.match(v.notice,/撤销未能保存/);
 }finally{failKey='';}
 await undo('swipe');
 const [r]=await store.getSessionAsync(v.card.id);
 assert.deepEqual(r.candidateReplies,['Original reply','Current edit','Other option']);
 assert.equal(r.activeCandidateIndex,0);
 assert.equal(r.content,'Original reply');
 assert.equal(r.thinking,'Original think');
 assert.deepEqual(r.images,[pic]);
 const newer=swipe.activateTavernSwipe(r,1);
 assert.equal(newer.thinking,'Current think');
 assert.deepEqual(newer.images,['https://example.invalid/current.png']);
 assert.equal(r.editHistory,undefined);
 console.log('Undo: selects original text, image and thinking while retaining the newer candidate.');
});

test('single delete and all truncation entry points change UI only after persistence',async()=>{
 for(const [f,target,expected] of [['deleteMessage','middle',['first','tail']],['truncateFromMessage','middle',['first']],
   ['handleCutFromIndex',1,['first']],['handleDeleteRecentMessages',2,['first']]]){
  const v=await setup('rm_'+f,[msg('first','assistant','Beginning'),msg('middle','user','Discard?'),msg('tail','assistant','End')]);
  const perform=handler(f,{...v.scope,messages:v.refs.messagesRef.current});
  failKey='ycy_tavern_chat_'+v.card.id;
  try{
   await perform(target);
   assert.equal(v.shown,undefined);
   assert.match(v.notice,/删除未能保存/);
   assert.deepEqual(ids(await store.getSessionAsync(v.card.id)),['first','middle','tail']);
  }finally{failKey='';}
  await perform(target);
  assert.deepEqual(ids(v.shown),expected);
  assert.deepEqual(ids(await store.getSessionAsync(v.card.id)),expected);
 }
 console.log('Deletion and truncation: four paths keep original history after quota failure and commit on retry.');
});

test('swipe removal uses recovery backup and fails honestly in both commands',async()=>{
 const v=await setup('drop_swipe',[swipeMessage()]);
 const rows=()=>store.getSessionAsync(v.card.id);
 const remove=handler('deleteCurrentSwipe',v.scope,'prop');
 const grid=handler('onDeleteSwipe',v.scope,'jsx');
 failKey='ycy_tavern_auto_backups_'+v.card.id;
 try{
  await grid('swipe',1);await tick();
  assert.equal(v.shown,undefined);
  assert.equal((await rows())[0].candidateReplies.length,3);
  assert.match(v.notice,/未删除/);
 }finally{failKey='';}
 failKey='ycy_tavern_chat_'+v.card.id;
 try{
  for(const command of ['/swipe-del','/delswipe']){
   const denied=await runSlash(command,'deleteCurrentSwipe',remove);
   assert.match(denied.pipe,/候选未删除/);
  }
  assert.equal(v.shown,undefined);
  assert.equal((await rows())[0].candidateReplies.length,3);
 }finally{failKey='';}
 assert.match((await runSlash('/delswipe','deleteCurrentSwipe',remove)).pipe,/已删除/);
 assert.equal((await rows())[0].candidateReplies.length,2);
 assert(backs.loadTavernAutoBackups(v.card.id).some(a=>a.messages[0].candidateReplies.length===3));
 console.log('Candidates: backup and disk failures retain variants; successful slash deletion leaves a recovery snapshot.');
});

test('swipe fork persists full selected variant and the independent branch snapshot',async()=>{
 const v=await setup('swipe_branch',[{...swipeMessage(),candidateReplies:['字'.repeat(35000)+'END!','Current edit','Other option']}]);
 const originalId=v.refs.branchLibraryRef.current.activeSessionId;
 handler('onBranchFromSwipe',v.scope,'jsx')('swipe',0);
 await tick();
 const [arch]=await store.getChatArchivesAsync(v.card.id);
 assert.equal(arch.messages[0].content.length,35004);
 assert.deepEqual(arch.messages[0].images,[pic]);
 assert.equal(arch.messages[0].thinking,'Original think');
 assert(arch.branchMemory?.sessionId);
 assert.notEqual(arch.branchMemory.sessionId,originalId);
 assert.equal(arch.sourceMessageId,'swipe');
 assert.equal(v.refs.branchLibraryRef.current.activeSessionId,originalId);
 assert.equal((await store.getSessionAsync(v.card.id))[0].content,'Current edit');
 console.log('Swipe fork: separately archived full text, local image and branch identity; current chat unchanged.');
});
test.after(()=>assert.equal(requests,0));

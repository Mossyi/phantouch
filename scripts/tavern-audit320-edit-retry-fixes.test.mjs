
import test from 'node:test';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const fs=require('node:fs'),p=require('node:path'),assert=require('node:assert/strict'),req=createRequire(p.resolve('package.json'));
const {buildSync}=req('esbuild'),ts=req('typescript');
const modules={data:'tavernData',branch:'tavernBranchMemory',ed:'tavernMessageEditHistory',memory:'tavernMemory',backs:'tavernChatBackups'};
const {outputFiles:[out]}=buildSync({stdin:{contents:Object.entries(modules).map(([key,file])=>'export * as '+key+' from "./src/core/tavern/'+file+'.ts";').join('\n'),resolveDir:process.cwd(),loader:'ts'},platform:'node',bundle:true,format:'cjs',write:false,logLevel:'error'});
const m={exports:{}};new Function('require','module','exports',out.text)(req,m,m.exports);const {data,branch,ed,memory,backs}=m.exports;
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


const messageId='u_retry';
const originalText='原来的玩家消息';
const editedText='重新编辑的玩家消息';
const errorRow=(type)=>msg(type+'_1700000000000_a1b2c','assistant','（酒馆连接异常：请求中断）');
const partialRow=msg('msg_partial_1700000000000_a1b2c','assistant','已接收的正文\n\n（⚠️ 以上内容在生成中断前已接收）');
async function fixture(id,tail,fill=true) {
 const v=await setup(id,[msg('initial','assistant','你好'),msg(messageId,'user',originalText),...tail]);
 const originalSession=v.refs.branchLibraryRef.current.activeSessionId;
 if(fill){
  const docs=Array.from({length:data.MAX_TAVERN_CHAT_ARCHIVES},(_,i)=>({
    id:'archive_existing_'+i, cardId:id,title:'Existing '+i,kind:'save',createdAt:1700000000000+i,updatedAt:1700000000000+i,
    messages:[msg('existing_'+i,'user','保留手动存档 '+i)],
  }));
  assert.equal(await store.replaceChatArchivesFromSyncAsync(id,docs),true);
 }
 const before=await store.getChatArchivesAsync(id);
 const runs=[];
 let closed=false,archiveAttempts=0,backupAttempts=0;
 const edit=handler('commitMessageEdit',{
  ...v.scope,editingMessage:{id:messageId,content:editedText},groupParticipants:v.scope.activeCard?[v.scope.activeCard]:[],
  saveArchive:async(...args)=>{archiveAttempts++;return v.scope.saveArchive(...args);},
  recordAutoBackupBeforeMutation:async(...args)=>{backupAttempts++;return v.scope.recordAutoBackupBeforeMutation(...args);},
  setEditingMessage:next=>{closed=(typeof next==='function'?next({id:messageId,content:editedText}):next)===null;},
  appendSafeSceneReplies:async(history)=>{
   const persisted=await store.getSessionAsync(id);
   runs.push({id:v.refs.branchLibraryRef.current.activeSessionId,rows:history.map(m=>m.content),persisted:persisted.map(m=>m.content)});
  },
 });
 return {...v,edit,originalSession,before,runs,closed:()=>closed,archiveAttempts:()=>archiveAttempts,backupAttempts:()=>backupAttempts,notice:()=>v.notice};
}
for(const [variant,errorPrefix] of [['group-or-retry','scene_error'],['single','msg_err']]){
 test('latest failed '+variant+' turn commits in place and retries despite a full archive library',async()=>{
  const v=await fixture('retry_'+variant,[errorRow(errorPrefix)]);
  await v.edit();
  assert.deepEqual({runs:v.runs,archived:v.archiveAttempts(),backup:v.backupAttempts(),callsToNetwork:requests},{
   runs:[{id:v.originalSession,rows:['你好',editedText],persisted:['你好',editedText]}],archived:0,backup:0,callsToNetwork:0});
  assert.deepEqual(await store.getChatArchivesAsync(v.card.id),v.before);
  assert.deepEqual((await store.getSessionAsync(v.card.id)).find(m=>m.id===messageId).editHistory.map(x=>x.content),[originalText]);
 });
}
test('interrupted stream with partial text retries without consuming an archive slot and preserves the exact original in a durable backup',async()=>{
 const v=await fixture('retry_partial',[partialRow,errorRow('msg_err')]);
 await v.edit();
 const [backup]=backs.loadTavernAutoBackups(v.card.id);
 assert.deepEqual({runs:v.runs,archived:v.archiveAttempts(),backup:v.backupAttempts(),backupSession:backup?.sessionId,partial:backup?.messages[2]?.content},{
  runs:[{id:v.originalSession,rows:['你好',editedText],persisted:['你好',editedText]}],archived:0,backup:1,
  backupSession:v.originalSession,partial:partialRow.content});
 assert.deepEqual(await store.getChatArchivesAsync(v.card.id),v.before);
});
test('interrupted stream keeps its original partial and does not send if durable backup cannot be written',async()=>{
 const v=await fixture('retry_backup_failed',[partialRow,errorRow('msg_err')]);
 failKey='ycy_tavern_auto_backups_'+v.card.id;
 try {await v.edit();}finally{failKey='';}
 assert.deepEqual(v.runs,[]);
 assert.equal(v.refs.branchLibraryRef.current.activeSessionId,v.originalSession);
 assert.equal((await store.getSessionAsync(v.card.id))[2].content,partialRow.content);
 assert.match(v.notice(),/未能保存中断回复备份/);
});
test('rewriting a turn that already has a genuine reply still creates a durable new branch and a full original archive',async()=>{
 const real=msg('scene_reply_001','assistant','已完成的回复');
 const v=await fixture('retry_preserve_success',[real],false);
 await v.edit();
 assert.equal(v.archiveAttempts(),1);
 assert.equal(v.backupAttempts(),0);
 assert.equal(v.runs.length,1);
 assert.notEqual(v.runs[0].id,v.originalSession);
 const [archive]=await store.getChatArchivesAsync(v.card.id);
 assert.equal(archive.messageStorage,'full');
 assert.equal(archive.messages[2].content,real.content);
});
test('durable conversation commit failure never starts a second generation',async()=>{
 const v=await fixture('retry_commit_failed',[errorRow('msg_err')]);
 failKey='ycy_tavern_chat_'+v.card.id;
 try {await v.edit();}finally{failKey='';}
 assert.equal(v.runs.length,0);
 assert.equal(v.refs.branchLibraryRef.current.activeSessionId,v.originalSession);
 assert.equal((await store.getSessionAsync(v.card.id))[1].content,originalText);
 assert.match(v.notice(),/未能保存/);
});

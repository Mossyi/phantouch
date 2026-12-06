
import test from 'node:test';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const fs=require('node:fs'),p=require('node:path'),assert=require('node:assert/strict'),req=createRequire(p.resolve('package.json'));
const {buildSync}=req('esbuild'),ts=req('typescript');
const modules={data:'tavernData',branch:'tavernBranchMemory',ed:'tavernMessageEditHistory',memory:'tavernMemory',backs:'tavernChatBackups',envelope:'immersiveEnvelope'};
const {outputFiles:[out]}=buildSync({stdin:{contents:Object.entries(modules).map(([key,file])=>'export * as '+key+' from "./src/core/tavern/'+file+'.ts";').join('\n'),resolveDir:process.cwd(),loader:'ts'},platform:'node',bundle:true,format:'cjs',write:false,logLevel:'error'});
const m={exports:{}};new Function('require','module','exports',out.text)(req,m,m.exports);const {data,branch,ed,memory,backs,envelope}=m.exports;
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
 scope.recordAutoBackupBeforeMutation=handler('recordAutoBackupBeforeMutation',{...scope,useCallback:fn=>fn,
   saveTavernAutoBackupAsync:backs.saveTavernAutoBackupAsync,loadTavernAutoBackups:backs.loadTavernAutoBackups,setAutoBackups:noop});
 scope.saveArchive=handler('saveArchive',scope);
 scope.commitActiveConversation=handler('commitActiveConversation',scope);
 if(chat.includes('const captureHistoryWrite ='))scope.captureHistoryWrite=handler('captureHistoryWrite',scope);
 return {scope,refs,get spoken(){return spoken;},get shown(){return shown;},get notice(){return notice;}};
}
async function setup(id,rows,opening){const card=cardFor(id);assert(await store.saveSessionAsync(card.id,rows));return Object.assign(make(card,await store.getSessionAsync(card.id),opening),{card});}



const u='retry_user';
const initial=msg('init_first_mes','assistant','Greeting');
const input=msg(u,'user','Original prompt');
const complete=msg('scene_reply_1700000000010_a','assistant','First group member did reply');
const err=msg('scene_error_1700000000020_b','assistant','（多人酒馆连接异常：第二位成员请求失败）');
const draftText='Edited prompt';
async function retry(id,{fill=false, rows=[initial,input,complete,err], throwArchive=false, failArchive=false, failBackup=false, failCommit=false, inMemory=false}={}){
 const v=await setup(id,rows);
 if(inMemory) v.refs.messagesRef.current=rows;
 const source=v.refs.messagesRef.current;
 const originalSession=v.refs.branchLibraryRef.current.activeSessionId;
 if(fill){
  const archives=Array.from({length:data.MAX_TAVERN_CHAT_ARCHIVES},(_,i)=>({
    id:'saved_'+i,title:'Saved '+i,cardId:id,kind:'save',createdAt:1700000000000+i,updatedAt:1700000000000+i,
    messages:[msg('prev_'+i,'user','Original archive '+i)],
  }));
  assert.equal(await store.replaceChatArchivesFromSyncAsync(id,archives),true);
 }
 const before=await store.getChatArchivesAsync(id), runs=[], prompts=[];
 let editing={id:u,content:draftText},backupAttempts=0,archiveAttempts=0;
 const h=handler('commitMessageEdit',{
   ...v.scope,editingMessage:editing,groupParticipants:[v.card],isTavernGenerationNotice:memory.isTavernGenerationNotice,
   window:{confirm:note=>{prompts.push(note);return true;}},
   saveArchive:async(...args)=>{archiveAttempts++;if(throwArchive) throw Error('fixture archive unavailable');return v.scope.saveArchive(...args);},
   recordAutoBackupBeforeMutation:async(...args)=>{backupAttempts++;return v.scope.recordAutoBackupBeforeMutation(...args);},
   setEditingMessage:update=>{editing=typeof update==='function'?update(editing):update;},
   appendSafeSceneReplies:async history=>{const onDisk=await store.getSessionAsync(id);runs.push({input:history.map(m=>m.content),saved:onDisk.map(m=>m.content),branchId:v.refs.branchLibraryRef.current.activeSessionId});},
 });
 failKey=failBackup?'ycy_tavern_auto_backups_'+id:failCommit?'ycy_tavern_chat_'+id:failArchive?'ycy_tavern_archives_'+id:'';
 let thrown;
 try{await h();}catch(e){thrown=e.message;}finally{failKey='';}
 const [backup]=await backs.loadTavernAutoBackupsAsync(id);
 return {archiveAttempts,backupAttempts,before,after:await store.getChatArchivesAsync(id),runs,prompts,editing,backup,source,
  originalSession,actual:await store.getSessionAsync(id),notice:v.notice,thrown};
}

const empty = msg('msg_1700000000030_z','assistant','（角色暂时没有说话。）');

function expectResend(result, {archiveCalls = 0, savedContents} = {}) {
 assert.equal(result.thrown, undefined);
 assert.equal(result.archiveAttempts, archiveCalls);
 assert.equal(result.backupAttempts,1);
 assert.equal(result.prompts.length,0);
 assert.equal(result.editing,null);
 assert.deepEqual(result.after,result.before);
 assert.deepEqual(result.runs,[{input:['Greeting',draftText],saved:['Greeting',draftText],branchId:result.originalSession}]);
 assert.equal(result.backup.sessionId,result.originalSession);
 assert.equal(result.backup.branchMemory?.sessionId,result.originalSession);
 assert.deepEqual(result.backup.messages.map(m=>m.content),savedContents ?? result.source.map(m=>m.content));
 assert.equal(requests,0);
}

test('empty successful-looking provider response can edit-and-retry with a full archive library',async()=>{
 const result=await retry('no_reply_plain',{fill:true,rows:[initial,input,empty]});
 expectResend(result);
});

test('the same empty response in a persisted immersion envelope is retriable',async()=>{
 const decorated={...empty,id:'scene_reply_1700000000030_z',content:envelope.composeImmersiveEnvelope(empty.content,{status:{location:'Desk'}})};
 assert.equal(envelope.immersiveBodyText(decorated.content),empty.content);
 const result=await retry('no_reply_immersive',{fill:true,rows:[initial,input,decorated],inMemory:true});
 expectResend(result);
});

test('an ordinary archive being full or refusing the write routes the latest edit through an exact recovery snapshot',async()=>{
 const result=await retry('edit_at_limit',{fill:true,rows:[initial,input,complete]});
 expectResend(result,{archiveCalls:1});
 const quota=await retry('edit_archive_failed',{failArchive:true,rows:[initial,input,complete]});
 expectResend(quota,{archiveCalls:1});
});

test('an overlong transient failure notice does not block preserving the actual original transcript',async()=>{
 const longNotice={...err,content:'（多人酒馆连接异常：'+'z'.repeat(210_000)+'）'};
 const result=await retry('huge_diagnostic',{rows:[initial,input,complete,longNotice],inMemory:true});
 expectResend(result,{savedContents:[initial.content,input.content,complete.content]});
});

test('if the recovery snapshot also fails, no original message is replaced and no retry is sent',async()=>{
 const result=await retry('archive_then_rollback_failed',{fill:true,failBackup:true,rows:[initial,input,complete]});
 assert.equal(result.thrown,undefined);
 assert.equal(result.backupAttempts,1);
 assert.equal(result.runs.length,0);
 assert.equal(result.editing.content,draftText);
 assert.deepEqual(result.after,result.before);
 assert.deepEqual(result.actual.map(x=>x.content),result.source.map(x=>x.content));
 assert.match(result.notice,/原对话和修改文字已保留/);
});

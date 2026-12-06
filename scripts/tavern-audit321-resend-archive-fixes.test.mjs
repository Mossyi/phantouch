
import test from 'node:test';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const fs=require('node:fs'),p=require('node:path'),assert=require('node:assert/strict'),req=createRequire(p.resolve('package.json'));
const {buildSync}=req('esbuild'),ts=req('typescript');
const modules={data:'tavernData',branch:'tavernBranchMemory',ed:'tavernMessageEditHistory',memory:'tavernMemory',backs:'tavernChatBackups',jsonl:'tavernJsonl'};
const {outputFiles:[out]}=buildSync({stdin:{contents:Object.entries(modules).map(([key,file])=>'export * as '+key+' from "./src/core/tavern/'+file+'.ts";').join('\n'),resolveDir:process.cwd(),loader:'ts'},platform:'node',bundle:true,format:'cjs',write:false,logLevel:'error'});
const m={exports:{}};new Function('require','module','exports',out.text)(req,m,m.exports);const {data,branch,ed,memory,backs,jsonl}=m.exports;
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



const u='retry_user';
const initial=msg('init_first_mes','assistant','Greeting');
const input=msg(u,'user','Original prompt');
const complete=msg('scene_reply_1700000000010_a','assistant','First group member did reply');
const err=msg('scene_error_1700000000020_b','assistant','（多人酒馆连接异常：第二位成员请求失败）');
const draftText='Edited prompt';
async function retry(id,{fill=false, rows=[initial,input,complete,err], throwArchive=false, failBackup=false, failCommit=false, inMemory=false}={}){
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
   ...v.scope,editingMessage:editing,groupParticipants:[v.card],
   window:{confirm:note=>{prompts.push(note);return true;}},
   saveArchive:async(...args)=>{archiveAttempts++;if(throwArchive) throw Error('fixture archive unavailable');return v.scope.saveArchive(...args);},
   recordAutoBackupBeforeMutation:async(...args)=>{backupAttempts++;return v.scope.recordAutoBackupBeforeMutation(...args);},
   setEditingMessage:update=>{editing=typeof update==='function'?update(editing):update;},
   appendSafeSceneReplies:async history=>{const onDisk=await store.getSessionAsync(id);runs.push({input:history.map(m=>m.content),saved:onDisk.map(m=>m.content),branchId:v.refs.branchLibraryRef.current.activeSessionId});},
 });
 failKey=failBackup?'ycy_tavern_auto_backups_'+id:failCommit?'ycy_tavern_chat_'+id:'';
 let thrown;
 try{await h();}catch(e){thrown=e.message;}finally{failKey='';}
 const [backup]=await backs.loadTavernAutoBackupsAsync(id);
 return {archiveAttempts,backupAttempts,before,after:await store.getChatArchivesAsync(id),runs,prompts,editing,backup,source,
  originalSession,actual:await store.getSessionAsync(id),notice:v.notice,thrown};
}
test('group generates one real reply then fails: full archive library no longer blocks edit and resend',async()=>{
 const a=await retry('retry_group_partial_success',{fill:true});
 assert.deepEqual({runs:a.runs,archiveAttempts:a.archiveAttempts,backupAttempts:a.backupAttempts,editing:a.editing},
  {runs:[{input:['Greeting',draftText],saved:['Greeting',draftText],branchId:a.originalSession}],archiveAttempts:0,backupAttempts:1,editing:null});
 assert.equal(a.prompts.length,0);
 assert.deepEqual(a.after,a.before);
 assert.equal(backs.canRestoreTavernAutoBackupInPlace(a.backup,'retry_group_partial_success',a.originalSession),true);
 assert.deepEqual(a.backup.messages.map(m=>[m.id,m.content]),a.source.map(m=>[m.id,m.content]));
 assert.equal(requests,0);
});
test('a rejected archive for a successfully completed turn leaves the original and reports the write failure',async()=>{
 const a=await retry('retry_throwing_archive',{rows:[initial,input,complete],throwArchive:true});
 assert.deepEqual({thrown:a.thrown,prompts:a.prompts.length,backups:a.backupAttempts,sent:a.runs.length},
  {thrown:undefined,prompts:0,backups:0,sent:0});
 assert.match(a.notice,/本地存档写入失败/);
 assert.deepEqual(a.actual.map(m=>m.content),[initial.content,input.content,complete.content]);
});
test('failed retry snapshot or conversation commit never drops dialogue or sends a request',async()=>{
 const b=await retry('retry_backup_unavailable',{fill:true,failBackup:true});
 const c=await retry('retry_commit_unavailable',{fill:true,failCommit:true});
 for (const item of [b,c]){
  assert.deepEqual(item.runs,[]);assert.notEqual(item.editing,null);
  assert.deepEqual(item.actual.map(x=>x.content),[initial.content,input.content,complete.content,err.content]);
  assert.deepEqual(item.before,item.after);
 }
 assert.deepEqual([b.prompts.length,c.prompts.length,b.backupAttempts,c.backupAttempts],[0,0,1,1]);
 assert.match(b.notice,/原对话和修改文字已保留/);
 assert.match(c.notice,/编辑未能保存/);
});
test('a saved mainline still creates a separate narrative fork without fallback confirmation',async()=>{
 const a=await retry('retry_archive_available',{rows:[initial,input,complete]});
 assert.equal(a.prompts.length,0);
 assert.equal(a.backupAttempts,0); assert.equal(a.runs.length,1);
 assert.notEqual(a.runs[0].branchId,a.originalSession);
 assert.equal(a.after[0].messages[2].content,complete.content);
});
test('two image attachments keep an empty first caption on storage, JSONL roundtrip and edit/resend',async()=>{
 const imgA='data:image/png;base64,YQ==',imgB='data:image/png;base64,Yg==';
 const live={...input,images:[imgA,imgB],imageCaptions:['','Only the second attachment has a caption']};
 const rows=[initial,live,complete];
 const a=await retry('retry_sparse_captions',{rows,inMemory:true});
 const reimport=jsonl.parseSillyTavernJsonl(jsonl.exportSillyTavernJsonl({id:'dummy',name:'Actor'},'Player',[live]));
 assert.deepEqual({runs:a.runs.length,archived:a.after[0]?.messages[1]?.imageCaptions,stored:a.actual[1]?.imageCaptions,
  jsonl:reimport.messages?.[0]?.imageCaptions}, {runs:1,archived:live.imageCaptions,stored:live.imageCaptions,jsonl:live.imageCaptions});
 assert.deepEqual(a.actual[1].images,[imgA,imgB]);
});
test('duplicate or blank openings no longer make valid current history impossible to archive',async()=>{
 const scope={TavernStore:data.TavernStore,expandTavernMacros:s=>s,deduceTavernEmotion:()=>({emotion:'neutral'})};
 const makeGreeting=handler('buildInitialGreetingMessage',scope);
 const character={id:'retry_greetings',name:'Actor',firstMessage:'Opening',alternateGreetings:['Opening',' ', 'Another opening']};
 const greeting=makeGreeting(character,'Player');
 const hydrated=handler('enrichInitialGreetingCandidates',scope)([msg('init_first_mes','assistant','Opening')],character,'Player');
 const fresh=handler('[messages, setMessages]',{
  buildInitialGreetingMessage:makeGreeting,activeCard:{id:'blank',name:'No greeting',firstMessage:'   '},
  store:{getSession:()=>null,getTavernModelConfig:()=>({})},useState:factory=>factory(),
 });
 assert.deepEqual({options:greeting.candidateReplies,restored:hydrated[0].candidateReplies,fresh},
   {options:['Opening','Another opening'],restored:['Opening','Another opening'],fresh:[]});
 const a=await retry('retry_greeting_with_edits',{rows:[greeting,input,complete,err],inMemory:true});
 assert.equal(a.runs.length,1);
});

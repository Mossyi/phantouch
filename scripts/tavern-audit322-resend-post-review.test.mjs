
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





const player=msg('u','user','Original text');
const reply=msg('r','assistant','Complete reply');
const broken=msg('scene_error_2_b','assistant','（多人酒馆连接异常：offline）');
const prim=()=>[msg('g','assistant','Hello'),player];
test('an edited prompt erased by its text rules is stopped before any historical archive is created',async()=>{
 const v=await setup('edit_ruled_empty',[...prim(),reply]);
 let archiveAttempts=0;const notes=[];
 const edit=handler('commitMessageEdit',{
  ...v.scope, applyStRegexScripts:()=> '  ',editingMessage:{id:player.id,content:'remove me'},
  saveArchive:async(...args)=>{archiveAttempts++;return v.scope.saveArchive(...args);},
 });
 await edit(x=>notes.push(x));
 assert.deepEqual({archives:archiveAttempts,attempts:v.spoken,notes},{archives:0,attempts:0,notes:['文本规则处理后的消息为空，未重发。原对话和修改文字已保留。']});
 assert.equal((await store.getChatArchivesAsync(v.card.id)).length,0);
 assert.equal((await store.getSessionAsync(v.card.id)).at(-1).content,reply.content);
});
test('an already running request is reported in the edit sheet rather than silently ignoring the tap',async()=>{
 const v=await setup('edit_still_generating',prim());
 const notes=[];v.refs.isLoadingRef.current=true;
 await handler('commitMessageEdit',{...v.scope,editingMessage:{id:player.id,content:'edited'}})(text=>notes.push(text));
 assert.equal(v.spoken,0);
 assert.match(notes[0]||'',/回复仍在生成/);
});
test('the grouped request records the member whose generation failed, not the host',async()=>{
 const host={id:'host',name:'Host'}, member={id:'member',name:'Member'}, v=await setup('edit_group_failure',prim());
 v.scope.activeCard={...v.card,id:host.id};
 const refs={...v.refs,activeCardIdRef:{current:host.id},branchLibraryRef:{current:null}};
 const writes=[], attempts=[];
 await handler('appendSafeSceneReplies',{
  ...v.scope,...refs, isGroupScene:true, groupParticipants:[host,member],
  store:{getGenerationConfig:()=>({}),saveSessionAsync:(_id,rows)=>{writes.push(rows);},touchCardLastChatted:noop},
  prepareSceneEcosystemContext:(_who,rows)=>({cleanedHistory:rows,depthEntries:[],currentVariables:{}}),
  immersiveHistoryText:x=>x,buildTavernDataBankContext:()=>({}),resolveSpeakerModelConfig:()=>undefined,
  generateSafeSceneReply:async(who)=>{attempts.push(who.id);if(who.id===member.id)throw new Error('offline fixture');return 'First member reply';},
  deduceTavernEmotion:()=>({emotion:'neutral'}),setActiveCustomExpressionTag:noop,
  applyMvuVariableUpdates:()=>({changedKeys:[]}),createMessageId:prefix=>prefix+'_123_ab',
  BountyQuestEngine:{getInstance:()=>({incrementProgress:noop})},maybeAutoUpdateMemory:noop,autoSpeakTavernReplies:noop,
 })(refs.messagesRef.current,[host,member]);
 assert.deepEqual(attempts,[host.id,member.id]);
 assert.deepEqual(writes.at(-1).slice(-2).map(row=>[row.id,row.speakerCardId]),[['scene_reply_123_ab',host.id],['scene_error_123_ab',member.id]]);
});
test('editing and retrying a group with every participant muted neither sends nor changes the transcript',async()=>{
 const v=await setup('edit_group_all_muted',[...prim(),broken]);
 const actors=[v.card,{id:'other',name:'Other'}], notes=[], runs=[];
 const edit=handler('commitMessageEdit',{...v.scope,isGroupScene:true,groupParticipants:actors,mutedGroupIds:actors.map(x=>x.id),
  editingMessage:{id:player.id,content:'edited'},appendSafeSceneReplies:async(_history,speakers)=>runs.push(speakers.map(x=>x.id))});
 await edit(x=>notes.push(x));
 assert.deepEqual(runs,[]);
 assert.match(notes[0]||'',/所有成员已静音/);
 assert.equal((await store.getSessionAsync(v.card.id))[1].content,player.content);
});
test('the retry recovery snapshot restores the original branch variables along with the original messages',async()=>{
 const v=await setup('edit_restore_branch_fields',[...prim(),reply,broken]);
 const previous=branch.setActiveSessionVariables(v.refs.branchLibraryRef.current,{case_value:'old'});
 v.refs.branchLibraryRef.current=previous;
 const save=handler('recordAutoBackupBeforeMutation',{...v.scope,useCallback:fn=>fn,archiveBranchSnapshot:branch.archiveBranchSnapshot,
  saveTavernAutoBackupAsync:backs.saveTavernAutoBackupAsync,loadTavernAutoBackups:backs.loadTavernAutoBackups,setAutoBackups:noop});
 assert.equal(await save('retry backup',v.refs.messagesRef.current,true),true);
 const [backup]=await backs.loadTavernAutoBackupsAsync(v.card.id);
 const latest=branch.setActiveSessionVariables(previous,{case_value:'new',extra:'dialogue state'});
 v.refs.branchLibraryRef.current=latest;
 const cb=handler('handleRestoreAutoBackup',{...v.scope, restoreBranchSnapshot:branch.restoreBranchSnapshot,
  recordAutoBackupBeforeMutation:save,canRestoreTavernAutoBackupInPlace:backs.canRestoreTavernAutoBackupInPlace});
 assert.equal(await cb(backup),true);
 assert.deepEqual(branch.activeBranchSession(v.refs.branchLibraryRef.current).variables,{case_value:'old'});
 assert.equal(v.refs.branchLibraryRef.current.activeSessionId,previous.activeSessionId);
 assert.equal(backup.branchMemory?.variables?.case_value,'old');
 assert.equal((await store.getSessionAsync(v.card.id)).at(-1).id,broken.id);
});

import test from 'node:test';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const fs=require('node:fs'),p=require('node:path'),assert=require('node:assert/strict'),req=require('node:module').createRequire(p.resolve('package.json'));
const {buildSync}=req('esbuild'),ts=req('typescript');
const mods={data:'tavernData',branches:'tavernBranchMemory',gen:'tavernGeneration',texts:'tavernTextSanitizer',merge:'tavernMessageSplitMerge',jail:'tavernJailbreak',tr:'tavernTranslator',backs:'tavernChatBackups',swipe:'tavernSwipeGallery',draft:'tavernInputDrafts',env:'immersiveEnvelope'};
const {outputFiles:[out]}=buildSync({stdin:{contents:Object.entries(mods).map(([key,file])=>'export * as '+key+' from "./src/core/tavern/'+file+'.ts";').join('\n'),resolveDir:process.cwd(),loader:'ts'},platform:'node',bundle:true,format:'cjs',write:false,logLevel:'error'});
const m={exports:{}};new Function('require','module','exports',out.text)(req,m,m.exports);
const {data,branches,gen,texts,merge,jail,tr,backs,swipe,draft,env}=m.exports;
const chat=(fs.readFileSync('src/components/tavern/TavernChatTab.tsx','utf8') + '\n' + fs.readFileSync('src/components/tavern/TavernChatModalsHost.tsx','utf8')),api=(fs.readFileSync('src/components/tavern/TavernApiTab.tsx','utf8') + '\n' + fs.readFileSync('src/components/tavern/TavernApiAdvancedModelSection.tsx','utf8'));
const transpile=code=>ts.transpileModule(code,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
function execute(code,scope){return new Function(...Object.keys(scope),transpile(code))(...Object.values(scope));}
function handler(src,name,scope,jsx=false){
 const tree=ts.createSourceFile('probe.tsx',src,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);let expr;
 function visit(node){
  if(!expr&&jsx&&ts.isJsxAttribute(node)&&node.name.getText(tree)===name&&ts.isJsxExpression(node.initializer))expr=node.initializer.expression;
  if(!expr&&!jsx&&ts.isVariableDeclaration(node)&&node.name.getText(tree)===name)expr=node.initializer;
  if(!expr)node.forEachChild(visit);
 }
 visit(tree);assert(expr,name);
 return execute('const handler = '+expr.getText(tree)+';\nreturn handler;',scope);
}
let unexpectedRequests=0;
globalThis.fetch=()=>{unexpectedRequests++;throw Error('Fixture cannot use the network');};
const storage=new Map();
globalThis.localStorage={get length(){return storage.size;},key:i=>[...storage.keys()][i]??null,getItem:key=>storage.get(key)??null,setItem:(key,v)=>{storage.set(key,String(v));},removeItem:key=>{storage.delete(key);}};
const store=data.TavernStore.getInstance();
const card={id:'audit_followup',name:'Fixture',source:'imported_json'};
const msg=(id,role,content)=>({id,role,content,timestamp:1700000000000});
const noop=()=>{};

const wav = {id:'audio_a',name:'fixture.wav',mimeType:'audio/wav',format:'wav',dataUrl:'data:audio/wav;base64,YQ=='};
const sceneScope=(provider, captures, response, generation={},presetStops=[])=>{
 class FakeClient{
  constructor(_config,options){captures.options=options.generation;}
  async sendMessage(rows){captures.rows=rows;return {reply:response};}
 }
 return {activeCard:card,store:{
  getTavernModelConfig:()=>({provider,model:'fixture',userName:'User'}),
  getGenerationConfig:()=>generation,
 },
 resolveCardGenerationConfig:x=>x,memoryState:{},loadTavernTextRules:()=>[],applyTavernTextRules:x=>({text:x}),immersiveHistoryText:x=>x,
 buildSafeScenePrompt:()=>'',resolveTavernDebugSystemPrompt:x=>({prompt:x}),loadTavernJailbreakConfig:()=>({}),llmConfig:{model:'fixture'},
 estimateTavernJailbreakReserveTokens:()=>0,buildSafeSceneMarkerSlots:()=>({}),getActivePresetNudgePrompts:()=>({}),
 buildBudgetedHistory:x=>x,compileTavernJailbreakPayload:opts=>({systemPrompt:'neutral',messages:opts.messages,stopStrings:presetStops}),
 fitCompiledTavernRequest:(_prompt,rows)=>({messages:rows,hardOverflow:false}),LLMClient:FakeClient,
 DZMMApiClient:{chatWithCard:async opts=>{captures.options=opts;captures.rows=opts.messages;return response;}},processReplyWithJailbreakPreset:x=>x,
 stitchTavernJailbreakPrefill:x=>x,stripThinkingArtifacts:texts.stripThinkingArtifacts,sanitizeTavernVisibleContent:texts.sanitizeTavernVisibleContent,
 transformImmersiveBody:(text,fn)=>fn(text),expandTavernMacros:x=>x,mergeCustomStoppingStrings:gen.mergeCustomStoppingStrings,applyClientStopStrings:gen.applyClientStopStrings,
 MAX_CLIENT_STOP_STRINGS:gen.MAX_CLIENT_STOP_STRINGS};
};



const tick=()=>new Promise(r=>setImmediate(r));
const ids=rows=>rows.map(m=>m.id);
function scoped(rows, owner=card){
 const lib=branches.migrateLegacyBranchMemory({},rows);
 return {activeCard:owner,activeCardIdRef:{current:owner.id},messagesRef:{current:rows},branchLibraryRef:{current:lib},
   memoryEpochRef:{current:0},branchReadyRef:{current:true},branchCommitBusyRef:{current:false},requestControllerRef:{current:null},isLoadingRef:{current:false},
   isLoading:false,showFeatureNotice:noop,setMessages:noop,setShowArchives:noop,window:{confirm:()=>true}};
}
test('prune requires a successful backup and may never act on the new branch',async()=>{
 const mk=tag=>({...msg('shared','assistant',tag+' active'),candidateReplies:[tag+' active',tag+' discard',tag+' pinned'],activeCandidateIndex:0,swipeInfo:[{}, {}, {pinned:true}]});
 const a=[mk('A')],b=[mk('B')];
 const scope=scoped(a), writes=[], notices=[];
 const apply=async(_lib,rows,valid)=>{assert(valid());writes.push(rows);scope.messagesRef.current=rows;return true;};
 const start=fn=>handler(chat,'onPruneUnpinned',{...scope,recordAutoBackupBeforeMutation:fn,pruneUnpinnedSwipes:swipe.pruneUnpinnedSwipes,
  showFeatureNotice:n=>notices.push(n),setSwipeGridMessageId:noop,commitActiveConversation:apply,store:{saveSessionAsync:async(_id,rows)=>{writes.push(rows);return true;}}},true)('shared');
 start(async()=>false);
 await tick();
 assert.equal(writes.length,0);
 assert.equal(scope.messagesRef.current,a);assert.match(notices.at(-1),/未清理/);
 let unblock;
 start(()=>new Promise(r=>{unblock=r;}));
 scope.messagesRef.current=b;scope.branchLibraryRef.current={...scope.branchLibraryRef.current,activeSessionId:'after'};scope.memoryEpochRef.current++;
 unblock(true);
 await tick();
 assert.equal(writes.length,0);assert.equal(scope.messagesRef.current,b);
 start(async()=>true); await tick();
 assert.equal(writes.length,1); assert.deepEqual(writes[0][0].candidateReplies,['B active','B pinned']);
 console.log('Prune: failed backup and changed scope write 0 times; valid scope keeps active and pinned replies.');
});

test('archive merge validates the real session budget before writing',async()=>{
 store.addCard(card);
 const base=Array.from({length:12},(_,i)=>msg('old_'+i,i%2?'assistant':'user',String.fromCharCode(65+i).repeat(125000)));
 const add=Array.from({length:5},(_,i)=>msg('incoming_'+i,i%2?'assistant':'user','Z'.repeat(30000)));
 assert(await store.saveSessionAsync(card.id,base));
 const old=await store.getSessionAsync(card.id);
 assert.equal(old.length,12);
 const archive=await store.saveChatArchiveAsync(card.id,add,'save','Fixture archive');
 const scope=scoped(old);let writes=0,backups=0,notice='';
 const doSave=async rows=>{writes++;return store.saveSessionAsync(card.id,rows);};
 await handler(chat,'mergeArchiveIntoCurrent',{
   ...scope,showFeatureNotice:x=>{notice=x;},recordAutoBackupBeforeMutation:async()=>{backups++;return true;},
   spliceTavernChatMessages:backs.spliceTavernChatMessages,tavernMessagesFitStorage:data.tavernMessagesFitStorage,
   commitActiveConversation:(_lib,rows,valid)=>{assert(valid());return doSave(rows);},
   store:{saveSessionAsync:(_id,rows)=>doSave(rows)},
 })(archive);
 assert.equal(writes,0);assert.equal(backups,0);
 assert.equal(scope.messagesRef.current,old);
 assert.deepEqual(ids(await store.getSessionAsync(card.id)),ids(old));assert.match(notice,/超出会话存储上限/);
 const small=scoped([msg('existing','user','original text')]);let merged;
 const run=handler(chat,'mergeArchiveIntoCurrent',{
   ...small,recordAutoBackupBeforeMutation:async()=>true,spliceTavernChatMessages:backs.spliceTavernChatMessages,tavernMessagesFitStorage:data.tavernMessagesFitStorage,
   commitActiveConversation:async(_lib,rows,valid)=>{assert(valid());merged=rows;return true;},store,
 });
 await run(archive);
 assert.deepEqual(ids(merged),['existing',...ids(add)]);
 console.log('Archive merge: over-budget append leaves all 12 durable rows; under-budget append succeeds.');
});

test('fork source and child round trip with full text and local images; write failure leaves original',async()=>{
 const owner={...card,id:'fork_audit'};store.addCard(owner);
 const localImage='data:image/png;base64,YQ==';
 const rows=[{...msg('original','user','字'.repeat(35000)+'TAIL'),images:[localImage]},msg('selected','assistant','Child only')];
 assert(await store.saveSessionAsync(owner.id,rows));
 const current=await store.getSessionAsync(owner.id);
 const scope=scoped(current,owner);
 let full,commitCount=0;
 const run=handler(chat,'forkBranchFromMessage',{
  ...scope,activeArchiveId:null,store,archiveBranchSnapshot:branches.archiveBranchSnapshot,forkBranchSession:branches.forkBranchSession,
  recordAutoBackupBeforeMutation:async(reason,history)=>!!(full=await backs.saveTavernAutoBackupAsync(owner.id,reason,history,scope.branchLibraryRef.current.activeSessionId)),
  commitActiveConversation:async(next,history,valid)=>{
    if(!await store.commitConversationSnapshot(owner.id,history,next,valid))return false;
    commitCount++;scope.messagesRef.current=history;scope.branchLibraryRef.current=next;return true;
  },
  setActiveArchiveId:noop,setAssistantMessageMenu:noop,refreshArchives:noop,
 });
 assert.equal(await run(current[0],'Fixture branch',['original']),true);
 const archived=await store.getChatArchivesAsync(owner.id);
 for(const archive of archived){
   assert.equal(archive.messageStorage,'full');
   assert.equal(archive.messages[0].content.length,35004);
   assert.deepEqual(archive.messages[0].images,[localImage]);
 }
 assert(archived.some(a=>a.title.startsWith('原线自动归档')&&a.messages.length===2));
 assert.equal(full.messages[0].content.length,35004);
 const before=scope.messagesRef.current;
 const rejected=handler(chat,'forkBranchFromMessage',{
   ...scope,activeArchiveId:null,store:{saveChatArchiveAsync:async()=>null},recordAutoBackupBeforeMutation:async()=>true,
   archiveBranchSnapshot:branches.archiveBranchSnapshot,commitActiveConversation:async()=>{commitCount++;return true;},
 });
 assert.notEqual(await rejected(before[0]),true);
 assert.equal(commitCount,1);assert.equal(scope.messagesRef.current,before);
 console.log('Fork: parent and child retain 35,004 chars and local image; failed write cannot switch.');
});

test('merging never clips long body, including counting the separator',async()=>{
 const over=[msg('long1','user','a'.repeat(110000)),msg('long2','user','b'.repeat(110000))];
 assert.equal(merge.mergeMessageWithPrevious(over,'long2'),null);
 const boundary=[msg('first','user','a'.repeat(100000)),msg('second','user','b'.repeat(99998))];
 const combined=merge.mergeMessageWithPrevious(boundary,'second');
 assert(combined); assert(await store.saveSessionAsync(card.id,combined.nextMessages));
 assert.equal((await store.getSessionAsync(card.id))[0].content.length,200000);
 assert.equal(merge.mergeMessageWithPrevious(boundary.map(r=>({...r,thinking:'x'.repeat(20000)})),'second'),null);
 console.log('Merge: rejects 220,002 characters; exact 200,000-character body survives reload.');
});

test('draft saves long text and keeps whole volatile draft explicitly when size or quota fails',()=>{
 const text='字'.repeat(12000)+'TAIL';
 assert.equal(draft.saveTavernInputDraft(card.id,'branch1',text),true);
 assert.equal(draft.loadTavernInputDraft(card.id,'branch1'),text);
 const over='X'.repeat(200001)+'end';
 assert.equal(draft.saveTavernInputDraft(card.id,'branch1',over),false);
 assert.equal(draft.loadTavernInputDraft(card.id,'branch1'),over);
 assert.equal(draft.loadTavernInputDraft(card.id,'branch2'),'');
 const set=localStorage.setItem;
 localStorage.setItem=()=>{throw new DOMException('full','QuotaExceededError');};
 try {
   assert.equal(draft.saveTavernInputDraft(card.id,'branch2',text),false);
   assert.equal(draft.loadTavernInputDraft(card.id,'branch2'),text);
 } finally {localStorage.setItem=set;}
 console.log('Draft: 12,004 chars round trip; over-limit and quota failures preserve the full volatile copy.');
});

test('immersive split only creates visible paragraphs, one envelope and one special image',()=>{
 const raw=env.composeImmersiveEnvelope('First paragraph.\n\nSecond paragraph.',{time:'night',place:'Library'});
 const full={...msg('structured','assistant',raw),flashImage:{kind:'generated',url:'data:image/png;base64,YQ==',caption:'Generated fixture'}};
 assert(env.splitImmersiveReply(full.content).record);
 const res=merge.splitMessageByParagraphs([full],full.id);
 assert(res);
 const after=res.nextMessages.map(x=>({text:env.splitImmersiveReply(x.content).body,state:env.splitImmersiveReply(x.content).record?.place??null,extraImage:!!x.flashImage}));
 assert.deepEqual(after,[{text:'First paragraph.',state:null,extraImage:true},{text:'Second paragraph.',state:'Library',extraImage:false}]);
 assert.equal(merge.canSplitMessage({...full,content:env.composeImmersiveEnvelope('Single paragraph.',{place:'Library'})}),false);
 console.log('Split: two body paragraphs, state only on the last one, image only on the first.');
});

test('group depth-zero notes do not steal audio; failed preparation or request keeps composer and history',async()=>{
 const make=(hardOverflow,failRequest=false)=>{
  const origin=[msg('previous','user','Previous question')],scope=scoped(origin),capture={},notices=[],writes=[];
  let audio=[wav], input='Current text';
  const gen=sceneScope('custom',capture,'Audio reply.');
  const realSend=gen.LLMClient;
  if(failRequest)gen.LLMClient=class extends realSend{async sendMessage(rows){capture.rows=rows;throw Error('Fixture provider error');}};
  const generate=handler(chat,'generateSafeSceneReply',{
    ...gen,loadTavernJailbreakConfig:()=>({...jail.loadTavernJailbreakConfig(),enabled:false}),
    compileTavernJailbreakPayload:jail.compileTavernJailbreakPayload,
    fitCompiledTavernRequest:(_prompt,rows)=>({messages:rows,hardOverflow}),
  });
  const provider={provider:'custom',protocol:'gemini',model:'gemini-2.5-flash'};
  const depthEntries=[{depth:0,role:'user',id:'notes',content:'Current chapter note.',order:0}];
  const views=[];
  const mock={
   ...scope,input,isOOCMode:false,activeCard:card,groupAutoMode:false,userScrolledUpRef:{current:false},
   attachedImages:[],attachedTextFiles:[],attachedAudios:[wav],composerTextEpochRef:{current:0},
   store:{getTavernModelConfig:()=>provider,getGenerationConfig:()=>({}),saveSessionAsync:async(_id,rows)=>{writes.push(rows);return true;},touchCardLastChatted:noop},
   expandTavernMacros:x=>x,buildRichMacroContext:noop,chatVariables:{},formatMessageWithTextAttachments:x=>x,createMessageId:(suffix)=>suffix||'sent',
   setAttachedImages:noop,setAttachedTextFiles:noop,setAttachedAudios:x=>{audio=typeof x==='function'?x(audio):x;},setInput:x=>{input=x;},
   removeSubmittedComposerItems:(items,sent)=>items.filter(x=>!sent.includes(x)),
   setMessages:x=>views.push(x),setShowQuickMenu:noop,setShowActionMenu:noop,debugPromptOverride:null,
   selectGroupSpeakers:(_text,accept)=>!accept||accept([card])?[card]:[],
   supportsGroupAudio:handler(chat,'supportsGroupAudio',{llmConfig:{model:'plain'}}),resolveSpeakerModelConfig:()=>undefined,
   resolveCardEffectiveModelConfig:()=>({config:provider}),showFeatureNotice:x=>notices.push(x),
   setIsLoading:noop,resetStreamingReply:noop,activeBranchSession:branches.activeBranchSession,immersiveStory:false,
   groupParticipants:[card],prepareSceneEcosystemContext:(_speaker,rows)=>({cleanedHistory:rows,depthEntries,currentVariables:{}}),
   immersiveHistoryText:x=>x,buildTavernDataBankContext:()=>({}),resolveCardEffectiveJailbreakConfig:(_speaker,config)=>({config}),
   loadTavernJailbreakConfig:gen.loadTavernJailbreakConfig,generateSafeSceneReply:generate,
   applyMvuVariableUpdates:x=>({cleanedReply:x,changedKeys:[]}),deduceTavernEmotion:()=>({}),setActiveCustomExpressionTag:noop,
   BountyQuestEngine:{getInstance:()=>({incrementProgress:noop})},maybeAutoUpdateMemory:noop,autoSpeakTavernReplies:noop,isGroupScene:true,
  };
  mock.appendSafeSceneReplies=handler(chat,'appendSafeSceneReplies',mock);
  return {send:handler(chat,'handleGroupSend',mock), capture,notices,writes,views,origin,scope,
   get audio(){return audio;},get input(){return input;}};
 };
 const sent=make(false);await sent.send();
 assert.equal(sent.capture.rows?.find(x=>x.id==='sent')?.audios?.[0].dataUrl,wav.dataUrl);
 assert.match(sent.capture.rows.at(-1).id,/^jb_ic_notes_/);assert.equal(sent.capture.rows.at(-1).audios,undefined);
 assert.equal(sent.audio.length,0);assert.equal(sent.input,'');
 assert.equal(sent.writes.length,1);
 const user=sent.writes[0].find(x=>x.id==='sent');
 assert.deepEqual(user.audioLabels,['fixture.wav']);assert.equal(user.audios,undefined);
 for(const failed of [make(true),make(false,true)]){
  await failed.send();
  assert.deepEqual(failed.audio,[wav]);assert.equal(failed.input,'Current text');
  assert.equal(failed.scope.messagesRef.current,failed.origin);assert.equal(failed.writes.length,0);
  assert.match(failed.notices.at(-1),/草稿与附件已保留/);
 }
 console.log('Audio: depth-zero note is text-only; early and provider failures leave draft, audio and history unchanged.');
});
test.after(()=>assert.equal(unexpectedRequests,0));

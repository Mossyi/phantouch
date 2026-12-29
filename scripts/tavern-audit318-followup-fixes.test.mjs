import test from 'node:test';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const fs=require('node:fs'),p=require('node:path'),assert=require('node:assert/strict'),req=require('node:module').createRequire(p.resolve('package.json'));
const {buildSync}=req('esbuild'),ts=req('typescript');
const mods={data:'tavernData',branches:'tavernBranchMemory',gen:'tavernGeneration',texts:'tavernTextSanitizer',merge:'tavernMessageSplitMerge',jail:'tavernJailbreak',tr:'tavernTranslator'};
const {outputFiles:[out]}=buildSync({stdin:{contents:Object.entries(mods).map(([key,file])=>'export * as '+key+' from "./src/core/tavern/'+file+'.ts";').join('\n'),resolveDir:process.cwd(),loader:'ts'},platform:'node',bundle:true,format:'cjs',write:false,logLevel:'error'});
const m={exports:{}};new Function('require','module','exports',out.text)(req,m,m.exports);
const {data,branches,gen,texts,merge,jail,tr}=m.exports;
const chat=(fs.readFileSync('src/components/tavern/TavernChatTab.tsx','utf8') + '\n' + fs.readFileSync('src/components/tavern/tavernSlashExecutor.ts','utf8')), api=((fs.readFileSync('src/components/tavern/TavernApiTab.tsx','utf8') + '\n' + fs.readFileSync('src/components/tavern/TavernApiGenerationSection.tsx','utf8')) + '\n' + fs.readFileSync('src/components/tavern/TavernApiGenAdvancedPanels.tsx','utf8') + '\n' + fs.readFileSync('src/components/tavern/TavernApiGenPolicyAndPresetsPanel.tsx','utf8'));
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

const ids = (rows) => rows.map((row) => row.id);

test('batch fork archives the entire source first and refuses an uncommitted switch', async () => {
 store.addCard(card);
 const original = [msg('u','user','Old timeline'), msg('keep','assistant','Selected excerpt'), msg('last','user','Unselected future')];
 const make = () => {
  const refs = { messagesRef: {current: original}, branchLibraryRef:{current: branches.migrateLegacyBranchMemory({}, original)} };
  const archived = [], notified = [], backups = [];
  let cleared = false;
  const scope = {
   ...refs, activeCard:card, activeCardIdRef:{current:card.id}, activeArchiveId:null, bulkSelectedIds:['keep'],
   requestControllerRef:{current:null}, isLoadingRef:{current:false}, batchForkPendingRef:{current:false}, branchCommitBusyRef:{current:false},
   recordAutoBackupBeforeMutation:async (_reason,rows)=>{backups.push(rows);return true;},
   store:{saveChatArchiveAsync:async (...params)=>{archived.push(params); return {id:'archive_' + archived.length};}, saveSessionAsync:async()=>false},
   archiveBranchSnapshot:branches.archiveBranchSnapshot, forkBranchSession:branches.forkBranchSession,
   commitLibrary:()=>true, setMessages:noop, setActiveArchiveId:noop, refreshArchives:noop, setAssistantMessageMenu:noop,
   exitBulkSelect:()=>{cleared=true;}, showFeatureNotice:notice=>notified.push(notice),
  };
  const executeBatch = async (commit) => {
   scope.commitActiveConversation = async (_lib,rows,valid)=>{if(!commit||!valid())return false; refs.messagesRef.current=rows; return true;};
   if (chat.includes('const handleBatchFork = async')) {
    scope.forkBranchFromMessage=handler(chat,'forkBranchFromMessage',scope);
    await handler(chat,'handleBatchFork',scope)();
   } else {
    await handler(chat,'onBatchBranch',scope,true)();
   }
  };
  return {refs, archived, notified, backups, executeBatch, didClear:()=>cleared};
 };
 const success = make();
 await success.executeBatch(true);
 assert.deepEqual(ids(success.archived[0]?.[1] || []),['u','keep','last']);
 assert.deepEqual(ids(success.archived[1][1]),['keep']);
 assert.deepEqual(success.archived.map(a=>a[5]?.preserveExisting),[true,true]);
 assert.equal(success.archived[1][4].parentArchiveId,'archive_1');
 assert.equal(success.backups[0],original);
 assert.deepEqual(ids(success.refs.messagesRef.current),['keep']);
 assert(success.didClear());
 const failed = make();
 await failed.executeBatch(false);
 assert.equal(failed.refs.messagesRef.current,original);
 assert(!failed.didClear());
 assert.match(failed.notified.at(-1),/未替换/);
 console.log('Batch: source=u,keep,last; child=keep; failed commit keeps original.');
});

test('polishing never overwrites newer text or another branch; unchanged draft updates',async()=>{
 let release, current='old draft';
 const notices=[];
 const epoch={current:1}, branch={current:{activeSessionId:'first'}};
 const scope={activeCard:card,activeCardIdRef:{current:card.id},branchLibraryRef:branch,composerTextEpochRef:epoch,draftUpgradeControllerRef:{current:null},messagesRef:{current:[]},store,
  trackAuxController:()=>noop,setUpgradingDraft:noop,buildDraftUpgradePrompt:d=>({systemPrompt:'neutral',userPrompt:d}),
  runTavernTextModel:()=>new Promise(r=>{release=r;}),sanitizeTavernVisibleContent:texts.sanitizeTavernVisibleContent,
  stripThinkingArtifacts:texts.stripThinkingArtifacts,setInput:x=>{current=x;},showFeatureNotice:x=>notices.push(x)};
 const polish=handler(chat,'runUpgradePlayerDraft',scope);
 const stale=polish(current); current='new draft typed while waiting'; epoch.current++; release('Old rewrite.');
 assert.equal(await stale,''); assert.equal(current,'new draft typed while waiting'); assert.match(notices.at(-1),/未覆盖/);
 const switched=polish(current); branch.current={activeSessionId:'second'}; release('Wrong branch.');
 assert.equal(await switched,''); assert.equal(current,'new draft typed while waiting');
 const fresh=polish(current); release('Fresh rewrite.'); assert.equal(await fresh,'Fresh rewrite.'); assert.equal(current,'Fresh rewrite.');
 console.log('Draft: newer text kept; switched branch kept; same revision updated.');
});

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

test('group audio reaches the model only in the current turn; unsupported route preserves composer',async()=>{
 let saved, sent, audio=[wav], notice;
 const supports = chat.includes('const supportsGroupAudio =')
  ? handler(chat,'supportsGroupAudio',{llmConfig:{model:'text-only'}}) : ()=>false;
 let connection={provider:'custom',protocol:'gemini',model:'gemini-2.5-flash'};
 const route={branchCommitBusyRef:{current:false},isLoadingRef:{current:false},requestControllerRef:{current:null},isLoading:false,
  branchReadyRef:{current:true},input:'',isOOCMode:false,isTavernSlashScript:()=>false,isGroupScene:true,
  attachedImages:[],attachedTextFiles:[],attachedAudios:[wav],activeCard:card,activeCardIdRef:{current:card.id},
  branchLibraryRef:{current:{activeSessionId:'group'}},composerTextEpochRef:{current:0},groupAutoMode:false,
  removeSubmittedComposerItems:(items,sent)=>items.filter(x=>!sent.includes(x)),
  store:{getTavernModelConfig:()=>({userName:'User'}),saveSessionAsync:(_id,rows)=>{saved=rows;return Promise.resolve(true);}},
  userScrolledUpRef:{current:false},expandTavernMacros:x=>x,buildRichMacroContext:noop,messagesRef:{current:[msg('old','user','Old question')]},chatVariables:{},
  formatMessageWithTextAttachments:x=>x,createMessageId:()=> 'sent',setAttachedImages:noop,setAttachedTextFiles:noop,
  setAttachedAudios:x=>{audio=typeof x==='function'?x(audio):x;},setMessages:noop,setInput:noop,setShowQuickMenu:noop,setShowActionMenu:noop,
  debugPromptOverride:null,selectGroupSpeakers:(_text,accept)=>!accept||accept([card])?[card]:[],
  supportsGroupAudio:supports,resolveSpeakerModelConfig:()=>undefined,resolveCardEffectiveModelConfig:()=>({config:connection}),
  showFeatureNotice:x=>{notice=x;},appendSafeSceneReplies:async (rows,_speakers,_override,media)=>{
   sent={rows,media}; if(media){ saved=rows;media.onAccepted(); }
  }};
 route.handleGroupSend=handler(chat,'handleGroupSend',route);
 await handler(chat,'handleSend',route)();
 assert.deepEqual(saved?.at(-1)?.audioLabels,['fixture.wav']);
 assert.equal(saved.at(-1).audios,undefined);assert.equal(audio.length,0);
 assert.equal(sent.media.messageId,'sent');
 const captured={};
 await handler(chat,'generateSafeSceneReply',sceneScope('custom',captured,'Audio reply.'))(
   card,sent.rows,[card],new AbortController().signal,null,null,{audioTurn:sent.media});
 assert.equal(captured.rows[0].audios,undefined);
 assert.equal(captured.rows.at(-1).audios[0].dataUrl,wav.dataUrl);
 connection={provider:'dzmm'};saved=undefined;sent=undefined;audio=[wav];
 await route.handleGroupSend('Text with attachment');
 assert.equal(saved,undefined);assert.equal(sent,undefined);assert.deepEqual(audio,[wav]);assert.match(notice,/草稿已保留/);
 assert.equal(supports({provider:'system'},[wav]),false);
 assert.equal(supports({provider:'custom',protocol:'openai',model:'gpt-4o-audio-preview'},[wav]),true);
 assert.equal(supports({provider:'custom',protocol:'openai',model:'gpt-4o-audio-preview'},[{...wav,format:'flac'}]),false);
 console.log('Group: audio-only calls the model, only label is persisted; DZMM preserves attachment and draft.');
});

test('both scene transports use four server stops and enforce the fifth client-side',async()=>{
 const stops=['ONE','TWO','THREE','FOUR','END_FIXTURE'];
 for (const [provider,trigger] of [['custom','group'],['custom','regenerate'],['custom','continue'],['dzmm','continue']]){
  const captured={};
  const run=handler(chat,'generateSafeSceneReply',sceneScope(provider,captured,'Keep this. END_FIXTURE Ignore this.',{customStoppingStrings:stops.slice(1),maxTokens:100},[stops[0]]));
  const out=await run(card,[msg('u','user','An ordinary question')],[card],new AbortController().signal,null,null,{generationTrigger:trigger});
  assert.deepEqual(captured.options.stop,stops.slice(0,4));
  assert.equal(out,'Keep this.');
 }
 console.log('Scene: provider gets four stops; fifth cuts trailing text for both transports.');
});

test('over-limit media merges are rejected; exact user and assistant caps survive reload',async()=>{
 const image=i=>'https://example.invalid/fixture-'+i+'.png';
 const prev={...msg('before','user','First'),images:[1,2,3].map(image)};
 const next={...msg('after','user','Second'),images:[4,5,6].map(image)};
 assert(await store.saveSessionAsync(card.id,[prev,next]));
 const original=await store.getSessionAsync(card.id);
 assert.equal(original.flatMap(row=>row.images).length,6);
 assert.equal(merge.mergeMessageWithPrevious(original,next.id),null);
 for (const [role,count] of [['user',3],['assistant',4]]){
  const full=[{...prev,role,images:[1,2].map(image)},{...next,role,images:[3,4].slice(0,count-2).map(image)}];
  const merged=merge.mergeMessageWithPrevious(full,next.id);
  assert(merged); assert(await store.saveSessionAsync(card.id,merged.nextMessages));
  assert.equal((await store.getSessionAsync(card.id))[0].images.length,count);
 }
 const label='sample.wav';
 assert.equal(merge.mergeMessageWithPrevious([{...prev,images:[],audioLabels:Array(16).fill(label)},{...next,images:[],audioLabels:Array(17).fill(label)}],next.id),null);
 console.log('Merge: 6 images rejected; user 3 and assistant 4 retained after reload.');
});

test('workspace snapshot synchronizes actual stops and stop editor',()=>{
 let generation=store.saveGenerationConfig({customStoppingStrings:['OLD_FIXTURE']});
 let draft='OLD_FIXTURE';
 const snap={name:'New setup',generationConfig:{customStoppingStrings:['TARGET_FIXTURE']},jailbreakEnabled:false,translationConfig:{}};
 const a=api.indexOf('const curJb = loadTavernJailbreakConfig();',api.lastIndexOf('Wave 42: ST User Settings Snapshots'));
 const b=api.indexOf('HapticEngine.successTada();',a)+'HapticEngine.successTada();'.length;
 const shared={setGenerationConfig:x=>{generation=typeof x==='function'?x(generation):x;},setPersistedGenSnapshot:noop,setAutoSwipeBlacklistText:noop,setCustomStoppingStringsText:x=>{draft=x;}};
 execute(api.slice(a,b),{...shared,store,snap,loadTavernJailbreakConfig:jail.loadTavernJailbreakConfig,trySaveTavernJailbreakConfig:jail.trySaveTavernJailbreakConfig,
  tryReplaceTavernTranslationConfig:tr.tryReplaceTavernTranslationConfig,setWsNotice:noop,HapticEngine:{successTada:noop}});
 assert.deepEqual(store.getGenerationConfig().customStoppingStrings,['TARGET_FIXTURE']);assert.equal(draft,'TARGET_FIXTURE');
 const x=api.indexOf('value={customStoppingStringsText}');
 const start=api.indexOf('onChange={',x)+'onChange={'.length;
 const end=api.indexOf('onBlur=',start);
 const fn=execute('const edit = '+api.slice(start,end).trim().slice(0,-1)+';\nreturn edit;',shared);
 fn({target:{value:draft+'\nUSER_ADDED'}});
 assert.deepEqual(generation.customStoppingStrings,['TARGET_FIXTURE','USER_ADDED']);
 console.log('Workspace snapshot: stop editor reflects TARGET_FIXTURE, not the previous text.');
});

test.after(()=>assert.equal(unexpectedRequests,0));

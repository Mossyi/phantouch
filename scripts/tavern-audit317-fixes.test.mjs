import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const paths = {
  backups:'tavern/tavernChatBackups', data:'tavern/tavernData', gen:'tavern/tavernGeneration',
  sanitizer:'tavern/tavernTextSanitizer', audio:'tavern/tavernAudioAttachments', swipe:'tavern/tavernSwipeGallery',
  overrides:'tavern/tavernCardOverrides', jb:'tavern/tavernJailbreak', snapshots:'tavern/tavernWorkspaceSnapshots',
  translator:'tavern/tavernTranslator', sse:'ai/sseParser', memory:'tavern/tavernMemory',
};
const bundle = buildSync({
  stdin: { contents: Object.entries(paths).map(([name,file]) => 'export * as '+name+' from "./src/core/'+file+'.ts";').join('\n'),
    resolveDir: process.cwd(), loader:'ts' }, platform: 'node', bundle: true, write: false, format:'cjs', logLevel:'error',
}).outputFiles[0].text;
const chat = ((readFileSync('src/components/tavern/TavernChatTab.tsx','utf8') + '\n' + readFileSync('src/components/tavern/TavernChatModalsHost.tsx','utf8')) + '\n' + readFileSync('src/components/tavern/tavernSlashExecutor.ts','utf8'));
const api = (((readFileSync('src/components/tavern/TavernApiTab.tsx','utf8') + '\n' + readFileSync('src/components/tavern/TavernApiAdvancedModelSection.tsx','utf8')) + '\n' + readFileSync('src/components/tavern/TavernApiGenerationSection.tsx','utf8')) + '\n' + readFileSync('src/components/tavern/TavernApiGenAdvancedPanels.tsx','utf8'));
const parsed = ts.createSourceFile('TavernChatTab.tsx', chat, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const transpile = (code) => ts.transpileModule(code, {compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
const noop = () => {};
const card = { id:'fixture_card', name:'Fixture', preferredProfileId:'role_route', preferredPresetId:'locked' };
const message = (id, role, content) => ({id,role,content,timestamp:1700000000000});

function fixture(t) {
  const values = new Map();
  const storage = {
    fail: () => false,
    get length() { return values.size; },
    key: (i) => [...values.keys()][i] ?? null,
    getItem: (key) => values.get(key) ?? null,
    setItem(key, value) {
      if (storage.fail(key)) throw new DOMException('fixture quota','QuotaExceededError');
      values.set(key,String(value));
    },
    removeItem: (key) => values.delete(key),
  };
  const prev = Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{value:storage,configurable:true});
  t.after(() => { if (prev) Object.defineProperty(globalThis,'localStorage',prev); else delete globalThis.localStorage; });
  const module = {exports:{}};
  new Function('require','module','exports',bundle)(require,module,module.exports);
  return { ...module.exports, storage };
}

function evaluate(code, bindings) {
  return new Function(...Object.keys(bindings), transpile(code))(...Object.values(bindings));
}

function handler(name, bindings, jsx = false) {
  let expr;
  function visit(node) {
    if (!expr && jsx && ts.isJsxAttribute(node) && node.name.getText(parsed) === name && ts.isJsxExpression(node.initializer)) {
      expr = node.initializer.expression;
    }
    if (!expr && !jsx && ts.isVariableDeclaration(node) && node.name.getText(parsed) === name) {
      expr = ts.isCallExpression(node.initializer) ? node.initializer.arguments[0] : node.initializer;
    }
    if (!expr) node.forEachChild(visit);
  }
  visit(parsed);
  assert(expr, name);
  return evaluate('const fn = '+expr.getText(parsed)+';\nreturn fn;',bindings);
}

test('#1 tagged backups restore only into their branch; other and legacy backups become separate archives', async (t) => {
  const { backups, data } = fixture(t);
  await backups.saveTavernAutoBackupAsync(card.id, 'main', [message('old','user','main')], 'main');
  await backups.saveTavernAutoBackupAsync(card.id, 'legacy', [message('legacy','user','legacy')]);
  const [legacy, main] = backups.loadTavernAutoBackups(card.id);
  assert.equal(main.sessionId,'main');
  assert.equal(legacy.sessionId,undefined);
  const original = [message('other','user','other branch')];
  const refs = {branchLibraryRef:{current:{activeSessionId:'fork'}}, messagesRef:{current:original},
    activeCardIdRef:{current:card.id}, branchReadyRef:{current:true}, isLoadingRef:{current:false},
    requestControllerRef:{current:null}, memoryEpochRef:{current:1}};
  const archives = [], applied = [];
  const restore = handler('handleRestoreAutoBackup',{
    activeCard:card,window:{confirm:()=>true},...refs, tavernMessagesFitStorage:data.tavernMessagesFitStorage, canRestoreTavernAutoBackupInPlace:backups.canRestoreTavernAutoBackupInPlace,
    recordAutoBackupBeforeMutation:async()=>true,refreshArchives:noop,showFeatureNotice:noop,
    store:{saveChatArchiveAsync:async(...args)=>{ archives.push(args); return { id:'arch' }; }},
    commitActiveConversation:async(lib,rows,current)=>{ assert(current()); applied.push({lib,rows}); return true; },
    setPendingAutoSwipe:noop,resetStreamingReply:noop,
  });
  assert.equal(await restore(main),true);
  assert.equal(await restore(legacy),true);
  assert.equal(refs.messagesRef.current,original);
  assert.equal(applied.length,0);
  assert.deepEqual(archives.map(a=>[a[1][0].id,a[5]]),[['old',{preserveExisting:true,preserveFullMessages:true}],['legacy',{preserveExisting:true,preserveFullMessages:true}]]);
  refs.branchLibraryRef.current={activeSessionId:'main'};
  assert.equal(await restore(main),true);
  assert.equal(applied.length,1);
  assert.equal(applied[0].lib.activeSessionId,'main');
  assert.equal(applied[0].rows[0].content,'main');
});

test('#1 same-branch restore aborts if the owner changes while the safety backup is writing', async (t) => {
  const {backups,data}=fixture(t);
  const owner={ current:{ activeSessionId:'main' } };
  const history=[message('current','user','current')];
  let finish, commits=0;
  const pending=new Promise(r=>{ finish=r; });
  const cb=handler('handleRestoreAutoBackup',{
    activeCard:card,activeCardIdRef:{current:card.id},branchLibraryRef:owner,branchReadyRef:{current:true},
    memoryEpochRef:{current:0},messagesRef:{current:history},requestControllerRef:{current:null},isLoadingRef:{current:false},
    tavernMessagesFitStorage:data.tavernMessagesFitStorage, canRestoreTavernAutoBackupInPlace:backups.canRestoreTavernAutoBackupInPlace,window:{confirm:()=>true},
    recordAutoBackupBeforeMutation:()=>pending,commitActiveConversation:async()=>{ commits++;return true; },
    showFeatureNotice:noop,setPendingAutoSwipe:noop,resetStreamingReply:noop,
  });
  const promise=cb({cardId:card.id,sessionId:'main',messages:[message('older','user','older')],reason:'before'});
  owner.current={ activeSessionId:'other' }; finish(true);
  assert.equal(await promise,false);assert.equal(commits,0);
  assert.match(chat,/canRestoreTavernAutoBackupInPlace\(b, activeCard.id, recoveryBranchId\)/);
});

test('#1 creating a separate recovery archive never evicts an existing full archive library',async(t)=>{
  const {data}=fixture(t);
  const store=data.TavernStore.getInstance();
  store.addCard({id:card.id,name:card.name,source:'imported_json'});
  for(let i=0;i<data.MAX_TAVERN_CHAT_ARCHIVES;i++){
    assert(await store.saveChatArchiveAsync(card.id,[message('m'+i,'user','kept')],'save','saved '+i));
  }
  const before=await store.getChatArchivesAsync(card.id);
  assert.equal(await store.saveChatArchiveAsync(card.id,[message('new','user','recovered')],'branch','recover',undefined,{preserveExisting:true}),null);
  assert.deepEqual(await store.getChatArchivesAsync(card.id),before);
});

test('#2 late image, audio and document results cannot cross cards, branches or a round trip to the original branch', async (t) => {
  const {audio}=fixture(t);
  const owner={ activeCard:card,attachmentCardRef:{current:card.id},activeCardIdRef:{current:card.id},
    branchLibraryRef:{current:{activeSessionId:'main'}},attachmentEpochRef:{current:0}};
  const captureComposerAttachmentOwner=handler('captureComposerAttachmentOwner',owner);
  const deferredReads=[];
  class Reader {
    readAsDataURL(file) { deferredReads.push(()=>{this.result=file.contents;return this.onload({target:{result:file.contents}});}); }
  }
  const attachments={image:[],audio:[],text:[]};
  let imgRelease,docRelease;
  const im=new Promise(r=>{imgRelease=r;});const doc=new Promise(r=>{docRelease=r;});
  const bindings={captureComposerAttachmentOwner,FileReader:Reader,showFeatureNotice:noop,
    attachedImages:[],compressImageForSession:()=>im,setAttachedImages:f=>{attachments.image=f(attachments.image);},
    attachedAudios:[],MAX_TAVERN_AUDIO_ATTACHMENTS:audio.MAX_TAVERN_AUDIO_ATTACHMENTS,MAX_TAVERN_AUDIO_BYTES:audio.MAX_TAVERN_AUDIO_BYTES,
    isSupportedTavernAudioFile:audio.isSupportedTavernAudioFile,createTavernAudioAttachmentFromDataUrl:audio.createTavernAudioAttachmentFromDataUrl,
    setAttachedAudios:f=>{attachments.audio=f(attachments.audio);},
    attachedTextFiles:[],MAX_TAVERN_TEXT_ATTACHMENTS:3,isSupportedTavernTextAttachment:()=>true,parseTavernAttachmentFile:()=>doc,
    setAttachedTextFiles:f=>{attachments.text=f(attachments.text);}};
  handler('processImageFiles',bindings)([{name:'sample.png',type:'image/png',size:16,contents:'data:image/png;base64,YQ=='}]);
  const clip=handler('processAudioAttachmentFiles',bindings)([{name:'sample.wav',type:'audio/wav',size:16,contents:'data:audio/wav;base64,YQ=='}]);
  const text=handler('processTextAttachmentFiles',bindings)([{name:'sample.txt'}]);
  const image=deferredReads[0]();
  owner.attachmentCardRef.current=owner.activeCardIdRef.current='another_card';
  owner.branchLibraryRef.current={activeSessionId:'fork'};
  assert.equal(captureComposerAttachmentOwner()(),false);
  owner.attachmentEpochRef.current++;
  owner.attachmentCardRef.current=owner.activeCardIdRef.current=card.id;
  owner.branchLibraryRef.current={activeSessionId:'main'};
  deferredReads[1]();imgRelease('fixture-image');docRelease({name:'sample.txt'});
  await Promise.all([image,clip,text]);assert.deepEqual(attachments,{image:[],audio:[],text:[]});
  await handler('processTextAttachmentFiles',bindings)([{name:'sample.txt'}]);
  assert.deepEqual(attachments.text,[{name:'sample.txt'}]);
});

test('#3 interrupted streams persist the filtered prefix, never a complete or half stop marker', (t) => {
  const {gen,sanitizer,sse}=fixture(t);
  const marker='[END_FIXTURE]';
  const a=chat.indexOf('      const interruptedText =');
  const b=chat.indexOf('    } finally {',a);
  assert(a>=0 && b>a);
  for (const suffix of [marker+' a hidden tail','[END_FIX']) {
    let saved;
    const messagesRef={current:[]};
    evaluate(chat.slice(a,b),{
      e:new sse.LlmStreamInterrupted('fixture interruption','Retained. '+suffix,true),
      streamingReplyRef:{current:'Retained. '},sanitizeTavernVisibleContent:sanitizer.sanitizeTavernVisibleContent,
      applyStreamingClientStopStrings:gen.applyStreamingClientStopStrings,clientStopStrings:[marker],
      messagesRef,createMessageId:x=>x,isSeseBoosted:false,errorDetail:'fixture',
      store:{saveSessionAsync:(_,rows)=>{saved=rows;return Promise.resolve(true);}},requestCardId:card.id,
      activeCardIdRef:{current:card.id},setMessages:noop,
    });
    assert.equal(saved[0].content.split('\n')[0],'Retained.');
    assert.doesNotMatch(saved[0].content,/END_FIX|hidden tail/);
  }
  assert.match(chat,/clientStopStrings = effectiveClientStops;\s+const client = buildClientForChannel/);
  assert.match(chat,/clientStopStrings = dzmmStopStrings;\s+const dzmmRawReply/);
});

test('#4 switching, deleting and branching project the chosen candidate metadata consistently', async (t) => {
  const {swipe}=fixture(t);
  const oldImage='https://example.invalid/old.png',selectedImage='https://example.invalid/new.png';
  const old={...message('reply','assistant','A'),candidateReplies:['A','B','C'],activeCandidateIndex:0,
    images:[oldImage],thinking:'old',translatedContent:'old translation',flashImage:{url:oldImage},
    usage:{model:'old-model'},swipeInfo:[undefined,{images:[selectedImage],usage:{model:'new-model'}},undefined]};
  const projected=swipe.activateTavernSwipe(old,1);
  for(const result of [projected,swipe.deleteSingleSwipeAt([old],old.id,0).nextMessages[0]]){
    assert.equal(result.content,'B');assert.deepEqual(result.images,[selectedImage]);assert.equal(result.thinking,undefined);
    assert.equal(result.usage.model,'new-model');assert.equal(result.translatedContent,undefined);assert.equal(result.flashImage,undefined);
  }
  const back=swipe.activateTavernSwipe(projected,0);
  assert.equal(back.thinking,'old');assert.deepEqual(back.images,[oldImage]);
  const inactiveDeletion=swipe.deleteSingleSwipeAt([old],old.id,2).nextMessages[0];
  assert.equal(inactiveDeletion.translatedContent,old.translatedContent);
  let archiveMessage;
  const fork=handler('onBranchFromSwipe',{activeCard:card,activeArchiveId:null,activateTavernSwipe:swipe.activateTavernSwipe,
     captureHistoryWrite:()=>({history:[old],library:{},stillCurrent:()=>true}),forkBranchSession:()=>({}),archiveBranchSnapshot:()=>({}),
    store:{saveChatArchiveAsync:async(_,rows)=>{archiveMessage=rows[0];return {id:'saved'};}},
    refreshArchives:noop,showFeatureNotice:noop},true);
  fork(old.id,1);await Promise.resolve();
  assert.deepEqual(archiveMessage,projected);
});

test('#5 continuation freezes the card route and preset; DZMM receives the unfinished reply in history', async (t) => {
  const {overrides,data,jb}=fixture(t);
  const history=[message('u','user','go ahead'),message('a','assistant','The precise fragment')];
  const global={...data.DEFAULT_TAVERN_MODEL_CONFIG,provider:'system',model:'general'};
  const configs={enabled:true,activePresetId:'global',presets:[
    {id:'global',name:'Global',entries:[],continueNudgePrompt:'global nudge'},
    {id:'locked',name:'Locked',entries:[],continueNudgePrompt:'card nudge'},
  ]};
  async function launch(provider) {
    const profile={...global,id:'role_route',name:'Scoped',provider,model:'scoped model'};
    let captured;
    const notify=[];
    const {memory}=fixture(t);
    await handler('continueAssistantMessage',{
      isTavernModelHistoryMessage:memory.isTavernModelHistoryMessage,
      isLoading:false,isLoadingRef:{current:false},requestControllerRef:{current:null},regeneratingMessageId:null,continuingMessageId:null,
      activeCard:card,activeCardIdRef:{current:card.id},branchLibraryRef:{current:null},messagesRef:{current:history},setContinuingMessageId:noop,
      getMessageSpeaker:()=>card,immersiveStory:false,store:{getTavernModelConfig:()=>global,getGenerationConfig:()=>({continuePrefill:true})},llmConfig:{model:'general'},
      resolveCardGenerationConfig:x=>x,memoryState:{},resolveCardEffectiveModelConfig:(who,g)=>overrides.resolveCardEffectiveModelConfig(who,g,{override:null,profiles:[profile]}),
      resolveCardEffectiveJailbreakConfig:(who,j,_override,p)=>overrides.resolveCardEffectiveJailbreakConfig(who,j,null,p),
      getActivePresetNudgePrompts:jb.getActivePresetNudgePrompts,loadTavernJailbreakConfig:()=>configs,expandTavernMacros:x=>x,
      buildRichMacroContext:noop,chatVariables:{},buildContinuationInstruction:x=>'Continue: '+x,
      parseImmersiveStory:()=>({structured:false}),isGroupScene:false,immersiveCast:{},resolveSpeakerModelConfig:()=>undefined,getContinuePostfixString:()=>'',
      showFeatureNotice:x=>notify.push(x),
      prepareSceneEcosystemContext:(_,h)=>({cleanedHistory:h,automationIds:[],depthEntries:[],currentVariables:{}}),
      immersiveHistoryText:x=>x,buildTavernDataBankContext:()=>({}),groupParticipants:[card],
      generateSafeSceneReply:async(_s,h,_g,_sig,_ov,instruction,extra)=>{ captured={h,instruction,extra};return ''; },
    })(history[1]);
    assert(captured,JSON.stringify(notify));
    assert.equal(captured.extra.sceneEnvironment.connection.config.provider,provider);
    assert.equal(captured.extra.sceneEnvironment.preset.activePresetId,'locked');
    assert.match(captured.instruction,/card nudge/);assert.doesNotMatch(captured.instruction,/global nudge/);
    return captured;
  }
  const dzmm=await launch('dzmm');
  assert.equal(dzmm.extra.assistantPrefillOverride,undefined);
  assert.deepEqual(dzmm.h.map(x=>x.id),['u','a']);
  assert.match(dzmm.instruction,/The precise fragment/);
  const custom=await launch('custom');
  assert.deepEqual(custom.h.map(x=>x.id),['u']);
  assert.equal(custom.extra.assistantPrefillOverride,'The precise fragment');
});

test('#6 applying a full snapshot clears absent optional fields and reports write failures honestly', (t) => {
  const {data,jb,snapshots,translator,storage}=fixture(t);
  const store=data.TavernStore.getInstance();
  const snap=snapshots.upsertTavernWorkspaceSnapshot([],{
    name:'Plain',generationConfig:store.saveGenerationConfig({temperature:0.7}),jailbreakEnabled:false,translationConfig:translator.loadTavernTranslationConfig()
  })[0];
  const current=store.saveGenerationConfig({temperature:0.8,customStoppingStrings:['[OLD_FIXTURE]'],userPromptBias:'Old intro'});
  const start=api.indexOf('                                    const curJb = loadTavernJailbreakConfig();',api.indexOf('Wave 42: ST User Settings Snapshots'));
  const end=api.indexOf('HapticEngine.successTada();',start)+'HapticEngine.successTada();'.length;
  assert(start>=0 && end>start);
  let notice='';
  let stopEditor='[OLD_FIXTURE]';
  const bindings={store,snap,generationConfig:current,setGenerationConfig:noop,setPersistedGenSnapshot:noop,setAutoSwipeBlacklistText:noop,setCustomStoppingStringsText:x=>{stopEditor=x;},
    loadTavernJailbreakConfig:jb.loadTavernJailbreakConfig,
    trySaveTavernJailbreakConfig:jb.trySaveTavernJailbreakConfig,tryReplaceTavernTranslationConfig:translator.tryReplaceTavernTranslationConfig,
    setWsNotice:n=>{notice=n;},HapticEngine:{successTada:noop}};
  evaluate(api.slice(start,end),bindings);
  assert.equal(store.getGenerationConfig().temperature,0.7);
  assert.equal(store.getGenerationConfig().customStoppingStrings,undefined);
  assert.equal(store.getGenerationConfig().userPromptBias,undefined);
  assert.equal(stopEditor,'');
  assert.match(notice,/已切换/);
  store.saveGenerationConfig(current);
  storage.fail=(key)=>key==='ycy_tavern_generation_config';
  stopEditor='[OLD_FIXTURE]';
  evaluate(api.slice(start,end),bindings);
  assert.equal(store.getGenerationConfig().userPromptBias,'Old intro');
  assert.equal(stopEditor,'[OLD_FIXTURE]');
  assert.match(notice,/未切换/);
});


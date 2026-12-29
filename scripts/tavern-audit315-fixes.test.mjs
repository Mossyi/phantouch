import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';
import ts from 'typescript';

const names = ['tavernWorldbooks','tavernData','tavernCardTrash','tavernDataBank','tavernWorkspaceSnapshots','tavernMessageSplitMerge','tavernRegexScripts','tavernCardParser','tavernTextAttachments','tavernJsonl'];
const require = createRequire(import.meta.url);
const source = names.map((name,i) => 'export * as m'+i+' from "./src/core/tavern/'+name+'";').join('\n');
const script = buildSync({ stdin: { contents: source, resolveDir: process.cwd(), loader:'ts' }, write:false, bundle:true, format:'cjs', platform:'node', logLevel:'silent' }).outputFiles[0].text;
const data = new Map();
let quota = false;
Object.defineProperty(globalThis, 'localStorage', {configurable:true,value:{
  getItem:key=>data.get(key) ?? null,
  setItem:(key,value)=>{if(quota) throw new DOMException('full','QuotaExceededError'); data.set(key,value);},
  removeItem:key=>{if(quota) throw new DOMException('full','QuotaExceededError'); data.delete(key);},
}});
const m = {exports:{}};
new Function('module','exports','require',script)(m,m.exports,require);
const [world, store, trash, db, work, msgs, regex, cards, attachments, jsonl] = Object.values(m.exports);
const chat = (readFileSync('src/components/tavern/TavernChatTab.tsx','utf8') + '\n' + readFileSync('src/components/tavern/tavernSlashExecutor.ts','utf8'));
const card = {id:'fixture_card',name:'Sample',avatar:'S',description:'Clock {{time}}',personality:'',scenario:'',firstMessage:'Hello',source:'imported_json'};
const entry = (id,name=id) => ({...world.createTavernWorldbookEntry(),id,name,keywords:[name],content:'neutral fixture',constant:true,enabled:true});
const book = (id, entries, boundCardIds) => ({...world.createTavernWorldbook(id), id, name:id, entries, boundCardIds, enabled:true});

test('#1 full / partially full destination refuses a batch without dropping sources', () => {
  const src=book('source',[entry('a'),entry('b')]);
  for (const spare of [0,1]) {
    const dst=book('dest',Array.from({length:world.MAX_TAVERN_WORLDBOOK_ENTRIES-spare},(_,i)=>entry('e'+i)));
    for (const mode of ['move','copy']) {
      const result=world.batchTransferWorldbookEntriesAcrossBooks([src,dst],'source',['a','b'],'dest',mode);
      assert.equal(result.transferredCount,0);
      assert.deepEqual(result.books,[src,dst]);
    }
  }
  const ok=world.batchTransferWorldbookEntriesAcrossBooks([src,book('dest',[])],'source',['a'],'dest','move');
  assert.equal(ok.transferredCount,1); assert.equal(ok.books[0].entries.length,1); assert.equal(ok.books[1].entries.length,1);
});

test('#2 quota failure prevents removal and failure to restore retains the backup', async () => {
  trash.clearTavernCardTrash();
  let deletes=0;
  quota=true;
  try {
    assert.equal(trash.moveCardToTavernTrash(card,()=>{ deletes++;return true; }).ok,false);
    assert.equal(deletes,0);
  } finally { quota=false; }
  const moved=trash.moveCardToTavernTrash(card,()=>{ assert.equal(trash.loadTavernCardTrash().length,1);return true; });
  assert.equal(moved.ok,true);
  const id=moved.entries[0].trashId;
  assert.equal((await trash.restoreCardFromTavernTrash(id,async()=>false)).entries.length,1);
  assert.equal((await trash.restoreCardFromTavernTrash(id,async()=>true)).removed,true);
  assert.deepEqual(trash.loadTavernCardTrash(),[]);
});

test('#2 full bin does not evict the oldest backup to delete one more card', () => {
  trash.clearTavernCardTrash();
  for(let i=0;i<trash.MAX_TAVERN_TRASH_CARDS;i++) assert.equal(trash.moveCardToTavernTrash({...card,id:'a'+i},()=>true).ok,true);
  const before=trash.loadTavernCardTrash();
  const result=trash.moveCardToTavernTrash(card,()=>{assert.fail('should not delete');});
  assert.equal(result.reason,'full'); assert.deepEqual(trash.loadTavernCardTrash(),before);
  trash.clearTavernCardTrash();
});

test('#3 relink keeps former restricted source out of unrelated characters', () => {
  const src=book('source',[entry('restriction')],['card_a']),dst=book('destination',[],['card_b']);
  const out=world.migrateWorldbookCardBindings([src,dst],src.id,dst.id,[]).books;
  assert.equal(out[0].enabled,false);
  assert.deepEqual(world.matchTavernWorldbooks(out,[{role:'user',content:'test'}],{cardId:'unrelated'}),[]);
  assert.deepEqual(out[1].boundCardIds,['card_b','card_a']);
});

test('#4 rejects mixed visibility and merges persistent audio labels', () => {
  const first={id:'x',role:'user',content:'first',audioLabels:['one.wav'],audios:[{a:1}]};
  const second={id:'y',role:'user',content:'second',audioLabels:['two.wav'],audios:[{a:2}]};
  assert.equal(msgs.mergeMessageWithPrevious([first,{...second,hiddenFromAi:true}],second.id),null);
  const result=msgs.mergeMessageWithPrevious([first,second],second.id).nextMessages[0];
  assert.deepEqual(result.audioLabels,['one.wav','two.wav']); assert.equal(result.audios.length,2);
});

test('#5 delete selector uses exact identity, ignores other card scopes, and fails on ambiguity', () => {
  const docs=[book('mine',[entry('id_one','North Harbor'),entry('id_two','South Harbor'),entry('id_three','North Harbor')],['mine_card']),
    book('someone_else',[entry('id_other','North Harbor')],['other_card'])];
  const current={cardId:'mine_card'};
  assert.equal(world.findWorldbookEntryForDeletion(docs,'id_two',current)?.entry.id,'id_two');
  assert.equal(world.findWorldbookEntryForDeletion(docs,'North Harbor',current),null);
  assert.equal(world.findWorldbookEntryForDeletion(docs,'Harbor',current),null);
  assert.equal(world.findWorldbookEntryForDeletion(docs,'id_other',{...current,bookName:'someone_else'}),null);
  assert.match(chat,/if \(!saveTavernWorldbooks\(updated\)\) return '无法保存世界书，未删除词条'/);
});

test('#6 saves and normalizes three card lock fields', () => {
  const saved=store.normalizeTavernCard({...card,preferredProfileId:'profile_main',preferredPresetId:'preset_main',sceneWallpaperLocked:true});
  assert.equal(saved.preferredProfileId,'profile_main');
  assert.equal(saved.preferredPresetId,'preset_main');
  assert.equal(saved.sceneWallpaperLocked,true);
  assert.equal(store.normalizeTavernCard({...saved,sceneWallpaperLocked:false}).sceneWallpaperLocked,undefined);
});

test('#7 all scene building paths carry the disabled time policy', () => {
  const range=chat.slice(chat.indexOf('const buildSafeScenePrompt'),chat.indexOf('const createDebugDiagnosticReport'));
  assert.equal((range.match(/const sceneMacroPrivacy = \{ allowDeviceTime: currentGen\.allowAiReadDeviceTime === true \}/g)??[]).length,2);
  assert.match(range,/buildEnchantedSystemPrompt\(safeSpeaker, \{ user: userName,(?: persona: playerContext,)? \.\.\.sceneMacroPrivacy \}/);
  assert.match(chat,/const jbMacroCtx = \{ char: speaker\.name, user: tavernModelConfig\.userName, allowDeviceTime: currentGenerationConfig\.allowAiReadDeviceTime === true \}/);
  assert.doesNotMatch(cards.TavernCardParser.buildEnchantedSystemPrompt(card,{user:'Sample',allowDeviceTime:false}),/Clock \d\d:\d\d/);
  assert.match(cards.TavernCardParser.buildEnchantedSystemPrompt(card,{user:'Sample',allowDeviceTime:true}),/Clock \d\d:\d\d/);
});

test('#8 non-idempotent persistent regex runs once while legacy and display-only rules still work', () => {
  const permanent=regex.normalizeStRegexScript({scriptName:'append',findRegex:'/^Hello/',replaceString:'Hello!',placement:[2]});
  const onlyDisplay=regex.normalizeStRegexScript({scriptName:'voice',findRegex:'/Hello!/',replaceString:'Display!',placement:[2],markdownOnly:true});
  const rules=[permanent,onlyDisplay];
  const content=regex.applyPersistentStRegexOnCommit('Hello',rules,'ai_output');
  const msg={content,persistentRegexContentKey:regex.getTavernPersistentRegexContentKey(content)};
  assert.equal(content,'Hello!');
  const safe=regex.getStRegexScriptsForStoredMessage(rules,msg);
  assert.equal(regex.applyStRegexScripts(content,safe,{placement:'ai_output',mode:'prompt'}),'Hello!');
  assert.equal(regex.applyStRegexScripts(content,safe,{placement:'ai_output',mode:'display'}),'Display!');
  assert.equal(regex.getStRegexScriptsForStoredMessage(rules,{content:'Hello!',persistentRegexContentKey:'stale'}).length,2);
  const exported=jsonl.exportSillyTavernJsonl(card,'Sample',[{...msg,id:'fixture',role:'assistant',timestamp:1700000000000}]);
  assert.equal(jsonl.parseSillyTavernJsonl(exported).messages[0].persistentRegexContentKey,msg.persistentRegexContentKey);
});

test('#9 Data Bank preserves distinct docs and remaps conflicting IDs', () => {
  const one={id:'same', title:'Lore', scope:'global',enabled:true,boundCardIds:[],chunks:[{id:'c',text:'first'}]};
  const other={...one,scope:'chat',boundSessionKey:'chat-a',chunks:[{id:'c',text:'different'}]};
  const result=db.mergeTavernDataBankDocs([one],[other]);
  assert.equal(result.added,1);assert.equal(new Set(result.docs.map(x=>x.id)).size,2);
  assert.equal(db.mergeTavernDataBankDocs(result.docs,[other]).skipped,1);
});

test('#10 workspace import refuses capacity and quota errors without claiming success', () => {
  const current=work.normalizeWorkspaceSnapshots(Array.from({length:16},(_,i)=>({id:'s_'+i,name:'Existing '+i})));
  const payload=JSON.stringify([{id:'new_one',name:'New one'}]);
  const result=work.importWorkspaceSnapshotsJson(current,payload);
  assert.equal(result.ok,false); assert.equal(result.importedCount,0); assert.deepEqual(result.snapshots,current);
  quota=true;
  try { assert.equal(work.importWorkspaceSnapshotsJson([],payload).ok,false); } finally { quota=false; }
  assert.equal(work.importWorkspaceSnapshotsJson([],payload).importedCount,1);
});

test('#11 actual paste handler leaves native paste available with no slot', () => {
  const clip=chat.slice(chat.indexOf('  const handlePaste ='),chat.indexOf('  const handleDrop ='));
  const emitted=ts.transpileModule(clip+'return handlePaste;', {compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
  const make=new Function('store','attachedTextFiles','showFeatureNotice','setAttachedTextFiles','createTavernTextAttachment','MAX_TAVERN_TEXT_ATTACHMENTS','MAX_TAVERN_TEXT_ATTACHMENT_CHARS',emitted);
  const invoke=(existing,text)=>{
    const notices=[]; let blocked=false, saved;
    const handler=make({getGenerationConfig:()=>({pasteLongTextAsFile:true,pasteLongTextThreshold:3000})},existing,n=>notices.push(n),f=>{saved=f(existing);},attachments.createTavernTextAttachment,3,24000);
    handler({clipboardData:{items:[],getData:()=>text},preventDefault:()=>{blocked=true;}});
    return {blocked,saved,notices};
  };
  assert.equal(invoke([{}, {}, {}],'a'.repeat(3500)).blocked,false);
  assert.equal(invoke([],'a'.repeat(25000)).blocked,false);
  const ok=invoke([],'a'.repeat(3500)); assert.equal(ok.blocked,true); assert.equal(ok.saved[0].content.length,3500);
});

test('#12 tag deltas resolve inside the real archive queue without losing rapid additions', async () => {
  const s=Object.create(store.TavernStore.prototype);
  Object.assign(s,{archiveGeneration:new Map(),deletedArchiveOwners:new Set(),archiveMutations:new Map()});
  let saved=[{id:'archive',cardId:'card_fixture',tags:['Zero']}];
  s.getChatArchivesAsync=async()=>saved;
  s.persistChatArchivesAsync=async(_id,rows)=>{saved=rows;return true;};
  await Promise.all([
    s.updateChatArchiveTagsAsync('card_fixture','archive',{tag:'A',action:'add'}),
    s.updateChatArchiveTagsAsync('card_fixture','archive',{tag:'B',action:'add'}),
    s.updateChatArchiveTagsAsync('card_fixture','archive',{tag:'a',action:'remove'}),
  ]);
  assert.deepEqual(saved[0].tags,['Zero','B']);
});


import { createRequire } from 'node:module';
const req = createRequire(process.cwd() + '/package.json');
const fs = req('node:fs');
const assert = req('node:assert/strict');
const test = req('node:test');
const { buildSync } = req('esbuild');
const ts = req('typescript');

let networkRequests = 0;
globalThis.fetch = () => { networkRequests++; throw new Error('Offline test'); };
const files = new Map();
const fileOps = {
  writeFile: async ({path, data}) => { files.set(path,data); return {uri:path}; },
  deleteFile: async ({path}) => { files.delete(path); },
  rmdir: async ({path}) => { for (const key of files.keys()) if(key.startsWith(path+'/')) files.delete(key); },
};
let native = true;
let shareFile = async () => {};
const overrides = {
  '@capacitor/core': {Capacitor:{isNativePlatform:()=>native}},
  '@capacitor/filesystem': {Directory:{Cache:'CACHE'},Encoding:{UTF8:'utf8'},Filesystem:fileOps},
  '@capacitor/share': {Share:{share:(request)=>shareFile(request)}},
};
const entryPoints = {
  files:'src/core/ui/exportFile.ts',
  audio:'src/core/tavern/tavernAudioAttachments.ts',
  draft:'src/core/tavern/tavernInputDrafts.ts',
  novel:'src/core/tavern/tavernNovelExport.ts',
  attach:'src/core/tavern/tavernTextAttachments.ts',
  prefs:'src/core/ui/localPreferences.ts',
};
const {outputFiles:[bundle]} = buildSync({
  stdin:{contents:Object.entries(entryPoints).map(([key,file])=>'export * as '+key+' from "./'+file+'";').join('\n'),resolveDir:process.cwd(),loader:'ts'},
  external:Object.keys(overrides), bundle:true, write:false, platform:'node', format:'cjs', logLevel:'error',
});
const out = {exports:{}};
new Function('require','module','exports',bundle.text)(name=>overrides[name]??req(name),out,out.exports);
const {files:exporter,audio,draft,novel,attach,prefs}=out.exports;
function reload() { const m={exports:{}};new Function('require','module','exports',bundle.text)(name=>overrides[name]??req(name),m,m.exports);return m.exports.draft; }
const source = fs.readFileSync('src/components/tavern/TavernChatTab.tsx','utf8');
const ast = ts.createSourceFile('TavernChatTab.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
function callback(name, scope, tag='') {
  let expr;
  const walk = (n) => {
    if (!tag && ts.isVariableDeclaration(n) && n.name.getText(ast)===name) expr=n.initializer;
    if (tag && ts.isJsxAttribute(n) && n.name.getText(ast)===name && n.parent.parent.tagName.getText(ast)===tag) expr=n.initializer.expression;
    if (!expr) n.forEachChild(walk);
  };
  walk(ast);
  assert(expr,tag+': '+name);
  const js=ts.transpileModule('const f='+expr.getText(ast),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
  return new Function(...Object.keys(scope),js+';return f;')(...Object.values(scope));
}
const card=(id)=>({id,name:'Fixture '+id, avatar:'', firstMessage:'Greeting'});
const row=(id,role,content,timestamp=1)=>({id,role,content,timestamp});
const defer=()=>{let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};};

const draftsKey='ycy_tavern_input_drafts_v1';
const storage=new Map();
let failRead=false, failWrite=false, failRemove=false;
globalThis.localStorage={
  getItem(key){if(failRead && key===draftsKey) throw Error('unreadable');return storage.get(key)??null;},
  setItem(key,value){if(failWrite && key===draftsKey) throw Error('quota');storage.set(key,String(value));},
  removeItem(key){if(failRemove) throw Error('read-only');storage.delete(key);},
};
const reset=()=>{storage.clear();failRead=failWrite=failRemove=false;};
test('quota failure cannot be masked by a second main-draft key or revive a cleared draft',()=>{
  reset();
  prefs.writePreference(prefs.draftKey('legacy'), 'old-only');
  const legacy=reload();
  const before=legacy.loadTavernInputDraft('legacy','main');
  const branch=legacy.loadTavernInputDraft('legacy','branch');
  failRemove=true;
  const couldClear=legacy.saveTavernInputDraft('legacy','main','');
  const memoryClear=legacy.loadTavernInputDraft('legacy','main');
  failRemove=false;
  assert.equal(legacy.saveTavernInputDraft('legacy','main',''),true);
  const durableClear=reload().loadTavernInputDraft('legacy','main');
  const current=reload();
  assert.equal(current.saveTavernInputDraft('draft','main','last durable'),true);
  const notices=[];
  failWrite=true;
  callback('setInput',{
    composerTextEpochRef:{current:0},setInputState:()=>{},branchLibraryRef:{current:{activeSessionId:'main'}},
    activeCardIdRef:{current:'draft'},saveTavernInputDraft:current.saveTavernInputDraft,
    ...prefs,setFeatureNotice:m=>notices.push(m)
  })('new unsent');
  assert.deepEqual({before,branch,couldClear,memoryClear,durableClear,
    memory:current.loadTavernInputDraft('draft','main'), afterReload:reload().loadTavernInputDraft('draft','main'),
    notices:notices.length, extraLegacyValue:prefs.loadDraft('draft')},
    {before:'old-only',branch:'',couldClear:false,memoryClear:'',durableClear:'',
    memory:'new unsent',afterReload:'last durable',notices:1,extraLegacyValue:''});
});
test('an unreadable draft index never overwrites other persisted drafts',()=>{
  reset();
  const d=reload();
  d.saveTavernInputDraft('owned','fork','existing other draft');
  const before=storage.get(draftsKey);
  failRead=true;
  const ok=d.saveTavernInputDraft('target','fork','new pending text');
  const pending=d.loadTavernInputDraft('target','fork');
  const unchanged=storage.get(draftsKey)===before;
  failRead=false;
  assert.deepEqual({ok,pending,unchanged, other:d.loadTavernInputDraft('owned','fork')},
    {ok:false,pending:'new pending text',unchanged:true,other:'existing other draft'});
});
test('per-card input history preserves full valid 150-character role IDs when clearing',()=>{
  reset();
  const id='a'.repeat(150);
  draft.recordTavernInputHistory('long role entry',id);
  draft.recordTavernInputHistory('other entry','second');
  const before=draft.loadTavernInputHistory({cardId:id})[0]?.cardId;
  draft.clearTavernInputHistory(id);
  assert.deepEqual({before,after:draft.loadTavernInputHistory().map(x=>x.text)},{before:id,after:['other entry']});
});
test('valid generic-MIME sound is attached using its extension, unsupported sound is not mislabeled as MP3',()=>{
  const wav=audio.createTavernAudioAttachmentFromDataUrl('sound.wav','data:application/octet-stream;base64,UklGRg==',4);
  const aac=audio.createTavernAudioAttachmentFromDataUrl('sound.aac','data:audio/aac;base64,UklGRg==');
  const unsupported={name:'sound.aiff',type:'audio/aiff'};
  assert.deepEqual({admitted:audio.isSupportedTavernAudioFile({name:'sound.wav',type:'application/octet-stream'}),
    mime:wav?.mimeType,format:wav?.format,aac:aac?.mimeType,
    unsupported:audio.isSupportedTavernAudioFile(unsupported),invalid:audio.createTavernAudioAttachmentFromDataUrl(unsupported.name,'data:audio/aiff;base64,UklGRg==')},
    {admitted:true,mime:'audio/wav',format:'wav',aac:'audio/aac',unsupported:false,invalid:null});
});
test('audio byte limits cannot be bypassed by size metadata, and malformed base64 is rejected',()=>{
  const oversized='data:audio/wav;base64,'+'A'.repeat(Math.ceil((audio.MAX_TAVERN_AUDIO_BYTES+3)/3)*4);
  const malformed=audio.parseDataUrlAudio('data:audio/wav;base64,AA=A')===null;
  const large=audio.createTavernAudioAttachmentFromDataUrl('sound.wav',oversized,1)===null;
  const correct=audio.createTavernAudioAttachmentFromDataUrl('sound.wav','data:audio/wav;base64,UklGRg==')?.sizeBytes;
  assert.deepEqual({malformed,large,correct},{malformed:true,large:true,correct:4});
});
test('BOM-encoded Windows text imports intact and truncation never writes half an emoji',async()=>{
  const win=Buffer.from('\uFEFF雨夜😀\r\n对白','utf16le');
  const reverse=Buffer.from(win).swap16();
  const [le,be]=await Promise.all([win,reverse].map(bytes=>attach.parseTavernAttachmentFile(new File([bytes],'night.txt'))));
  const cap=attach.createTavernTextAttachment('cap.txt','A'.repeat(23999)+'😀');
  assert.deepEqual({le:le?.content,be:be?.content,n:cap?.charCount,truncated:cap?.truncated},
    {le:'雨夜😀\n对白',be:'雨夜😀\n对白',n:23999,truncated:true});
});
test('an empty selected-only scope exports zero sections, never the complete story',()=>{
  const src=fs.readFileSync('src/components/tavern/hooks/useTavernBatchSelection.ts','utf8');
  const js=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const m={exports:{}};
  const react={useState:v=>[v,()=>{}],useCallback:f=>f,useMemo:f=>f()};
  new Function('require','module','exports',js)(n=>n==='react'?react:novel,m,m.exports);
  const rows=[row('first','assistant','First chapter'),row('second','user','A private passage')];
  const c=card('selected');
  const fromHook=m.exports.useTavernBatchSelection().buildCleanNovelExport(c,rows,'md',{useSelectedOnly:true});
  const direct=novel.exportTavernChatAsNovel(c,rows,{format:'md',selectedMessageIds:new Set()});
  const one=novel.exportTavernChatAsNovel(c,rows,{format:'md',selectedMessageIds:new Set(['first'])});
  const all=novel.exportTavernChatAsNovel(c,rows,{format:'md'});
  assert.deepEqual([fromHook.exportedCount,direct.exportedCount,one.exportedCount,all.exportedCount],[0,0,1,2]);
  assert(!fromHook.content.includes('private passage'));
});
test('clean novel preserves literal control tags in code but strips actual story metadata',()=>{
  const fence='\x60\x60\x60xml\n<StatusBlock>literal example</StatusBlock>\n\x60\x60\x60';
  const inline='\x60<details>literal inline</details>\x60';
  const result=novel.cleanMessageForNovelExport('正文\n\n'+fence+'\n\n'+inline+'\n<StatusBlock>hidden metadata</StatusBlock>');
  assert.deepEqual(result,'正文\n\n'+fence+'\n\n'+inline);
});
test('same-name JSONL exports cannot overwrite an in-flight share; browser preserves JSONL MIME',async()=>{
  assert.equal(networkRequests,0);
  native=true;files.clear();
  const activeCard=card('share'),notices=[];
  const scope={activeCard,activeCardIdRef:{current:activeCard.id},branchLibraryRef:{current:{activeSessionId:'main'}},
    messages:[],store:{getTavernModelConfig:()=>({})},exportSillyTavernJsonl:(_card,_user,rows)=>rows[0].content,
    showFeatureNotice:m=>notices.push(m),exportTextFileWithResult:exporter.exportTextFileWithResult,
    ...overrides['@capacitor/core'],...overrides['@capacitor/filesystem'],...overrides['@capacitor/share']};
  scope.handleTavernTextExport=callback('handleTavernTextExport',scope);
  const run=callback('exportCurrentAsJsonl',scope);
  const entered=defer(),release=defer();let firstPath,secondPath,seenFirst;
  shareFile=async({files:[path]})=>{
    if(!firstPath){firstPath=path;entered.resolve();await release.promise;seenFirst=files.get(path);}
    else {secondPath=path;throw Error('Share canceled');}
  };
  const first=run([row('1','assistant','first sample')]);
  await entered.promise;
  try {await run([row('2','assistant','second sample')]);} finally { release.resolve(); await first; }
  const secondNotice=notices[0],cache=[...files.values()];
  const prev=globalThis.document, create=URL.createObjectURL, revoke=URL.revokeObjectURL;
  let type;
  try{
    native=false;
    globalThis.document={createElement:()=>({click(){},remove(){}}),body:{appendChild(){}}};
    URL.createObjectURL=b=>{type=b.type;return 'blob:test';};
    URL.revokeObjectURL=()=>{};
    await exporter.exportTextFileWithResult('test.jsonl','{}');
  }finally{native=true;globalThis.document=prev;URL.createObjectURL=create;URL.revokeObjectURL=revoke;}
  assert.deepEqual({samePath:firstPath===secondPath,seenFirst,secondNotice,cache,type},{samePath:false,seenFirst:'first sample',
    secondNotice:'已取消导出',cache:['first sample'],type:'application/x-ndjson;charset=utf-8'});
});

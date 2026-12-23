// Test the shipped callbacks with fake Capacitor and an offline store.
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);

const fs = require('node:fs');
const assert = require('node:assert/strict');
const test = require('node:test');
const requireHere = require('node:module').createRequire(require('node:path').resolve('package.json'));
const { buildSync } = requireHere('esbuild');
const ts = requireHere('typescript');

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
  html:'src/core/tavern/tavernHtmlExporter.ts',
  recent:'src/core/tavern/tavernRecentChats.ts',
};
const {outputFiles:[bundle]} = buildSync({
  stdin:{contents:Object.entries(entryPoints).map(([key,file])=>'export * as '+key+' from "./'+file+'";').join('\n'),resolveDir:process.cwd(),loader:'ts'},
  external:Object.keys(overrides), bundle:true, write:false, platform:'node', format:'cjs', logLevel:'error',
});
const out = {exports:{}};
new Function('require','module','exports',bundle.text)(name=>overrides[name]??require(name),out,out.exports);
const {files:exporter,html,recent}=out.exports;
const source = (fs.readFileSync('src/components/tavern/TavernChatTab.tsx','utf8') + '\n' + fs.readFileSync('src/components/tavern/TavernChatModalsHost.tsx','utf8'));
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
async function chatFeedback() {
  native=true;
  files.clear();
  const noticed=[],returns=[],pending=[];
  const activeCard=card('feedback');
  const messages=[row('m1','assistant','Chapter body')];
  const e=new Error('disk offline');
  const scope={
    ...exporter, activeCard, activeCardIdRef:{current:activeCard.id}, branchLibraryRef:{current:{activeSessionId:'main'}}, messages, bookmarks:[messages[0]], activeArchiveId:null, archives:[],
    exportTavernChatAsHtml:html.exportTavernChatAsHtml, exportBookmarksAsMarkdown:()=> '# Bookmarks',
    store:{getTavernModelConfig:()=>({})}, chapterMarks:[], immersiveBodyText:x=>x,
    showFeatureNotice:value=>noticed.push(value),
    // The baseline discarded the export promise. Observe it without creating an unhandled rejection in this test.
    exportTextFile(...args){const promise=exporter.exportTextFile(...args);pending.push(promise.catch(error=>error.message));return promise;},
  };
  if (source.includes('const handleTavernTextExport =')) scope.handleTavernTextExport=callback('handleTavernTextExport',scope);
  shareFile=async()=>{throw new Error('Share canceled');};
  returns.push(await callback('onExportBookmarks',scope,'MessageFinderPanel')());
  await Promise.all(pending);
  const cancelNotice=noticed.at(-1);
  shareFile=async()=>{throw e;};
  returns.push(await callback('onExportHtml',scope,'TavernArchivesModal')());
  const settled=await Promise.all(pending);
  const failureNotice=noticed.at(-1);
  shareFile=async()=>({});
  returns.push(await callback('onExportBookmarks',scope,'MessageFinderPanel')());
  await Promise.all(pending);
  const successNotice=noticed.at(-1), cache=[...files.values()];
  const pendingEntered=defer(), pendingShare=defer();
  noticed.length=0;
  shareFile=()=>{pendingEntered.resolve();return pendingShare.promise;};
  const request=callback('onExportBookmarks',scope,'MessageFinderPanel')();
  await pendingEntered.promise;
  const noticeWhilePending=noticed.at(-1);
  scope.branchLibraryRef.current.activeSessionId='next';
  pendingShare.resolve({});
  await request;
  await Promise.all(pending);
  return {cancelNotice,failureNotice,successNotice,uncaughtByUi:settled.includes(e.message),cache,noticeWhilePending,noticeAfterSwitch:noticed.at(-1)};
}
async function sameName() {
  native=true;
  files.clear();
  const go=defer(),entered=defer();
  let seenFirst;
  let firstPath, secondPath;
  shareFile=async ({files:[path]})=>{
    if(!firstPath){firstPath=path;entered.resolve();await go.promise;seenFirst=files.get(path);}
    else {secondPath=path;throw new Error("Can't share while sharing is in progress");}
  };
  const first=exporter.exportTextFile('Story.html','first conversation');
  await entered.promise;
  try {await exporter.exportTextFile('Story.html','second conversation');}catch{}
  go.resolve();
  await first;
  return {seenFirst,samePath:firstPath===secondPath,remaining:[...files.values()],filename:firstPath.split('/').at(-1)};
}
async function webFailure() {
  native=false;
  const prev=globalThis.document, create=URL.createObjectURL, revoke=URL.revokeObjectURL;
  let attached=0, refs=0, error='';
  try {
    globalThis.document={
      createElement:()=>({click:()=>{throw new Error('download interrupted');},remove:()=>{attached--;}}),
      body:{appendChild:()=>{attached++;}},
    };
    URL.createObjectURL=()=>{refs++;return 'blob:mock';};
    URL.revokeObjectURL=()=>{refs--;};
    try{await exporter.exportTextFile('Story.html','sample');}catch (e){error=e.message;}
    return {attached,refs,error};
  } finally { globalThis.document=prev; URL.createObjectURL=create; URL.revokeObjectURL=revoke;native=true; }
}
function chapterMarks() {
  const messages=[row('constructor','assistant','No mark'),row('toString','user','No mark'),row('__proto__','assistant','Real mark')];
  const built=html.exportTavernChatAsHtml({
    title:'Fixture',userName:'Player',charName:'Actor',messages,
    chapters:Object.fromEntries([['__proto__','First Real Chapter']]),
  });
  return {anchors:[...built.matchAll(/href="#chapter-(\d+)"/g)].map(m=>Number(m[1])),actual:built.includes('First Real Chapter')};
}
function pins() {
  const map=new Map(), prev=globalThis.localStorage;
  globalThis.localStorage={getItem:key=>map.get(key)??null,setItem:(key,value)=>map.set(key,value)};
  try {
    recent.savePinnedTavernChatCardIds(['cold-card']);
    const active=card('active-card'), hidden=card('cold-card');
    let hydrated=false;
    const scope={
      ...recent, store:{hasHydratedCards:()=>hydrated,getCards:()=>hydrated?[active,hidden]:[active]},
      refreshRecentChatsList:()=>{}, showFeatureNotice:()=>{},
    };
    const toggle=callback('onTogglePin',scope,'TavernRecentChatsModal');
    toggle(active.id);
    const savedWhenCold=recent.loadPinnedTavernChatCardIds();
    hydrated=true;
    toggle(active.id);
    return {savedWhenCold,afterHydration:recent.loadPinnedTavernChatCardIds()};
  } finally { globalThis.localStorage=prev; }
}
async function recentOrder() {
  const restored={...card('restored'),lastChattedAt:1};
  const other={...card('other'),lastChattedAt:20};
  const sessions={
    restored:[row('new-turn','user','Newest timestamp',100),row('appended','assistant','Older appended segment',2)],
    other:[row('welcome','assistant','Greeting',3),row('finished','user','An older conversation',20)],
  };
  const result=await recent.buildRecentTavernChatsAsync([restored,other],async id=>sessions[id],{pinnedIds:[]});
  const restoredItem=result.find(x=>x.cardId==='restored');
  return {order:result.map(r=>r.cardId),preview:restoredItem.lastMessagePreview,activity:restoredItem.lastTimestamp};
}

test('export feedback distinguishes cancel, failure and confirmed share, and ignores a stale branch', async () => {
  const state=await chatFeedback();
  assert.equal(state.cancelNotice,'已取消导出');
  assert.equal(state.failureNotice,'导出失败，请重试');
  assert.equal(state.successNotice,'分享已提交：1 条剧情高光收藏 (.md)');
  assert.equal(state.uncaughtByUi,false);
  assert.deepEqual(state.cache,['# Bookmarks']);
  assert.equal(state.noticeWhilePending,undefined);
  assert.equal(state.noticeAfterSwitch,undefined);
});
test('native text exports with the same file name stage independent snapshots',async()=>{
  assert.deepEqual(await sameName(),{seenFirst:'first conversation',samePath:false,remaining:['first conversation'],filename:'Story.html'});
});
test('interrupted browser downloads remove the anchor and release the blob',async()=>{
  assert.deepEqual(await webFailure(),{attached:0,refs:0,error:'download interrupted'});
});
test('HTML ebook emits chapters only for real, own marks', () => {
  assert.deepEqual(chapterMarks(),{anchors:[3],actual:true});
});
test('pinning during cold hydration does not discard valid but not-yet-loaded card pins',()=>{
  assert.deepEqual(pins(),{savedWhenCold:['active-card','cold-card'],afterHydration:['cold-card']});
});
test('an appended older archive tail does not reorder the recent conversation by its old timestamp',async()=>{
  assert.deepEqual(await recentOrder(),{order:['restored','other'],preview:'Older appended segment',activity:100});
  assert.equal(networkRequests,0);
});

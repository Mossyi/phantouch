// Exercise real chapter storage and the source chat callbacks with in-memory storage.
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);

const fs=require('node:fs');
const assert=require('node:assert/strict');
const test=require('node:test');
const req=require('node:module').createRequire(require('node:path').resolve('package.json'));
const ts=req('typescript');
const {outputFiles:[bundled]}=req('esbuild').buildSync({
  entryPoints:['src/core/tavern/tavernChapters.ts'], platform:'node', format:'cjs', bundle:true, write:false,
});
const m={exports:{}};
new Function('require','module','exports',bundled.text)(req,m,m.exports);
const chapter=m.exports;
let networkRequests=0;
globalThis.fetch=()=>{networkRequests++;throw new Error('Offline test');};
const map=new Map();
let storageFailure='';
globalThis.localStorage={
  getItem:(key)=>{if(storageFailure==='read') throw new Error('storage unavailable');return map.get(key)??null;},
  setItem:(key,value)=>{if(storageFailure==='write') throw new Error('quota');map.set(key,String(value));},
};
const reset=()=>{storageFailure='';map.clear();};
const source=(fs.readFileSync('src/components/tavern/TavernChatTab.tsx','utf8') + '\n' + fs.readFileSync('src/components/tavern/tavernSlashExecutor.ts','utf8'));
const ast=ts.createSourceFile('TavernChatTab.tsx',source,ts.ScriptTarget.ESNext,true,ts.ScriptKind.TSX);
function expression(name,kind='var'){
 let found;
 function walk(n){
  if(kind==='var'&&ts.isVariableDeclaration(n)&&n.name.getText(ast)===name)found=n.initializer;
  if(kind==='prop'&&ts.isPropertyAssignment(n)&&n.name.getText(ast)===name)found=n.initializer;
  if(kind==='effect'&&ts.isCallExpression(n)&&n.expression.getText(ast)==='useEffect'
   &&n.arguments[0]?.getText(ast).includes('const nextKey =') && n.arguments[0]?.getText(ast).includes('const loadedOverride = loadChatSystemPromptOverride('))found=n;
  if(!found)n.forEachChild(walk);
 }
 walk(ast);return found?.getText(ast);
}
function evaluate(expr,scope){
  assert(expr,'Expected actual source expression');
  const code=ts.transpileModule('const result='+expr,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
  return new Function(...Object.keys(scope),code+';return result;')(...Object.values(scope));
}
const row=id=>({id,role:'assistant',content:'Content: '+id});
const legacySession='main', cardId='fixture';
function longIds(){
 reset();
 const idA='m'.repeat(120)+'a',idB='m'.repeat(120)+'b',cardLong='c'.repeat(150);
 chapter.setChatChapterMark(cardId,legacySession,idA,'A');
 chapter.setChatChapterMark(cardId,legacySession,idB,'B');
 chapter.setChatChapterMark(cardLong,legacySession,'message','Long card');
 return {
  first:chapter.loadChatChapterMarks(cardId,legacySession).map(x=>[x.messageId,x.title]),
  toc:chapter.buildChapterToc([row(idA),row(idB)],chapter.loadChatChapterMarks(cardId,legacySession)).map(x=>x.title),
  longCard:chapter.loadChatChapterMarks(cardLong,legacySession).map(x=>x.title),
 };
}
function caps(){
 reset();
 for(let i=0;i<81;i++)chapter.setChatChapterMark(cardId,legacySession,'m'+i,'chapter');
 const firstSession=chapter.loadChatChapterMarks(cardId,legacySession);
 const perSession={count:firstSession.length,keptOldest:firstSession.some(x=>x.messageId==='m0'),keptNew:firstSession.some(x=>x.messageId==='m80')};
 reset();
 for(let i=0;i<150;i++) chapter.setChatChapterMark(cardId,'s'+i,'m','stored');
 const newSession=chapter.setChatChapterMark(cardId,'s150','m','ghost');
 const keptSession=chapter.setChatChapterMark(cardId,'s0','m','edit existing');
 return {perSession,newVisible:chapter.loadChatChapterMarks(cardId,'s150').length,returned:Array.isArray(newSession)?newSession.length:newSession.ok,
  editReported:Array.isArray(keptSession)?keptSession[0]?.title:keptSession.ok,
  oldTitle:chapter.loadChatChapterMarks(cardId,'s0')[0]?.title};
}
function ui(){
 const notices=[];
 const scope={
  ...chapter,activeCard:{id:cardId}, activeCardIdRef:{current:cardId}, branchLibraryRef:{current:{activeSessionId:legacySession}},
  branchReadyRef:{current:true},branchCommitBusyRef:{current:false},
  messagesRef:{current:[row('m1')]},chapterTitleByMsgId:new Map(),chapterToc:[],
  chapterMarksVersion:0,window:{prompt:()=> 'A title'},openSlashInputDialogRef:{current:async ()=> scope.window.prompt()},setChapterMarksVersion:()=>{},
  showFeatureNotice:notice=>notices.push(notice),setShowChapterTocBar:()=>{},
  slashOwnerBranchId:legacySession,toolBranchId:legacySession,activeArchiveId:null,memoryState:{sessionId:legacySession},
 };
 const init=expression('getActiveChapterSessionId');
 if(init)scope.getActiveChapterSessionId=evaluate(init,scope);
 const persist=expression('persistChapterMark');
 if(persist)scope.persistChapterMark=evaluate(persist,scope);
 return {scope,notices};
}
async function quota(){
 reset();
 const {scope,notices}=ui();
 const edit=evaluate(expression('handleMarkChapter'),scope);
 storageFailure='write';
 await edit(scope.messagesRef.current[0]);
 storageFailure='';
 const failedNotice=notices.at(-1), storedAfterFailure=chapter.loadChatChapterMarks(cardId,legacySession).length;
 await edit(scope.messagesRef.current[0]);
 storageFailure='read';
 scope.window.prompt=()=> 'Attempt overwrite';
 await edit(scope.messagesRef.current[0]);
 storageFailure='';
 return {failedNotice,storedAfterFailure,readFailureNotice:notices.at(-1),final:chapter.loadChatChapterMarks(cardId,legacySession).map(x=>x.title)};
}
function scopedRender(){
 reset();
 chapter.setChatChapterMark(cardId,'main','m1','Main');
 chapter.setChatChapterMark(cardId,'next','m1','Next');
 const {scope}=ui();
 scope.useMemo=(fn,dep)=>{if(!sameDeps(memoDeps,dep)){memo=fn();memoDeps=dep;}return memo;};
 scope.useEffect=(fn,dep)=>{if(!sameDeps(effectDeps,dep)){fn();effectDeps=dep;}};
 let memoDeps,effectDeps,memo,guided,guideDraft,sys,sysDraft;
 function sameDeps(a,b){return a&&a.length===b.length&&a.every((x,i)=>Object.is(x,b[i]));}
 Object.assign(scope,{
  peekOneShotGuidedPrompt:key=>({text:'Director '+key,mode:'send'}),
  loadChatSystemPromptOverride:(_id,branch)=>({text:'System '+branch,mode:'append'}),
  setGuidedPromptState:value=>{guided=value?.text;},setGuidedDraftText:value=>{guideDraft=value;},setGuidedDraftMode:()=>{},
  setChatSysPromptOverrideState:value=>{sys=value?.text;},setChatSysPromptDraft:value=>{sysDraft=value;},setChatSysPromptMode:()=>{},
  inputHistoryCursorRef:{current:9},inputHistorySavedDraftRef:{current:'old recall'},
 });
 function render(branch){
  scope.branchLibraryRef.current={activeSessionId:branch};
  scope.memoryState={sessionId:branch};
  const id=expression('toolBranchId');
  if(id)scope.toolBranchId=evaluate(id,scope);
  const marked=evaluate(expression('chapterMarks'),scope).map(x=>x.title);
  evaluate(expression('tools','effect'),scope);
  return {marked,guided,guideDraft,sys,sysDraft,cursor:scope.inputHistoryCursorRef.current};
 }
 const first=render('main');
 scope.inputHistoryCursorRef.current=4;
 const next=render('next');
 return {first,next};
}
function lateSlash(){
 reset();
 const {scope}=ui();
 const mark=evaluate(expression('markChapter','prop'),scope);
 scope.branchLibraryRef.current={activeSessionId:'next'};
 const out=mark('Unfinished old command');
 const foreign=chapter.loadChatChapterMarks(cardId,'next').map(x=>x.title);
 scope.branchLibraryRef.current={activeSessionId:'main'};
 const sameBranch=mark('A fresh chapter');
 return {out,foreign,sameBranch,home:chapter.loadChatChapterMarks(cardId,'main').map(x=>x.title)};
}

test('chapter marks preserve full valid IDs and distinguish messages with a 120-character shared prefix',()=>{
  const result=longIds();
  assert.deepEqual(result.first,[['m'.repeat(120)+'a','A'],['m'.repeat(120)+'b','B']]);
  assert.deepEqual(result.toc,['A','B']);
  assert.deepEqual(result.longCard,['Long card']);
  assert.equal(chapter.setChatChapterMark(cardId,'bad::key','m','not main').ok,false);
  assert.equal(chapter.setChatChapterMark(cardId,'main','a'.repeat(201),'not truncated').ok,false);
});
test('chapter capacity protects existing marks, rejects a new branch at capacity and permits edits',()=>{
  assert.deepEqual(caps(),{perSession:{count:80,keptOldest:true,keptNew:false},newVisible:0,returned:false,editReported:true,oldTitle:'edit existing'});
  chapter.removeChatChapterMark(cardId,'s0','m');
  assert.equal(chapter.setChatChapterMark(cardId,'s150','m','now there is room').ok,true);
  assert.equal(chapter.loadChatChapterMarks(cardId,'s150').length,1);
});
test('chapter feedback reports actual persistence failures and unreadable data is not overwritten',async()=>{
  const result=await quota();
  assert.match(result.failedNotice,/保存失败/);
  assert.equal(result.storedAfterFailure,0);
  assert.match(result.readFailureNotice,/无法读取/);
  assert.deepEqual(result.final,['A title']);
  const original=map.get(chapter.TAVERN_CHAPTERS_STORAGE_KEY);
  storageFailure='write';
  assert.equal(chapter.removeChatChapterMark(cardId,'main','m1').ok,false);
  assert.equal(map.get(chapter.TAVERN_CHAPTERS_STORAGE_KEY),original);
  storageFailure='';
});
test('switching branches with the same active archive refreshes the chapter memo',()=>{
  const result=scopedRender();
  assert.deepEqual(result.first.marked,['Main']);
  assert.deepEqual(result.next.marked,['Next']);
});
test('switching branches reloads the director and system prompt editors and resets history navigation',()=>{
  const {next}=scopedRender();
  assert.deepEqual([next.guided,next.guideDraft,next.sys,next.sysDraft,next.cursor],
    ['Director fixture::next','Director fixture::next','System next','System next',-1]);
});
test('a delayed /chapter cannot mark the current branch after leaving its original branch',()=>{
  const result=lateSlash();
  assert.match(result.out,/已切换/);
  assert.deepEqual(result.foreign,[]);
  assert.match(result.sameBranch,/已在第 #1 楼/);
  assert.deepEqual(result.home,['A fresh chapter']);
  assert.equal(networkRequests,0);
});

// Exercise the production finder, store and JSX callback with an in-memory backend.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const fs=require('node:fs'),p=require('node:path'),assert=require('node:assert/strict'),test=require('node:test'),req=require('node:module').createRequire(p.resolve('package.json'));
const {buildSync}=req('esbuild'),ts=req('typescript');
const modules={data:'tavernData',branch:'tavernBranchMemory',backs:'tavernChatBackups',finder:'messageFinder'};
const {outputFiles:[out]}=buildSync({stdin:{contents:Object.entries(modules).map(([key,file])=>'export * as '+key+' from "./src/core/tavern/'+file+'.ts";').join('\n'),resolveDir:process.cwd(),loader:'ts'},platform:'node',bundle:true,format:'cjs',write:false,logLevel:'error'});
const m={exports:{}};new Function('require','module','exports',out.text)(req,m,m.exports);const {data,branch,backs,finder}=m.exports;
const chat=fs.readFileSync('src/components/tavern/TavernChatTab.tsx','utf8');
const ast=ts.createSourceFile('TavernChatTab.tsx',chat,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const handler=(name,scope,kind='var')=>{let expr;function walk(n){if(kind==='var'&&ts.isVariableDeclaration(n)&&n.name.getText(ast)===name)expr=n.initializer;
 if(kind==='prop'&&ts.isPropertyAssignment(n)&&n.name.getText(ast)===name)expr=n.initializer;
 if(kind==='jsx'&&ts.isJsxAttribute(n)&&n.name.getText(ast)===name&&ts.isJsxExpression(n.initializer))expr=n.initializer.expression;
 if(!expr)n.forEachChild(walk);}walk(ast);assert(expr,name);
 const s=ts.transpileModule('const f='+expr.getText(ast),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
 return new Function(...Object.keys(scope),s+';return f;')(...Object.values(scope));};
let requests=0;globalThis.fetch=()=>{requests++;throw Error('offline fixture');};
const map=new Map();let failKey='';
globalThis.localStorage={get length(){return map.size;},key:i=>[...map.keys()][i]??null,getItem:k=>map.get(k)??null,setItem:(k,v)=>{if(k===failKey)throw new DOMException('quota','QuotaExceededError');map.set(k,String(v));},removeItem:k=>map.delete(k)};
const store=data.TavernStore.getInstance(), msg=(id,role,content)=>({id,role,content,timestamp:1700000000000}),noop=()=>{};
const cardFor=(id)=>{const card={id,name:'Offline Fixture',source:'imported_json',firstMessage:'Greeting'};store.addCard(card);return card;};

function make(card, rows) {
  const refs = {
    activeCardIdRef: { current: card.id },
    messagesRef: { current: rows },
    branchLibraryRef: { current: branch.migrateLegacyBranchMemory({}, rows) },
    memoryEpochRef: { current: 0 },
    branchReadyRef: { current: true },
    branchCommitBusyRef: { current: false },
    requestControllerRef: { current: null },
    isLoadingRef: { current: false },
  };
  let shown, notice;
  const scope = {
    ...refs, activeCard: card, store,
    showFeatureNotice: value => { notice = value; },
    noteMemorySourcesChanged: noop,
    recordAutoBackupBeforeMutation: async (reason, history) => Boolean(await backs.saveTavernAutoBackupAsync(
      card.id, reason, history, refs.branchLibraryRef.current.activeSessionId,
    )),
    setMessages: next => { shown = next; },
    applyBranchLibrary: next => { refs.branchLibraryRef.current = next; },
    reconcileBranchLibrary: branch.reconcileBranchLibrary,
    bumpMemoryEpoch: () => { refs.memoryEpochRef.current++; },
    tavernMessagesFitStorage: data.tavernMessagesFitStorage,
  };
  scope.captureHistoryWrite = handler('captureHistoryWrite', scope);
  scope.commitActiveConversation = handler('commitActiveConversation', scope);
  return { scope, refs, get shown() { return shown; }, get notice() { return notice; } };
}
async function setup(id,rows){const card=cardFor(id);assert(await store.saveSessionAsync(card.id,rows));return Object.assign(make(card,await store.getSessionAsync(card.id)),{card});}

function replace(fixture,...params) { return handler('onReplaceAll',{...fixture.scope,replaceTextInTavernMessages:finder.replaceTextInTavernMessages},'jsx')(...params); }
const rowsForCollision=()=>[msg('user-1','user','plum'),{...msg('ai-1','assistant','plum'),candidateReplies:['plum','pear','peach'],activeCandidateIndex:0,swipeInfo:[{thinking:'one'},{thinking:'two',pinned:true},{thinking:'three'}]}];
async function oversize() {
 const f=await setup('finder-oversize',[msg('oversize','user','a'.repeat(501))]); const res=await replace(f,'a','x'.repeat(500),{});
 return {accepted:!!res?.totalReplacements,uiLength:f.shown?.[0]?.content.length??f.refs.messagesRef.current[0].content.length,savedLength:(await store.getSessionAsync(f.card.id))[0].content.length};
}
async function quotaLoss() {
 const f=await setup('finder-quota',[msg('quota','user','before')]); failKey='ycy_tavern_chat_'+f.card.id;
 try {
   const res=await replace(f,'before','after',{});
   return {accepted:!!res?.totalReplacements,ui:f.refs.messagesRef.current[0].content,saved:(await store.getSessionAsync(f.card.id))[0].content,error:res?.error};
 } finally { failKey=''; }
}
async function collision() {
 const f=await setup('finder-collision',rowsForCollision()); const res=await replace(f,'plum','pear',{});
 const saved=await store.getSessionAsync(f.card.id);
 return {accepted:!!res?.totalReplacements,inMemory:f.refs.messagesRef.current.map(m=>m.content),saved:saved.map(m=>m.content),variants:saved[1].candidateReplies,pinned:saved[1].swipeInfo?.[1]?.pinned,thinking:saved[1].swipeInfo?.[1]?.thinking};
}
const highlight=()=>finder.highlightMessage('İ猫 CAT','猫');
const longId=()=>{const id='A'.repeat(180); const added=finder.toggleMessageBookmark('long-bookmark',msg(id,'assistant','bookmarked'));return {added:added.length,reloaded:finder.loadMessageBookmarks('long-bookmark').map(row=>row.id.length)};};
const markdown=()=>finder.exportBookmarksAsMarkdown([{id:'first',content:'a',role:'user',savedAt:0},{id:'second',content:'b',role:'assistant',savedAt:0},{id:'orphan',content:'c',role:'assistant',savedAt:0}],[{id:'first'},{id:'second'}],'fixture').split('\n').filter(line=>line.startsWith('## '));

test('finder: per-message and aggregate oversized replacements leave every message untouched', async () => {
  assert.deepEqual(await oversize(),{accepted:false,uiLength:501,savedLength:501});
  const original=Array.from({length:11},(_,i)=>msg('cap-'+i,'user','a'.repeat(300)));
  const result=finder.replaceTextInTavernMessages(original,'a','x'.repeat(500));
  assert.match(result.error,/存储上限/);
  assert.equal(result.totalReplacements,0);
  assert.deepEqual(result.nextMessages,original);
});
test('finder: quota or branch switch cannot fabricate success; a valid replacement commits normally', async () => {
  const failed=await quotaLoss();
  assert.deepEqual([failed.accepted,failed.ui,failed.saved],[false,'before','before']);
  assert.match(failed.error,/未能保存/);
  const f=await setup('finder-branch',[msg('branch-fixture','user','before')]);
  const backup=f.scope.recordAutoBackupBeforeMutation;
  f.scope.recordAutoBackupBeforeMutation=async (...args)=>{
    const ok=await backup(...args);
    f.refs.memoryEpochRef.current++;
    return ok;
  };
  const stale=await replace(f,'before','after',{});
  assert.match(stale.error,/对话已变化/);
  assert.equal(f.shown,undefined);
  assert.equal((await store.getSessionAsync(f.card.id))[0].content,'before');
  f.scope.recordAutoBackupBeforeMutation=backup;
  assert.deepEqual(await replace(f,'before','after',{}),{matchedMessages:1,totalReplacements:1});
  assert.equal(f.shown[0].content,'after');
  assert.equal((await store.getSessionAsync(f.card.id))[0].content,'after');
  assert.equal(requests,0);
});
test('finder: candidate collision rejects the entire batch and preserves the pinned candidate', async () => {
  assert.deepEqual(await collision(),{
    accepted:false,inMemory:['plum','plum'],saved:['plum','plum'],variants:['plum','pear','peach'],pinned:true,thinking:'two',
  });
});
test('finder: matching and highlighting use original Unicode offsets and literal syntax',()=>{
  assert.deepEqual(highlight(),[{text:'İ',hit:false},{text:'猫',hit:true},{text:' CAT',hit:false}]);
  const sample='İ😀𐐀 [x]';
  for(const [query,expected] of [['😀','😀'],['𐐨','𐐀'],['[X]','[x]']]) {
    assert.deepEqual(finder.findMessageIds([{id:'x',content:sample}],query),['x']);
    const result=finder.highlightMessage(sample,query);
    assert.deepEqual(result.filter(row=>row.hit).map(row=>row.text),[expected]);
    assert.equal(result.map(row=>row.text).join(''),sample);
  }
});
test('finder: legitimate long bookmarks persist and the boundary is enforced consistently',()=>{
  assert.deepEqual(longId(),{added:1,reloaded:[180]});
  const id='Z'.repeat(200);
  finder.toggleMessageBookmark('limits',msg(id,'assistant','valid'));
  assert.throws(()=>finder.toggleMessageBookmark('limits',msg(id+'Z','assistant','invalid')),/无效/);
  assert.deepEqual(finder.loadMessageBookmarks('limits').map(row=>row.id),[id]);
  finder.toggleMessageBookmark('limits',msg(id,'assistant','valid'));
  assert.equal(finder.loadMessageBookmarks('limits').length,0);
});
test('finder: bookmark Markdown uses visible one-based floor numbers and labels old snapshots',()=>{
  assert.deepEqual(markdown(),['## 1. 玩家（#1）','## 2. fixture（#2）','## 3. fixture（历史快照）']);
});

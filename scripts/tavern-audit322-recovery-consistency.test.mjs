
import test from 'node:test';
import { createRequire } from 'node:module';
const require=createRequire(process.cwd()+'/package.json');
const assert=require('node:assert/strict'), fs=require('node:fs'), ts=require('typescript'), {buildSync}=require('esbuild');
const {IDBFactory}=require('fake-indexeddb');
const modules=['tavernChatBackups','tavernChatRepository','tavernData','tavernMemory','tavernBranchMemory'];
const {outputFiles:[bundled]}=buildSync({stdin:{contents:modules.map(n=>'export * from "./src/core/tavern/'+n+'.ts";').join('\n'),
 resolveDir:process.cwd(),loader:'ts'},platform:'node',bundle:true,format:'cjs',write:false,logLevel:'error'});
const chat=ts.createSourceFile('TavernChatTab.tsx',fs.readFileSync('src/components/tavern/TavernChatTab.tsx','utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
function findNode(matches) {
 let found;
 function visit(node) {if(matches(node)) found=node;if(!found) node.forEachChild(visit);}
 visit(chat);return found;
}
function extract(name){
 return findNode(node=>ts.isVariableDeclaration(node)&&node.name.getText(chat)===name)?.initializer;
}
function bind(node,scope){
 assert(node);
 const js=ts.transpileModule('const fn='+node.getText(chat),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
 return new Function(...Object.keys(scope),js+'; return fn;')(...Object.values(scope));
}
function fixture(t) {
 const prevStorage=globalThis.localStorage, prevIdb=globalThis.indexedDB;
 const values=new Map();
 globalThis.indexedDB=new IDBFactory();
 globalThis.localStorage={get length(){return values.size;},key:i=>[...values.keys()][i]??null,getItem:k=>values.get(k)??null,
  setItem:(k,v)=>values.set(k,String(v)),removeItem:k=>values.delete(k)};
 t.after(()=>{if(prevStorage) globalThis.localStorage=prevStorage;else delete globalThis.localStorage;
  if(prevIdb) globalThis.indexedDB=prevIdb;else delete globalThis.indexedDB;});
 const m={exports:{}};new Function('require','module','exports',bundled.text)(require,m,m.exports);
 return m.exports;
}

const card={id:'startup_card',name:'Fixture'},noop=()=>{};
const row=(id,role,content)=>({id,role,content,timestamp:1700000000000});
const chatRows=(tag)=>[row(tag+'_u','user',tag+' user'),row(tag+'_a','assistant',tag+' reply')];
const backup=(sid,name,time,messages=chatRows(name),branchMemory)=>({id:'backup_'+name,cardId:card.id,sessionId:sid,reason:name,
  createdAt:time,preview:name,messageCount:messages.length,messages,branchMemory});
const archive=(meta,name,time,updatedAt)=>({id:'archive_'+name,cardId:card.id,createdAt:time,updatedAt,messages:chatRows(name),branchMemory:meta});
function startup(api,{archives,backups,commitOk=true,legacyOk=true,loseScope=false}={}){
 const initialMessages=[row('init_first_mes','assistant','Opening')];
 const lib=api.setActiveSessionVariables(api.migrateLegacyBranchMemory({},[]),{room:'current'});
 const branchId=lib.activeSessionId;
 const meta=api.archiveBranchSnapshot(api.setActiveSessionVariables(lib,{room:'snapshot'}),chatRows('from_backup'));
 const ars=typeof archives==='function'?archives(branchId,meta):archives||[];
 const bks=typeof backups==='function'?backups(branchId,meta):backups||[];
 const activeCardIdRef={current:card.id},branchLibraryRef={current:lib},messagesRef={current:initialMessages},branchReadyRef={current:false};
 const legacyWrites=[], atomicWrites=[], painted=[], branchApplied=[], notes=[];
 const then=findNode(n=>ts.isCallExpression(n)&&n.expression.getText(chat)==='store.getSessionAsync(activeCard.id).then');
 const scope={...api,activeCard:card,nextLibrary:lib,saved:null,initialMessages,userName:'Player',
  activeCardIdRef,branchLibraryRef,messagesRef,branchReadyRef,
  store:{getChatArchivesAsync:async()=>ars,getMemory:()=>({}),
   saveSessionAsync:async(id,messages)=>{legacyWrites.push({id,messages});return legacyOk;},
   commitConversationSnapshot:async(id,messages,library,owns)=>{
    if(!owns())return false;atomicWrites.push({id,messages,variables:api.activeBranchSession(library).variables,branch:library.activeSessionId});
    return commitOk;
   }},
  loadTavernAutoBackupsAsync:async()=>bks,readPersistedTavernActiveBranchId:async()=>branchId,
  enrichInitialGreetingCandidates:xs=>xs,
  loadBranchLibraryAsync:async()=>{if(loseScope)activeCardIdRef.current='another_card';return lib;},
  normalizeTavernVariables:x=>x||{},resolveCardInitVariables:()=>({}),
  sessionHydratedCardIdRef:{current:null},lastLoadedMessagesRef:{current:null},userScrolledUpRef:{current:true},skipNextSaveRef:{current:false},
  applyBranchLibrary:library=>{branchLibraryRef.current=library;branchApplied.push(api.activeBranchSession(library).variables);},
  setMessages:rows=>painted.push(rows),showFeatureNotice:x=>notes.push(x),
 };
 return {pending:bind(then?.arguments[0],scope)(null),legacyWrites,atomicWrites,painted,branchApplied,notes,branchId,branchReadyRef};
}
test('a renamed old archive does not beat a newer backup during cold start',async t=>{
 const api=fixture(t);
 const h=startup(api,{archives:(_id,meta)=>[archive(meta,'old',100,300)],backups:(id,meta)=>[backup(id,'new',200,chatRows('new'),meta)]});
 await h.pending;
 assert.deepEqual(h.painted,[chatRows('new')]);
});
test('cold start compares all archives instead of selecting the first matching entry',async t=>{
 const api=fixture(t);
 const h=startup(api,{archives:(_id,meta)=>[archive(meta,'older_first',100,100),archive(meta,'newer_second',200,200)]});
 await h.pending;
 assert.deepEqual(h.painted,[chatRows('newer_second')]);
});
test('a one-message backup from a character without a greeting is eligible for recovery',async t=>{
 const api=fixture(t),one=[row('single','user','The first unsatisfied turn')];
 const h=startup(api,{backups:(id,meta)=>[backup(id,'one',200,one,meta)]});
 await h.pending;
 assert.deepEqual(h.painted,[one]);
});
test('cold recovery commits dialogue and stored branch variables together, or keeps the fallback view unchanged',async t=>{
 const api=fixture(t);
 const source={backups:(id,meta)=>[backup(id,'from_backup',200,chatRows('from_backup'),meta)]};
 const h=startup(api,source);await h.pending;
 assert.deepEqual(h.legacyWrites,[]);
 assert.deepEqual(h.atomicWrites,[{id:card.id,messages:chatRows('from_backup'),variables:{room:'snapshot'},branch:h.branchId}]);
 assert.deepEqual(h.branchApplied,[{room:'snapshot'}]);
 const faulty=startup(api,{...source,commitOk:false,legacyOk:false});await faulty.pending;
 assert.deepEqual(faulty.painted,[]);
 assert.deepEqual(faulty.branchApplied,[{room:'current'}]);
 assert.match(faulty.notes[0]||'',/恢复.*保存/);
 assert.equal(faulty.branchReadyRef.current,true);
});
test('a branch/card switch during the authoritative read never persists a stale cold-start recovery',async t=>{
 const api=fixture(t);
 const source={backups:(id,meta)=>[backup(id,'from_backup',200,chatRows('from_backup'),meta)]};
 const h=startup(api,{...source,loseScope:true});await h.pending;
 assert.deepEqual([h.legacyWrites.length,h.atomicWrites.length,h.painted.length],[0,0,0]);
});
test('a failed restore cannot evict the chosen oldest backup from a full recovery list',async t=>{
 const api=fixture(t),sample=chatRows('current');
 const lib=api.migrateLegacyBranchMemory({},sample);
 const metas=[];
 for(let i=0;i<5;i++)metas.push(await api.saveTavernAutoBackupAsync(card.id,'Backup '+i,chatRows('backup'+i),lib.activeSessionId));
 assert(metas.every(Boolean));const chosen=metas[0];
 const scope={...api,activeCard:card,activeCardIdRef:{current:card.id},branchLibraryRef:{current:lib},memoryEpochRef:{current:4},messagesRef:{current:sample},
  branchReadyRef:{current:true},requestControllerRef:{current:null},isLoadingRef:{current:false},
  setAutoBackups:noop,useCallback:fn=>fn,window:{confirm:()=>true},showFeatureNotice:noop};
 const record=bind(extract('recordAutoBackupBeforeMutation'),scope);
 let attempts=0;
 const restore=bind(extract('handleRestoreAutoBackup'),{...scope,recordAutoBackupBeforeMutation:record,commitActiveConversation:async()=>{attempts++;return false;}});
 assert.equal(await restore(chosen),false);
 assert.equal(attempts,1);
 const list=await api.loadTavernAutoBackupsAsync(card.id);
 assert.equal(list.length,5);assert(list.some(b=>b.id===chosen.id));
 assert.deepEqual(scope.messagesRef.current,sample);
});

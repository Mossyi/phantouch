
import test from 'node:test';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const fs=require('node:fs'),p=require('node:path'),assert=require('node:assert/strict'),req=require('node:module').createRequire(p.resolve('package.json'));
const {buildSync}=req('esbuild'),ts=req('typescript');
const {outputFiles:[out]}=buildSync({stdin:{contents:Object.entries({data:'tavernData',backs:'tavernChatBackups',draft:'tavernInputDrafts',branch:'tavernBranchMemory',merge:'tavernMessageSplitMerge'}).map(([key,file])=>'export * as '+key+' from "./src/core/tavern/'+file+'.ts";').join('\n'),resolveDir:process.cwd(),loader:'ts'},platform:'node',bundle:true,format:'cjs',write:false,logLevel:'error'});
const m={exports:{}};new Function('require','module','exports',out.text)(req,m,m.exports);const {data,backs,draft,branch,merge}=m.exports;
const chat=fs.readFileSync('src/components/tavern/TavernChatTab.tsx','utf8');
const ast=ts.createSourceFile('TavernChatTab.tsx',chat,ts.ScriptTarget.ES2022,true,ts.ScriptKind.TSX);
const handler=(name,scope)=>{let expr;function walk(n){if(ts.isVariableDeclaration(n)&&n.name.getText(ast)===name)expr=n.initializer;if(!expr)n.forEachChild(walk);}walk(ast);assert(expr);
 const s=ts.transpileModule('const f='+expr.getText(ast),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
 return new Function(...Object.keys(scope),s+';return f;')(...Object.values(scope));};
let calls=0;globalThis.fetch=()=>{calls++;throw Error('network not allowed for offline audit');};
const map=new Map();let failKey='';
globalThis.localStorage={get length(){return map.size;},key:i=>[...map.keys()][i]??null,getItem:k=>map.get(k)??null,setItem:(k,v)=>{if(k===failKey)throw new DOMException('quota','QuotaExceededError');map.set(k,String(v));},removeItem:k=>map.delete(k)};
const store=data.TavernStore.getInstance(), msg=(id,role,content)=>({id,role,content,timestamp:1700000000000}),noop=()=>{};
const card={id:'audit319',name:'Offline Fixture',source:'imported_json'};store.addCard(card);

test('duplicate preserves the full archive, assets and tags without evicting another archive',async()=>{
 const pic='data:image/png;base64,YQ==';
 const row={...msg('full','assistant','正文'.repeat(17500)+'TAIL'),images:[pic]};
 const original=await store.saveChatArchiveAsync(card.id,[row],'branch','Full fixture',{sourceMessageId:'full',tags:['保留']},{preserveFullMessages:true});
 assert.equal(original.messageStorage,'full');
 const notice=[];
 const duplicate=handler('duplicateArchive',{activeCard:card,activeCardIdRef:{current:card.id},store,refreshArchives:noop,showFeatureNotice:x=>notice.push(x)});
 await duplicate(original);
 const reread=await store.getChatArchivesAsync(card.id);
 const copy=reread.find(x=>x.parentArchiveId===original.id);
 assert(copy);
 assert.equal(copy.messages[0].content.length,35004);
 assert.deepEqual(copy.messages[0].images,[pic]);
 assert.equal(copy.messageStorage,'full');
 assert.deepEqual(copy.tags,['保留']);
 assert.equal(copy.sourceMessageId,'full');
 assert.match(notice.at(-1),/已复制/);
 for(let i=reread.length;i<data.MAX_TAVERN_CHAT_ARCHIVES;i++){
  assert(await store.saveChatArchiveAsync(card.id,[msg('filler_'+i,'user','Fixture')],'save','Existing '+i));
 }
 const before=(await store.getChatArchivesAsync(card.id)).map(x=>x.id);
 await duplicate(original);
 assert.deepEqual((await store.getChatArchivesAsync(card.id)).map(x=>x.id),before);
 assert.match(notice.at(-1),/复制失败/);
 console.log('Copy: 35,004 characters, image, tags and source ID retained; full archive library not evicted.');
});

test('archive append preserves distinct first media and only skips an identical assistant opening',async()=>{
 const a='https://example.invalid/first.png',b='https://example.invalid/other.png';
 const base={...msg('image_a','user','（发送了图片）'),images:[a]};
 const incoming={...msg('image_b','user','（发送了图片）'),images:[b]};
 const appended=backs.spliceTavernChatMessages([base],[incoming,msg('follow','assistant','Comment on image B')]);
 assert.equal(appended.addedCount,2);
 assert(await store.saveSessionAsync(card.id,appended.messages));
 assert.deepEqual((await store.getSessionAsync(card.id)).flatMap(x=>x.images||[]),[a,b]);
 const greeting=msg('opening','assistant','Same opening');
 assert.equal(backs.spliceTavernChatMessages([greeting],[{...greeting,timestamp:greeting.timestamp+1}]).addedCount,0);
 const changed=backs.spliceTavernChatMessages([{...greeting,images:[a]}],[{...greeting,images:[b]}]);
 assert.equal(changed.addedCount,1);
 assert.notEqual(changed.messages[1].id,greeting.id);
 assert.deepEqual(changed.messages.flatMap(x=>x.images),[a,b]);
 assert.equal(backs.spliceTavernChatMessages([greeting],[{...greeting,id:'different'}]).addedCount,1);
 console.log('Append: both images survive reload; only the identical assistant opening is suppressed.');
});

test('bubble merge retains the only scene image and rejects merging two standalone images',async()=>{
 const pic='data:image/png;base64,YQ==';
 const special={url:pic,caption:'Scene card',kind:'generated',isBurned:false};
 const base=[msg('old','assistant','First.'),{...msg('new','assistant','Second.'),flashImage:special}];
 assert(await store.saveSessionAsync(card.id,base));
 const old=await store.getSessionAsync(card.id);assert.equal(old[1].flashImage.url,pic);
 const res=merge.mergeMessageWithPrevious(old,'new');assert(res);
 assert(data.tavernMessagesFitStorage(res.nextMessages));
 assert(await store.saveSessionAsync(card.id,res.nextMessages));
 const read=await store.getSessionAsync(card.id);assert.equal(read.length,1);assert.deepEqual(read[0].flashImage,special);
 const earlier=[{...old[0],flashImage:special},old[1]];
 assert.match(merge.getMergeAttachmentLimitViolation(earlier,'new'),/场景图/);
 assert.equal(merge.mergeMessageWithPrevious(earlier,'new'),null);
 console.log('Merge: the second bubble scene image survives reload; two independent images are not merged.');
});

test('a full draft library keeps prior drafts and preserves the extra draft in memory',()=>{
 const now=Date.now;let i=100;
 try {
  Date.now=()=>++i;
  for(let j=0;j<80;j++)assert(draft.saveTavernInputDraft(card.id,'branch_'+j,'Unsent draft '+j));
  assert.equal(draft.saveTavernInputDraft(card.id,'branch_80','Unsent draft 80'),false);
  assert.equal(draft.loadTavernInputDraft(card.id,'branch_80'),'Unsent draft 80');
  assert.equal(draft.loadTavernInputDraft(card.id,'branch_0'),'Unsent draft 0');
  assert.equal(draft.saveTavernInputDraft(card.id,'branch_0','Updated original'),true);
  assert.equal(draft.loadTavernInputDraft(card.id,'branch_0'),'Updated original');
  const key='ycy_tavern_input_drafts_v1';
  assert.equal(Object.keys(JSON.parse(localStorage.getItem(key))).length,80);
  assert(!JSON.parse(localStorage.getItem(key))[card.id+'::branch_80']);
  draft.clearTavernInputDraft(card.id,'branch_1');
  assert.equal(draft.saveTavernInputDraft(card.id,'branch_80',draft.loadTavernInputDraft(card.id,'branch_80')),true);
  assert.equal(JSON.parse(localStorage.getItem(key))[card.id+'::branch_80'].text,'Unsent draft 80');
  assert.equal(draft.loadTavernInputDraft(card.id,'branch_0'),'Updated original');
 } finally {Date.now=now;}
 console.log('Drafts: all 80 old drafts retained; new draft held in memory then saved when a slot is freed.');
});

function scopeFor(history){
 const library=branch.migrateLegacyBranchMemory({},history);
 const scope={activeCard:card,activeCardIdRef:{current:card.id},branchLibraryRef:{current:library},messagesRef:{current:history},memoryEpochRef:{current:0},
  branchReadyRef:{current:true},branchCommitBusyRef:{current:false},isLoadingRef:{current:false},requestControllerRef:{current:null},isLoading:false,
  noteMemorySourcesChanged:noop,window:{confirm:()=>true},canSplitMessage:merge.canSplitMessage,splitMessageByParagraphs:merge.splitMessageByParagraphs,
  tavernMessagesFitStorage:data.tavernMessagesFitStorage,reconcileBranchLibrary:branch.reconcileBranchLibrary,
  applyBranchLibrary:x=>{scope.branchLibraryRef.current=x;},bumpMemoryEpoch:()=>{scope.memoryEpochRef.current++;}};
 const shown=[],notices=[];
 Object.assign(scope,{setMessages:x=>shown.push(x),showFeatureNotice:x=>notices.push(x),
   recordAutoBackupBeforeMutation:async(reason,rows)=>Boolean(await backs.saveTavernAutoBackupAsync(card.id,reason,rows,scope.branchLibraryRef.current.activeSessionId)),
   store});
 scope.commitActiveConversation=handler('commitActiveConversation',scope);
 return {scope,shown,notices};
}

test('bulk delete does not change UI or selection if the durable transaction fails',async()=>{
 const original=[msg('remove','user','This remains after failed write'),msg('keep','assistant','Reply.')];
 assert(await store.saveSessionAsync(card.id,original));
 const history=await store.getSessionAsync(card.id),{scope,shown,notices}=scopeFor(history);
 let exited=false;
 const remove=handler('handleBulkDeleteSelected',{...scope,bulkSelectedIds:['remove'],
  setBulkSelectedIds:()=>{exited=true;},setBulkSelectMode:noop});
 failKey='ycy_tavern_chat_'+card.id;
 try {
   await remove();
   assert.equal(scope.messagesRef.current,history);
   assert.equal(shown.length,0);assert.equal(exited,false);
   assert.deepEqual((await store.getSessionAsync(card.id)).map(x=>x.id),['remove','keep']);
   assert.match(notices.at(-1),/删除未能保存/);
 }finally{failKey='';}
 await remove();
 assert.equal(exited,true);assert.deepEqual(shown.at(-1).map(x=>x.id),['keep']);
 assert.deepEqual((await store.getSessionAsync(card.id)).map(x=>x.id),['keep']);
 console.log('Bulk delete: quota failure leaves originals and selection; retry commits and then changes UI.');
});

test('split does not replace the original on failed persistence or after branch switch',async()=>{
 const original=[msg('split','assistant','First paragraph.\n\nSecond paragraph.')];
 assert(await store.saveSessionAsync(card.id,original));
 const history=await store.getSessionAsync(card.id),{scope,shown,notices}=scopeFor(history);
 const split=handler('handleSplitMessage',scope);
 failKey='ycy_tavern_chat_'+card.id;
 try {
  await split(history[0]);
  assert.equal(scope.messagesRef.current,history);
  assert.equal(shown.length,0);assert.equal((await store.getSessionAsync(card.id)).length,1);
  assert.match(notices.at(-1),/拆分未能保存/);
 }finally{failKey='';}
 let finish; const pending=handler('handleSplitMessage',{...scope,recordAutoBackupBeforeMutation:()=>new Promise(r=>{finish=r;})})(history[0]);
 const switched=[msg('split','assistant','Separate branch.')];
 scope.messagesRef.current=switched;scope.memoryEpochRef.current++;
 finish(true);await pending;
 assert.equal(scope.messagesRef.current,switched);assert.equal(shown.length,0);
 scope.messagesRef.current=history;
 await split(history[0]);assert.equal(shown.at(-1).length,2);
 assert.deepEqual((await store.getSessionAsync(card.id)).map(x=>x.content),['First paragraph.','Second paragraph.']);
 console.log('Split: quota and branch changes leave history untouched; successful split round-trips two rows.');
});
test.after(()=>assert.equal(calls,0));

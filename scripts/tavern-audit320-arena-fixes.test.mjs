// Exercise real JSX-rendered arena callbacks, the production history store, and offline model doubles.
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);

const fs=require('node:fs'),p=require('node:path'),assert=require('node:assert/strict'),test=require('node:test'),req=require('node:module').createRequire(p.resolve('package.json'));
const {buildSync}=req('esbuild'),ts=req('typescript');
const modules={data:'tavernData',branch:'tavernBranchMemory',ed:'tavernMessageEditHistory',memory:'tavernMemory',backs:'tavernChatBackups',swipe:'tavernSwipeGallery',slash:'tavernSlashCommands',jsonl:'tavernJsonl'};
const {outputFiles:[out]}=buildSync({stdin:{contents:Object.entries(modules).map(([key,file])=>'export * as '+key+' from "./src/core/tavern/'+file+'.ts";').join('\n'),resolveDir:process.cwd(),loader:'ts'},platform:'node',bundle:true,format:'cjs',write:false,logLevel:'error'});
const m={exports:{}};new Function('require','module','exports',out.text)(req,m,m.exports);const {data,branch,ed,memory,backs,swipe,slash,jsonl}=m.exports;
const chat=(fs.readFileSync('src/components/tavern/TavernChatTab.tsx','utf8') + '\n' + fs.readFileSync('src/components/tavern/TavernChatModalsHost.tsx','utf8'));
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
function make(card,rows,opening='Greeting'){
 const refs={activeCardIdRef:{current:card.id},messagesRef:{current:rows},branchLibraryRef:{current:branch.migrateLegacyBranchMemory({},rows)},memoryEpochRef:{current:0},
   branchReadyRef:{current:true},branchCommitBusyRef:{current:false},requestControllerRef:{current:null},isLoadingRef:{current:false},branchHydrationRef:{current:Promise.resolve()}};
 let spoken=0,shown,notice,archives;
 const scope={...refs,activeCard:card,store,confirm:()=>true,window:{confirm:()=>true},activeArchiveId:null,isLoading:false,
  resetStreamingReply:noop,setIsLoading:noop,setRegeneratingMessageId:noop,setContinuingMessageId:noop,setPendingAutoSwipe:noop,
  suggestionControllerRef:{current:null},aiImageControllerRef:{current:null},immersiveStory:false,activeBranchSession:branch.activeBranchSession,
  buildInitialGreetingMessage:()=>msg('init_first_mes','assistant',opening),startFreshBranchSession:branch.startFreshBranchSession,
  resolveCardInitVariables:()=>({}),updateChatVariables:noop,setInput:noop,setAttachedImages:noop,setShowActionMenu:noop,setActiveArchiveId:noop,
  runAutoQuickReplies:noop,showFeatureNotice:x=>{notice=x;},refreshArchives:async()=>{archives=await store.getChatArchivesAsync(card.id);},
  archiveBranchSnapshot:branch.archiveBranchSnapshot,recordAutoBackupBeforeMutation:async(reason,history)=>Boolean(await backs.saveTavernAutoBackupAsync(card.id,reason,history,refs.branchLibraryRef.current.activeSessionId)),
  setMessages:x=>{shown=typeof x==='function'?x(refs.messagesRef.current):x;},applyBranchLibrary:x=>{refs.branchLibraryRef.current=x;},
  reconcileBranchLibrary:branch.reconcileBranchLibrary,bumpMemoryEpoch:()=>{refs.memoryEpochRef.current++;},
  setBulkSelectedIds:noop,setBulkSelectMode:noop,noteMemorySourcesChanged:noop,chatVariables:{},isGroupScene:false,
  createMessageId:()=> 'inserted',transformImmersiveBody:(_text,fn)=>fn(),sanitizeTavernVisibleContent:x=>x,deduceTavernEmotion:()=>({emotion:'neutral'}),
  applyStRegexScripts:x=>x,tavernMessagesFitStorage:data.tavernMessagesFitStorage,
  recordMessageEditSnapshot:ed.recordMessageEditSnapshot,forkBranchSession:branch.forkBranchSession,commitLibrary:()=>true,
  setEditingMessage:noop,setSwipeGridMessageId:noop,aiImageGeneratingId:null,regeneratingMessageId:null,continuingMessageId:null,editingMessage:null,
  activateTavernSwipe:swipe.activateTavernSwipe,getActiveTavernSwipeIndex:swipe.getActiveTavernSwipeIndex,deleteSingleSwipeAt:swipe.deleteSingleSwipeAt,undoMessageEditSnapshot:ed.undoMessageEditSnapshot,getMessageSpeaker:()=>card,appendSafeSceneReplies:async()=>{spoken++;},
  computeSummarizedHidePlan:memory.computeSummarizedHidePlan,applyHideSummarizedMessages:memory.applyHideSummarizedMessages,
  restoreHiddenSummarizedMessages:memory.restoreHiddenSummarizedMessages,
 };
 for(const name of ['startNewConversation','saveMessageCheckpoint','deleteAssistantCandidate','commitHistoryRemoval']){
  if(chat.includes('const '+name+' ='))scope[name]=handler(name,scope);
 }
 scope.saveArchive=handler('saveArchive',scope);
 scope.commitActiveConversation=handler('commitActiveConversation',scope);
 if(chat.includes('const captureHistoryWrite ='))scope.captureHistoryWrite=handler('captureHistoryWrite',scope);
 for(const name of ['saveArchive','commitActiveConversation','commitHistoryRemoval','startNewConversation','saveMessageCheckpoint','deleteAssistantCandidate']){
  if(chat.includes('const '+name+' ='))scope[name]=handler(name,scope);
 }
 return {scope,refs,get spoken(){return spoken;},get shown(){return shown;},get notice(){return notice;}};
}
async function setup(id,rows,opening){const card=cardFor(id);assert(await store.saveSessionAsync(card.id,rows));return Object.assign(make(card,await store.getSessionAsync(card.id),opening),{card});}

const pause=()=>new Promise(resolve=>setImmediate(resolve));
const modalSource=fs.readFileSync('src/components/tavern/TavernModelArenaModal.tsx','utf8');
const modalAst=ts.createSourceFile('TavernModelArenaModal.tsx',modalSource,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const md=modalAst.statements.flatMap(n=>n.declarationList?.declarations??[]).find(n=>n.name.getText(modalAst)==='TavernModelArenaModal');
const modalCode=ts.transpileModule('const render='+md.initializer.getText(modalAst),{compilerOptions:{target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React}}).outputText;
function strings(x){if(x==null||x===false)return '';if(Array.isArray(x))return x.map(strings).join('');if(typeof x==='object')return strings(x.props?.children);return String(x);}
function buttons(x,typ,result=[]){if(Array.isArray(x)){for(const row of x)buttons(row,typ,result);}else if(x&&typeof x==='object'){if(x.type===typ)result.push(x);buttons(x.props?.children,typ,result);}return result;}
function mountArena(extra={}){
 const state=[],refs=[],effects=[];
 let si=0,ri=0,ei=0,tree;
 const props={
  open:true,onClose:()=>{},currentModelLabel:'System',profiles:[{id:'alt',name:'Alternate',model:'alt'}],
  initialPrompt:'original prompt',
  onRunModel:async id=>({content:'answer for '+id,modelLabel:id,latencyMs:2}),
  captureBattleGuard:()=>()=>true,
  onAdoptResult:async ()=>null,
  ...extra,
 };
 const useState=initial=>{const idx=si++;if(!(idx in state))state[idx]=typeof initial==='function'?initial():initial;return [state[idx],v=>{state[idx]=typeof v==='function'?v(state[idx]):v;}];};
 const useRef=initial=>{const idx=ri++;return refs[idx]??(refs[idx]={current:initial});};
 let queued=[];
 const useEffect=(fn,deps)=>{const idx=ei++,prev=effects[idx];if(!prev||!deps||deps.length!==prev.deps.length||!deps.every((dep,k)=>Object.is(dep,prev.deps[k])))queued.push(()=>{prev?.clean?.();effects[idx]={deps,clean:fn()};});};
 const React={createElement:(type,p,...children)=>({type,props:{...p,children}}),useRef,useState,useEffect};
 const icon=()=>null;
 const render=new Function('React','useState','useRef','useEffect','createPortal','Check','Loader2','Sparkles','Swords','X','estimateTavernTokenCount',modalCode+';return render;')(React,useState,useRef,useEffect,x=>x,icon,icon,icon,icon,icon,()=>1);
 function draw(){si=ri=ei=0;queued=[];tree=render(props);for(const effect of queued)effect();return tree;}
 function click(label){const node=buttons(tree,'button').find(x=>strings(x).includes(label));if(node&&!node.props.disabled) return {clicked:true,result:node.props.onClick()};return {clicked:false};}
 function changePrompt(value){buttons(tree,'textarea')[0].props.onChange({target:{value}});}
 draw();
 return {props,draw,click,changePrompt,text:()=>strings(tree)};
}
async function adoptedPrompt(stale=false){
 let owned=true,completed;
 const m=mountArena({captureBattleGuard:()=>()=>owned,onAdoptResult:async value=>{completed=value.userPrompt;return null;}});
 m.click('开始双路对决');
 await pause();
 m.draw();
 m.changePrompt('edited after generation');
 if(stale)owned=false;
 m.draw();
 await m.click('采纳左侧').result;
 await pause();
 m.draw();
 return {prompt:completed,text:m.text().includes('对话已变化')};
}
async function profileRefresh(){
 const signals=[];let release;
 const wait=new Promise(r=>{release=r;});
 const m=mountArena({onRunModel:async (id,_prompt,signal)=>{signals.push(signal);await wait;return {content:'answer for '+id,modelLabel:id,latencyMs:1};}});
 m.click('开始双路对决');
 m.props.profiles=m.props.profiles.map(x=>({...x}));
 m.draw();release();
 await pause();m.draw();
 return {signals:signals.map(s=>s.aborted),stuck:m.text().includes('双路并发生成中'),answer:m.text().includes('answer for alt')};
}
async function modelRoute(){
 const called=[];
 const resolve=profile=>({config:profile});
 const system={apiKey:'local-fixture',baseUrl:'http://fixture.invalid',model:'system-model'};
 const profiles=[{id:'dzmm',provider:'dzmm',model:'dzmm-model',name:'D'},{id:'custom',provider:'custom',model:'chosen',name:'C',baseUrl:'http://chosen.invalid',apiKey:'fixture'}];
 const f=await setup('arena-route',[msg('recent','assistant','hello')]);
 const scope={...f.scope,performance,Date,loadTavernConnectionProfiles:()=>profiles,
   applyConnectionProfileToConfig:p=>p,resolveCardEffectiveModelConfig:()=>resolve({provider:'system'}),
   useAppStore:{getState:()=>({llmConfig:system})},generationConfig:{temperature:0.8,topP:1,maxTokens:500},
   immersiveHistoryText:x=>x,sanitizeTavernVisibleContent:x=>x,
   LLMClient:class {constructor(cfg){this.cfg=cfg;}async sendMessage(){called.push(this.cfg.model);return {reply:'answer'};}},
 };
 const run=handler('onRunModel',scope,'jsx');
 const errors=[];
 for(const id of ['deleted','dzmm','custom']){
  try{const r=await run(id,'test',new AbortController().signal);errors.push(r.error??null);}catch(e){errors.push(e.message);}
 }
 return {called,errors};
}
async function adoption(mode){
 const f=await setup('arena-'+mode,[msg('old','assistant','Old answer')]);
 store.setActiveCard(f.card.id);
 let ids=0;
 const run=handler('onAdoptResult',{...f.scope,createMessageId:prefix=>prefix+'-'+(++ids)},'jsx');
 const output={content:'First',thinking:'Thought A',modelLabel:'Model A',latencyMs:50};
 const alternative={content:mode==='duplicate'?'First':'Second',thinking:'Thought B',modelLabel:'Model B',latencyMs:60};
 if(mode==='quota')failKey='ycy_tavern_chat_'+f.card.id;
 let result;
 try{
  result=await run({userPrompt:mode==='oversize'?'p'.repeat(200001):'Original prompt',winner:output,runnerUp:alternative,keepBothAsSwipes:mode!=='quota'&&mode!=='oversize',isCurrent:()=>mode!=='stale'});
 }finally{failKey='';}
 const saved=await store.getSessionAsync(f.card.id);
 const current=f.refs.messagesRef.current;
 const last=saved.at(-1);
 return {result,shown:current.length,persisted:saved.length,notice:f.notice,swipes:last?.candidateReplies,
  thoughts:last?.swipeInfo?.map(slot=>slot?.thinking),models:last?.swipeInfo?.map(slot=>slot?.usage?.model),
  storedPromptSize:saved.find(m=>m.role==='user')?.content.length};
}

test('arena adoption uses the prompt captured when the two models ran',async()=>{
 assert.deepEqual(await adoptedPrompt(),{prompt:'original prompt',text:false});
});
test('a profile-list identity refresh neither cancels a battle nor leaves the running UI stuck',async()=>{
 assert.deepEqual(await profileRefresh(),{signals:[false,false],stuck:false,answer:true});
});
test('deleted and unsupported DZMM profiles never send history through the system model',async()=>{
 const r=await modelRoute();
 assert.deepEqual(r.called,['chosen']);
 assert.match(r.errors[0],/已删除/);
 assert.match(r.errors[1],/暂不支持 DZMM/);
 assert.equal(r.errors[2],null);
 assert.equal(requests,0);
});
test('quota failure and truncated replies do not mutate the visible or persisted conversation',async()=>{
 const quota=await adoption('quota');
 assert.match(quota.result,/未能保存/);
 assert.deepEqual([quota.shown,quota.persisted,quota.notice],[1,1,undefined]);
 const oversize=await adoption('oversize');
 assert.match(oversize.result,/超过存储上限/);
 assert.deepEqual([oversize.shown,oversize.persisted,oversize.storedPromptSize],[1,1,undefined]);
});
test('a stale round is blocked at both the modal and the parent history write',async()=>{
 assert.deepEqual(await adoptedPrompt(true),{prompt:undefined,text:true});
 const stale=await adoption('stale');
 assert.match(stale.result,/对话已变化/);
 assert.deepEqual([stale.shown,stale.persisted],[1,1]);
});
test('dual adoption stores each candidate and its thinking and model; duplicate text is not reported as two replies',async()=>{
 const dual=await adoption('dual');
 assert.equal(dual.result,null);
 assert.deepEqual([dual.shown,dual.persisted],[3,3]);
 assert.deepEqual(dual.swipes,['First','Second']);
 assert.deepEqual(dual.thoughts,['Thought A','Thought B']);
 assert.deepEqual(dual.models,['Model A','Model B']);
 const duplicate=await adoption('duplicate');
 assert.match(duplicate.result,/两条不同/);
 assert.deepEqual([duplicate.shown,duplicate.persisted],[1,1]);
});

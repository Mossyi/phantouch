import {readLargeTavernValueAsync,writeLargeTavernValueAsync} from '../tavern/tavernLargeStorage';
export const MATCH_TEMPLATES_KEY='ycy_match_templates_v1',MAX_MATCH_SCENES=20,MAX_MATCH_SNIPPETS=15;
export interface MatchSceneTemplate{id:string;name:string;scene:string;opening:string}
export interface MatchSnippet{id:string;text:string}
export interface MatchTemplates{scenes:MatchSceneTemplate[];snippets:MatchSnippet[]}
export const DEFAULT_MATCH_SNIPPETS=['你继续说，我在听。','（轻轻点头）','换个话题吧。','你是怎么想的？'] as const;
const trim=(v:unknown,n:number)=>typeof v==='string'?Array.from(v.trim()).slice(0,n).join('').trim():'';
const key=(s:string)=>s.normalize('NFKC').replace(/\s+/g,' ').toLowerCase();
const validId=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(v);
const sceneItem=(r:Partial<MatchSceneTemplate>|null)=>r&&validId(r.id)&&trim(r.name,40)&&trim(r.scene,300)?{id:r.id,name:trim(r.name,40),scene:trim(r.scene,300),opening:trim(r.opening,160)}:undefined;
const snippetItem=(r:Partial<MatchSnippet>|null)=>r&&validId(r.id)&&trim(r.text,120)?{id:r.id,text:trim(r.text,120)}:undefined;
export function normalizeMatchTemplates(raw:unknown):MatchTemplates{
 const data=raw&&typeof raw==='object'?raw as Partial<MatchTemplates>:{};
 const normalize=<T extends {id:string}>(list:unknown,fn:(r:T|null)=>T|undefined,keyOf:(r:T)=>string,limit:number)=>{
  const ids=new Set<string>(),seen=new Set<string>(),out:T[]=[];
  if(Array.isArray(list))for(const value of list){
   const row=fn(value);if(!row)continue;
   const textKey=key(keyOf(row));
   if(ids.has(row.id)||seen.has(textKey))continue;
   out.push(row);ids.add(row.id);seen.add(textKey);
   if(out.length===limit)break;
  }
  return out;
 };
 return {scenes:normalize(data.scenes,sceneItem,r=>r.name,MAX_MATCH_SCENES),snippets:normalize(data.snippets,snippetItem,r=>r.text,MAX_MATCH_SNIPPETS)};
}
let queue:Promise<unknown>=Promise.resolve();
async function readTemplates(){
 const raw=JSON.parse(await readLargeTavernValueAsync(MATCH_TEMPLATES_KEY)??'{"scenes":[],"snippets":[]}');
 if(!raw||!Array.isArray(raw.scenes)||!Array.isArray(raw.snippets))throw new Error('模板存档格式异常。');
 return normalizeMatchTemplates(raw);
}
export async function loadMatchTemplates(){await queue;return readTemplates();}
type MatchTemplateAction={kind:'scene';value:Omit<MatchSceneTemplate,'id'>&{id?:string}}|{kind:'snippet';value:Omit<MatchSnippet,'id'>&{id?:string}}|{kind:'removeScene';id:string}|{kind:'removeSnippet';id:string};
export function updateMatchTemplates(action:MatchTemplateAction){
 const job=queue.then(async()=>{
  const all=await readTemplates();
  if(action.kind==='removeScene')all.scenes=all.scenes.filter(r=>r.id!==action.id);
  else if(action.kind==='removeSnippet')all.snippets=all.snippets.filter(r=>r.id!==action.id);
  else{
   const id=action.value.id??(globalThis.crypto?.randomUUID?.()??'m_'+Date.now()+'_'+Math.random().toString(36).slice(2));
   const put=<T extends {id:string}>(list:T[],value:T|undefined,keyOf:(v:T)=>string,limit:number)=>{
    if(!value)throw new Error('内容不能为空。');
    if(list.some(r=>r.id!==id&&key(keyOf(r))===key(keyOf(value))))throw new Error('已有相同内容。');
    const at=list.findIndex(r=>r.id===id);
    if(at>=0){list[at]=value;return;}
    if(action.value.id)throw new Error('条目已被删除。');
    if(list.length>=limit)throw new Error('已达 '+limit+' 条上限，请先整理一条。');
    list.push(value);
   };
   if(action.kind==='scene')put(all.scenes,sceneItem({...action.value,id}),r=>r.name,MAX_MATCH_SCENES);
   else put(all.snippets,snippetItem({...action.value,id}),r=>r.text,MAX_MATCH_SNIPPETS);
  }
  if(!(await writeLargeTavernValueAsync(MATCH_TEMPLATES_KEY,JSON.stringify(all))).persisted)throw new Error('未能保存模板库。');
  return all;
 });
 queue=job.catch(()=>undefined);
 return job;
}
/** Applies a quick phrase at the current UTF-16 selection without replacing the rest of the draft. */
export function insertMatchSnippet(draft:string,text:string,start:number,end:number,limit:number){
 const from=Math.min(draft.length,Math.max(0,start)),to=Math.min(draft.length,Math.max(from,end));
 const free=Math.max(0,limit-(draft.length-(to-from)));
 let insert=text.slice(0,free);
 if(/[\uD800-\uDBFF]$/.test(insert))insert=insert.slice(0,-1);
 return insert?{draft:draft.slice(0,from)+insert+draft.slice(to),cursor:from+insert.length}:{draft,cursor:from};
}

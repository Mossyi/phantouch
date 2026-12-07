export interface MatchRecap {title:string;summary:string;updatedAt:number}
const clean=(value:unknown,cap:number)=>typeof value==='string'?Array.from(value.replace(/[\u0000-\u001f\u007f]+/g,' ').trim()).slice(0,cap).join(''):'';
export function normalizeMatchRecap(value:unknown):MatchRecap|undefined {
 if(!value||typeof value!=='object')return;
 const r=value as Partial<MatchRecap>,title=clean(r.title,45),summary=clean(r.summary,300);
 if(!title||!summary)return;
 return {title,summary,updatedAt:typeof r.updatedAt==='number'&&Number.isFinite(r.updatedAt)&&r.updatedAt>=0&&r.updatedAt<=8.64e15?r.updatedAt:0};
}

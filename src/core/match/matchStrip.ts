import type {MatchMessage} from './matchRooms';
export const MAX_MATCH_STRIP_MESSAGES=8,MAX_MATCH_STRIP_LINES=6,MAX_MATCH_STRIP_PIXELS=1_800_000;
export type MatchStripLine={id:string;role:'user'|'assistant';text:string};
const {Segmenter}=Intl as typeof Intl&{Segmenter?:new(locale?:string,opts?:{granularity:'grapheme'})=>{segment(text:string):Iterable<{segment:string}>}};
const segmenter=Segmenter?new Segmenter(undefined,{granularity:'grapheme'}):null;
const graphemes=(text:string)=>segmenter?Array.from(segmenter.segment(text),part=>part.segment):Array.from(text);
const stripped=(s:string)=>graphemes(s.replace(/\[附件[：:][^\]]*\]/g,'［图片］').replace(/\bdata:[^;\s,]{1,128};base64,[\w+/=%-]*/gi,'［附件］').trim()).slice(0,220).join('');
export function selectMatchStripMessages(messages:readonly MatchMessage[],ids:readonly string[]):MatchStripLine[]{
 const chosen=new Set(ids),seen=new Set<string>(),out:MatchStripLine[]=[];
 for(const m of messages){
  if(!chosen.has(m.id)||seen.has(m.id))continue;
  const text=m.quizMeta?'［默契测试 · '+m.quizMeta.score+'%］':m.callMeta?'［语音连麦］':m.gift?'［心意礼物］':m.fateMeta?'［互动玩法］':
   m.bookmarkOnly?'［图片］':m.imageKind?['［图片］',stripped(m.content)].filter(Boolean).join(' '):stripped(m.content);
  if(!text)continue;
  seen.add(m.id);out.push({id:m.id,role:m.role,text});
  if(out.length===MAX_MATCH_STRIP_MESSAGES)break;
 }
 return out;
}
export function wrapMatchStripText(text:string,maxWidth:number,measure:(line:string)=>number,maxLines=MAX_MATCH_STRIP_LINES){
 const lines:string[]=[];
 let line='',clipped=false;
 for(const ch of graphemes(text.replace(/\r\n/g,'\n'))){
  if(ch==='\r')continue;
  if(ch==='\n'||(line&&measure(line+ch)>maxWidth)){
   lines.push(line);
   if(lines.length===maxLines){clipped=true;break;}
   line=ch==='\n'?'':ch;
  }else line+=ch;
 }
 if(!clipped&&(line||!lines.length))lines.push(line);
 if(clipped){
  const last=graphemes(lines[lines.length-1]);
  while(last.length&&measure(last.join('')+'…')>maxWidth)last.pop();
  lines[lines.length-1]=last.join('')+'…';
 }
 return lines;
}

import type {MatchMessage} from './matchRooms';
export function selectMatchSpeechQueue(messages:readonly MatchMessage[],fromId?:string){
 let at=fromId?messages.findIndex(m=>m.id===fromId):messages.length-1;
 if(!fromId)while(at>=0&&!isMatchSpeechCandidate(messages[at]))at--;
 return at<0?[]:messages.slice(at).filter(isMatchSpeechCandidate);
}
export function isMatchSpeechCandidate(m:MatchMessage){
 return m.role==='assistant'&&!m.callMeta&&!m.toolCalls?.length&&!!m.content.replace(/\[附件[：:][^\]]*\]|\[图片[^\]]*\]/g,'').trim()&&(!m.imageKind||!!m.aiImageContext);
}

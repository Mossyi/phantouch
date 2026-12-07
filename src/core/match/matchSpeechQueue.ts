import type {MatchMessage} from './matchRooms';
export function selectMatchSpeechQueue(messages:readonly MatchMessage[],fromId?:string){
 if(!fromId)return messages.filter(isMatchSpeechCandidate).slice(-6);
 const at=messages.findIndex(m=>m.id===fromId);
 return at<0?[]:messages.slice(at).filter(isMatchSpeechCandidate);
}
export function isMatchSpeechCandidate(m:MatchMessage){
 return m.role==='assistant'&&!m.callMeta&&!m.toolCalls?.length&&!!m.content.replace(/\[附件[：:][^\]]*\]|\[图片[^\]]*\]/g,'').trim()&&(!m.imageKind||!!m.aiImageContext);
}

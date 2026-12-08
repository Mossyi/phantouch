import type {MatchGroupMessage} from './matchGroupRooms';
export const matchGroupSearchKeywords=(q:string)=>q.normalize('NFKC').toLowerCase().trim().split(/\s+/).filter(Boolean).slice(0,12);
export function searchMatchGroupMessages(messages:readonly MatchGroupMessage[],query:string):MatchGroupMessage[]{
 const words=matchGroupSearchKeywords(query);
 if(!words.length)return [];
 return messages.filter(m=>{const body=m.content.normalize('NFKC').toLowerCase();return words.every(word=>body.includes(word));});
}

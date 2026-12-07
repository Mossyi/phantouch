import type {MatchProfile} from './matchProfiles';
import type {MatchRoom} from './matchRooms';

export const MATCH_SECRET_LEVELS=[
 {threshold:18,label:'小癖好与反差萌'},
 {threshold:35,label:'软肋与在乎的事'},
 {threshold:60,label:'私密心事'},
 {threshold:85,label:'深层偏爱'},
] as const;
export type MatchSecretLevel=typeof MATCH_SECRET_LEVELS[number]['threshold'];
export interface MatchSecretEntry{threshold:MatchSecretLevel;text:string;unlockedAt:number}
const clean=(value:unknown)=>typeof value==='string'?Array.from(value.trim().replace(/\s+/g,' ')).slice(0,100).join(''):'';
export function normalizeMatchSecrets(value:unknown):MatchSecretEntry[]{
 if(!Array.isArray(value))return [];
 return MATCH_SECRET_LEVELS.flatMap(({threshold})=>{
  const match=value.find(row=>row?.threshold===threshold&&clean(row.text));
  return match?[{threshold,text:clean(match.text),unlockedAt:typeof match.unlockedAt==='number'&&Number.isFinite(match.unlockedAt)&&match.unlockedAt>=0&&match.unlockedAt<=8.64e15?match.unlockedAt:0}]:[];
 });
}
export function canUnlockMatchSecret(room:Pick<MatchRoom,'affinity'|'secrets'>,level:number):level is MatchSecretLevel{
 return MATCH_SECRET_LEVELS.some(item=>item.threshold===level)&&Number.isFinite(room.affinity)&&(room.affinity??0)>=level&&!normalizeMatchSecrets(room.secrets).some(s=>s.threshold===level);
}
export function addMatchSecret(room:MatchRoom,entry:MatchSecretEntry):MatchRoom{
 const next=normalizeMatchSecrets([entry])[0];
 if(!next||!canUnlockMatchSecret(room,next.threshold))throw new Error('这层秘密尚未解锁，或已经记录。');
 return {...room,secrets:normalizeMatchSecrets([...(room.secrets??[]),next])};
}
const topics=[
 ['会悄悄给喜欢的杯子起外号，哪怕只有自己知道。','遇到好闻的书店，总想多待一会儿，假装仍在找书。','桌上会留一张空白书签，等值得记住的话。'],
 ['很在乎别人认真听完，不喜欢话还没说完就被打断。','比起漂亮的承诺，更在乎对方愿意记住一件小事。','被认真问起感受时总会愣一下，其实心里很高兴。'],
 ['有件想做的事一直没说出口：和喜欢的人把没有讲完的故事慢慢讲完。','有时安静不是没话说，只是在想怎样说才不伤到别人。','很早就想写封信，直到发现并不需要先把措辞想得完美。'],
 ['最偏爱的不是热闹的开始，而是两个人沉默的时候也觉得舒服。','最喜欢默契来得很慢，慢到不用刻意证明彼此在乎。','真正想留住的是没有安排的相处，两个人都不着急。'],
] as const;
const voices:Record<MatchProfile['style'],string>={'强势':'平常不太肯承认','试探':'原本想藏着不说','有点坏':'会先故意开个玩笑','直球':'说出来反而松了口气','慢热':'会等熟悉了才说','想被调教':'愿意被认真倾听时才敢说'};
export function offlineMatchSecret(profile:MatchProfile,threshold:MatchSecretLevel) {
 const i=MATCH_SECRET_LEVELS.findIndex(t=>t.threshold===threshold);
 if(i<0)throw new Error('未知秘密层级。');
 const sum=Array.from(profile.id).reduce((n,ch)=>n+ch.codePointAt(0)!,0);
 return profile.name+(voices[profile.style]??'不轻易提起')+'：'+topics[i][sum%topics[i].length]+' 如果你愿意听，这件事可以慢慢告诉你。';
}

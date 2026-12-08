import {deleteMatchMessage} from './matchRooms';
import type {MatchProfile} from './matchProfiles';
import {signalMatchQuest} from './matchQuestEvents';
import {removeMatchImage,rewindMatchRoomTo,type MatchRoom} from './matchRooms';
export type MatchBranchAction = {kind:'save';title:string}|{kind:'rename';id:string;title:string}|{kind:'switch'|'delete';id:string};
export type MatchTimelineAction=MatchBranchAction|{kind:'fork';messageId:string}|{kind:'import';room:MatchRoom;original:MatchRoom};
export async function runMatchBranchAction({room,action,readLive,replaceTimeline,alive,confirmFull,onImported,showToast}:{
 room:MatchRoom;action:MatchTimelineAction;readLive():MatchRoom|undefined;
 replaceTimeline(next:MatchRoom,deferCleanup?:boolean):Promise<boolean>;alive():boolean;confirmFull():boolean;onImported():void;showToast(text:string):void;
}){
 const id=room.profileId;
      const b=await import('./matchBranches');
      if(!alive())throw new Error('当前会话已变化。');
      if(action.kind==='save'){await b.addMatchBranch(room,action.title);showToast('已保存主线快照。');}
      if(action.kind==='rename')await b.renameMatchBranch(id,action.id,action.title);
      if(action.kind==='delete'){
        const removed=await b.deleteMatchBranches(id,action.id);
        for(const key of await b.unreferencedMatchBranchImages(id,removed))if(!readLive()?.messages.some(m=>m.id===key))await removeMatchImage(key);
      }
      if(action.kind==='switch'){const r=await b.switchMatchBranch(room,action.id,next=>replaceTimeline(next),alive);showToast(r.keptTarget?'已切换；原目标快照仍保留。':'已切换分支，原主线已保护。');}
      if(action.kind==='import'){
        const {prepareMatchRoomImport}=await import('./matchRoomTransfer');
        let checkpoint:string|undefined;
        const next=await prepareMatchRoomImport(room,action.room,alive,confirmFull,id=>{checkpoint=id;}).catch(async error=>{
          if(checkpoint)await b.deleteMatchBranches(id,checkpoint);
          throw error;
        });
        if(!await replaceTimeline(next,false)){
          if(checkpoint)await b.deleteMatchBranches(id,checkpoint);
          throw new Error('导入未能保存，原房间未覆盖。');
        }
        onImported();showToast('已导入本房存档。');
      }
      if(action.kind==='fork'){
        const position=room.messages.findIndex(m=>m.id===action.messageId);
        if(position<0)throw new Error('消息已不存在。');
        if(position===room.messages.length-1)throw new Error('请从较早的消息分叉。');
        const fork=rewindMatchRoomTo(room,action.messageId).room;
        const checkpoint=await b.addMatchBranch(room,'分叉前主线');
        if(!await replaceTimeline(fork)){
          await b.deleteMatchBranches(id,checkpoint.id);
          throw new Error('未能分叉；原主线仍保留。');
        }
        showToast('已从此条分叉，原主线已保存。');
      }
}


export async function applyMatchHistoryBatch(kind:'star'|'delete',ids:readonly string[],profile:MatchProfile,live:MatchRoom,save:(old:MatchRoom,next:MatchRoom)=>Promise<void>){
 const selected=new Set(ids),chosen=live.messages.filter(m=>selected.has(m.id));
 const next=kind==='star'
  ?{...live,messages:live.messages.map(m=>selected.has(m.id)&&m.content.trim()?{...m,starred:true}:m)}
  :chosen.reduce((r,m)=>deleteMatchMessage(r,m.id,profile).room,live);
 await save(live,next);
 if(kind==='star'&&chosen.some(m=>!m.starred&&m.content.trim()))signalMatchQuest('bookmark');
}

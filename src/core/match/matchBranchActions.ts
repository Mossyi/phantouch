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
        const next=await prepareMatchRoomImport(room,action.room,alive,confirmFull);
        if(!await replaceTimeline(next,false))throw new Error('导入未能保存，原房间未覆盖。');
        onImported();showToast('已导入本房存档。');
      }
      if(action.kind==='fork'){
        if(!room.messages.some(m=>m.id===action.messageId))throw new Error('消息已不存在。');
        const fork=rewindMatchRoomTo(room,action.messageId).room;
        await b.addMatchBranch(room,'分叉前主线');
        if(!await replaceTimeline(fork))throw new Error('未能分叉；原主线仍保留。');
        showToast('已从此条分叉，原主线已保存。');
      }
}

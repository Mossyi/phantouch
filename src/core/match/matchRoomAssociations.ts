import {deleteMatchLettersForProfile} from './matchLetters';
import {removeMatchMomentsForProfile} from './matchMoments';
import {pruneMatchGroupsForProfile} from './matchGroupRooms';
export async function pruneMatchRoomSocialData(id:string){
 const outcome=await Promise.allSettled([deleteMatchLettersForProfile(id),removeMatchMomentsForProfile(id),pruneMatchGroupsForProfile(id)]);
 if(outcome.some(item=>item.status==='rejected'))throw new Error('部分来信、动态或小群未能清理。');
}


export async function cleanupMatchDeletedRoom(id:string,previous?:import('./matchRooms').MatchRoom) {
 const checks=await Promise.allSettled([
   import('./matchBranches').then(m=>m.deleteMatchBranches(id)),
   pruneMatchRoomSocialData(id),
 ]);
 const branch=checks[0];
 const images=new Set([...(branch.status==='fulfilled'?branch.value:[]),...(previous?.messages??[]).filter(m=>m.imageKind).map(m=>m.id)]);
 const wallpaper=previous?.settings?.wallpaperImageId;
 // A branch read/commit failure means it may still reference conversation images.
 // Preserve those bytes until the branch library is repaired.
 const allowed=branch.status==='fulfilled'?images:new Set<string>();
 if(wallpaper)allowed.add(wallpaper);
 const {removeMatchImage}=await import('./matchRooms');
 const assets=await Promise.allSettled([...allowed].map(key=>removeMatchImage(key)));
 return [...checks,...assets].every(entry=>entry.status==='fulfilled');
}


/** Runs only after a durable room write. Rechecks live references after asynchronous branch reads. */
export async function cleanupMatchRoomChanges(previous:import('./matchRooms').MatchRooms,next:import('./matchRooms').MatchRooms,readLive:()=>import('./matchRooms').MatchRooms){
 const jobs:Promise<unknown>[]=[];
 for(const [id,prior] of Object.entries(previous)){
  if(prior===next[id])continue;
  if(!next[id]&&!readLive()[id]){
   jobs.push(cleanupMatchDeletedRoom(id,prior).then(ok=>{if(!ok)throw new Error('关联记录未能清理。');}));
   continue;
  }
  const wallpaperId=prior.settings?.wallpaperImageId;
  if(wallpaperId&&next[id]?.settings?.wallpaperImageId!==wallpaperId)jobs.push(import('./matchRooms').then(m=>{
    if(readLive()[id]?.settings?.wallpaperImageId!==wallpaperId)return m.removeMatchImage(wallpaperId);
  }));
  const kept=new Set(next[id]?.messages.map(m=>m.id)),removed=prior.messages.filter(m=>m.imageKind&&!kept.has(m.id)).map(m=>m.id);
  if(removed.length)jobs.push(Promise.all([import('./matchBranches'),import('./matchRooms')]).then(async([b,m])=>{
    const referenced=(key:string)=>readLive()[id]?.messages.some(msg=>msg.id===key);
    const safe=await b.unreferencedMatchBranchImages(id,removed.filter(key=>!referenced(key)));
    for(const key of safe)if(!referenced(key))await m.removeMatchImage(key);
  }));
 }
 return (await Promise.allSettled(jobs)).every(r=>r.status==='fulfilled');
}

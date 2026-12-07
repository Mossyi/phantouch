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

import type {MatchProfile} from './matchProfiles';
import type {MatchRooms} from './matchRooms';
import type {MatchLetter} from './matchLetters';
import {normalizeMatchSecrets} from './matchSecrets';
import {inferMatchMood,normalizeMatchPromises} from './matchSocial';
export const MATCH_BOND_STAGES=[
 {min:85,title:'深度羁绊'},{min:60,title:'心意相通'},{min:35,title:'升温暧昧'},{min:18,title:'渐入佳境'},{min:0,title:'初次匹配'},
] as const;
export function buildMatchBondWall(profiles:readonly MatchProfile[],rooms:MatchRooms,favorites:ReadonlySet<string>,letters:readonly Pick<MatchLetter,'id'|'profileId'>[]){
 const counts=new Map<string,Set<string>>();
 for(const letter of letters){const seen=counts.get(letter.profileId)??new Set<string>();seen.add(letter.id);counts.set(letter.profileId,seen);}
 const known=new Set<string>();
 const rows=profiles.flatMap(profile=>{
  const room=rooms[profile.id];
  if((!room&&!favorites.has(profile.id))||known.has(profile.id))return [];
  known.add(profile.id);
  const affinity=Math.max(0,Math.min(100,Number.isFinite(room?.affinity)?room!.affinity!:room?10:0));
  return [{profile,name:room?.settings?.remarkName||profile.name,affinity,stage:MATCH_BOND_STAGES.find(s=>affinity>=s.min)!.min,
   secrets:normalizeMatchSecrets(room?.secrets).length,promises:normalizeMatchPromises(room?.promises).filter(p=>p.done).length,
   letters:counts.get(profile.id)?.size??0,mood:room?.settings?.moodOverride??inferMatchMood(room?.messages??[]).label}];
 });
 rows.sort((a,b)=>b.affinity-a.affinity||a.profile.id.localeCompare(b.profile.id));
 return MATCH_BOND_STAGES.map(stage=>({...stage,rows:rows.filter(r=>r.stage===stage.min)}));
}

import {resolveTavernVoiceConfig} from '../tavern/tavernVoice';
import type {TTSEngineType} from '../../types';
import type {MatchProfile} from './matchProfiles';
import type {MatchRoomSettings} from './matchRooms';
import {applyMatchVoiceTuning} from './matchPresentation';
export function resolveMatchSpeechVoice(profile:Pick<MatchProfile,'gender'>,settings:MatchRoomSettings|undefined,engine:TTSEngineType){
 const preset=resolveTavernVoiceConfig(settings?.voiceId?{enabled:true,voiceId:settings.voiceId}:undefined,engine)
  ?? {gender:profile.gender==='男'?'male' as const:'female' as const,rate:1,pitch:1};
 return applyMatchVoiceTuning(preset,settings);
}

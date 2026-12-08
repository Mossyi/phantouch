import type {MatchGlobalSettings,MatchMessage,MatchRoomSettings} from './matchRooms';
const bounded=(value:unknown,min:number,max:number)=>typeof value==='number'&&Number.isFinite(value)?Math.round(Math.min(max,Math.max(min,value))*100)/100:undefined;
export const normalizeMatchVoiceRate=(value:unknown)=>bounded(value,.8,1.3);
export const normalizeMatchVoicePitch=(value:unknown)=>bounded(value,.85,1.15);
export function applyMatchVoiceTuning<T extends {rate?:number;pitch?:number}>(preset:T,settings?:MatchRoomSettings){
 return {...preset,rate:normalizeMatchVoiceRate(settings?.voiceRate)??preset.rate??1,pitch:normalizeMatchVoicePitch(settings?.voicePitch)??preset.pitch??1};
}
export function canTranslateMatchMessage(m:MatchMessage){
 return !m.imageKind&&!m.callMeta&&!m.gift&&!m.fateMeta&&!m.quizMeta&&!m.toolCalls?.length&&!!m.content.trim();
}
export function normalizeMatchTranslation(value:unknown){
 if(typeof value!=='string')return;
 return Array.from(value.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g,' ').trim()).slice(0,1200).join('')||undefined;
}
export function matchTranslationLanguage(text:string){
 const cjk=(text.match(/\p{Script=Han}/gu)??[]).length;
 const kana=(text.match(/[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu)??[]).length;
 const other=(text.match(/\p{L}/gu)??[]).length-cjk-kana;
 return cjk>0&&cjk>=other&&kana===0?'英语':'简体中文';
}
export const matchExportSafeName=(name:string)=>Array.from(name.replace(/[\\/:*?"<>|\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'_').trim()).slice(0,40).join('').replace(/[. ]+$/,'')||'未命名';
export const matchRoomExportFileName=(name:string,at=Date.now())=>'匹配单房_'+matchExportSafeName(name)+'_'+at+'.json';

export function readMatchDrawerFields(room: MatchRoomSettings, global: MatchGlobalSettings) {
 return {
  userCallName: room.userCallName ?? '',
  userProfile: room.userProfile ?? '',
  customSceneNote: room.customSceneNote ?? '',
  globalCallName: global.userCallName,
  globalUserProfile: global.userProfile,
 };
}

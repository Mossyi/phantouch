import {useEffect,useRef,useState,type RefObject} from 'react';
import {appendMatchMessage,generateMatchImage,generateMatchSelfieSpec,makeMatchMessage,prepareMatchImage,removeMatchImage,saveMatchImage,trackMatchMilestones,type MatchGlobalSettings,type MatchRoomSettings,type MatchRooms} from '../../core/match/matchRooms';
import type {MatchProfile} from '../../core/match/matchProfiles';
import type {loadTavernConnectionProfiles} from '../../core/tavern/tavernConnectionProfiles';
import type {LLMConfig} from '../../types';

export function useMatchMedia({llmConfig,connectionProfiles,mounted,roomsRef,activeIdRef,globalSettingsRef,followsLatest,setHasNewReply,commitRooms,isBlocked,roomResetEpoch,updateRoomSettings,wallpaperOp}:{
 llmConfig:LLMConfig;connectionProfiles:ReturnType<typeof loadTavernConnectionProfiles>;
 mounted:RefObject<boolean>;roomsRef:{current:MatchRooms};activeIdRef:RefObject<string|null>;
 globalSettingsRef:{current:MatchGlobalSettings};followsLatest:RefObject<boolean>;
 roomResetEpoch:{current:Record<string,number>};wallpaperOp:{current:number};updateRoomSettings(id:string,patch:Partial<MatchRoomSettings>):Promise<boolean>|undefined;
 setHasNewReply(value:boolean):void;commitRooms(next:MatchRooms,deferImageCleanup?:boolean):Promise<boolean>;isBlocked(id:string):boolean;
}){
  const [imageDrafts, setImageDrafts] = useState<Partial<Record<string, string>>>({});
  const [imagePrompts, setImagePrompts] = useState<Partial<Record<string, string>>>({});
  const [imageWork, setImageWork] = useState<Partial<Record<string, 'preparing' | 'generating' | 'selfie'>>>({});
  const [imageNotices, setImageNotices] = useState<Partial<Record<string, string>>>({});
  const [generatorId, setGeneratorId] = useState<string | null>(null);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const mediaRequests = useRef(new Map<string, AbortController>());
  const showMediaNotice = (id: string, msg?: string) => setImageNotices(current => ({ ...current, [id]: msg }));
  const updateAttached = (id: string, data?: string) => setImageDrafts(current => ({ ...current, [id]: data }));
  const finishMedia = (id: string, controller: AbortController) => {
    if (mediaRequests.current.get(id) !== controller) return;
    mediaRequests.current.delete(id);
    if (mounted.current) setImageWork(current => ({ ...current, [id]: undefined }));
  };

  const attachImage = async (id: string, file: File) => {
    if (!roomsRef.current[id]||isBlocked(id)||mediaRequests.current.has(id)) return;
    const controller = new AbortController();
    mediaRequests.current.set(id, controller);
    setImageWork(current => ({ ...current, [id]: 'preparing' }));
    showMediaNotice(id);
    try {
      const data = await prepareMatchImage(file);
      if (!controller.signal.aborted) updateAttached(id, data);
    } catch (error) {
      if (!controller.signal.aborted) showMediaNotice(id, error instanceof Error ? error.message : '暂时无法读取这张图片。');
    } finally { finishMedia(id, controller); }
  };

  const cancelImage = (id: string) => {
    const controller = mediaRequests.current.get(id);
    if (!controller) return;
    controller.abort();
    finishMedia(id, controller);
    showMediaNotice(id, '已取消生图。');
  };

  async function persistImage(id:string,before:MatchRooms[string],next:MatchRooms[string],visible:boolean){
    const room=visible?next:{...next,unread:true};
    if(await commitRooms({...roomsRef.current,[id]:room}))return;
    if(roomsRef.current[id]===room)await commitRooms({...roomsRef.current,[id]:before},true);
    throw new Error('照片未能保存到对话，请稍后重试。');
  }

  const generatePicture = async (id: string, overridePrompt?: string) => {
    const prompt = (overridePrompt ?? imagePrompts[id] ?? '').trim();
    if (!prompt || mediaRequests.current.has(id) || isBlocked(id)) return;
    const controller = new AbortController();
    mediaRequests.current.set(id, controller);
    setImageWork(current => ({ ...current, [id]: 'generating' }));
    showMediaNotice(id);
    const message = makeMatchMessage('assistant', '', 'generated');
    let stored = false;
    let committed = false;
    try {
      const data = await generateMatchImage(prompt, llmConfig, controller.signal);
      if (controller.signal.aborted) return;
      stored = await saveMatchImage(message.id, data);
      if (!stored) throw new Error('本地存储空间不足，生成的图片未加入聊天。');
      const live = roomsRef.current[id];
      if (controller.signal.aborted || !live) return;
      const current = activeIdRef.current === id;
      if (current && !followsLatest.current) setHasNewReply(true);
      const next = appendMatchMessage(live, message);
      await persistImage(id,live,next,current);
      committed = true;
      setGeneratorId(current => (current === id ? null : current));
      setImagePrompts(current => ({ ...current, [id]: undefined }));
    } catch (error) {
      if (!controller.signal.aborted) showMediaNotice(id, error instanceof Error ? error.message : '生图失败。');
    } finally {
      if (stored && !committed && !roomsRef.current[id]?.messages.some(m=>m.id===message.id)) void removeMatchImage(message.id).catch(() => undefined);
      finishMedia(id, controller);
    }
  };

  const generateAiSelfie = async (profile: MatchProfile) => {
    const id = profile.id;
    const liveRoom = roomsRef.current[id];
    if (!liveRoom || mediaRequests.current.has(id) || isBlocked(id)) return;
    const controller = new AbortController();
    mediaRequests.current.set(id, controller);
    setImageWork(current => ({ ...current, [id]: 'selfie' }));
    showMediaNotice(id, `${profile.name} 正在挑照片并生成画面…`);
    let messageId = '';
    let stored = false;
    let committed = false;
    try {
      const spec = await generateMatchSelfieSpec(profile, liveRoom, llmConfig, controller.signal, {
        globalSettings: globalSettingsRef.current,
        connectionProfiles,
      });
      if (controller.signal.aborted) return;
      const data = await generateMatchImage(spec.imagePrompt, llmConfig, controller.signal);
      if (controller.signal.aborted) return;
      const message = makeMatchMessage('assistant', spec.caption, 'generated', {
        aiImageContext: spec.aiImageContext,
      });
      messageId = message.id;
      stored = await saveMatchImage(message.id, data);
      if (!stored) throw new Error('本地存储空间不足，照片未能加入聊天。');
      const live = roomsRef.current[id];
      if (controller.signal.aborted || !live) return;
      const current = activeIdRef.current === id;
      if (current && !followsLatest.current) setHasNewReply(true);
      const next = trackMatchMilestones(live, appendMatchMessage(live, message));
      await persistImage(id,live,next,current);
      committed = true;
      showMediaNotice(id);
    } catch (error) {
      if (!controller.signal.aborted) showMediaNotice(id, error instanceof Error ? error.message : '让 TA 发图失败。');
    } finally {
      if (stored && !committed && messageId && !roomsRef.current[id]?.messages.some(m=>m.id===messageId)) void removeMatchImage(messageId).catch(() => undefined);
      finishMedia(id, controller);
    }
  };


  const saveWallpaper=async(id:string,file:File)=>{
    const epoch=roomResetEpoch.current[id],op=++wallpaperOp.current;
    const data=await prepareMatchImage(file);
    const key='match_bg_'+id+'_'+Date.now().toString(36)+'_'+op.toString(36);
    if(!await saveMatchImage(key,data))throw new Error('无法存储壁纸。');
    const live=roomsRef.current[id];
    if(!mounted.current||!live||activeIdRef.current!==id||roomResetEpoch.current[id]!==epoch||wallpaperOp.current!==op){
      await removeMatchImage(key);return;
    }
    if(!await updateRoomSettings(id,{wallpaperPreset:'custom',wallpaperImageId:key})){
      if(roomsRef.current[id]?.settings?.wallpaperImageId===key){
        await updateRoomSettings(id,{wallpaperPreset:live.settings?.wallpaperPreset,wallpaperImageId:live.settings?.wallpaperImageId});
      }
      if(roomsRef.current[id]?.settings?.wallpaperImageId!==key)await removeMatchImage(key);
      throw new Error('无法保存壁纸设置。');
    }
  };

  const clearMediaRoom=(id:string)=>{
    cancelImage(id);
    setImagePrompts(prev=>({...prev,[id]:undefined}));
    setImageNotices(prev=>({...prev,[id]:undefined}));
    setImageWork(prev=>({...prev,[id]:undefined}));
    setImageDrafts(prev=>({...prev,[id]:undefined}));
  };
  useEffect(()=>()=>{mediaRequests.current.forEach(task=>task.abort());mediaRequests.current.clear();},[]);
  return {imageDrafts,imagePrompts,imageWork,imageNotices,generatorId,setGeneratorId,previewImage,setPreviewImage,mediaRequests,clearMediaRoom,setImagePrompts,showMediaNotice,updateAttached,attachImage,cancelImage,generatePicture,generateAiSelfie,saveWallpaper};
}

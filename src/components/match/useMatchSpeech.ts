import {useCallback,useRef,useState,type RefObject} from 'react';
import {loadTavernCustomTtsConfig,speakWithCustomTts,stopCustomTtsPlayback,unlockCustomTtsAudio} from '../../core/tavern/tavernCustomTts';
import {prepareTavernSpeechText,resolveTavernVoiceConfig} from '../../core/tavern/tavernVoice';
import {TTSManager} from '../../core/voice/ttsManager';
import type {SafetyConfig} from '../../types';
import type {MatchProfile} from '../../core/match/matchProfiles';
import type {MatchRoom,MatchMessage} from '../../core/match/matchRooms';

export function useMatchSpeech(safetyConfig:Pick<SafetyConfig,'ttsEngine'>,mounted:RefObject<boolean>,showToast:(text:string)=>void) {
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const ttsSeqRef = useRef(0);
  const preparedSpeechRef = useRef<{ cancel: () => void } | null>(null);
  const stopSpeech = useCallback(() => {
    ttsSeqRef.current += 1;
    preparedSpeechRef.current?.cancel();
    preparedSpeechRef.current = null;
    stopCustomTtsPlayback();
    TTSManager.getInstance().stop();
    if(mounted.current)setSpeakingMessageId(null);
  }, []);

  const speakMessage = useCallback(async (profile: MatchProfile, room: MatchRoom, message: MatchMessage) => {
    if (speakingMessageId === message.id) {
      stopSpeech();
      return;
    }
    const cleanText = prepareTavernSpeechText(message.content.replace(/\[附件：[^\]]+\]/g, ''));
    if (!cleanText) return;

    const seq = ++ttsSeqRef.current;
    preparedSpeechRef.current?.cancel();
    preparedSpeechRef.current = null;
    stopCustomTtsPlayback();
    TTSManager.getInstance().stop();
    TTSManager.getInstance().unlockAudioContext();
    unlockCustomTtsAudio();
    setSpeakingMessageId(message.id);

    let prepared: ReturnType<TTSManager['prepare']> | null = null;
    try {
      const customCfg = loadTavernCustomTtsConfig();
      if (customCfg.provider !== 'off') {
        const played = await speakWithCustomTts(cleanText, customCfg);
        if (played) return;
      }
      if (ttsSeqRef.current !== seq) return;
      const roomVoiceSettings = room.settings?.voiceId
        ? { enabled: true, voiceId: room.settings.voiceId }
        : undefined;
      const resolvedVoice = resolveTavernVoiceConfig(roomVoiceSettings, safetyConfig.ttsEngine) || {
        gender: profile.gender === '男' ? ('male' as const) : ('female' as const),
        rate: 1,
        pitch: 1,
      };
      prepared = TTSManager.getInstance().prepare(cleanText, resolvedVoice);
      preparedSpeechRef.current = prepared;
      await prepared.play();
    } catch {
      if (ttsSeqRef.current === seq && mounted.current) showToast('语音朗读失败，请检查语音设置。');
    } finally {
      if (prepared && preparedSpeechRef.current === prepared) {
        preparedSpeechRef.current = null;
      }
      if (ttsSeqRef.current === seq && mounted.current) {
        setSpeakingMessageId(prev => (prev === message.id ? null : prev));
      }
    }
  }, [safetyConfig.ttsEngine, showToast, speakingMessageId, stopSpeech]);

  return {speakingMessageId,stopSpeech,speakMessage};
}

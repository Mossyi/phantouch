import { useCallback, useRef, useState, type MutableRefObject } from 'react';
import { TTSManager } from '../../../core/voice/ttsManager';
import { isVolcengineArkPlanApiBaseUrl } from '../../../core/apiBaseUrl';
import { immersiveBodyText } from '../../../core/tavern/immersiveEnvelope';
import { resolveCardEffectiveCustomTtsConfig } from '../../../core/tavern/tavernCardOverrides';
import {
  loadTavernCustomTtsConfig,
  resolveCustomTtsConfigForSpeaker,
  speakWithCustomTts,
  stopCustomTtsPlayback,
  unlockCustomTtsAudio,
  type TavernCustomTtsConfig,
} from '../../../core/tavern/tavernCustomTts';
import { applyTavernTextRules, loadTavernTextRules } from '../../../core/tavern/tavernTextRules';
import type { TavernCharacterCard } from '../../../core/tavern/tavernTypes';
import { TavernStore } from '../../../core/tavern/tavernData';
import {
  prepareTavernSpeechText,
  resolveTavernNarrationVoiceConfig,
  shouldAutoPlayTavernVoice,
  type TavernSpeechPrepareOptions,
} from '../../../core/tavern/tavernVoice';
import { useAppStore } from '../../../store/useAppStore';

export const resolveTavernBuiltInTtsKey = (
  store: TavernStore,
  liveSafety = useAppStore.getState().safetyConfig,
): string | undefined => {
  if (liveSafety.ttsEngine === 'siliconflow') {
    return liveSafety.siliconflowTtsApiKey || '';
  }
  if (liveSafety.ttsEngine === 'volcengine_tts') {
    const candidates = [store.getTavernModelConfig(), useAppStore.getState().llmConfig];
    const matched = candidates.find((c) => isVolcengineArkPlanApiBaseUrl(c.baseUrl) && c.apiKey?.trim());
    return matched?.apiKey?.trim() || '';
  }
  return undefined;
};

export interface UseTavernTtsParams {
  store: TavernStore;
  ttsSequenceRef: MutableRefObject<number>;
  getTtsSpeechOptions: () => TavernSpeechPrepareOptions;
}

export const useTavernTts = ({
  store,
  ttsSequenceRef,
  getTtsSpeechOptions,
}: UseTavernTtsParams) => {
  const activeSegmentsRef = useRef<Set<symbol>>(new Set());
  const [isTtsSpeaking, setIsTtsSpeaking] = useState(false);

  const speakSingleTavernSegment = useCallback(async (
    text: string,
    speaker: TavernCharacterCard,
    customTtsCfg: TavernCustomTtsConfig = loadTavernCustomTtsConfig(),
  ) => {
    const seq = ttsSequenceRef.current;
    const token = Symbol('tavern-tts-segment');
    activeSegmentsRef.current.add(token);
    setIsTtsSpeaking(true);
    try {
      const rate = store.getGenerationConfig().ttsPlaybackRate ?? 1;
      const effectiveCustomTts = resolveCustomTtsConfigForSpeaker(
        resolveCardEffectiveCustomTtsConfig(speaker.id, customTtsCfg),
        speaker.id,
        speaker.name,
      );
      if (effectiveCustomTts.provider !== 'off') {
        try {
          const played = await speakWithCustomTts(text, effectiveCustomTts, undefined, rate);
          if (played || ttsSequenceRef.current !== seq) return;
        } catch {
          if (ttsSequenceRef.current !== seq) return;
          // 自定义 TTS 故障时优雅回退至内置 TTS
        }
      }
      if (ttsSequenceRef.current !== seq) return;
      const liveSafety = useAppStore.getState().safetyConfig;
      const baseVoice = resolveTavernNarrationVoiceConfig(speaker.voiceSettings, liveSafety.ttsEngine);
      await TTSManager.getInstance().speak(
        text,
        rate !== 1
          ? { ...baseVoice, rate: Math.max(0.5, Math.min(2, (baseVoice.rate || 1) * rate)) }
          : baseVoice,
        liveSafety.voiceRate,
        liveSafety.voicePitch,
        liveSafety.ttsEngine,
        resolveTavernBuiltInTtsKey(store, liveSafety),
        { force: true },
      );
    } finally {
      activeSegmentsRef.current.delete(token);
      setIsTtsSpeaking(activeSegmentsRef.current.size > 0);
    }
  }, [store, ttsSequenceRef]);

  const autoSpeakTavernReplies = useCallback((
    replies: Array<{ text: string; speaker: TavernCharacterCard }>,
  ) => {
    const textRules = loadTavernTextRules();
    const customTtsCfg = loadTavernCustomTtsConfig();
    const ttsOpts = getTtsSpeechOptions();
    const liveAutoPlay = useAppStore.getState().safetyConfig.autoPlayVoice;
    const prepared = replies
      .map((reply) => ({
        ...reply,
        text: prepareTavernSpeechText(
          applyTavernTextRules(immersiveBodyText(reply.text), textRules, 'tts').text,
          ttsOpts,
        ),
      }))
      .filter((reply) => shouldAutoPlayTavernVoice(liveAutoPlay, reply.text));
    const sequence = ++ttsSequenceRef.current;
    if (prepared.length === 0) return;
    stopCustomTtsPlayback();
    TTSManager.getInstance().stop();
    void (async () => {
      for (const reply of prepared) {
        if (ttsSequenceRef.current !== sequence) return;
        await speakSingleTavernSegment(reply.text, reply.speaker, customTtsCfg);
      }
    })();
  }, [getTtsSpeechOptions, speakSingleTavernSegment, ttsSequenceRef]);

  const stopAllTavernTts = useCallback(() => {
    ttsSequenceRef.current += 1;
    activeSegmentsRef.current.clear();
    setIsTtsSpeaking(false);
    stopCustomTtsPlayback();
    TTSManager.getInstance().stop();
  }, [ttsSequenceRef]);

  const unlockAllTavernTts = useCallback(() => {
    unlockCustomTtsAudio();
    TTSManager.getInstance().unlockAudioContext();
  }, []);

  return {
    isTtsSpeaking,
    speakSingleTavernSegment,
    autoSpeakTavernReplies,
    stopAllTavernTts,
    unlockAllTavernTts,
  };
};

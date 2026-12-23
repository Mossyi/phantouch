import { useCallback, useRef, useState, type MutableRefObject } from 'react';
import { TTSManager } from '../../../core/voice/ttsManager';
import { isVolcengineArkPlanApiBaseUrl } from '../../../core/apiBaseUrl';
import { immersiveBodyText } from '../../../core/tavern/immersiveEnvelope';
import { resolveCardEffectiveCustomTtsConfig } from '../../../core/tavern/tavernCardOverrides';
import {
  loadTavernCustomTtsConfig,
  prefetchCustomTts,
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
  prepareTavernSpeechParagraphs,
  prepareTavernSpeechText,
  resolveTavernNarrationVoiceConfig,
  resolveTavernSpeakerVoiceConfig,
  resolveVoiceConfigByVoiceId,
  shouldAutoPlayTavernVoice,
  splitTavernSpeechDualVoiceSegments,
  type TavernSpeechPrepareOptions,
} from '../../../core/tavern/tavernVoice';
import type { VoiceConfig } from '../../../types';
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

export interface TavernTtsQueueProgress {
  current: number;
  total: number;
  label?: string;
}

export interface UseTavernTtsParams {
  store: TavernStore;
  ttsSequenceRef: MutableRefObject<number>;
  getTtsSpeechOptions: () => TavernSpeechPrepareOptions;
}

const resolveEffectiveTavernTtsVoice = (
  speaker: TavernCharacterCard,
  gen: ReturnType<TavernStore['getGenerationConfig']>,
  engine: ReturnType<typeof useAppStore.getState>['safetyConfig']['ttsEngine'],
  voiceOverride?: VoiceConfig,
): VoiceConfig => {
  const mapped = voiceOverride || resolveTavernSpeakerVoiceConfig({
    speakerName: speaker.nickname || speaker.name,
    speakerVoiceSettings: speaker.voiceSettings,
    speakerVoiceMap: gen.ttsSpeakerVoiceMap,
    currentEngine: engine,
  });
  return mapped
    ? { ...mapped, preserveNarration: true }
    : resolveTavernNarrationVoiceConfig(speaker.voiceSettings, engine);
};

export const useTavernTts = ({
  store,
  ttsSequenceRef,
  getTtsSpeechOptions,
}: UseTavernTtsParams) => {
  const activeSegmentsRef = useRef<Set<symbol>>(new Set());
  const skipSeqRef = useRef(0);
  const prefetchAbortRef = useRef<AbortController | null>(null);
  const [isTtsSpeaking, setIsTtsSpeaking] = useState(false);
  const [ttsProgress, setTtsProgress] = useState<TavernTtsQueueProgress | null>(null);

  const speakSingleTavernSegment = useCallback(async (
    text: string,
    speaker: TavernCharacterCard,
    customTtsCfg: TavernCustomTtsConfig = loadTavernCustomTtsConfig(),
    voiceOverride?: VoiceConfig,
  ) => {
    const seq = ttsSequenceRef.current;
    const skipSeq = skipSeqRef.current;
    const token = Symbol('tts');
    activeSegmentsRef.current.add(token);
    setIsTtsSpeaking(true);
    try {
      const gen = store.getGenerationConfig();
      const rate = gen.ttsPlaybackRate ?? 1;
      if (!voiceOverride) {
        const customCfg = resolveCardEffectiveCustomTtsConfig(speaker.id, resolveCustomTtsConfigForSpeaker(customTtsCfg, speaker.id, speaker.name));
        if (customCfg.provider !== 'off') {
          try {
            const played = await speakWithCustomTts(text, customCfg, undefined, rate);
            if (played || ttsSequenceRef.current !== seq) return;
            if (skipSeqRef.current !== skipSeq) return;
          } catch {
            if (ttsSequenceRef.current !== seq || skipSeqRef.current !== skipSeq) return;
          }
        }
      }
      if (ttsSequenceRef.current !== seq || skipSeqRef.current !== skipSeq) return;
      const liveSafety = useAppStore.getState().safetyConfig;
      const baseVoice = resolveEffectiveTavernTtsVoice(speaker, gen, liveSafety.ttsEngine, voiceOverride);
      const tuned = rate !== 1 ? { ...baseVoice, rate: Math.max(0.5, Math.min(2, (baseVoice.rate || 1) * rate)) } : baseVoice;
      await TTSManager.getInstance().speak(
        text,
        tuned,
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
    if (!liveAutoPlay) return;
    const gen = store.getGenerationConfig();
    const liveEngine = useAppStore.getState().safetyConfig.ttsEngine;

    const narratorVoice = gen.ttsDualVoiceEnabled
      ? resolveVoiceConfigByVoiceId(gen.ttsNarratorVoiceId, liveEngine)
      : undefined;
    const useDualVoice = Boolean(gen.ttsDualVoiceEnabled && narratorVoice && ttsOpts.narrateMode !== 'quoted_only');
    const byParagraphs = gen.ttsNarrateByParagraphs === true;

    const queue: Array<{ text: string; speaker: TavernCharacterCard; voiceOverride?: VoiceConfig; label?: string }> = [];
    for (const reply of replies) {
      const spName = reply.speaker.nickname || reply.speaker.name;
      const ruled = applyTavernTextRules(immersiveBodyText(reply.text), textRules, 'tts').text;
      if (useDualVoice) {
        const dualSegs = splitTavernSpeechDualVoiceSegments(ruled, ttsOpts);
        for (const seg of dualSegs) {
          if (shouldAutoPlayTavernVoice(liveAutoPlay, seg.text)) {
            queue.push({
              text: seg.text,
              speaker: reply.speaker,
              label: seg.kind === 'narration' ? '旁白' : `${spName} 台词`,
              ...(seg.kind === 'narration' ? { voiceOverride: narratorVoice } : {}),
            });
          }
        }
      } else if (byParagraphs) {
        const paraSegs = prepareTavernSpeechParagraphs(ruled, ttsOpts);
        for (const seg of paraSegs) {
          if (shouldAutoPlayTavernVoice(liveAutoPlay, seg)) {
            queue.push({ text: seg, speaker: reply.speaker, label: spName });
          }
        }
      } else {
        const cleaned = prepareTavernSpeechText(ruled, ttsOpts);
        if (shouldAutoPlayTavernVoice(liveAutoPlay, cleaned)) {
          queue.push({ text: cleaned, speaker: reply.speaker, label: spName });
        }
      }
    }

    if (queue.length === 0) return;
    const sequence = ++ttsSequenceRef.current;
    prefetchAbortRef.current?.abort();
    const prefetchController = new AbortController();
    prefetchAbortRef.current = prefetchController;
    stopCustomTtsPlayback();
    TTSManager.getInstance().stop();
    void (async () => {
      try {
        for (let idx = 0; idx < queue.length; idx += 1) {
          if (ttsSequenceRef.current !== sequence) return;
          const item = queue[idx];
          // 播放当前段的同时，后台预合成下一段自定义 TTS 音频，消除段间停顿
          const nextItem = queue[idx + 1];
          if (nextItem && !nextItem.voiceOverride) {
            const nextCustomCfg = resolveCardEffectiveCustomTtsConfig(
              nextItem.speaker.id,
              resolveCustomTtsConfigForSpeaker(customTtsCfg, nextItem.speaker.id, nextItem.speaker.name),
            );
            if (nextCustomCfg.provider !== 'off') {
              void prefetchCustomTts(nextItem.text, nextCustomCfg, prefetchController.signal);
            }
          }
          setTtsProgress({ current: idx + 1, total: queue.length, label: item.label });
          await speakSingleTavernSegment(item.text, item.speaker, customTtsCfg, item.voiceOverride);
        }
      } finally {
        if (prefetchAbortRef.current === prefetchController) {
          prefetchController.abort();
          prefetchAbortRef.current = null;
        }
        if (ttsSequenceRef.current === sequence) {
          setTtsProgress(null);
        }
      }
    })();
  }, [getTtsSpeechOptions, speakSingleTavernSegment, store, ttsSequenceRef]);

  const skipCurrentTtsSegment = useCallback(() => {
    skipSeqRef.current += 1;
    stopCustomTtsPlayback();
    TTSManager.getInstance().stop();
  }, []);

  const stopAllTavernTts = useCallback(() => {
    ttsSequenceRef.current += 1;
    prefetchAbortRef.current?.abort();
    prefetchAbortRef.current = null;
    activeSegmentsRef.current.clear();
    setIsTtsSpeaking(false);
    setTtsProgress(null);
    stopCustomTtsPlayback();
    TTSManager.getInstance().stop();
  }, [ttsSequenceRef]);

  const unlockAllTavernTts = useCallback(() => {
    unlockCustomTtsAudio();
    TTSManager.getInstance().unlockAudioContext();
  }, []);

  return {
    isTtsSpeaking,
    ttsProgress,
    setTtsProgress,
    skipCurrentTtsSegment,
    speakSingleTavernSegment,
    autoSpeakTavernReplies,
    stopAllTavernTts,
    unlockAllTavernTts,
  };
};

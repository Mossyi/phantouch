import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { TTSManager } from '../../core/voice/ttsManager';
import { loadSceneAudioSettings, loadSceneMusic, saveSceneAudioSettings, saveSceneMusic, SceneAudioPlayer, type SceneAudioSettings, type SceneMusic, type SceneSound } from '../../core/tavern/sceneAudio';

export const useSceneAudio = (cardId: string, microphoneActive: boolean) => {
  const [settings, setSettings] = useState(() => loadSceneAudioSettings(cardId));
  const [music, setMusic] = useState<SceneMusic | null>(null);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const owner = useRef(cardId);
  const importEpoch = useRef(0);
  const microphoneActiveRef = useRef(microphoneActive);
  microphoneActiveRef.current = microphoneActive;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const musicRef = useRef(music);
  musicRef.current = music;
  const player = useMemo(() => new SceneAudioPlayer(setPlaying, setError), []);
  useEffect(() => {
    owner.current = cardId;
    const epoch = ++importEpoch.current;
    player.stop(); setSettings(loadSceneAudioSettings(cardId)); setMusic(null); setError(''); setLoading(true);
    void loadSceneMusic(cardId).then(track => { if (epoch === importEpoch.current) setMusic(track); }).catch(() => {}).finally(() => { if (epoch === importEpoch.current) setLoading(false); });
    const stopOnHide = () => { if (document.hidden) player.stop(); };
    let disposed = false;
    let removeNative: (() => Promise<void>) | undefined;
    if (Capacitor.isNativePlatform()) {
      void App.addListener('appStateChange', state => { if (!disposed && !state.isActive) player.stop(); }).then(listener => {
        if (disposed) void listener.remove().catch(() => undefined);
        else removeNative = () => listener.remove();
      }).catch(() => {});
    }
    const tts = TTSManager.getInstance();
    player.setSpeaking(tts.isSpeaking());
    const unsubscribe = tts.subscribe(speaking => player.setSpeaking(speaking));
    document.addEventListener('visibilitychange', stopOnHide);
    return () => { disposed = true; if (removeNative) void removeNative().catch(() => undefined); importEpoch.current++; player.stop(); unsubscribe(); document.removeEventListener('visibilitychange', stopOnHide); };
  }, [cardId, player]);
  useEffect(() => { if (microphoneActive) player.stop(); }, [microphoneActive, player]);
  const change = (next: SceneAudioSettings) => { setSettings(next); player.setVolume(next.volume); };
  const stop = useCallback(() => player.stop(), [player]);
  return {
    settings, musicName: music?.name || '', playing, loading, error, change, stop,
    async play() {
      setError('');
      if (microphoneActiveRef.current) { setError('请先结束语音输入或通话，再播放场景声音。'); return; }
      if (typeof document !== 'undefined' && document.hidden) return;
      const epoch = importEpoch.current;
      try { await player.play(settingsRef.current, musicRef.current); }
      catch (reason) { if (epoch === importEpoch.current) setError(reason instanceof Error ? reason.message : '播放失败，请重试。'); }
    },
    async switchSound(sound: Exclude<SceneSound, 'music'>) {
      if (microphoneActiveRef.current) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      const next: SceneAudioSettings = { ...settingsRef.current, sound };
      settingsRef.current = next;
      setSettings(next);
      const epoch = importEpoch.current;
      try { await player.play(next, musicRef.current); }
      catch (reason) { if (epoch === importEpoch.current) setError(reason instanceof Error ? reason.message : '场景音切换失败'); }
    },
    saveDefault() { const saved = saveSceneAudioSettings(cardId, settings); if (!saved) setError('默认声音未保存，本地空间可能不足。'); return saved; },
    async importMusic(file: File) {
      const epoch = ++importEpoch.current;
      const importingCard = cardId;
      setLoading(true); setError('');
      try {
        const track = await saveSceneMusic(importingCard, file);
        if (owner.current !== importingCard || importEpoch.current !== epoch) return;
        player.stop(); setMusic(track); setSettings(current => ({ ...current, sound: 'music' }));
      } catch (reason) { if (epoch === importEpoch.current) setError(reason instanceof Error ? reason.message : '导入失败。'); }
      finally { if (epoch === importEpoch.current) setLoading(false); }
    },
  };
};
export type SceneAudioControls = ReturnType<typeof useSceneAudio>;

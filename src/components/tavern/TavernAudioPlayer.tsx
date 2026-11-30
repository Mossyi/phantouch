import React, { useEffect, useId, useRef, useState } from 'react';
import { Pause, Play, Volume2, VolumeX } from 'lucide-react';

/**
 * 聊天内紧凑音频/语音胶囊播放器（对标 SillyTavern `audio-player.js`）
 *
 * 特性：
 * - 统一紧凑移动端胶囊样式，可点击/拖动进度条精准定位；
 * - 支持倍速切换（1x / 1.25x / 1.5x / 0.8x）与静音开关；
 * - 全局单实例互斥播放（点击新语音自动暂停其他正在播放的音频气泡，避免手机叠音）；
 * - 组件卸载时自动暂停并释放播放引用。
 */

const TAVERN_AUDIO_EXCLUSIVE_EVENT = 'ycy:tavern-audio-exclusive-play';
const PLAYBACK_RATES = [1, 1.25, 1.5, 0.8] as const;

export interface TavernAudioPlayerProps {
  src: string;
  title?: string;
  isDark?: boolean;
  onRemove?: () => void;
}

const formatAudioTime = (sec: number): string => {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const rem = total % 60;
  return `${mins}:${rem < 10 ? '0' : ''}${rem}`;
};

export const TavernAudioPlayer: React.FC<TavernAudioPlayerProps> = ({
  src,
  title,
  isDark = false,
  onRemove,
}) => {
  const playerId = useId();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [muted, setMuted] = useState(false);
  const [rateIndex, setRateIndex] = useState(0);

  useEffect(() => {
    const el = audioRef.current;
    const onOtherPlay = (event: Event) => {
      const detail = (event as CustomEvent<{ id?: string }>).detail;
      if (detail?.id && detail.id !== playerId && el && !el.paused) {
        el.pause();
      }
    };
    window.addEventListener(TAVERN_AUDIO_EXCLUSIVE_EVENT, onOtherPlay);
    return () => {
      window.removeEventListener(TAVERN_AUDIO_EXCLUSIVE_EVENT, onOtherPlay);
      if (el) {
        try {
          el.pause();
          if (el.readyState > 0) el.currentTime = 0;
        } catch {}
      }
    };
  }, [playerId]);

  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    const el = audioRef.current;
    if (el) {
      el.playbackRate = PLAYBACK_RATES[rateIndex];
      el.muted = muted;
    }
  }, [src]);

  useEffect(() => {
    const el = audioRef.current;
    if (el) {
      el.playbackRate = PLAYBACK_RATES[rateIndex];
      el.muted = muted;
    }
  }, [rateIndex, muted]);

  const togglePlay = async () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      window.dispatchEvent(new CustomEvent(TAVERN_AUDIO_EXCLUSIVE_EVENT, { detail: { id: playerId } }));
      try {
        await el.play();
      } catch {
        setIsPlaying(false);
      }
    } else {
      el.pause();
    }
  };

  const handleSeek = (event: React.ChangeEvent<HTMLInputElement>) => {
    const el = audioRef.current;
    const next = Number(event.target.value);
    if (!el || !Number.isFinite(next) || duration <= 0 || el.readyState === 0) return;
    try {
      el.currentTime = Math.min(duration, Math.max(0, next));
      setCurrentTime(next);
    } catch {}
  };

  const cycleRate = () => {
    const nextIdx = (rateIndex + 1) % PLAYBACK_RATES.length;
    setRateIndex(nextIdx);
    if (audioRef.current) {
      audioRef.current.playbackRate = PLAYBACK_RATES[nextIdx];
    }
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    if (audioRef.current) audioRef.current.muted = next;
  };

  const rate = PLAYBACK_RATES[rateIndex];
  const progressMax = duration > 0 ? duration : 1;

  return (
    <div
      className={`flex items-center gap-2 rounded-2xl border px-2.5 py-1.5 text-[10px] shadow-xs ${
        isDark
          ? 'border-white/20 bg-black/35 text-white'
          : 'border-pink-200/80 bg-pink-50/65 text-slate-700'
      }`}
    >
      <audio
        ref={audioRef}
        src={src}
        muted={muted}
        preload="metadata"
        onLoadedMetadata={(e) => {
          e.currentTarget.playbackRate = PLAYBACK_RATES[rateIndex];
          e.currentTarget.muted = muted;
          setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0);
        }}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime || 0)}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(0);
        }}
      />
      <button
        type="button"
        onClick={() => void togglePlay()}
        aria-label={isPlaying ? '暂停音频' : '播放音频'}
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full shadow-xs transition active:scale-95 ${
          isDark
            ? 'bg-pink-500 text-white hover:bg-pink-400'
            : 'bg-gradient-to-r from-pink-500 to-rose-500 text-white hover:opacity-95'
        }`}
      >
        {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 translate-x-[1px]" />}
      </button>

      <div className="min-w-0 flex-1 space-y-0.5">
        {title && (
          <div className={`truncate text-[9.5px] font-bold ${isDark ? 'text-pink-100' : 'text-slate-700'}`}>
            🎵 {title}
          </div>
        )}
        <div className="flex items-center gap-1.5">
          <input
            type="range"
            min={0}
            max={progressMax}
            step={0.1}
            value={Math.min(currentTime, progressMax)}
            onChange={handleSeek}
            aria-label="音频播放进度"
            className="h-1 flex-1 cursor-pointer accent-pink-500"
          />
          <span className={`shrink-0 font-mono text-[9px] tabular-nums ${isDark ? 'text-white/75' : 'text-slate-500'}`}>
            {formatAudioTime(currentTime)}/{formatAudioTime(duration)}
          </span>
        </div>
      </div>

      <button
        type="button"
        onClick={cycleRate}
        title="切换播放倍速"
        className={`shrink-0 rounded-lg px-1.5 py-0.5 font-mono text-[9px] font-black transition ${
          isDark ? 'bg-white/15 text-pink-100 hover:bg-white/25' : 'bg-white text-pink-700 border border-pink-200/80'
        }`}
      >
        {rate}x
      </button>

      <button
        type="button"
        onClick={toggleMute}
        aria-label={muted ? '取消静音' : '静音'}
        className={`shrink-0 rounded-lg p-1 transition ${isDark ? 'text-white/75 hover:text-white' : 'text-slate-500 hover:text-pink-600'}`}
      >
        {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
      </button>

      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label="移除音频附件"
          className="shrink-0 rounded-lg px-1 text-[11px] font-bold text-rose-500 hover:text-rose-700"
        >
          ×
        </button>
      )}
    </div>
  );
};

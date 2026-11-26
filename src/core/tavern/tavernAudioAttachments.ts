export const MAX_TAVERN_AUDIO_ATTACHMENTS = 2;
export const MAX_TAVERN_AUDIO_BYTES = 10 * 1024 * 1024;

export type TavernAudioFormat = 'mp3' | 'wav' | 'ogg' | 'm4a' | 'webm' | 'flac';

export interface TavernAudioAttachment {
  id: string;
  name: string;
  mimeType: string;
  format: TavernAudioFormat;
  /** `data:audio/...;base64,...` */
  dataUrl: string;
  sizeBytes: number;
}

const AUDIO_EXT_TO_META: Record<string, { mimeType: string; format: TavernAudioFormat }> = {
  mp3: { mimeType: 'audio/mpeg', format: 'mp3' },
  wav: { mimeType: 'audio/wav', format: 'wav' },
  ogg: { mimeType: 'audio/ogg', format: 'ogg' },
  m4a: { mimeType: 'audio/mp4', format: 'm4a' },
  aac: { mimeType: 'audio/aac', format: 'm4a' },
  webm: { mimeType: 'audio/webm', format: 'webm' },
  flac: { mimeType: 'audio/flac', format: 'flac' },
};

export const isSupportedTavernAudioFile = (file: { name?: string; type?: string }): boolean => {
  const mime = String(file.type || '').toLowerCase();
  if (mime.startsWith('audio/')) return true;
  const ext = String(file.name || '').split('.').pop()?.toLowerCase() || '';
  return Object.prototype.hasOwnProperty.call(AUDIO_EXT_TO_META, ext);
};

export const resolveAudioFormatAndMime = (
  name: string,
  rawMime?: string,
): { mimeType: string; format: TavernAudioFormat } => {
  const ext = String(name || '').split('.').pop()?.toLowerCase() || '';
  const fromExt = AUDIO_EXT_TO_META[ext];
  const mime = String(rawMime || '').toLowerCase();
  if (mime.startsWith('audio/')) {
    if (mime.includes('wav')) return { mimeType: 'audio/wav', format: 'wav' };
    if (mime.includes('mpeg') || mime.includes('mp3')) return { mimeType: 'audio/mpeg', format: 'mp3' };
    if (mime.includes('ogg')) return { mimeType: 'audio/ogg', format: 'ogg' };
    if (mime.includes('webm')) return { mimeType: 'audio/webm', format: 'webm' };
    if (mime.includes('flac')) return { mimeType: 'audio/flac', format: 'flac' };
    if (mime.includes('mp4') || mime.includes('m4a') || mime.includes('aac')) return { mimeType: 'audio/mp4', format: 'm4a' };
  }
  return fromExt || { mimeType: 'audio/mpeg', format: 'mp3' };
};

export const parseDataUrlAudio = (
  dataUrl: string,
): { mimeType: string; format: TavernAudioFormat; data: string } | null => {
  if (typeof dataUrl !== 'string') return null;
  const match = dataUrl.trim().match(/^data:(audio\/[a-z0-9.+-]+);base64,([a-z0-9+/=\s]+)$/i);
  if (!match) return null;
  const mimeType = match[1].toLowerCase();
  const data = match[2].replace(/\s+/g, '');
  if (!data) return null;
  const { format } = resolveAudioFormatAndMime('', mimeType);
  return { mimeType, format, data };
};

export const createTavernAudioAttachmentFromDataUrl = (
  rawName: string,
  dataUrl: string,
  sizeBytes?: number,
): TavernAudioAttachment | null => {
  const parsed = parseDataUrlAudio(dataUrl);
  if (!parsed) return null;
  const estimatedBytes = sizeBytes ?? Math.floor((parsed.data.length * 3) / 4);
  if (estimatedBytes <= 0 || estimatedBytes > MAX_TAVERN_AUDIO_BYTES) return null;
  const name = String(rawName || `audio.${parsed.format}`)
    .replace(/[\\/:*?"<>|\r\n]+/g, '_')
    .trim()
    .slice(0, 80) || `audio.${parsed.format}`;
  const meta = resolveAudioFormatAndMime(name, parsed.mimeType);
  return {
    id: `aud_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name,
    mimeType: meta.mimeType,
    format: meta.format,
    dataUrl: `data:${meta.mimeType};base64,${parsed.data}`,
    sizeBytes: estimatedBytes,
  };
};

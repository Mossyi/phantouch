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


type AudioMeta = { mimeType: string; format: TavernAudioFormat };
const AUDIO_MIME_TO_EXT = new Map<string, string>([
  ['audio/mpeg', 'mp3'], ['audio/mp3', 'mp3'], ['audio/x-mp3', 'mp3'],
  ['audio/wav', 'wav'], ['audio/wave', 'wav'], ['audio/x-wav', 'wav'], ['audio/vnd.wave', 'wav'],
  ['audio/ogg', 'ogg'], ['audio/opus', 'ogg'], ['application/ogg', 'ogg'],
  ['audio/mp4', 'm4a'], ['audio/m4a', 'm4a'], ['audio/x-m4a', 'm4a'],
  ['audio/aac', 'aac'], ['audio/x-aac', 'aac'],
  ['audio/webm', 'webm'], ['audio/flac', 'flac'], ['audio/x-flac', 'flac'],
]);

export const resolveAudioFormatAndMime = (name: string, rawMime?: string): AudioMeta | null => {
  const mime = String(rawMime || '').split(';', 1)[0].trim().toLowerCase();
  const known = AUDIO_MIME_TO_EXT.get(mime);
  const ext = known ?? (!mime || mime === 'application/octet-stream'
    ? /\.([a-z0-9]+)$/i.exec(name.trim())?.[1].toLowerCase() : undefined);
  return ext && Object.prototype.hasOwnProperty.call(AUDIO_EXT_TO_META, ext) ? AUDIO_EXT_TO_META[ext] : null;
};

export const isSupportedTavernAudioFile = (file: { name?: string; type?: string }): boolean =>
  resolveAudioFormatAndMime(file.name || '', file.type) !== null;

const parseAudioData = (dataUrl: string, fallbackName = ''): (AudioMeta & { data: string; sizeBytes: number }) | null => {
  if (typeof dataUrl !== 'string') return null;
  const header = /^data:([a-z0-9.+/-]*)(?:;[^,;]*)*;base64,/i.exec(dataUrl.trimStart());
  if (!header) return null;
  const meta = resolveAudioFormatAndMime(fallbackName, header[1]);
  if (!meta) return null;
  const raw = dataUrl.trimStart().slice(header[0].length).replace(/[\t\n\f\r ]/g, '');
  if (!raw || raw.length > Math.ceil(MAX_TAVERN_AUDIO_BYTES / 3) * 4) return null;
  const pad = raw.endsWith('==') ? 2 : raw.endsWith('=') ? 1 : 0;
  const digits = raw.length - pad;
  const needPad = (4 - digits % 4) % 4;
  if (!digits || needPad === 3 || (pad && pad !== needPad) || /[^a-z0-9+/]/i.test(raw.slice(0, digits))) return null;
  const sizeBytes = Math.floor(digits * 3 / 4);
  if (sizeBytes > MAX_TAVERN_AUDIO_BYTES) return null;
  return { ...meta, data: raw + '='.repeat(needPad - pad), sizeBytes };
};

export const parseDataUrlAudio = (dataUrl: string): (AudioMeta & { data: string }) | null => {
  const parsed = parseAudioData(dataUrl);
  if (!parsed) return null;
  const { mimeType, format, data } = parsed;
  return { mimeType, format, data };
};

export const createTavernAudioAttachmentFromDataUrl = (
  rawName: string,
  dataUrl: string,
  _fileSizeBytes?: number,
): TavernAudioAttachment | null => {
  const parsed = parseAudioData(dataUrl, rawName);
  if (!parsed) return null;
  const name = String(rawName || `audio.${parsed.format}`)
    .replace(/[\\/:*?"<>|\r\n]+/g, '_')
    .trim()
    .slice(0, 80) || `audio.${parsed.format}`;
  return {
    id: `aud_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name,
    mimeType: parsed.mimeType,
    format: parsed.format,
    dataUrl: `data:${parsed.mimeType};base64,${parsed.data}`,
    sizeBytes: parsed.sizeBytes,
  };
};

import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { LLMClient } from '../../core/ai/llmClient';
import { DZMMApiClient } from '../../core/tavern/dzmmApiClient';
import { buildTavernAuxiliaryLlmGenerationOptions } from '../../core/tavern/tavernConnectionProfiles';
import type { TavernDiagnosticReport } from '../../core/tavern/tavernDiagnostics';
import { normalizeTavernMessages, type TavernChatArchive, type TavernStoredMessage } from '../../core/tavern/tavernData';
import { normalizeBranchLibrary, type TavernBranchLibrary } from '../../core/tavern/tavernBranchMemory';
import { immersiveBodyText } from '../../core/tavern/immersiveEnvelope';
import { sanitizeTavernVisibleContent } from '../../core/tavern/tavernTextSanitizer';
import type { LLMConfig } from '../../types';
import type {
  TavernCharacterCard,
  TavernModelConfig,
} from '../../core/tavern/tavernTypes';

const imageExtensionForMime = (mimeType: string): string => {
  const lower = mimeType.toLowerCase();
  if (lower.includes('png')) return 'png';
  if (lower.includes('webp')) return 'webp';
  if (lower.includes('gif')) return 'gif';
  return 'jpg';
};

const extractBase64Image = (url: string): { base64: string; mimeType: string } | null => {
  const match = /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(url.trim());
  if (!match) return null;
  return { mimeType: match[1].toLowerCase(), base64: match[2].replace(/\s+/g, '') };
};

const readResponseMimeType = (headers: Record<string, string> | undefined): string => {
  if (!headers) return 'image/jpeg';
  const entry = Object.entries(headers).find(([key]) => key.toLowerCase() === 'content-type');
  return entry?.[1]?.split(';')[0]?.trim() || 'image/jpeg';
};

/**
 * Wave 72: 诊断报告 JSON 导出（按需动态加载，减轻 TavernChatTab 主包）。
 */
export const exportChatDiagnosticsFileAsync = async (diagnostics: TavernDiagnosticReport): Promise<void> => {
  const content = JSON.stringify(diagnostics, null, 2);
  const filename = `yiciyuan-tavern-diagnostics-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.json`;
  if (Capacitor.isNativePlatform()) {
    const saved = await Filesystem.writeFile({
      path: filename,
      data: content,
      encoding: Encoding.UTF8,
      directory: Directory.Cache,
    });
    await Share.share({ title: '导出酒馆诊断报告', files: [saved.uri] });
  } else {
    const url = URL.createObjectURL(new Blob([content], { type: 'application/json;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
};

/**
 * Wave 72: Prompt 调试器纯文本试跑运行时（按需动态加载）。
 */
export const runPromptDebugTestRuntime = async (params: {
  safePrompt: string;
  testInput: string;
  activeCard: TavernCharacterCard;
  tavernModelConfig: TavernModelConfig;
  llmConfig: LLMConfig;
  signal: AbortSignal;
}): Promise<string> => {
  const { safePrompt, testInput, activeCard, tavernModelConfig, llmConfig, signal } = params;
  let reply = '';
  if (tavernModelConfig.provider === 'dzmm') {
    reply = await DZMMApiClient.chatWithCard({
      apiToken: tavernModelConfig.apiKey,
      model: tavernModelConfig.model,
      userName: tavernModelConfig.userName,
      card: activeCard,
      messages: [{ role: 'user', content: testInput }],
      context: '',
      systemPrompt: safePrompt,
      signal,
    });
  } else {
    const useCustomModel = tavernModelConfig.provider === 'custom';
    const client = new LLMClient({
      ...(llmConfig as any),
      apiKey: useCustomModel ? tavernModelConfig.apiKey : llmConfig.apiKey,
      baseUrl: useCustomModel ? tavernModelConfig.baseUrl : llmConfig.baseUrl,
      model: useCustomModel ? tavernModelConfig.model : llmConfig.model,
      selectedPersonaId: 'custom',
    }, {
      hardwareToolsEnabled: false,
      generation: buildTavernAuxiliaryLlmGenerationOptions(tavernModelConfig),
    });
    const result = await client.sendMessage([{
      id: `debug_${Date.now()}`,
      role: 'user',
      content: testInput,
      timestamp: Date.now(),
    }], [], safePrompt, signal);
    reply = result.reply;
  }
  return sanitizeTavernVisibleContent(reply, false).trim() || '（模型返回了空内容。）';
};

/**
 * Wave 72: 构建完整会话库 / 单存档 JSON 导出负载。
 */
export const buildChatLibraryExportPayload = (params: {
  card: Pick<TavernCharacterCard, 'id' | 'name'>;
  selectedArchives: TavernChatArchive[];
  includeCurrentSession: boolean;
  messages: TavernStoredMessage[];
  branchLibrary?: TavernBranchLibrary | null;
}) => {
  const payload = {
    schema: 'yiciyuan_tavern_chat_library',
    version: 1,
    exportedAt: new Date().toISOString(),
    card: { id: params.card.id, name: params.card.name },
    archives: params.selectedArchives,
    currentSession: params.includeCurrentSession ? params.messages : undefined,
    branchLibrary: params.branchLibrary || undefined,
  };
  const json = JSON.stringify(payload, null, 2);
  const safeName = params.card.name.replace(/[\\/:*?"<>|]/g, '_') || 'tavern';
  const fileName = `${safeName}-会话库-${Date.now()}.json`;
  const label = params.selectedArchives.length === 1 && !params.includeCurrentSession ? '单个存档' : '完整会话库';
  return { fileName, json, title: `${params.card.name} 会话库`, label };
};

/**
 * Wave 72: 导出 SillyTavern `.jsonl` / 可读故事剧本（Markdown / TXT / HTML）。
 */
export const buildChatStoryExportPayloadAsync = async (params: {
  activeCard: TavernCharacterCard;
  userName: string;
  messages: TavernStoredMessage[];
  format: 'markdown' | 'txt' | 'html';
  speakerNameMap: Record<string, string>;
}) => {
  const { exportTavernChatAsStory } = await import('../../core/tavern/tavernJsonl');
  const content = exportTavernChatAsStory(
    params.activeCard,
    params.userName,
    params.messages,
    params.format,
    params.speakerNameMap,
  );
  const ext = params.format === 'markdown' ? 'md' : params.format === 'html' ? 'html' : 'txt';
  const safeName = `${params.activeCard.name}-story`.replace(/[\\/:*?"<>|]/g, '_').slice(0, 50) || 'tavern-story';
  const fileName = `${safeName}-${new Date().toISOString().slice(0, 10)}.${ext}`;
  return {
    fileName,
    content,
    title: `${params.activeCard.name} 故事剧本 (.${ext})`,
    label: `可读故事剧本 (.${ext})`,
  };
};

export interface ParsedUniversalChatImportResult {
  kind: 'universal';
  formatLabel: string;
  title: string;
  messages: TavernStoredMessage[];
  warnings: string[];
}

export interface ParsedNativeChatLibraryImportResult {
  kind: 'native';
  candidates: unknown[];
  importedLibrary: TavernBranchLibrary | null;
  sanitizedCurrentSession: TavernStoredMessage[];
  importedCardName: string;
}

/**
 * Wave 72: 解析导入的会话文件（自动区分 SillyTavern JSONL / ChatGPT / C.AI / OpenAI Messages 与原生会话库）。
 */
export const parseImportedChatLibraryRuntimeAsync = async (
  rawFileText: string,
  fileName: string,
  fallbackCardName: string,
): Promise<ParsedUniversalChatImportResult | ParsedNativeChatLibraryImportResult> => {
  const looksLikeNativeArchiveJson = (() => {
    try {
      const p = JSON.parse(rawFileText);
      if (p && typeof p === 'object' && !Array.isArray(p) && (Array.isArray((p as any).archives) || Array.isArray((p as any).currentSession))) {
        return true;
      }
      if (Array.isArray(p) && p.length > 0 && p[0] && typeof p[0] === 'object' && Array.isArray((p[0] as any).messages) && typeof (p[0] as any).title === 'string') {
        return true;
      }
    } catch {}
    return false;
  })();

  if (!looksLikeNativeArchiveJson) {
    const { parseUniversalChatImport } = await import('../../core/tavern/tavernJsonl');
    const universal = parseUniversalChatImport(rawFileText, fileName);
    if (universal.messages.length > 0) {
      const formatLabelMap: Record<typeof universal.detectedFormat, string> = {
        sillytavern_jsonl: 'SillyTavern JSONL',
        chatgpt_json: 'ChatGPT JSON',
        character_ai_json: 'Character.AI JSON',
        openai_messages_json: 'OpenAI/Claude Messages JSON',
        unknown: '通用对话',
      };
      const formatLabel = formatLabelMap[universal.detectedFormat];
      const title = `${formatLabel} 导入 · ${universal.headerMeta?.charName || fallbackCardName} (${universal.messages.length}条)`;
      return {
        kind: 'universal',
        formatLabel,
        title,
        messages: universal.messages,
        warnings: universal.warnings,
      };
    }
  }

  const parsed: unknown = JSON.parse(rawFileText);
  const raw = parsed && typeof parsed === 'object' && !Array.isArray(parsed)
    ? parsed as Record<string, unknown>
    : null;
  const candidates: unknown[] = Array.isArray(parsed)
    ? [...parsed]
    : Array.isArray(raw?.archives) ? [...raw.archives] : [];
  const importedLibrary = raw ? normalizeBranchLibrary(raw.branchLibrary) : null;
  const sanitizedCurrentSession = Array.isArray(raw?.currentSession) && raw.currentSession.length > 0
    ? normalizeTavernMessages(raw.currentSession)
    : [];
  const importedCardName = typeof (raw?.card as Record<string, unknown> | undefined)?.name === 'string'
    ? String((raw?.card as Record<string, unknown>).name)
    : fallbackCardName;

  return {
    kind: 'native',
    candidates,
    importedLibrary,
    sanitizedCurrentSession,
    importedCardName,
  };
};

/**
 * Wave 72: 下载/保存酒馆场景图或插图卡（兼容 Capacitor 原生 Share 与浏览器下载）。
 */
export const downloadTavernSceneCardAsync = async (url: string, cardName: string): Promise<string> => {
  const safeName = cardName.replace(/[\\/:*?"<>|]/g, '_') || 'tavern';
  if (Capacitor.isNativePlatform()) {
    let imageData = extractBase64Image(url);
    if (!imageData) {
      const response = await CapacitorHttp.get({
        url,
        responseType: 'arraybuffer',
        connectTimeout: 30_000,
        readTimeout: 30_000,
      });
      if (response.status < 200 || response.status >= 300 || typeof response.data !== 'string') {
        throw new Error(`图片下载失败（HTTP ${response.status}）`);
      }
      imageData = {
        base64: response.data.replace(/^data:image\/[^;]+;base64,/i, ''),
        mimeType: readResponseMimeType(response.headers),
      };
    }
    const fileName = `${safeName}-scene-${Date.now()}.${imageExtensionForMime(imageData.mimeType)}`;
    const file = await Filesystem.writeFile({
      path: fileName,
      data: imageData.base64,
      directory: Directory.Cache,
    });
    await Share.share({ title: '保存酒馆图片', text: '请选择保存到相册或文件', files: [file.uri] });
    return '已打开系统保存面板';
  }

  const inlineImage = extractBase64Image(url);
  let downloadUrl = url;
  let revokeUrl = false;
  let mimeType = inlineImage?.mimeType || 'image/jpeg';
  if (!inlineImage && /^https:\/\//i.test(url)) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 15_000);
    try {
      const response = await fetch(url, {
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      mimeType = blob.type || mimeType;
      downloadUrl = URL.createObjectURL(blob);
      revokeUrl = true;
    } catch {
      // Cross-origin servers may block fetch; direct navigation remains the browser fallback.
    } finally {
      window.clearTimeout(timer);
    }
  }
  const anchor = document.createElement('a');
  anchor.href = downloadUrl;
  anchor.download = `${safeName}-scene-${Date.now()}.${imageExtensionForMime(mimeType)}`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  if (revokeUrl) window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
  return '图片下载已开始';
};

const wrapCanvasText = (
  context: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number,
) => {
  const characters = [...text.replace(/\s+/g, ' ').trim()];
  let line = '';
  let lineIndex = 0;
  for (const character of characters) {
    const candidate = line + character;
    if (context.measureText(candidate).width > maxWidth && line) {
      context.fillText(line, x, y + lineIndex * lineHeight);
      line = character;
      lineIndex += 1;
      if (lineIndex >= maxLines) return;
    } else {
      line = candidate;
    }
  }
  if (line && lineIndex < maxLines) context.fillText(line, x, y + lineIndex * lineHeight);
};

/**
 * Wave 73: 本地 Canvas 剧情图卡渲染器（从 TavernChatTab 抽离按需动态加载）。
 */
export const createLocalSceneCardRuntime = (
  card: TavernCharacterCard,
  messages: ReadonlyArray<{ role: string; content: string }>,
  selectedScene?: string,
): string => {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 960;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('当前设备无法创建剧情图卡');
  const seed = [...card.name].reduce((sum, character) => sum + character.charCodeAt(0), 0);
  const hue = seed % 360;
  const gradient = context.createLinearGradient(0, 0, 768, 960);
  gradient.addColorStop(0, `hsl(${hue} 55% 16%)`);
  gradient.addColorStop(0.55, `hsl(${(hue + 45) % 360} 48% 10%)`);
  gradient.addColorStop(1, '#070812');
  context.fillStyle = gradient;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.globalAlpha = 0.18;
  for (let index = 0; index < 16; index += 1) {
    const radius = 28 + ((seed + index * 31) % 120);
    context.beginPath();
    context.arc((seed * (index + 3) * 17) % 768, (index * 113 + seed) % 960, radius, 0, Math.PI * 2);
    context.strokeStyle = index % 2 ? '#fb7185' : '#67e8f9';
    context.lineWidth = 2;
    context.stroke();
  }
  context.globalAlpha = 1;
  context.fillStyle = 'rgba(8,10,22,0.74)';
  context.fillRect(54, 74, 660, 812);
  context.strokeStyle = 'rgba(251,113,133,0.72)';
  context.lineWidth = 3;
  context.strokeRect(54, 74, 660, 812);
  context.fillStyle = '#fda4af';
  context.font = '700 24px serif';
  context.fillText('TAVERN SCENE', 92, 132);
  context.fillStyle = '#ffffff';
  context.font = '700 52px serif';
  wrapCanvasText(context, card.name, 92, 214, 580, 64, 2);
  context.fillStyle = '#a5f3fc';
  context.font = '500 22px serif';
  wrapCanvasText(context, card.scenario || '魅魔酒馆剧情', 92, 340, 580, 34, 3);
  const latestScene = selectedScene || [...messages].reverse().find((message) => message.role === 'assistant')?.content
    || card.firstMessage;
  context.fillStyle = '#e2e8f0';
  context.font = '400 28px serif';
  wrapCanvasText(context, immersiveBodyText(latestScene).slice(0, 520), 92, 500, 580, 44, 7);
  context.fillStyle = '#94a3b8';
  context.font = '500 18px sans-serif';
  context.fillText(`役次元魅魔酒馆 · ${new Date().toLocaleString('zh-CN')}`, 92, 842);
  return canvas.toDataURL('image/jpeg', 0.78);
};

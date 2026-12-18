import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

let binaryExportSequence = 0;

const isShareCancelledError = (error: unknown): boolean => {
  const detail = error && typeof error === 'object' && 'message' in error
    ? String((error as { message?: unknown }).message)
    : String(error);
  return /^(?:share |sharing )?cancel(?:ed|led)$/i.test(detail.trim());
};

export async function exportBinaryFileWithResult(name: string, blob: Blob, status: (message: string) => void = () => {}): Promise<TextFileExportResult> {
  if (Capacitor.isNativePlatform()) {
    const directory = 'binary-export-' + Date.now() + '-' + ++binaryExportSequence + '-' + Math.random().toString(36).slice(2, 10);
    const path = directory + '/' + name;
    try {
      await Filesystem.writeFile({ path, data: '', directory: Directory.Cache, recursive: true });
      const chunkSize = 3 * 1024 * 1024;
      for (let offset = 0; offset < blob.size; offset += chunkSize) {
        const chunk = new Uint8Array(await blob.slice(offset, offset + chunkSize).arrayBuffer());
        let binary = ''; for (let i = 0; i < chunk.length; i += 8192) binary += String.fromCharCode(...chunk.subarray(i, i + 8192));
        await Filesystem.appendFile({ path, data: btoa(binary), directory: Directory.Cache });
        status(`正在写入备份 ${Math.min(100, Math.round((offset + chunk.length) / blob.size * 100))}%`);
      }
      const file = await Filesystem.getUri({ path, directory: Directory.Cache });
      try {
        await Share.share({ title: name, files: [file.uri] });
      } catch (shareErr) {
        if (isShareCancelledError(shareErr) || (shareErr instanceof Error && /cancel/i.test(shareErr.message))) {
          await Filesystem.rmdir({ path: directory, directory: Directory.Cache, recursive: true }).catch(() => {});
          return 'cancelled';
        }
        throw shareErr;
      }
    } catch (error) {
      await Filesystem.rmdir({ path: directory, directory: Directory.Cache, recursive: true }).catch(() => {});
      throw error;
    }
    return 'shared';
  }
  startBrowserDownload(name, blob, 3000);
  return 'download_started';
}

export async function exportBinaryFile(name:string,blob:Blob,status?:(message:string)=>void):Promise<void>{
  await exportBinaryFileWithResult(name,blob,status);
}

function startBrowserDownload(name: string, blob: Blob, revokeDelay: number): void {
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  let dispatched = false;
  try {
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    dispatched = true;
  } finally {
    if (dispatched) setTimeout(() => URL.revokeObjectURL(url), revokeDelay);
    else URL.revokeObjectURL(url);
    link.remove();
  }
}

type TextExportOptions = { dialogTitle?: string; text?: string };
export type TextFileExportResult = 'shared' | 'download_started' | 'cancelled';
let textExportSequence = 0;

export async function exportTextFileWithResult(
  name: string,
  text: string,
  options?: TextExportOptions,
): Promise<TextFileExportResult> {
  if (Capacitor.isNativePlatform()) {
    // Keep the suggested filename without reusing the actual URI of a prior share.
    const directory = 'text-export-' + Date.now() + '-' + ++textExportSequence + '-' + Math.random().toString(36).slice(2, 10);
    const path = directory + '/' + name;
    try {
      const file = await Filesystem.writeFile({ path, data: text, directory: Directory.Cache, encoding: Encoding.UTF8, recursive: true });
      await Share.share({
        title: name,
        text: options?.text || name,
        dialogTitle: options?.dialogTitle || '导出 ' + name,
        files: [file.uri],
      });
      return 'shared';
    } catch (error) {
      await Filesystem.rmdir({ path: directory, directory: Directory.Cache, recursive: true }).catch(() => {});
      const detail = error && typeof error === 'object' && 'message' in error ? String(error.message) : String(error);
      if (/^(?:share |sharing )?cancel(?:ed|led)$/i.test(detail.trim())) return 'cancelled';
      throw error;
    }
  }
  const lowerName = name.toLowerCase();
  const contentType = lowerName.endsWith('.html') || lowerName.endsWith('.htm') ? 'text/html'
    : lowerName.endsWith('.md') ? 'text/markdown'
    : lowerName.endsWith('.csv') ? 'text/csv'
    : lowerName.endsWith('.svg') ? 'image/svg+xml'
    : lowerName.endsWith('.txt') ? 'text/plain'
    : lowerName.endsWith('.jsonl') ? 'application/x-ndjson' : 'application/json';
  startBrowserDownload(name, new Blob([text], { type: contentType + ';charset=utf-8' }), 1000);
  return 'download_started';
}

// Keep the existing API for other callers; callers that display a result can use the detailed form.
export async function exportTextFile(name: string, text: string, options?: TextExportOptions): Promise<void> {
  await exportTextFileWithResult(name, text, options);
}

/**
 * 兼容 Web 与 Android Capacitor WebView 的图片导出助手：
 * 将 `data:image/...`（或 blob/https URL）转为 Blob 后统一走 `exportBinaryFileWithResult`（原生走 Filesystem + Share）。
 */
export async function exportImageDataUrlWithResult(
  name: string,
  url: string,
): Promise<TextFileExportResult> {
  const trimmed = String(url || '').trim();
  if (!trimmed) throw new Error('图片地址为空');
  let blob: Blob;
  const dataMatch = /^data:([^;,]+)?(;base64)?,([\s\S]*)$/i.exec(trimmed);
  if (dataMatch) {
    const mime = dataMatch[1] || 'image/png';
    const isBase64 = Boolean(dataMatch[2]);
    const rawData = dataMatch[3] || '';
    if (isBase64) {
      const binary = atob(rawData.replace(/\s+/g, ''));
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      blob = new Blob([bytes], { type: mime });
    } else {
      blob = new Blob([decodeURIComponent(rawData)], { type: mime });
    }
  } else {
    const resp = await fetch(trimmed);
    if (!resp.ok) throw new Error(`图片获取失败 (${resp.status})`);
    blob = await resp.blob();
  }
  return exportBinaryFileWithResult(name, blob);
}

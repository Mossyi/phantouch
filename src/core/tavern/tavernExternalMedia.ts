/**
 * ST `forbid_external_media` 外链图片/追踪像素安全拦截与单卡信任白名单 (Wave 25)
 *
 * 阻止社区角色卡/回复正文中未经授权的远程 `http(s)://` 图片或外链资源自动发起请求（防 IP 泄露、防追踪像素、防慢图床卡死），
 * 同时放行本地 `data:`、`blob:` 与站内相对路径资源，并支持按角色卡一键信任。
 */

export const TAVERN_EXTERNAL_MEDIA_STORAGE_KEY = 'ycy_tavern_external_media_v1';

export interface TavernExternalMediaPolicy {
  /** 是否默认拦截正文/角色卡中的远程外链图片（默认 false 保持兼容，开启后立即生效） */
  forbidExternalMedia: boolean;
  /** 已手动信任允许加载外链图片的角色卡 ID 列表 */
  allowedCardIds: string[];
  updatedAt: number;
}

export const createDefaultExternalMediaPolicy = (): TavernExternalMediaPolicy => ({
  forbidExternalMedia: false,
  allowedCardIds: [],
  updatedAt: Date.now(),
});

export const loadTavernExternalMediaPolicy = (): TavernExternalMediaPolicy => {
  try {
    const raw = localStorage.getItem(TAVERN_EXTERNAL_MEDIA_STORAGE_KEY);
    if (!raw) return createDefaultExternalMediaPolicy();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return createDefaultExternalMediaPolicy();
    return {
      forbidExternalMedia: parsed.forbidExternalMedia === true,
      allowedCardIds: Array.isArray(parsed.allowedCardIds)
        ? parsed.allowedCardIds.filter((x: unknown): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 200)
        : [],
      updatedAt: Number.isFinite(parsed.updatedAt) ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return createDefaultExternalMediaPolicy();
  }
};

export const saveTavernExternalMediaPolicy = (policy: TavernExternalMediaPolicy): TavernExternalMediaPolicy => {
  const next: TavernExternalMediaPolicy = {
    forbidExternalMedia: policy.forbidExternalMedia === true,
    allowedCardIds: [...new Set(policy.allowedCardIds.filter(Boolean))].slice(0, 200),
    updatedAt: Date.now(),
  };
  try {
    localStorage.setItem(TAVERN_EXTERNAL_MEDIA_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore quota error
  }
  return next;
};

export const allowExternalMediaForCard = (
  policy: TavernExternalMediaPolicy,
  cardId: string,
): TavernExternalMediaPolicy => {
  if (!cardId) return policy;
  if (policy.allowedCardIds.includes(cardId)) return policy;
  return saveTavernExternalMediaPolicy({
    ...policy,
    allowedCardIds: [...policy.allowedCardIds, cardId],
  });
};

export const revokeExternalMediaForCard = (
  policy: TavernExternalMediaPolicy,
  cardId: string,
): TavernExternalMediaPolicy => saveTavernExternalMediaPolicy({
  ...policy,
  allowedCardIds: policy.allowedCardIds.filter((id) => id !== cardId),
});

export const isExternalMediaBlockedForCard = (
  policy: TavernExternalMediaPolicy,
  cardId?: string,
): boolean => {
  if (!policy.forbidExternalMedia) return false;
  if (cardId && policy.allowedCardIds.includes(cardId)) return false;
  return true;
};

/** 判断某个 URL 是否属于远程外链媒体（http://、https://、//...），本地 data:/blob:/相对路径返回 false */
export const isRemoteExternalMediaUrl = (url: string): boolean => {
  const clean = String(url || '').trim();
  if (!clean) return false;
  if (/^(?:data:|blob:|\/(?!\/)|\.\/|\.\.\/|#)/i.test(clean)) return false;
  return /^(?:https?:\/\/|\/\/)/i.test(clean);
};

export interface ExternalMediaSanitizeResult {
  content: string;
  blockedCount: number;
  blockedUrls: string[];
}

/**
 * 拦截 Markdown 图片 `![alt](https://...)` 与 HTML `<img src="https://...">` 外链，
 * 替换为无网络请求的轻量提示占位文案，保留本地 data/blob 图片不受影响。
 */
export const blockExternalMediaInMarkup = (
  rawContent: string,
  blocked: boolean,
): ExternalMediaSanitizeResult => {
  const text = String(rawContent || '');
  if (!blocked || !text) {
    return { content: text, blockedCount: 0, blockedUrls: [] };
  }
  const blockedUrls: string[] = [];

  // 1. Markdown images ![alt](url)
  let out = text.replace(/!\[([^\]]*)\]\(\s*([^)\s]+)(?:\s+"[^"]*")?\s*\)/g, (full, alt: string, url: string) => {
    if (!isRemoteExternalMediaUrl(url)) return full;
    blockedUrls.push(url);
    const label = alt.trim() ? `「${alt.trim().slice(0, 32)}」` : '';
    return `[🛡️ 已拦截外链图片${label}]`;
  });

  // 2. HTML <img ... src="https://..." ...>
  out = out.replace(/<img\b[^>]*\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))[^>]*>/gi, (full, d1: string, d2: string, d3: string) => {
    const url = d1 || d2 || d3 || '';
    if (!isRemoteExternalMediaUrl(url)) return full;
    blockedUrls.push(url);
    return '[🛡️ 已拦截外链图片]';
  });

  return {
    content: out,
    blockedCount: blockedUrls.length,
    blockedUrls,
  };
};

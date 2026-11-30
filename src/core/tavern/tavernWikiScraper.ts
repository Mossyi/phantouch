/**
 * MediaWiki / 百科词条批量抓取器（对标 SillyTavern `scrapers.js` 的 MediaWiki / Fandom 抓取器）
 *
 * 支持直接通过公网 HTTPS MediaWiki API (`api.php?action=query&prop=extracts`) 批量拉取纯净百科正文：
 * - 中文维基百科 (`zh.wikipedia.org/w/api.php`)
 * - 英文 Wikipedia (`en.wikipedia.org/w/api.php`)
 * - 萌娘百科 (`zh.moegirl.org.cn/api.php`)
 * - 任意公开 MediaWiki / Fandom 站 (`https://<site>.fandom.com/api.php`)
 *
 * 严格安全防线：
 * - 复用 `validateSafePublicHttpsUrl` 封堵一切非 HTTPS / 内网 / 回环 / 凭据 / 重定向 SSRF；
 * - 单次批量上限 10 个词条、15 秒超时、2 MB 响应上限；
 * - 安卓原生走 `CapacitorHttp.get` 自动绕过跨域。
 */

import { Capacitor } from '@capacitor/core';
import {
  capacitorSafePublicHttpsGet,
  readResponseUtf8WithCap,
  validateSafePublicHttpsUrl,
} from './tavernWebScraper';

export type TavernWikiSitePresetId = 'zh_wiki' | 'en_wiki' | 'moegirl' | 'custom';

export interface TavernWikiSitePreset {
  id: TavernWikiSitePresetId;
  label: string;
  apiEndpoint: string;
  hint: string;
}

export const TAVERN_WIKI_SITE_PRESETS: readonly TavernWikiSitePreset[] = [
  {
    id: 'zh_wiki',
    label: '中文维基百科',
    apiEndpoint: 'https://zh.wikipedia.org/w/api.php',
    hint: '适合历史、科学、影视与常见作品设定',
  },
  {
    id: 'en_wiki',
    label: 'English Wikipedia',
    apiEndpoint: 'https://en.wikipedia.org/w/api.php',
    hint: '适合欧美影视、奇幻文学与英文词条',
  },
  {
    id: 'moegirl',
    label: '萌娘百科',
    apiEndpoint: 'https://zh.moegirl.org.cn/api.php',
    hint: '适合二次元动漫、游戏角色与 ACGN 世界观',
  },
  {
    id: 'custom',
    label: '自定义 MediaWiki / Fandom',
    apiEndpoint: '',
    hint: '填写 https://xxx.fandom.com/api.php 或任意 MediaWiki api.php',
  },
];

export interface ScrapedWikiArticle {
  title: string;
  extract: string;
  keywords: string[];
  sourceUrl: string;
}

export const MAX_WIKI_BATCH_TITLES = 10;
const WIKI_FETCH_TIMEOUT_MS = 15_000;
const MAX_WIKI_RESPONSE_BYTES = 2 * 1024 * 1024;
const MAX_WIKI_EXTRACT_CHARS = 12_000;

/**
 * 将用户填写的站点首页或 api.php 地址规整为安全的公网 HTTPS MediaWiki API 端点。
 */
export const resolveMediaWikiApiEndpoint = (
  presetId: TavernWikiSitePresetId,
  customEndpoint?: string,
): string => {
  if (presetId !== 'custom') {
    const preset = TAVERN_WIKI_SITE_PRESETS.find((p) => p.id === presetId);
    if (preset?.apiEndpoint) return preset.apiEndpoint;
  }
  const raw = String(customEndpoint || '').trim();
  const parsed = validateSafePublicHttpsUrl(raw);
  let pathname = parsed.pathname.replace(/\/+$/, '');
  if (!/\/api\.php$/i.test(pathname)) {
    pathname = pathname ? `${pathname}/api.php` : '/api.php';
  }
  return `${parsed.origin}${pathname}`;
};

export const parseWikiBatchTitles = (rawInput: string): string[] => {
  const uniq = new Set<string>();
  for (const piece of String(rawInput || '').split(/[\n,，;；]+/)) {
    const clean = piece.trim().slice(0, 120);
    if (clean) uniq.add(clean);
    if (uniq.size >= MAX_WIKI_BATCH_TITLES) break;
  }
  return [...uniq];
};

export const buildMediaWikiQueryUrl = (apiEndpoint: string, titles: readonly string[]): string => {
  const safeBase = validateSafePublicHttpsUrl(apiEndpoint);
  const cleanTitles = titles.map((t) => t.trim()).filter(Boolean).slice(0, MAX_WIKI_BATCH_TITLES);
  if (cleanTitles.length === 0) throw new Error('请至少输入一个词条名称');
  const url = new URL(safeBase.href);
  url.searchParams.set('action', 'query');
  url.searchParams.set('prop', 'extracts');
  url.searchParams.set('explaintext', '1');
  url.searchParams.set('exsectionformat', 'plain');
  // 多词条查询必须指定 exlimit=max 且在 >1 个词条时启用 exintro=1，否则 MediaWiki 会强制把 exlimit 降为 1 导致第 2~10 条正文被静默丢弃
  url.searchParams.set('exlimit', 'max');
  if (cleanTitles.length > 1) {
    url.searchParams.set('exintro', '1');
  }
  url.searchParams.set('redirects', '1');
  url.searchParams.set('format', 'json');
  url.searchParams.set('formatversion', '2');
  url.searchParams.set('origin', '*');
  url.searchParams.set('titles', cleanTitles.join('|'));
  return url.href;
};

/**
 * 解析 MediaWiki `action=query&prop=extracts&formatversion=2` 响应。
 */
export const parseMediaWikiQueryPayload = (
  payload: unknown,
  apiEndpoint: string,
): ScrapedWikiArticle[] => {
  if (!payload || typeof payload !== 'object') return [];
  const query = (payload as Record<string, any>).query;
  const pagesRaw = query?.pages;
  const pageList: Array<Record<string, any>> = Array.isArray(pagesRaw)
    ? pagesRaw
    : (pagesRaw && typeof pagesRaw === 'object' ? Object.values(pagesRaw) : []);

  let origin = '';
  try {
    origin = new URL(apiEndpoint).origin;
  } catch {}

  const out: ScrapedWikiArticle[] = [];
  for (const page of pageList) {
    if (!page || page.missing || page.invalid) continue;
    const title = String(page.title || '').trim();
    const extract = String(page.extract || '')
      .replace(/\r\n?/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
      .slice(0, MAX_WIKI_EXTRACT_CHARS);
    if (!title || extract.length < 20) continue;

    // 从标题与括号别名中自动抽取触发关键词
    const kwSet = new Set<string>([title]);
    const parenStripped = title.replace(/\s*[（(][^）)]+[）)]\s*/g, '').trim();
    if (parenStripped && parenStripped !== title) kwSet.add(parenStripped);
    out.push({
      title,
      extract,
      keywords: [...kwSet].slice(0, 6),
      sourceUrl: origin ? `${origin}/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}` : apiEndpoint,
    });
  }
  return out;
};

export const fetchMediaWikiArticlesBatch = async (
  options: {
    presetId: TavernWikiSitePresetId;
    customEndpoint?: string;
    titlesInput: string;
  },
  signal?: AbortSignal,
): Promise<ScrapedWikiArticle[]> => {
  const apiEndpoint = resolveMediaWikiApiEndpoint(options.presetId, options.customEndpoint);
  const titles = parseWikiBatchTitles(options.titlesInput);
  if (titles.length === 0) throw new Error('请输入至少 1 个百科词条名（多个词条用换行或逗号分隔）');
  const queryUrl = buildMediaWikiQueryUrl(apiEndpoint, titles);

  let parsedJson: unknown;
  if (typeof Capacitor !== 'undefined' && typeof Capacitor.isNativePlatform === 'function' && Capacitor.isNativePlatform()) {
    const res = await capacitorSafePublicHttpsGet({
      url: queryUrl,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'PhantouchTavernBot/1.1 (https://github.com/Mossyi/phantouch)',
      },
      timeoutMs: WIKI_FETCH_TIMEOUT_MS,
      maxBytes: MAX_WIKI_RESPONSE_BYTES,
      responseType: 'text',
      signal,
    });
    const rawStr = typeof res.data === 'string' ? res.data : JSON.stringify(res.data ?? '');
    if (new TextEncoder().encode(rawStr).byteLength > MAX_WIKI_RESPONSE_BYTES) {
      throw new Error('百科返回体积超过 2 MB 安全上限');
    }
    try {
      parsedJson = JSON.parse(rawStr);
    } catch {
      throw new Error('百科接口返回的不是有效 JSON 格式');
    }
  } else {
    const controller = new AbortController();
    const onAbort = () => controller.abort();
    if (signal?.aborted) controller.abort();
    else signal?.addEventListener('abort', onAbort, { once: true });
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, WIKI_FETCH_TIMEOUT_MS);

    try {
      const response = await fetch(queryUrl, {
        method: 'GET',
        mode: 'cors',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        redirect: 'follow',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      if (response.url) validateSafePublicHttpsUrl(response.url);
      if (!response.ok) throw new Error(`百科接口返回 HTTP ${response.status}`);
      const text = await readResponseUtf8WithCap(response, MAX_WIKI_RESPONSE_BYTES);
      try {
        parsedJson = JSON.parse(text);
      } catch {
        throw new Error('百科接口返回的不是有效 JSON 格式');
      }
    } catch (error) {
      if (controller.signal.aborted) {
        if (signal?.aborted) throw new DOMException('已取消抓取', 'AbortError');
        if (timedOut) throw new Error('百科接口请求超时（15 秒），请检查网络或切换站点');
      }
      const msg = error instanceof Error ? error.message : '';
      if (/failed to fetch|networkerror|load failed/i.test(msg)) {
        throw new Error('浏览器跨域拦截或网络不可达。请在安卓 App 内抓取，或切换至支持跨域的维基百科接口。');
      }
      throw error;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
  }

  const articles = parseMediaWikiQueryPayload(parsedJson, apiEndpoint);
  if (articles.length === 0) {
    throw new Error('未找到匹配的公开百科词条正文，请检查词条名称拼写');
  }
  return articles;
};

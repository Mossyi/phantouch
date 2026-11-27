import { immersiveBodyText } from './immersiveEnvelope';

/**
 * 精美台词金句海报卡片生成器（纯离线 SVG -> PNG，零外部字体依赖）
 */

export type TavernQuoteCardTheme = 'velvet_night' | 'paper_journal' | 'starlight_glass';

export interface TavernQuoteCardParams {
  charName: string;
  quote: string;
  floor?: number;
  theme?: TavernQuoteCardTheme;
  dateLabel?: string;
}

const escapeXml = (str: string): string => String(str || '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&apos;');

/**
 * 从一条剧情消息中智能提取最具表现力的对话金句或干净段落。
 */
export const extractBestQuoteSnippet = (content: string, maxChars = 180): string => {
  const clean = immersiveBodyText(String(content || ''))
    .replace(/\r\n/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
  if (!clean) return '';
  const dialogueMatches = [...clean.matchAll(/[“「『"]([^”」』"\n]{8,140})[”」』"]/g)].map((m) => m[0].trim());
  if (dialogueMatches.length > 0) {
    const picked = dialogueMatches.sort((a, b) => b.length - a.length)[0];
    return picked.slice(0, maxChars);
  }
  return clean.slice(0, maxChars) + (clean.length > maxChars ? '……' : '');
};

/**
 * 按视觉宽度将中英文混排句子拆分为适合海报排版的行列表。
 */
export const wrapQuoteCardLines = (text: string, maxUnitsPerLine = 22, maxLines = 11): string[] => {
  const clean = String(text || '').trim();
  if (!clean) return ['（空内容）'];
  const lines: string[] = [];
  for (const para of clean.split('\n')) {
    const trimmed = para.trim();
    if (!trimmed) continue;
    let cur = '';
    let units = 0;
    for (const ch of trimmed) {
      const w = /[\u2E80-\u9FFF\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFFEF]/.test(ch) ? 1 : 0.56;
      if (units + w > maxUnitsPerLine && cur) {
        lines.push(cur);
        cur = ch;
        units = w;
        if (lines.length >= maxLines) break;
      } else {
        cur += ch;
        units += w;
      }
    }
    if (cur && lines.length < maxLines) lines.push(cur);
    if (lines.length >= maxLines) break;
  }
  return lines.slice(0, maxLines);
};

export const buildTavernQuoteCardSvg = (params: TavernQuoteCardParams): string => {
  const theme = params.theme || 'velvet_night';
  const palette = theme === 'paper_journal'
    ? { bg1: '#fcf7ee', bg2: '#f3e7d3', card: '#fffdf8', border: '#e5cfa9', accent: '#b45309', text: '#2f2419', muted: '#8c7258' }
    : theme === 'starlight_glass'
      ? { bg1: '#0f172a', bg2: '#1e1b4b', card: '#1e293b', border: '#6366f1', accent: '#a5b4fc', text: '#f8fafc', muted: '#94a3b8' }
      : { bg1: '#1a0b14', bg2: '#2d1020', card: '#26111d', border: '#be185d', accent: '#f472b6', text: '#fdf2f8', muted: '#d6a3bd' };

  const lines = wrapQuoteCardLines(params.quote, 20, 11);
  const dateLabel = params.dateLabel || new Date().toISOString().slice(0, 10);
  const floorBadge = typeof params.floor === 'number' && params.floor > 0 ? `第 #${params.floor} 幕` : '精选台词';
  const lineHeight = 58;
  const startY = 330;
  const textEls = lines
    .map((line, i) => `<text x="130" y="${startY + i * lineHeight}" fill="${palette.text}" font-size="36" font-weight="500" font-family="PingFang SC, Microsoft YaHei, Noto Sans SC, sans-serif">${escapeXml(line)}</text>`)
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${palette.bg1}"/>
      <stop offset="100%" stop-color="${palette.bg2}"/>
    </linearGradient>
  </defs>
  <rect width="1080" height="1350" fill="url(#bg)"/>
  <rect x="64" y="64" width="952" height="1222" rx="44" fill="${palette.card}" stroke="${palette.border}" stroke-opacity="0.45" stroke-width="3"/>
  <text x="124" y="185" fill="${palette.accent}" font-size="96" font-family="Georgia, serif" opacity="0.7">“</text>
  <text x="952" y="160" text-anchor="end" fill="${palette.muted}" font-size="24" font-family="PingFang SC, Microsoft YaHei, sans-serif">${escapeXml(floorBadge)}</text>
  ${textEls}
  <line x1="130" y1="1080" x2="950" y2="1080" stroke="${palette.border}" stroke-opacity="0.35" stroke-width="2"/>
  <text x="130" y="1155" fill="${palette.accent}" font-size="36" font-weight="700" font-family="PingFang SC, Microsoft YaHei, sans-serif">—— ${escapeXml(params.charName || '角色')}</text>
  <text x="950" y="1155" text-anchor="end" fill="${palette.muted}" font-size="24" font-family="monospace">${escapeXml(dateLabel)}</text>
  <text x="130" y="1218" fill="${palette.muted}" font-size="20" opacity="0.75" font-family="PingFang SC, Microsoft YaHei, sans-serif">幻触酒馆 · 剧情珍藏卡片</text>
</svg>`;
};

export const buildTavernQuoteCardSvgDataUrl = (params: TavernQuoteCardParams): string => {
  const svg = buildTavernQuoteCardSvg(params);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
};

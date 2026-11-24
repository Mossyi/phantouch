import { normalizeCandidateReplies, type TavernStoredMessage } from './tavernData';
import type { TavernCharacterCard } from './tavernTypes';

export interface ParsedSillyTavernJsonl {
  messages: TavernStoredMessage[];
  headerMeta?: {
    userName?: string;
    charName?: string;
    createDate?: string;
  };
}

const parseSendDate = (value: unknown, fallback: number): number => {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return Math.round(value);
  if (typeof value === 'string' && value.trim()) {
    const parsed = Date.parse(value.trim());
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return fallback;
};

/**
 * 解析 SillyTavern 标准 `.jsonl` 聊天记录文件：
 * - 第 1 行可为元数据头（含 `user_name` / `character_name` / `chat_metadata`）
 * - 后续每行为一条消息（支持 `mes`、`is_user`、`is_system`、`swipes`、`swipe_id`、`extra.reasoning`、`extra.is_hidden`）
 */
export const parseSillyTavernJsonl = (rawText: string): ParsedSillyTavernJsonl => {
  if (typeof rawText !== 'string' || !rawText.trim()) return { messages: [] };
  const lines = rawText.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length === 0) return { messages: [] };

  let headerMeta: ParsedSillyTavernJsonl['headerMeta'];
  const messages: TavernStoredMessage[] = [];
  const baseTs = Date.now() - lines.length * 1000;

  for (let i = 0; i < lines.length; i += 1) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(lines[i]);
    } catch {
      continue;
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue;
    const obj = parsed as Record<string, unknown>;

    // 识别 SillyTavern 首行会话头（无 mes 字段但含 user_name / character_name / chat_metadata）
    if (
      i === 0
      && typeof obj.mes !== 'string'
      && (typeof obj.user_name === 'string' || typeof obj.character_name === 'string' || obj.chat_metadata !== undefined)
    ) {
      headerMeta = {
        ...(typeof obj.user_name === 'string' && obj.user_name.trim() ? { userName: obj.user_name.trim().slice(0, 60) } : {}),
        ...(typeof obj.character_name === 'string' && obj.character_name.trim() ? { charName: obj.character_name.trim().slice(0, 100) } : {}),
        ...(typeof obj.create_date === 'string' && obj.create_date.trim() ? { createDate: obj.create_date.trim().slice(0, 80) } : {}),
      };
      continue;
    }

    const rawMes = typeof obj.mes === 'string'
      ? obj.mes
      : (typeof obj.content === 'string' ? obj.content : '');
    if (!rawMes.trim()) continue;

    const isUser = obj.is_user === true || obj.role === 'user';
    const isSystem = obj.is_system === true || obj.role === 'system';
    const role: TavernStoredMessage['role'] = isUser ? 'user' : (isSystem && !obj.name ? 'system' : 'assistant');
    const extra = obj.extra && typeof obj.extra === 'object' && !Array.isArray(obj.extra)
      ? obj.extra as Record<string, unknown>
      : undefined;
    const hiddenFromAi = isSystem || extra?.is_hidden === true || obj.hiddenFromAi === true;
    const thinking = typeof extra?.reasoning === 'string' && extra.reasoning.trim()
      ? extra.reasoning.trim().slice(0, 40_000)
      : (typeof obj.thinking === 'string' && obj.thinking.trim() ? obj.thinking.trim().slice(0, 40_000) : undefined);

    const candidates = normalizeCandidateReplies(obj.swipes, rawMes.slice(0, 200_000), Number(obj.swipe_id));
    const candidateReplies = candidates?.texts;
    const activeCandidateIndex = candidates?.activeIndex;
    let swipeInfo: TavernStoredMessage['swipeInfo'];
    if (candidates && Array.isArray(obj.swipe_info)) {
      const slots: unknown[] = obj.swipe_info;
      const parsedSwipeInfo = candidates.sourceIndexes.map((index) => {
        const rawMeta = index === undefined ? undefined : slots[index];
        if (!rawMeta || typeof rawMeta !== 'object' || Array.isArray(rawMeta)) return undefined;
        const m = rawMeta as Record<string, unknown>;
        const mExtra = m.extra && typeof m.extra === 'object' && !Array.isArray(m.extra)
          ? m.extra as Record<string, unknown>
          : undefined;
        const mThinking = typeof mExtra?.reasoning === 'string' && mExtra.reasoning.trim()
          ? mExtra.reasoning.trim().slice(0, 40_000)
          : undefined;
        const mModel = typeof mExtra?.model === 'string' && mExtra.model.trim()
          ? mExtra.model.trim().slice(0, 120)
          : undefined;
        const mTokens = Number(mExtra?.token_count);
        const mTs = parseSendDate(m.send_date, 0);
        if (!mThinking && !mModel && !Number.isFinite(mTokens) && !mTs) return undefined;
        return {
          ...(mThinking ? { thinking: mThinking } : {}),
          ...(mModel ? { model: mModel } : {}),
          ...(mTs > 0 ? { timestamp: mTs } : {}),
          ...(Number.isFinite(mTokens) && mTokens > 0 ? { usage: { completionTokens: Math.round(mTokens), ...(mModel ? { model: mModel } : {}) } } : {}),
        };
      });
      if (parsedSwipeInfo.some(Boolean)) swipeInfo = parsedSwipeInfo;
    }

    const selectedMeta = activeCandidateIndex === undefined ? undefined : swipeInfo?.[activeCandidateIndex];
    const displayedThinking = thinking ?? selectedMeta?.thinking;
    messages.push({
      id: `st_jsonl_${i}_${Date.now().toString(36)}`,
      role,
      content: rawMes.slice(0, 200_000),
      timestamp: parseSendDate(obj.send_date ?? obj.timestamp, baseTs + i * 1000),
      ...(hiddenFromAi ? { hiddenFromAi: true } : {}),
      ...(displayedThinking ? { thinking: displayedThinking } : {}),
      ...(selectedMeta?.usage ? { usage: selectedMeta.usage } : {}),
      ...(candidateReplies ? { candidateReplies } : {}),
      ...(typeof activeCandidateIndex === 'number' && activeCandidateIndex >= 0 ? { activeCandidateIndex } : {}),
      ...(swipeInfo ? { swipeInfo } : {}),
    });
  }

  return { messages, headerMeta };
};

/**
 * 导出兼容 SillyTavern 直接导入的标准 `.jsonl` 对话文件。
 */
export const exportSillyTavernJsonl = (
  card: Pick<TavernCharacterCard, 'name'>,
  userName: string,
  messages: TavernStoredMessage[],
): string => {
  const safeUser = (userName || '旅人').trim();
  const safeChar = (card.name || 'Character').trim();
  const header = {
    user_name: safeUser,
    character_name: safeChar,
    create_date: new Date().toISOString(),
    chat_metadata: {
      exported_from: 'yiciyuan_tavern',
    },
  };
  const lines: string[] = [JSON.stringify(header)];
  for (const msg of messages) {
    const isUser = msg.role === 'user';
    const swipes = msg.candidateReplies && msg.candidateReplies.length >= 2
      ? msg.candidateReplies
      : [msg.content];
    const swipeId = typeof msg.activeCandidateIndex === 'number' && msg.activeCandidateIndex >= 0 && msg.activeCandidateIndex < swipes.length
      ? msg.activeCandidateIndex
      : 0;
    const extra: Record<string, unknown> = {};
    if (msg.thinking) extra.reasoning = msg.thinking;
    if (msg.hiddenFromAi) extra.is_hidden = true;
    if (msg.usage?.model) extra.model = msg.usage.model;
    if (msg.usage?.completionTokens) extra.token_count = msg.usage.completionTokens;
    const swipeInfo = msg.swipeInfo && msg.swipeInfo.length > 0
      ? swipes.map((_, idx) => {
          const meta = msg.swipeInfo?.[idx];
          if (!meta) return {};
          const mExtra: Record<string, unknown> = {};
          if (meta.thinking) mExtra.reasoning = meta.thinking;
          if (meta.model || meta.usage?.model) mExtra.model = meta.model || meta.usage?.model;
          if (meta.usage?.completionTokens) mExtra.token_count = meta.usage.completionTokens;
          return {
            ...(meta.timestamp ? { send_date: new Date(meta.timestamp).toISOString() } : {}),
            ...(Object.keys(mExtra).length > 0 ? { extra: mExtra } : {}),
          };
        })
      : undefined;
    lines.push(JSON.stringify({
      name: isUser ? safeUser : safeChar,
      is_user: isUser,
      is_system: msg.role === 'system' || msg.hiddenFromAi === true,
      send_date: new Date(msg.timestamp || Date.now()).toISOString(),
      mes: msg.content,
      swipes,
      swipe_id: swipeId,
      ...(swipeInfo ? { swipe_info: swipeInfo } : {}),
      extra,
    }));
  }
  return lines.join('\n');
};

const escapeHtmlStory = (text: string): string => (
  String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
);

/**
 * ST 1.19 `chats.js` 可读故事小说导出（Markdown / TXT / 独立精美 HTML 剧本格式）：
 * 自动过滤对 AI 隐藏的楼层，按角色昵称优雅排版，便于阅读、归档或分享。
 */
export const exportTavernChatAsStory = (
  card: Pick<TavernCharacterCard, 'id' | 'name' | 'nickname'>,
  userName: string,
  messages: Array<Pick<TavernStoredMessage, 'role' | 'content' | 'timestamp' | 'hiddenFromAi' | 'speakerCardId'>>,
  format: 'markdown' | 'txt' | 'html' = 'markdown',
  speakerNameMap?: Record<string, string>,
): string => {
  const safeUser = (userName || '旅人').trim();
  const safeChar = (card.nickname || card.name || '角色').trim();
  const visible = messages.filter((m) => !m.hiddenFromAi && m.content && m.content.trim());
  const dateStr = new Date().toISOString().slice(0, 10);

  if (format === 'html') {
    const blocks = visible.map((m, idx) => {
      const isUser = m.role === 'user';
      const isSystem = m.role === 'system';
      const speaker = isUser
        ? safeUser
        : isSystem
          ? '旁白'
          : (m.speakerCardId && speakerNameMap?.[m.speakerCardId]) || safeChar;
      const clean = m.content.replace(/<<<YCY_IMMERSIVE>>>[\s\S]*$/i, '').trim();
      const paragraphs = clean
        .split(/\n{2,}/)
        .map((p) => `<p>${escapeHtmlStory(p).replace(/\n/g, '<br/>')}</p>`)
        .join('');
      const cls = isUser ? 'msg user' : isSystem ? 'msg sys' : 'msg char';
      const timeStr = m.timestamp ? new Date(m.timestamp).toLocaleString('zh-CN') : '';
      return `<article class="${cls}"><header><span class="speaker">${escapeHtmlStory(speaker)}</span><span class="meta">#${idx + 1}${timeStr ? ` · ${escapeHtmlStory(timeStr)}` : ''}</span></header><div class="body">${paragraphs}</div></article>`;
    }).join('\n');
    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${escapeHtmlStory(safeChar)} · 对话故事集</title>
<style>
:root{--bg:#fdf8fa;--card:#ffffff;--text:#1e293b;--muted:#64748b;--accent:#db2777;--user-bg:#fff1f5;--border:#f1dbe5;}
@media(prefers-color-scheme:dark){:root{--bg:#120d14;--card:#1d1620;--text:#f1f5f9;--muted:#94a3b8;--accent:#f472b6;--user-bg:#2a1724;--border:#352436;}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:15px/1.8 -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;padding:24px 14px 48px}
main{max-width:760px;margin:0 auto}.hero{border-bottom:1px solid var(--border);padding-bottom:14px;margin-bottom:22px}.hero h1{margin:0 0 6px;font-size:22px;color:var(--accent)}.hero p{margin:0;color:var(--muted);font-size:13px}
.msg{background:var(--card);border:1px solid var(--border);border-radius:16px;padding:14px 18px;margin-bottom:14px}.msg.user{background:var(--user-bg)}.msg.sys{opacity:.85;font-style:italic}
.msg header{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:8px;gap:8px}.speaker{font-weight:700;color:var(--accent);font-size:14px}.meta{color:var(--muted);font-size:12px}
.body p{margin:0 0 10px}.body p:last-child{margin-bottom:0}
</style>
</head>
<body><main><section class="hero"><h1>${escapeHtmlStory(safeChar)} · 对话故事集</h1><p>玩家：${escapeHtmlStory(safeUser)} · 导出日期：${escapeHtmlStory(dateStr)} · 共 ${visible.length} 幕</p></section>${blocks}</main></body>
</html>`;
  }

  if (format === 'txt') {
    const header = `《${safeChar} · 对话故事集》\n导出日期：${dateStr} · 共 ${visible.length} 段\n${'='.repeat(36)}\n`;
    const body = visible.map((m) => {
      const speaker = m.role === 'user'
        ? safeUser
        : m.role === 'system'
          ? '【旁白】'
          : (m.speakerCardId && speakerNameMap?.[m.speakerCardId]) || safeChar;
      const clean = m.content.replace(/<<<YCY_IMMERSIVE>>>[\s\S]*$/i, '').trim();
      return `【${speaker}】\n${clean}`;
    }).join('\n\n---\n\n');
    return `${header}\n${body}\n`;
  }

  const header = `# ${safeChar} · 故事剧本\n\n> 导出日期：${dateStr} · 玩家：${safeUser} · 共 ${visible.length} 幕\n`;
  const body = visible.map((m) => {
    const speaker = m.role === 'user'
      ? safeUser
      : m.role === 'system'
        ? '旁白'
        : (m.speakerCardId && speakerNameMap?.[m.speakerCardId]) || safeChar;
    const clean = m.content.replace(/<<<YCY_IMMERSIVE>>>[\s\S]*$/i, '').trim();
    return `### ${speaker}\n\n${clean}`;
  }).join('\n\n---\n\n');
  return `${header}\n${body}\n`;
};

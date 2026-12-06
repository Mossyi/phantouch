export interface TavernHtmlExportMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  speakerName?: string;
  thinking?: string;
  timestamp?: number;
}

export interface TavernHtmlExportOptions {
  title: string;
  charName: string;
  userName: string;
  messages: readonly TavernHtmlExportMessage[];
  chapters?: Readonly<Record<string, string>>;
}

const escapeHtml = (input: string): string => String(input || '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const formatProseHtml = (raw: string): string => {
  const escaped = escapeHtml(raw);
  return escaped
    .split(/\n{2,}/)
    .map((p) => `<p>${p.replace(/\n/g, '<br>')}</p>`)
    .join('\n');
};

/**
 * 导出单文件自包含、防 XSS 的离线 HTML 电子书阅读器（内置昼夜切换、章节目录、角色配色与折叠思维链）。
 */
export const exportTavernChatAsHtml = (opts: TavernHtmlExportOptions): string => {
  const safeTitle = escapeHtml(opts.title || `${opts.charName} 的故事`);
  const safeChar = escapeHtml(opts.charName || '角色');
  const safeUser = escapeHtml(opts.userName || '旅人');
  const chapters = opts.chapters || {};
  const exportedAt = new Date().toLocaleString('zh-CN');

  const tocItems: string[] = [];
  const bodyBlocks: string[] = [];

  opts.messages.forEach((msg, idx) => {
    const floor = idx + 1;
    const chTitle = Object.prototype.hasOwnProperty.call(chapters, msg.id) ? chapters[msg.id] : undefined;
    if (typeof chTitle === 'string' && chTitle.trim()) {
      const anchor = `chapter-${floor}`;
      const safeCh = escapeHtml(chTitle);
      tocItems.push(`<li><a href="#${anchor}">#${floor} ${safeCh}</a></li>`);
      bodyBlocks.push(`<h2 id="${anchor}" class="chapter-divider">📖 ${safeCh}</h2>`);
    }

    const isUser = msg.role === 'user';
    const isSys = msg.role === 'system';
    const speaker = isUser
      ? safeUser
      : isSys
        ? '旁白'
        : escapeHtml(msg.speakerName || opts.charName || '角色');
    const timeStr = msg.timestamp ? escapeHtml(new Date(msg.timestamp).toLocaleString('zh-CN')) : '';
    const thinkingHtml = !isUser && msg.thinking?.trim()
      ? `<details class="thinking"><summary>💭 思维链（点击展开）</summary><div class="thinking-body">${formatProseHtml(msg.thinking.trim())}</div></details>`
      : '';

    bodyBlocks.push(
      `<article class="msg ${isUser ? 'msg-user' : isSys ? 'msg-sys' : 'msg-ai'}" id="floor-${floor}">`
      + `<header class="msg-meta"><span class="speaker">${speaker}</span><span class="floor">#${floor}${timeStr ? ` · ${timeStr}` : ''}</span></header>`
      + thinkingHtml
      + `<div class="msg-body">${formatProseHtml(msg.content)}</div>`
      + `</article>`,
    );
  });

  const tocHtml = tocItems.length > 0
    ? `<nav class="toc"><div class="toc-title">📑 剧情章节目录（${tocItems.length}）</div><ul>${tocItems.join('')}</ul></nav>`
    : '';

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${safeTitle}</title>
<style>
:root{--bg:#fdf7f9;--card:#ffffff;--user:#fff1f5;--text:#1e293b;--muted:#64748b;--accent:#db2777;--border:#fbcfe8}
body.dark{--bg:#0f172a;--card:#1e293b;--user:#2d1928;--text:#e2e8f0;--muted:#94a3b8;--accent:#f472b6;--border:#334155}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font-family:"PingFang SC","Microsoft YaHei",system-ui,-apple-system,sans-serif;line-height:1.8;transition:background .2s,color .2s}
.wrap{max-width:760px;margin:0 auto;padding:24px 16px 64px}
.top{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;border-bottom:1px solid var(--border);padding-bottom:16px;margin-bottom:20px}
.top h1{margin:0;font-size:1.35rem;color:var(--accent)}
.sub{font-size:.82rem;color:var(--muted);margin-top:4px}
.btn{border:1px solid var(--border);background:var(--card);color:var(--text);border-radius:999px;padding:6px 14px;font-size:.8rem;font-weight:700;cursor:pointer}
.toc{background:var(--card);border:1px solid var(--border);border-radius:16px;padding:12px 16px;margin-bottom:20px}
.toc-title{font-weight:800;font-size:.85rem;color:var(--accent);margin-bottom:6px}
.toc ul{margin:0;padding-left:18px;font-size:.85rem}
.toc a{color:var(--text);text-decoration:none}
.toc a:hover{color:var(--accent);text-decoration:underline}
.chapter-divider{text-align:center;font-size:1rem;color:var(--accent);margin:28px 0 14px;padding:6px 12px;border-top:1px dashed var(--border);border-bottom:1px dashed var(--border)}
.msg{background:var(--card);border:1px solid var(--border);border-radius:18px;padding:14px 18px;margin-bottom:14px;box-shadow:0 2px 8px rgba(15,23,42,.04)}
.msg-user{background:var(--user)}
.msg-sys{font-style:italic;opacity:.9}
.msg-meta{display:flex;justify-content:space-between;align-items:center;font-size:.78rem;margin-bottom:8px}
.speaker{font-weight:800;color:var(--accent)}
.floor{color:var(--muted);font-family:monospace}
.msg-body p{margin:0 0 10px}
.msg-body p:last-child{margin-bottom:0}
.thinking{margin-bottom:10px;border:1px dashed var(--border);border-radius:12px;padding:8px 12px;font-size:.82rem;color:var(--muted)}
.thinking summary{cursor:pointer;font-weight:700}
.thinking-body{margin-top:8px}
</style>
</head>
<body>
<main class="wrap">
  <header class="top">
    <div>
      <h1>${safeTitle}</h1>
      <div class="sub">主角：${safeChar} · 读者：${safeUser} · 共 ${opts.messages.length} 楼 · 导出于 ${escapeHtml(exportedAt)}</div>
    </div>
    <button class="btn" id="themeBtn" type="button">🌓 切换昼夜</button>
  </header>
  ${tocHtml}
  ${bodyBlocks.join('\n  ')}
</main>
<script>document.getElementById('themeBtn').addEventListener('click',function(){document.body.classList.toggle('dark');});</script>
</body>
</html>`;
};

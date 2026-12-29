/**
 * Wave 54: 轻量斜杠脚本运行时与临时注入存储（零依赖），使 TavernChatTab 首屏免静态引入 4,700 行 STscript 解释器。
 */

export interface TavernPromptInjection {
  id: string;
  text: string;
  position: 'before' | 'after' | 'in_chat' | 'none';
  depth: number;
  role: 'system' | 'user' | 'assistant';
  ephemeral: boolean;
  scan: boolean;
  updatedAt: number;
}

const promptInjectionStore = new Map<string, Map<string, TavernPromptInjection>>();

const sanitizeInjectionId = (rawId: string): string => (
  String(rawId || '').trim().replace(/[^\p{L}\p{N}_.-]/gu, '').slice(0, 64)
);

export const setTavernPromptInjection = (
  sessionKey: string,
  entry: Omit<TavernPromptInjection, 'updatedAt'>,
): TavernPromptInjection => {
  const safeKey = String(sessionKey || 'default').slice(0, 160);
  const id = sanitizeInjectionId(entry.id || `inj_${Date.now().toString(36)}`) || 'default';
  const bucket = promptInjectionStore.get(safeKey) || (() => {
    const m = new Map<string, TavernPromptInjection>();
    promptInjectionStore.set(safeKey, m);
    return m;
  })();
  const record: TavernPromptInjection = {
    id,
    text: String(entry.text || '').trim().slice(0, 8_000),
    position: entry.position === 'before' || entry.position === 'after' || entry.position === 'none' ? entry.position : 'in_chat',
    depth: Math.min(20, Math.max(0, Math.round(Number(entry.depth) || 0))),
    role: entry.role === 'user' || entry.role === 'assistant' ? entry.role : 'system',
    ephemeral: entry.ephemeral === true,
    scan: entry.scan === true,
    updatedAt: Date.now(),
  };
  if (!record.text) {
    bucket.delete(id);
  } else {
    if (bucket.size >= 32 && !bucket.has(id)) {
      const oldestKey = bucket.keys().next().value;
      if (oldestKey) bucket.delete(oldestKey);
    }
    bucket.set(id, record);
  }
  return record;
};

export const getTavernPromptInjections = (sessionKey: string): TavernPromptInjection[] => {
  const bucket = promptInjectionStore.get(String(sessionKey || 'default').slice(0, 160));
  return bucket ? [...bucket.values()].filter((item) => item.position !== 'none' && Boolean(item.text)) : [];
};

export const flushTavernPromptInjections = (sessionKey: string, id?: string): number => {
  const safeKey = String(sessionKey || 'default').slice(0, 160);
  const bucket = promptInjectionStore.get(safeKey);
  if (!bucket) return 0;
  if (id && id.trim()) {
    const rawTarget = id.trim();
    if (bucket.delete(rawTarget)) return 1;
    const sanitized = sanitizeInjectionId(rawTarget);
    return sanitized && bucket.delete(sanitized) ? 1 : 0;
  }
  const count = bucket.size;
  bucket.clear();
  return count;
};

export const consumeEphemeralTavernPromptInjections = (sessionKey: string): number => {
  const bucket = promptInjectionStore.get(String(sessionKey || 'default').slice(0, 160));
  if (!bucket) return 0;
  let removed = 0;
  for (const [id, item] of bucket.entries()) {
    if (item.ephemeral) {
      bucket.delete(id);
      removed += 1;
    }
  }
  return removed;
};

export const KNOWN_STSCRIPT_COMMANDS = new Set([
  'roll', 'setvar', 'getvar', 'delvar', 'addvar', 'subvar', 'mulvar', 'divvar', 'incvar', 'decvar', 'flushvar',
  'setglobalvar', 'getglobalvar', 'delglobalvar', 'addglobalvar', 'incglobalvar', 'decglobalvar', 'flushglobalvar', 'let', 'var',
  'max-tokens', 'rename',
  'pass', 'echo', 'if', 'while', 'break', 'times', 'add', 'sub', 'mul', 'div', 'max', 'min', 'rand',
  'len', 'trim', 'lower', 'upper', 'replace', 'split', 'join', 'sort', 'unique', 'slice', 'reverse', 'preset-list', 'world-list', 'profile-list', 'hotkeys', 'delay', 'setinput', 'speak', 'popup', 'buttons', 'input', 'fuzzy',
  'sys', 'narrate', 'send', 'trigger', 'impersonate', 'imp', 'continue', 'cont', 'gen', 'genraw',
  'hide', 'unhide', 'cut', 'del', 'delname', 'delswipe', 'addswipe', 'getmessage', 'mes-edit', 'mes-edit-reasoning', 'group-scenario', 'costume', 'expression-set', 'expression-list', 'sprite', 'show-gallery', 'translate', 'regex-state', 'expression-fallback', 'wordcount', 'macros', 'run', 'qr-create', 'findwi', 'getwi', 'setwi', 'createwi', 'wi-recommend', 'wi-active', 'save-as-lore', 'persona-overlay', 'annotate', 'autotitle', 'inrep', 'polish', 'upgrade-draft', 'novel', 'collapse-range', 'chapter', 'bio', 'merge-archive', 'dicetray', 'quote-card', 'stats', 'perf', 'extract-branch', 'cost', 'relations', 'snippet', 'palette', 'cmd', 'pin-context', 'extract-npc', 'choices', 'clock', 'compare-swipes', 'stage', 'ooc', 'oracle', 'twist', 'analytics', 'inv', 'bag', 'clues', 'foreshadow', 'banword', 'pov', 'style-lock', 'arc', 'beats', 'map', 'travel', 'outfit', 'wardrobe', 'voice-style', 'factions', 'effects', 'buff', 'sms', 'inbox', 'oaths', 'vow', 'psyche', 'milestone', 'blueprint', 'random', 'calc', 'char-info', 'single', 'timeline', 'tracker', 'context-cutoff', 'cutoff', 'message-role', 'message-name', 'checkpoint', 'backtomain', 'bg', 'jump', 'inject', 'flushinject', 'flushinjects', 'listinjects', 'bias', 'note', 'an', 'authornote', 'branch', 'renamebranch', 'summarize', 'preset', 'profile', 'context', 'persona', 'world', 'togroup', 'ask', 'sendas', 'comment', 'go', 'regen', 'regenerate', 'bubble', 'flat', 'temp', 'maxtokens', 'topp', 'count', 'copy', 'swipe', 'trimtokens', 'listvar', 'help',
  'ems', 'wave', 'toy', 'enema', 'shock-stop', 'shock-status', 'imagine',
  'db-list', 'db-get', 'db-add', 'db-update', 'db-enable', 'db-disable', 'db-del',
  'delay', 'beep', 'abort', 'add', 'sub', 'mul', 'div', 'char-get', 'clipboard-set', 'branch-create', 'checkpoint-list',
  'note-interval', 'wi-get-timed-effect', 'wi-set-timed-effect',
  'wi-list-entries', 'wi-get-entry', 'wi-set-entry', 'wi-create-entry', 'wi-delete-entry',
  'persona-list', 'char-find', 'bg-list', 'bg-lock', 'bg-unlock', 'sd',
  'reasoning-collapse', 'reasoning-expand', 'hide-all', 'unhide-all',
  'persona-create', 'persona-update', 'persona-delete', 'persona-lock', 'length',
  'example-override', 'qr-list', 'qr-update', 'qr-delete',
  'member-disable', 'member-enable', 'member-trigger', 'note-depth', 'note-pos', 'getchatname', 'renamechat',
  'foreach', 'return', 'regex', 'regex-preset', 'qr-set-on', 'qr-set-off', 'qr-chat-set-on', 'qr-chat-set-off', 'newchat',
  'checkpoint-create', 'checkpoint-go', 'guided', 'swipe-go', 'swipe-del', 'swipes-go', 'swipes-get', 'reasoning-get', 'reasoning-set', 'char-set', 'bg-folder', 'sysprompt-override',
  'desc-switch', 'bgm', 'arena', 'transfer', 'reroll-pick',
  'filter', 'find', 'getat', 'setat', 're-test', 're-replace',
  'persona-set', 'api', 'model', 'reasoning-toggle', 'trimstart', 'trimend', 'genquiet', 'note-freq', 'note-role', 'chat-jump', 'preset-get', 'world-state', 'inject-get', 'reasoning-clear', 'chat-count', 'swipe-count', 'custom-css',
  'personality-override', 'scenario-override', 'exmes-override', 'main-prompt-override', 'setentryfield', 'messages', 'test', 'match', 'uniq', 'sysname',
]);

export interface StScriptPipelineSegment {
  text: string;
  /** Wave 63: STscript `||` 断管符标记——在执行本段前清空 state.pipe */
  breakPipe: boolean;
}

/**
 * 按顶层管道符 `|` / `||` 拆分 STscript 脚本，自动忽略引号、`{{...}}` 与 `{: ... :}` 闭包块内的 `|`。
 */
export const splitStScriptPipelineDetailed = (script: string): StScriptPipelineSegment[] => {
  const input = String(script || '');
  const segments: StScriptPipelineSegment[] = [];
  let current = '';
  let nextBreakPipe = false;
  let quote: '"' | '\'' | null = null;
  let macroDepth = 0;
  let blockDepth = 0;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    const next = input[i + 1] || '';

    if (quote) {
      current += ch;
      if (ch === '\\' && i + 1 < input.length) {
        current += next;
        i += 1;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }

    if (ch === '{' && next === ':') {
      blockDepth += 1;
      current += '{:';
      i += 1;
      continue;
    }
    if (ch === ':' && next === '}' && blockDepth > 0) {
      blockDepth -= 1;
      current += ':}';
      i += 1;
      continue;
    }
    if (ch === '{' && next === '{') {
      macroDepth += 1;
      current += '{{';
      i += 1;
      continue;
    }
    if (ch === '}' && next === '}' && macroDepth > 0) {
      macroDepth -= 1;
      current += '}}';
      i += 1;
      continue;
    }
    if (ch === '\\' && next === '|' && blockDepth === 0 && macroDepth === 0) {
      current += '|';
      i += 1;
      continue;
    }
    if (ch === '\\' && next === '\\' && blockDepth === 0 && macroDepth === 0) {
      current += '\\\\';
      i += 1;
      continue;
    }
    if (blockDepth === 0 && macroDepth === 0) {
      if ((ch === '"' || ch === '\'') && (i === 0 || /[\s=,\[]/.test(input[i - 1]))) {
        quote = ch;
        current += ch;
        continue;
      }
    }

    if (ch === '|' && blockDepth === 0 && macroDepth === 0) {
      const isDoublePipe = next === '|';
      const trimmed = current.trim();
      if (trimmed) segments.push({ text: trimmed, breakPipe: nextBreakPipe });
      current = '';
      nextBreakPipe = isDoublePipe;
      if (isDoublePipe) i += 1;
      continue;
    }

    current += ch;
  }

  const tail = current.trim();
  if (tail) segments.push({ text: tail, breakPipe: nextBreakPipe });
  return segments;
};

export const splitStScriptPipeline = (script: string): string[] => (
  splitStScriptPipelineDetailed(script).map((seg) => seg.text)
);

export const isTavernSlashScript = (rawInput: string): boolean => {
  const trimmed = String(rawInput || '').trim();
  if (trimmed.startsWith('{:') && trimmed.endsWith(':}')) return true;
  if (!trimmed.startsWith('/')) return false;
  const first = splitStScriptPipeline(trimmed)[0] || trimmed;
  if (/^\/:\s*\S+/.test(first)) return true;
  const m = first.match(/^\/([a-zA-Z][a-zA-Z0-9-]*)/);
  return Boolean(m && KNOWN_STSCRIPT_COMMANDS.has(m[1].toLowerCase()));
};

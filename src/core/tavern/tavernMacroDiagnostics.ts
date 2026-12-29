/**
 * ST 1.19.1 `macros/engine/MacroDiagnostics.js` 全域宏与模板语法体检仪
 *
 * 一次性扫描当前角色卡字段 + 激活破甲预设 + 绑定世界书 + 正则脚本，
 * 精准定位：
 * - 未闭合的 `{{...` / 孤立 `}}`
 * - 拼写错误或未知的宏名
 * - 悬空未消费的 `{{outlet::名称}}` 或定义了 outlet 词条却没有模板槽位消费
 * - 读取了尚未初始化的局部变量 `{{getvar::...}}`
 * - 废弃的旧版 `<USER>` / `<BOT>` 占位符（建议迁移为 `{{user}}` / `{{char}}`）
 */

export type MacroDiagnosticSeverity = 'error' | 'warning' | 'info';

export interface MacroDiagnosticItem {
  id: string;
  severity: MacroDiagnosticSeverity;
  code: 'unclosed_brace' | 'unknown_macro' | 'orphan_outlet' | 'uninitialized_var' | 'legacy_placeholder';
  source: string;
  token: string;
  message: string;
  suggestion: string;
}

export interface MacroDiagnosticSource {
  label: string;
  text: string;
}

export interface MacroDiagnosticInput {
  sources: MacroDiagnosticSource[];
  /** 已注册或当前对话已知的局部变量键名 */
  knownVariableKeys?: readonly string[];
  /** 世界书中已配置的 `outlet` 名称列表 */
  definedOutletNames?: readonly string[];
}

export interface MacroDiagnosticReport {
  items: MacroDiagnosticItem[];
  errorCount: number;
  warningCount: number;
  infoCount: number;
  scannedSources: number;
}

const KNOWN_TAVERN_MACRO_NAMES = new Set([
  'char', 'original_char', 'user', 'persona', 'personaname', 'personality', 'description', 'scenario', 'mesexamples', 'mesexamplesraw',
  'system', 'jailbreak', 'original', 'charprompt', 'charjailbreak', 'charmode', 'charfirstmessage', 'greeting', 'source',
  'time', 'date', 'weekday', 'isotime', 'isodate', 'datetimeformat', 'timediff', 'idle_duration',
  'lastmessage', 'lastmessageid', 'lastusermessage', 'lastcharmessage', 'lastgenerationtype',
  'firstincludedmessageid', 'firstdisplayedmessageid', 'lastswipeid', 'currentswipeid',
  'model', 'maxprompt', 'input', 'pipe', 'newline', 'trim', 'noop', 'comment', '//',
  'roll', 'random', 'pick', 'reverse', 'upper', 'lower', 'replace', 'len', 'length', 'slice', 'split', 'join',
  'add', 'sub', 'mul', 'div', 'min', 'max', 'round', 'floor', 'ceil',
  'getvar', 'setvar', 'addvar', 'incvar', 'decvar', 'hasvar', 'deletevar', 'var',
  'getglobalvar', 'setglobalvar', 'addglobalvar', 'incglobalvar', 'decglobalvar', 'hasglobalvar', 'deleteglobalvar', 'globalvar',
  'get_message_variable', 'outlet', 'group', 'groupnotmuted', 'charifnotgroup', 'notchar',
  'if', 'else', 'elseif', 'elif', 'endif', '/if', '?', 'calc', 'banned', 'bias', 'anchorsbefore', 'anchorsafter',
  'wiBefore', 'wiAfter', 'wibefore', 'wiafter', 'authorsnote', 'summary', 'chat_index', 'arg',
  'api', 'isgroup', 'chartags', 'mesid', 'lastreasoning', 'ismobile', 'chatlength', 'messagecount',
  'activeworldbooks', 'defaultexpression', 'lastexpression', 'availableexpressions', 'asset', 'img',
  'hasextension', 'charversion', 'char_version', 'charcreator', 'char_creator', 'space', 'version', 'swipecount',
  'lastusermessageid', 'lastcharmessageid', 'lorebefore', 'loreafter', 'personadescription',
  'epoch', 'chatstartdate', 'chatstarttime', 'lastmessagedate', 'lastmessagetime',
]);

const normalizeMacroHead = (rawInner: string): { head: string; arg: string } => {
  const trimmed = rawInner.trim();
  if (trimmed.startsWith('//') || trimmed.startsWith('!')) return { head: '//', arg: trimmed };
  if (trimmed.startsWith('?')) return { head: '?', arg: trimmed.slice(1).trim() };
  // 块级宏结束标签如 {{/setvar}} / {{/if}}
  const clean = trimmed.replace(/^[/#]/, '');
  const sepIdx = clean.search(/::|\s/);
  if (sepIdx < 0) return { head: clean.toLowerCase(), arg: '' };
  const head = clean.slice(0, sepIdx).toLowerCase();
  const rest = clean.slice(sepIdx).replace(/^::/, '').trim();
  return { head, arg: rest };
};

export const diagnoseTavernMacros = (input: MacroDiagnosticInput): MacroDiagnosticReport => {
  const items: MacroDiagnosticItem[] = [];
  const knownVars = new Set((input.knownVariableKeys || []).map((k) => k.trim()).filter(Boolean));
  const definedOutlets = new Set((input.definedOutletNames || []).map((k) => k.trim().toLowerCase()).filter(Boolean));
  const referencedOutlets = new Set<string>();
  const setVarKeys = new Set<string>();

  // 第一遍：收集所有被 setvar / addvar / incvar 写过的变量名
  for (const src of input.sources) {
    const text = String(src.text || '');
    if (!text) continue;
    const varWriteRe = /\{\{\s*#?(?:setvar|addvar|incvar|decvar)\s*::\s*([^:}]+)/gi;
    let m: RegExpExecArray | null;
    while ((m = varWriteRe.exec(text)) !== null) {
      const key = m[1].trim();
      if (key) setVarKeys.add(key);
    }
  }

  let seq = 0;
  const pushItem = (item: Omit<MacroDiagnosticItem, 'id'>) => {
    if (items.length >= 80) return;
    seq += 1;
    items.push({ id: `md_${seq}`, ...item });
  };

  for (const src of input.sources) {
    const text = String(src.text || '');
    if (!text) continue;

    // 1. 检测未闭合 {{ 或多余 }}
    let depth = 0;
    let firstOpenIdx = -1;
    for (let i = 0; i < text.length - 1; i += 1) {
      if (text[i] === '{' && text[i + 1] === '{') {
        if (depth === 0) firstOpenIdx = i;
        depth += 1;
        i += 1;
      } else if (text[i] === '}' && text[i + 1] === '}') {
        depth -= 1;
        if (depth < 0) {
          pushItem({
            severity: 'error',
            code: 'unclosed_brace',
            source: src.label,
            token: text.slice(Math.max(0, i - 14), i + 2),
            message: '发现多余的闭合符 `}}`，可能导致后续宏解析错位',
            suggestion: '检查前方是否遗漏了起始 `{{`，或删除多余的 `}}`。',
          });
          depth = 0;
        }
        i += 1;
      }
    }
    if (depth > 0 && firstOpenIdx >= 0) {
      pushItem({
        severity: 'error',
        code: 'unclosed_brace',
        source: src.label,
        token: text.slice(firstOpenIdx, firstOpenIdx + 28),
        message: '发现未闭合的宏起始符 `{{`，该宏及其后内容可能被当成纯文本发给模型',
        suggestion: '在宏末尾补齐闭合符 `}}`。',
      });
    }

    // 2. 检测废弃占位符 <USER> / <BOT>
    const legacyMatch = text.match(/<(?:USER|BOT)>/g);
    if (legacyMatch && legacyMatch.length > 0) {
      pushItem({
        severity: 'info',
        code: 'legacy_placeholder',
        source: src.label,
        token: legacyMatch[0],
        message: `检测到旧版占位符 ${legacyMatch[0]}（共 ${legacyMatch.length} 处）`,
        suggestion: '建议替换为标准 SillyTavern 宏 `{{user}}` / `{{char}}` 以获得最佳兼容性。',
      });
    }

    // 3. 检测每个独立非嵌套宏体
    const macroRe = /\{\{([^{}]+)\}\}/g;
    let m: RegExpExecArray | null;
    while ((m = macroRe.exec(text)) !== null) {
      const inner = m[1];
      const { head, arg } = normalizeMacroHead(inner);
      if (!head) continue;

      if (head === 'outlet') {
        const outletName = arg.split('::')[0].trim().toLowerCase();
        if (outletName) {
          referencedOutlets.add(outletName);
          if (definedOutlets.size > 0 && !definedOutlets.has(outletName)) {
            pushItem({
              severity: 'warning',
              code: 'orphan_outlet',
              source: src.label,
              token: `{{outlet::${arg}}}`,
              message: `引用了世界书槽位 \`${outletName}\`，但当前启用的世界书中未找到对应 outlet 词条`,
              suggestion: '在世界书中添加位置设为 `outlet` 且名称匹配的词条，或移除此占位槽。',
            });
          }
        }
        continue;
      }

      if (head === 'getvar') {
        const varKey = arg.split('::')[0].trim();
        if (varKey && !knownVars.has(varKey) && !setVarKeys.has(varKey)) {
          pushItem({
            severity: 'warning',
            code: 'uninitialized_var',
            source: src.label,
            token: `{{getvar::${varKey}}}`,
            message: `读取局部变量 \`${varKey}\`，但当前会话变量与模板中均未见初始化`,
            suggestion: `可在角色卡 [InitVar] 或开场白用 \`{{setvar::${varKey}::初始值}}\` 赋予默认值。`,
          });
        }
        continue;
      }

      // 忽略明显是自然语言/JSON/代码模板的情况
      if (!/^[a-z0-9_/?-]+$/i.test(head)) continue;
      if (!KNOWN_TAVERN_MACRO_NAMES.has(head)) {
        pushItem({
          severity: 'warning',
          code: 'unknown_macro',
          source: src.label,
          token: `{{${inner.trim().slice(0, 28)}}}`,
          message: `未识别的宏名 \`${head}\`，发送给模型时将原样保留`,
          suggestion: '核对宏名拼写（可在「宏浏览器」中查询全部支持的 ST 1.19 宏）。',
        });
      }
    }
  }

  // 4. 反向检查：定义了 outlet 世界书词条，但预设/卡片中未引用任何 `{{outlet::名称}}`
  for (const outletName of definedOutlets) {
    if (!referencedOutlets.has(outletName)) {
      pushItem({
        severity: 'info',
        code: 'orphan_outlet',
        source: '世界书 outlet 定义',
        token: `outlet:${outletName}`,
        message: `世界书定义了 outlet 槽位 \`${outletName}\`，但当前角色卡与预设均未写入 \`{{outlet::${outletName}}}\``,
        suggestion: `在破甲预设或角色描述的期望位置插入 \`{{outlet::${outletName}}}\` 即可生效。`,
      });
    }
  }

  const errorCount = items.filter((i) => i.severity === 'error').length;
  const warningCount = items.filter((i) => i.severity === 'warning').length;
  const infoCount = items.filter((i) => i.severity === 'info').length;
  return {
    items,
    errorCount,
    warningCount,
    infoCount,
    scannedSources: input.sources.filter((s) => Boolean(s.text && s.text.trim())).length,
  };
};

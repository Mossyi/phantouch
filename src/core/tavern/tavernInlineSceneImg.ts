export interface InlineSceneImageDirective {
  id: string;
  prompt: string;
  rawTag: string;
}

export interface InlineSceneImageParseResult {
  cleanedText: string;
  directives: InlineSceneImageDirective[];
}

const MAX_INLINE_SCENE_DIRECTIVES = 4;

/**
 * 解析 AI 剧情正文中的内嵌插画指令标签：
 * 支持 `[IMG: 画面描述]`、`[SCENE_IMG: 画面描述]` 与 `<scene_img>画面描述</scene_img>`。
 * 自动跳过围栏代码块（```...```）内的示例文本，绝不误伤代码展示。
 */
export const extractInlineSceneImageDirectives = (text: string): InlineSceneImageParseResult => {
  const source = String(text || '');
  if (!source || (!/\[(?:IMG|SCENE_IMG)\s*[:：]/i.test(source) && !/<\s*scene_img\b/i.test(source))) {
    return { cleanedText: source, directives: [] };
  }

  // 用占位符暂时保护代码块，避免误解析代码示例里的 [IMG: ...]
  const codeBlocks: string[] = [];
  const protectedSrc = source.replace(/```[\s\S]*?```|~~~[\s\S]*?~~~/g, (block) => {
    const token = `__CODE_BLOCK_${codeBlocks.length}__`;
    codeBlocks.push(block);
    return token;
  });

  const directives: InlineSceneImageDirective[] = [];
  const seenPrompts = new Set<string>();
  const directiveRe = /\[(?:IMG|SCENE_IMG)\s*[:：]\s*([^\]\n]{4,600})\]|<\s*scene_img\b[^>]*>([\s\S]{4,600}?)<\s*\/\s*scene_img\s*>/gi;

  const stripped = protectedSrc.replace(directiveRe, (rawTag, bracketPrompt?: string, xmlPrompt?: string) => {
    const prompt = String(bracketPrompt || xmlPrompt || '').replace(/\s+/g, ' ').trim();
    if (!prompt) return rawTag;
    if (directives.length < MAX_INLINE_SCENE_DIRECTIVES && !seenPrompts.has(prompt.toLowerCase())) {
      seenPrompts.add(prompt.toLowerCase());
      directives.push({
        id: `scene_img_${directives.length + 1}`,
        prompt: prompt.slice(0, 600),
        rawTag,
      });
    }
    return '';
  });

  const restored = stripped.replace(/__CODE_BLOCK_(\d+)__/g, (_, idxStr: string) => codeBlocks[Number(idxStr)] ?? '');
  const cleanedText = restored
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { cleanedText, directives };
};

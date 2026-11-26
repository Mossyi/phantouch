export type InstructTemplateId = 'off' | 'chatml' | 'llama3' | 'alpaca' | 'vicuna' | 'mistral';

export const INSTRUCT_TEMPLATE_META: Record<
  InstructTemplateId,
  { label: string; stop: string[]; hint: string }
> = {
  off: {
    label: '标准 Chat Completions（默认）',
    stop: [],
    hint: '使用现代 /v1/chat/completions 消息数组格式，兼容 99% 云端与本地接口。',
  },
  chatml: {
    label: 'ChatML (Qwen / Yi / Hermes / OpenHermes)',
    stop: ['<|im_end|>', '<|im_start|>'],
    hint: '将对话编译为 <|im_start|>role...<|im_end|> 纯文本并请求 /v1/completions。',
  },
  llama3: {
    label: 'Llama 3 / 3.1 / 3.3 Instruct',
    stop: ['<|eot_id|>', '<|start_header_id|>'],
    hint: '将对话编译为 <|start_header_id|>role<|end_header_id|> 纯文本并请求 /v1/completions。',
  },
  alpaca: {
    label: 'Alpaca (### Instruction / ### Response)',
    stop: ['### Instruction:', '### Input:', '### Response:'],
    hint: '经典本地微调模型 Alpaca 指令模板，请求 /v1/completions。',
  },
  vicuna: {
    label: 'Vicuna (USER: / ASSISTANT:)',
    stop: ['USER:', '\nUSER:'],
    hint: 'Vicuna 1.1+ 多轮对话纯文本模板，请求 /v1/completions。',
  },
  mistral: {
    label: 'Mistral / Mixtral ([INST] ... [/INST])',
    stop: ['</s>', '[INST]'],
    hint: 'Mistral 官方 [INST] 指令包裹模板，请求 /v1/completions。',
  },
};

export const normalizeInstructTemplate = (value: unknown): InstructTemplateId | undefined => {
  if (typeof value !== 'string') return undefined;
  const clean = value.trim().toLowerCase();
  if (['off', 'chatml', 'llama3', 'alpaca', 'vicuna', 'mistral'].includes(clean)) {
    return clean === 'off' ? undefined : (clean as InstructTemplateId);
  }
  return undefined;
};

const extractPlainText = (rawContent: unknown): string => {
  if (typeof rawContent === 'string') return rawContent;
  if (Array.isArray(rawContent)) {
    return rawContent
      .map((part) => (part && typeof part === 'object' && typeof (part as any).text === 'string' ? (part as any).text : ''))
      .filter(Boolean)
      .join('\n');
  }
  return '';
};

export const buildTextCompletionsUrl = (baseUrl: string): string => {
  const clean = baseUrl.replace(/\/+$/, '');
  if (/\/chat\/completions$/i.test(clean)) {
    return clean.replace(/\/chat\/completions$/i, '/completions');
  }
  if (/\/completions$/i.test(clean)) return clean;
  if (/\/v\d+$/i.test(clean)) return `${clean}/completions`;
  return `${clean}/v1/completions`;
};

export const compileInstructPrompt = (
  templateId: Exclude<InstructTemplateId, 'off'>,
  messages: Array<{ role: string; content: unknown }>,
  assistantPrefill?: string,
): { prompt: string; stop: string[] } => {
  const turns: Array<{ role: 'system' | 'user' | 'assistant'; text: string }> = [];
  for (const m of messages) {
    if (!m || typeof m !== 'object') continue;
    const text = extractPlainText(m.content).trim();
    if (!text) continue;
    const role: 'system' | 'user' | 'assistant' = m.role === 'assistant'
      ? 'assistant'
      : (m.role === 'system' || m.role === 'developer' ? 'system' : 'user');
    turns.push({ role, text });
  }

  // 若最后一条是 assistant 且与 prefill 相同或以 prefill 结尾（merge 模式），拆出避免重复追加预填
  let trailingPrefill = (assistantPrefill || '').trim();
  if (turns.length > 0 && turns[turns.length - 1].role === 'assistant') {
    const lastText = turns[turns.length - 1].text;
    if (!trailingPrefill) {
      trailingPrefill = turns.pop()!.text;
    } else if (lastText === trailingPrefill) {
      turns.pop();
    } else if (lastText.endsWith(trailingPrefill)) {
      const stripped = lastText.slice(0, lastText.length - trailingPrefill.length).trimEnd();
      if (stripped) turns[turns.length - 1].text = stripped;
      else turns.pop();
    }
  }

  const stop = [...INSTRUCT_TEMPLATE_META[templateId].stop];
  const prefillSuffix = trailingPrefill ? trailingPrefill : '';

  if (templateId === 'chatml') {
    const blocks = turns.map((t) => `<|im_start|>${t.role}\n${t.text}<|im_end|>`);
    blocks.push(`<|im_start|>assistant\n${prefillSuffix}`);
    return { prompt: blocks.join('\n'), stop };
  }

  if (templateId === 'llama3') {
    const blocks = turns.map((t) => `<|start_header_id|>${t.role}<|end_header_id|>\n\n${t.text}<|eot_id|>`);
    blocks.push(`<|start_header_id|>assistant<|end_header_id|>\n\n${prefillSuffix}`);
    return { prompt: `<|begin_of_text|>${blocks.join('')}`, stop };
  }

  if (templateId === 'alpaca') {
    const blocks: string[] = [];
    for (const t of turns) {
      if (t.role === 'system') blocks.push(`${t.text}`);
      else if (t.role === 'user') blocks.push(`### Instruction:\n${t.text}`);
      else blocks.push(`### Response:\n${t.text}`);
    }
    blocks.push(`### Response:\n${prefillSuffix}`);
    return { prompt: blocks.join('\n\n'), stop };
  }

  if (templateId === 'vicuna') {
    const blocks: string[] = [];
    for (const t of turns) {
      if (t.role === 'system') blocks.push(t.text);
      else if (t.role === 'user') blocks.push(`USER: ${t.text}`);
      else blocks.push(`ASSISTANT: ${t.text}`);
    }
    blocks.push(`ASSISTANT:${prefillSuffix ? ` ${prefillSuffix}` : ''}`);
    return { prompt: blocks.join('\n'), stop };
  }

  // mistral
  const sysTexts = turns.filter((t) => t.role === 'system').map((t) => t.text).join('\n\n');
  const dialog = turns.filter((t) => t.role !== 'system');
  let prompt = '<s>';
  let firstUserSeen = false;
  for (const t of dialog) {
    if (t.role === 'user') {
      const content = !firstUserSeen && sysTexts ? `${sysTexts}\n\n${t.text}` : t.text;
      firstUserSeen = true;
      prompt += `[INST] ${content} [/INST]`;
    } else {
      prompt += ` ${t.text}</s>`;
    }
  }
  if (!firstUserSeen && sysTexts) {
    prompt += `[INST] ${sysTexts} [/INST]`;
  }
  if (prefillSuffix) {
    prompt += ` ${prefillSuffix}`;
  }
  return { prompt, stop };
};

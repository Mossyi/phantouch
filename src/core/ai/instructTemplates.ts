export type InstructTemplateId =
  | 'off'
  | 'chatml'
  | 'llama3'
  | 'llama4'
  | 'deepseek'
  | 'gemma'
  | 'glm'
  | 'command_r'
  | 'alpaca'
  | 'vicuna'
  | 'mistral';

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
    label: 'ChatML (Qwen 2.5/3 / Yi / Hermes)',
    stop: ['<|im_end|>', '<|im_start|>'],
    hint: '将对话编译为 <|im_start|>role...<|im_end|> 纯文本并请求 /v1/completions。',
  },
  deepseek: {
    label: 'DeepSeek V3 / R1 (<｜User｜>/<｜Assistant｜>)',
    stop: ['<｜end▁of▁sentence｜>', '<｜User｜>'],
    hint: 'DeepSeek 官方原生纯文本对话模板，保留完整角色标记与续写前缀。',
  },
  gemma: {
    label: 'Gemma 2 / 3 (<start_of_turn>)',
    stop: ['<end_of_turn>', '<start_of_turn>user'],
    hint: 'Google Gemma 2/3 官方指令模板（system 自动融合至首条 user 回合）。',
  },
  llama3: {
    label: 'Llama 3 / 3.1 / 3.3 Instruct',
    stop: ['<|eot_id|>', '<|start_header_id|>'],
    hint: '将对话编译为 <|start_header_id|>role<|end_header_id|> 纯文本并请求 /v1/completions。',
  },
  llama4: {
    label: 'Llama 4 (<|header_start|>/<|eot|>)',
    stop: ['<|eot|>', '<|header_start|>'],
    hint: 'Meta Llama 4 原生指令模板（header_start / header_end / eot）。',
  },
  glm: {
    label: 'GLM-4 / 5 ([gMASK]<sop><|user|>)',
    stop: ['<|user|>', '<|endoftext|>', '<|observation|>'],
    hint: '智谱 GLM-4/5 原生纯文本指令模板。',
  },
  command_r: {
    label: 'Command-R / Command-A (<|START_OF_TURN_TOKEN|>)',
    stop: ['<|END_OF_TURN_TOKEN|>', '<|USER_TOKEN|>'],
    hint: 'Cohere Command-R / Command-A 原生角色扮演指令模板。',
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
  if (['off', 'chatml', 'llama3', 'llama4', 'deepseek', 'gemma', 'glm', 'command_r', 'alpaca', 'vicuna', 'mistral'].includes(clean)) {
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

  if (templateId === 'llama4') {
    const blocks = turns.map((t) => `<|header_start|>${t.role}<|header_end|>\n\n${t.text}<|eot|>`);
    blocks.push(`<|header_start|>assistant<|header_end|>\n\n${prefillSuffix}`);
    return { prompt: `<|begin_of_text|>${blocks.join('')}`, stop };
  }

  if (templateId === 'deepseek') {
    const sysTexts = turns.filter((t) => t.role === 'system').map((t) => t.text).join('\n\n');
    const dialog = turns.filter((t) => t.role !== 'system');
    let prompt = `<｜begin▁of▁sentence｜>${sysTexts ? `${sysTexts}\n\n` : ''}`;
    for (const t of dialog) {
      if (t.role === 'user') prompt += `<｜User｜>${t.text}`;
      else prompt += `<｜Assistant｜>${t.text}<｜end▁of▁sentence｜>`;
    }
    prompt += `<｜Assistant｜>${prefillSuffix}`;
    return { prompt, stop };
  }

  if (templateId === 'gemma') {
    const sysTexts = turns.filter((t) => t.role === 'system').map((t) => t.text).join('\n\n');
    const dialog = turns.filter((t) => t.role !== 'system');
    const blocks: string[] = [];
    let firstUser = false;
    for (const t of dialog) {
      if (t.role === 'user') {
        const body = !firstUser && sysTexts ? `${sysTexts}\n\n${t.text}` : t.text;
        firstUser = true;
        blocks.push(`<start_of_turn>user\n${body}<end_of_turn>`);
      } else {
        blocks.push(`<start_of_turn>model\n${t.text}<end_of_turn>`);
      }
    }
    if (!firstUser && sysTexts) {
      blocks.push(`<start_of_turn>user\n${sysTexts}<end_of_turn>`);
    }
    blocks.push(`<start_of_turn>model\n${prefillSuffix}`);
    return { prompt: `<bos>${blocks.join('\n')}`, stop };
  }

  if (templateId === 'glm') {
    const blocks = turns.map((t) => `<|${t.role}|>\n${t.text}`);
    blocks.push(`<|assistant|>\n${prefillSuffix}`);
    return { prompt: `[gMASK]<sop>${blocks.join('')}`, stop };
  }

  if (templateId === 'command_r') {
    const roleToken = (r: 'system' | 'user' | 'assistant') => (
      r === 'system' ? '<|SYSTEM_TOKEN|>' : r === 'user' ? '<|USER_TOKEN|>' : '<|CHATBOT_TOKEN|>'
    );
    const blocks = turns.map((t) => `<|START_OF_TURN_TOKEN|>${roleToken(t.role)}${t.text}<|END_OF_TURN_TOKEN|>`);
    blocks.push(`<|START_OF_TURN_TOKEN|><|CHATBOT_TOKEN|>${prefillSuffix}`);
    return { prompt: `<BOS_TOKEN>${blocks.join('')}`, stop };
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

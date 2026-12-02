import assert from 'node:assert/strict';
import test from 'node:test';
import { Buffer } from 'node:buffer';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const loadBundledModule = async (relativePath) => {
  const entryPoint = fileURLToPath(new URL(relativePath, import.meta.url));
  const result = await build({
    entryPoints: [entryPoint],
    bundle: true,
    format: 'esm',
    platform: 'node',
    write: false,
    logLevel: 'silent',
  });
  const source = result.outputFiles[0].text;
  return import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
};

const readSource = (relativePath) =>
  readFile(fileURLToPath(new URL(relativePath, import.meta.url)), 'utf8');

test('Jailbreak #1: cardOverrides must NOT hijack custom before_system or @D0 jailbreak entries', async () => {
  const jb = await loadBundledModule('../src/core/tavern/tavernJailbreak.ts');
  const config = jb.normalizeTavernJailbreakConfig({
    enabled: true,
    activePresetId: 'p_custom',
    presets: [{
      id: 'p_custom',
      name: 'CustomJB',
      postProcessing: 'none',
      entries: [
        { id: 'custom_core_jb', name: 'CoreJB', enabled: true, role: 'system', position: 'before_system', depth: 0, order: 1, content: 'CORE_JAILBREAK_TOP' },
        { id: 'mk_char', name: 'Char', enabled: true, role: 'system', position: 'before_system', depth: 0, marker: 'char_card', content: '' },
        { id: 'mk_hist', name: 'Hist', enabled: true, role: 'system', position: 'in_chat', depth: 0, marker: 'chat_history', content: '' },
        { id: 'custom_tail_jb', name: 'TailJB', enabled: true, role: 'system', position: 'in_chat', depth: 0, order: 100, content: 'CORE_JAILBREAK_D0' },
      ],
    }],
  });

  const compiled = jb.compileTavernJailbreakPayload({
    config,
    systemPrompt: '',
    messages: [{ id: 'u1', role: 'user', content: 'hello' }],
    markerSlots: { char_card: 'CHAR_CARD_TEXT' },
    cardOverrides: {
      systemPrompt: 'CARD_SYS_WITHOUT_ORIGINAL',
      postHistoryInstructions: 'CARD_POST_WITHOUT_ORIGINAL',
    },
  });

  const allText = [compiled.systemPrompt, ...compiled.messages.map((m) => m.content)].join('\n');
  assert.ok(allText.includes('CORE_JAILBREAK_TOP'), 'custom before_system jailbreak entry must survive cardOverrides');
  assert.ok(allText.includes('CORE_JAILBREAK_D0'), 'custom @D0 jailbreak entry must survive cardOverrides');
});

test('Jailbreak #2: preset @D1 entry stays before latest user message even with multiple external @D0 depthEntries', async () => {
  const jb = await loadBundledModule('../src/core/tavern/tavernJailbreak.ts');
  const config = jb.normalizeTavernJailbreakConfig({
    enabled: true,
    activePresetId: 'p_depth',
    presets: [{
      id: 'p_depth',
      name: 'DepthTest',
      postProcessing: 'none',
      entries: [
        { id: 'mk_hist', name: 'Hist', enabled: true, role: 'system', position: 'in_chat', depth: 0, marker: 'chat_history', content: '' },
        { id: 'jb_d1', name: 'JB@D1', enabled: true, role: 'system', position: 'in_chat', depth: 1, order: 100, content: 'PRESET_AT_DEPTH_1' },
      ],
    }],
  });

  const compiled = jb.compileTavernJailbreakPayload({
    config,
    systemPrompt: 'SYS',
    messages: [
      { id: 'a0', role: 'assistant', content: 'greeting' },
      { id: 'u1', role: 'user', content: 'LATEST_USER_MSG' },
    ],
    depthEntries: [
      { id: 'wb1', depth: 0, role: 'system', order: 10, content: 'EXT_WB_D0_1' },
      { id: 'wb2', depth: 0, role: 'system', order: 20, content: 'EXT_WB_D0_2' },
      { id: 'an1', depth: 0, role: 'system', order: 30, content: 'EXT_AN_D0_3' },
    ],
  });

  const contents = compiled.messages.map((m) => m.content);
  const idxD1 = contents.indexOf('PRESET_AT_DEPTH_1');
  const idxUser = contents.indexOf('LATEST_USER_MSG');
  const idxExt1 = contents.indexOf('EXT_WB_D0_1');
  assert.ok(idxD1 >= 0 && idxUser >= 0 && idxExt1 >= 0);
  assert.ok(idxD1 < idxUser, `preset @D1 (idx=${idxD1}) must precede latest user message (idx=${idxUser})`);
  assert.ok(idxUser < idxExt1, `external @D0 (idx=${idxExt1}) must follow latest user message (idx=${idxUser})`);
});

test('Jailbreak #3: deletevar in an earlier preset entry does not resurrect in later entries', async () => {
  const jb = await loadBundledModule('../src/core/tavern/tavernJailbreak.ts');
  const config = jb.normalizeTavernJailbreakConfig({
    enabled: true,
    activePresetId: 'p_vars',
    presets: [{
      id: 'p_vars',
      name: 'VarTest',
      postProcessing: 'none',
      entries: [
        { id: 'e1', name: 'Del', enabled: true, role: 'system', position: 'before_system', depth: 0, content: '{{deletevar::flag}}OK' },
        { id: 'e2', name: 'Read', enabled: true, role: 'system', position: 'after_system', depth: 0, content: 'VAL=[{{getvar::flag}}]' },
      ],
    }],
  });

  const compiled = jb.compileTavernJailbreakPayload({
    config,
    systemPrompt: '',
    messages: [{ id: 'u1', role: 'user', content: 'hi' }],
    macroContext: { variables: { flag: 'SHOULD_BE_DELETED' } },
    initialVariables: { flag: 'SHOULD_BE_DELETED' },
  });

  const allText = [compiled.systemPrompt, ...compiled.messages.map((m) => m.content)].join('\n');
  assert.ok(allText.includes('VAL=[]'), `deleted variable must not resurrect, got: ${allText}`);
});

test('Jailbreak #4: SillyTavern import promotes assistant prefill even when an explicit in-chat @D0 entry follows in prompt_order', async () => {
  const jb = await loadBundledModule('../src/core/tavern/tavernJailbreak.ts');
  const stJson = JSON.stringify({
    name: 'ST Prefill Order Test',
    prompts: [
      { identifier: 'chatHistory', name: 'Chat History', marker: true },
      { identifier: 'my_prefill', name: 'Prefill', role: 'assistant', content: 'Understood, continuing:', injection_position: 0, injection_depth: 0 },
      { identifier: 'my_d0', name: 'InChatD0', role: 'system', content: 'IN_CHAT_RULE', injection_position: 1, injection_depth: 0, injection_order: 100 },
    ],
    prompt_order: [{
      character_id: 100001,
      order: [
        { identifier: 'chatHistory', enabled: true },
        { identifier: 'my_prefill', enabled: true },
        { identifier: 'my_d0', enabled: true },
      ],
    }],
  });

  const imported = jb.importTavernJailbreakJson(jb.normalizeTavernJailbreakConfig({}), stJson, 'test');
  const preset = imported.config.presets.find((p) => p.id === imported.config.activePresetId);
  const prefillEntry = preset.entries.find((e) => e.id === 'st_my_prefill');
  assert.equal(prefillEntry?.position, 'prefill');

  const compiled = jb.compileTavernJailbreakPayload({
    config: { ...imported.config, enabled: true },
    systemPrompt: '',
    messages: [{ id: 'u1', role: 'user', content: 'go' }],
  });
  assert.equal(compiled.activePrefillText, 'Understood, continuing:');
  assert.equal(compiled.messages.at(-1)?.role, 'assistant');
  assert.equal(compiled.messages.at(-1)?.content, 'Understood, continuing:');
});

test('Jailbreak #5: postProcessing none + squashSystemMessages squashes leading system messages into systemPrompt', async () => {
  const jb = await loadBundledModule('../src/core/tavern/tavernJailbreak.ts');
  const config = jb.normalizeTavernJailbreakConfig({
    enabled: true,
    activePresetId: 'p_squash',
    presets: [{
      id: 'p_squash',
      name: 'Squash',
      postProcessing: 'none',
      squashSystemMessages: true,
      entries: [
        { id: 'e1', name: 'S1', enabled: true, role: 'system', position: 'before_system', depth: 0, content: 'SYS_ONE' },
        { id: 'e2', name: 'S2', enabled: true, role: 'system', position: 'before_system', depth: 0, content: 'SYS_TWO' },
        { id: 'mk_h', name: 'H', enabled: true, role: 'system', position: 'in_chat', depth: 0, marker: 'chat_history', content: '' },
      ],
    }],
  });

  const compiled = jb.compileTavernJailbreakPayload({
    config,
    systemPrompt: '',
    messages: [{ id: 'u1', role: 'user', content: 'hi' }],
  });
  assert.ok(compiled.systemPrompt.includes('SYS_ONE') && compiled.systemPrompt.includes('SYS_TWO'));
  assert.equal(compiled.messages[0]?.role, 'user');
});

test('Gemini adapter expands maxOutputTokens when thinkingBudget is active', async () => {
  const adapters = await loadBundledModule('../src/core/ai/nativeProviderAdapters.ts');
  const payload = adapters.buildGeminiGeneratePayload({
    baseUrl: 'https://generativelanguage.googleapis.com',
    apiKey: 'k',
    model: 'gemini-2.5-pro',
    temperature: 0.8,
    maxTokens: 2048,
    thinkingBudget: 4096,
    messages: [{ role: 'user', content: 'hi' }],
  });
  assert.equal(payload.generationConfig.maxOutputTokens, 5120);
  assert.equal(payload.generationConfig.thinkingConfig.thinkingBudget, 4096);
});

test('UI & Memory contracts: zero invalid bg-white/98 classes in src, before_prompt & userPromptBias & name wired in TavernChatTab', async () => {
  const srcRoot = fileURLToPath(new URL('../src', import.meta.url));
  const walk = async (dir) => {
    const entries = await readdir(dir, { withFileTypes: true });
    const out = [];
    for (const entry of entries) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) out.push(...(await walk(full)));
      else if (/\.(ts|tsx|css)$/.test(entry.name)) out.push(full);
    }
    return out;
  };
  const files = await walk(srcRoot);
  const offenders = [];
  for (const file of files) {
    const content = await readFile(file, 'utf8');
    if (/\bbg-white\/98\b/.test(content)) offenders.push(file);
  }
  assert.deepEqual(offenders, [], 'Tailwind v3 has no bg-white/98 utility; use bg-white/[0.98]');

  const chatTabSrc = await readSource('../src/components/tavern/TavernChatTab.tsx');
  assert.match(chatTabSrc, /\[memoryBeforePromptText,\s*memoryInPromptText\]\.filter\(Boolean\)\.join/);
  assert.match(chatTabSrc, /compiledMessagesWithBias/);
  assert.match(chatTabSrc, /'name' in message && message\.name \? \{ name: message\.name \}/);
  const memModalSrc = await readSource('../src/components/tavern/TavernMemoryModal.tsx');
  assert.match(chatTabSrc + '\n' + memModalSrc, /shrink-0 whitespace-nowrap[\s\S]{0,260}变量 \(/);
});

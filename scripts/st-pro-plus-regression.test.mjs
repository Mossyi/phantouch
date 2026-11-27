import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const ROOT = process.cwd();

const makeMemoryStorage = () => {
  const map = new Map();
  return {
    get length() { return map.size; },
    key(i) { return Array.from(map.keys())[i] ?? null; },
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(String(k), String(v)); },
    removeItem(k) { map.delete(k); },
    clear() { map.clear(); },
  };
};

if (typeof globalThis.localStorage === 'undefined') {
  globalThis.localStorage = makeMemoryStorage();
}
if (typeof globalThis.window === 'undefined') {
  globalThis.window = {
    localStorage: globalThis.localStorage,
    dispatchEvent: () => true,
    addEventListener: () => {},
    removeEventListener: () => {},
  };
}

const bundle = await build({
  stdin: {
    contents: [
      "export * from './src/core/tavern/tavernMemoryBooks';",
      "export * from './src/core/tavern/tavernKeyPool';",
      "export * from './src/core/tavern/tavernSteppedThinking';",
      "export * from './src/core/tavern/tavernWorldbooks';",
      "export * from './src/core/tavern/tavernTextSanitizer';",
      "export * from './src/core/tavern/signInCodeEngine';",
      "export { computeTavernDryRunReport } from './src/components/tavern/hooks/useTavernDryRun';",
    ].join('\n'),
    resolveDir: ROOT,
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
  logLevel: 'silent',
});

const api = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);

const {
  buildMemoryBookExtractionPrompt,
  parseMemoryBookProposals,
  applyMemoryBookProposalsToWorldbooks,
  parseApiKeyPool,
  pickNextApiKeyFromPool,
  executeWithKeyPoolAndFallback,
  resetApiKeyPoolState,
  buildGuidedDirectiveDepthEntry,
  buildSteppedThinkingOutlinePrompt,
  buildSteppedThinkingDepthEntry,
  parseWorldbookDecorators,
  matchTavernWorldbooks,
  sanitizeCreatorNotesText,
  extractScopedInlineStyles,
  SignInCodeEngine,
  computeTavernDryRunReport,
} = api;

test('ST Pro+ #1: AI Memory Books extracts structured add/update proposals and writes into card-bound Memory Book', () => {
  globalThis.localStorage.clear();
  const card = { id: 'card_iris', name: '伊莉丝' };
  const prompt = buildMemoryBookExtractionPrompt(
    card,
    [
      { role: 'user', content: '我们约定午夜在三号星港的旧灯塔见面。' },
      { role: 'assistant', content: '伊莉丝递给你一枚刻着银雀徽记的通行牌，低声提醒别让警卫队队长雷欧发现。' },
    ],
    [{ id: 'old_e1', name: '三号星港', keywords: ['星港'], content: '废弃维修港' }],
    { userName: '旅人' },
  );
  assert.match(prompt.userPrompt, /三号星港/);

  const rawReply = `<think>梳理新设定</think>\n\`\`\`json\n{"proposals":[{"action":"add","name":"银雀通行牌","category":"item","keywords":["银雀","通行牌"],"content":"伊莉丝交给旅人的秘密通行凭证。","reason":"关键道具"},{"action":"update","targetEntryId":"old_e1","name":"三号星港","category":"location","keywords":["旧灯塔","三号星港"],"content":"废弃维修港，旧灯塔是午夜约定会合点。"}]}\n\`\`\``;
  const proposals = parseMemoryBookProposals(rawReply, [{ id: 'old_e1', name: '三号星港' }]);
  assert.equal(proposals.length, 2);
  assert.equal(proposals[0].action, 'add');
  assert.equal(proposals[1].action, 'update');
  assert.equal(proposals[1].targetEntryId, 'old_e1');

  const applied = applyMemoryBookProposalsToWorldbooks(card, proposals, {
    booksOverride: [{
      id: 'wb_mem',
      name: '《伊莉丝》· 记忆书',
      description: '',
      enabled: true,
      recursiveScan: true,
      scanDepth: 8,
      tokenBudget: 1200,
      boundCardIds: ['card_iris'],
      entries: [{
        id: 'old_e1',
        name: '三号星港',
        keywords: ['星港'],
        secondaryKeywords: [],
        content: '废弃维修港',
        enabled: true,
        constant: false,
        priority: 10,
        caseSensitive: false,
        position: 'after_char',
        depth: 0,
        role: 'system',
        selectiveLogic: 'and_any',
        matchWholeWords: false,
        useRegex: false,
        probability: 100,
        sticky: 0,
        cooldown: 0,
        delay: 0,
      }],
      createdAt: 1,
      updatedAt: 1,
    }],
    persist: false,
  });
  assert.equal(applied.addedCount, 1);
  assert.equal(applied.updatedCount, 1);
  const updatedBook = applied.books.find((b) => b.id === 'wb_mem');
  assert.equal(updatedBook.entries.length, 2);
  assert.ok(updatedBook.entries.find((e) => e.id === 'old_e1').keywords.includes('旧灯塔'));
});

test('ST Pro+ #2: Multi-Key Pool round-robins keys on 429 and fails over to Fallback Profile seamlessly', async () => {
  resetApiKeyPoolState();
  const keys = parseApiKeyPool('sk-key-1\nsk-key-2, sk-key-3; sk-key-1');
  assert.deepEqual(keys, ['sk-key-1', 'sk-key-2', 'sk-key-3']);

  const first = pickNextApiKeyFromPool('p1', 'sk-a\nsk-b');
  const second = pickNextApiKeyFromPool('p1', 'sk-a\nsk-b');
  assert.notEqual(first.apiKey, second.apiKey);

  resetApiKeyPoolState();
  const notices = [];
  const tried = [];
  const result = await executeWithKeyPoolAndFallback({
    primaryConfig: {
      provider: 'custom',
      protocol: 'openai',
      apiKey: 'sk-p1\nsk-p2',
      baseUrl: 'https://primary.example/v1',
      model: 'gpt-primary',
      userName: '旅人',
      rememberApiKey: true,
    },
    fallbackConfig: {
      profileName: '备用 Claude',
      config: {
        provider: 'custom',
        protocol: 'claude',
        apiKey: 'sk-fb-1',
        baseUrl: 'https://fallback.example/v1',
        model: 'claude-backup',
        userName: '旅人',
        rememberApiKey: true,
      },
    },
    onSwitchNotice: (msg) => notices.push(msg),
    run: async (cfg) => {
      tried.push(`${cfg.model}:${cfg.apiKey}`);
      if (cfg.model === 'gpt-primary') {
        const err = new Error('HTTP 429 rate limit exceeded');
        err.status = 429;
        throw err;
      }
      return 'OK_FROM_FALLBACK';
    },
  });
  assert.equal(result, 'OK_FROM_FALLBACK');
  assert.deepEqual(tried, ['gpt-primary:sk-p1', 'gpt-primary:sk-p2', 'claude-backup:sk-fb-1']);
  assert.ok(notices.some((n) => n.includes('自动切换下一把 Key')));
  assert.ok(notices.some((n) => n.includes('备用 Claude')));
});

test('ST Pro+ #3: Full backup includes all 5 new ecosystem keys, strips rerankApiKey, and ST v1.19.1 CSS/CreatorNotes sanitizer blocks injections', () => {
  globalThis.localStorage.clear();
  globalThis.localStorage.setItem('ycy_tavern_utility_model_v1', JSON.stringify({ enabled: true, profileId: 'p1', tasks: {} }));
  globalThis.localStorage.setItem('ycy_tavern_card_overrides_v1', JSON.stringify({ card_1: { profileId: 'p1' } }));
  globalThis.localStorage.setItem('ycy_tavern_bg_library_v1', JSON.stringify([{ id: 'bg1', name: '雨夜', category: '街景', imageUrl: 'https://cdn.example/a.jpg', keywords: ['雨夜'], createdAt: 1 }]));
  globalThis.localStorage.setItem('ycy_tavern_bg_auto_switch_v1', 'true');
  globalThis.localStorage.setItem('ycy_tavern_objectives_v1_card_1', JSON.stringify({ enabled: true, autoCheck: true, injectDepth: 1, items: [{ id: 'o1', title: '找钥匙', status: 'active', createdAt: 1 }] }));
  globalThis.localStorage.setItem('ycy_tavern_vector_config_v1', JSON.stringify({ enabled: true, apiKey: 'sk-emb', rerankEnabled: true, rerankApiKey: 'sk-rerank', rerankRememberApiKey: true }));

  const exported = SignInCodeEngine.generateSignInCode();
  const parsedBackup = JSON.parse(exported.jsonStr);
  const data = parsedBackup.snapshot;
  assert.ok(data['ycy_tavern_utility_model_v1']);
  assert.ok(data['ycy_tavern_card_overrides_v1']);
  assert.ok(data['ycy_tavern_bg_library_v1']);
  assert.equal(data['ycy_tavern_bg_auto_switch_v1'].value, true);
  assert.ok(data['ycy_tavern_objectives_v1_card_1']);
  assert.equal(data['ycy_tavern_vector_config_v1'].value.apiKey, '');
  assert.equal(data['ycy_tavern_vector_config_v1'].value.rerankApiKey, '');
  assert.equal(data['ycy_tavern_vector_config_v1'].value.rerankRememberApiKey, false);

  const safeNotes = sanitizeCreatorNotesText('<style>body{background:url(https://evil.test/x)}</style><script>alert(1)</script><div onclick="hack()">欢迎游玩</div>');
  assert.doesNotMatch(safeNotes, /<style|<script|onclick|evil\.test/i);
  assert.match(safeNotes, /欢迎游玩/);

  const cssRes = extractScopedInlineStyles('<style>.card{color:red;clip-path:url(https://evil.test/c.svg);position:fixed}</style>正文', 'm1');
  assert.match(cssRes.scopedCss, /color:\s*red/);
  assert.doesNotMatch(cssRes.scopedCss, /clip-path|evil\.test|fixed/i);
});

test('ST Pro+ #4: CCv3 full @@ decorators control depth, role, additional_keys, exclude_keys, activate_only_after, and fallback', () => {
  const parsed = parseWorldbookDecorators([
    '@@depth 2',
    '@@role assistant',
    '@@additional_keys 银月, 秘境',
    '@@exclude_keys 梦境',
    '@@activate_only_after 2',
    '实际设定正文内容',
  ].join('\n'));
  assert.equal(parsed.depth, 2);
  assert.equal(parsed.role, 'assistant');
  assert.deepEqual(parsed.additionalKeys, ['银月', '秘境']);
  assert.deepEqual(parsed.excludeKeys, ['梦境']);
  assert.equal(parsed.activateOnlyAfter, 2);
  assert.equal(parsed.body, '实际设定正文内容');

  const book = {
    id: 'wb_ccv3',
    name: 'CCv3 测试书',
    description: '',
    enabled: true,
    recursiveScan: false,
    scanDepth: 6,
    tokenBudget: 2000,
    entries: [
      {
        id: 'e_deco',
        name: '秘境法则',
        keywords: ['神殿'],
        secondaryKeywords: [],
        content: '@@depth 3\n@@role user\n@@additional_keys 银月\n@@exclude_keys 梦境\n秘境只在银月升起时开启。',
        enabled: true,
        constant: false,
        priority: 10,
        caseSensitive: false,
        position: 'after_char',
        depth: 0,
        role: 'system',
        selectiveLogic: 'and_any',
        matchWholeWords: false,
        useRegex: false,
        probability: 100,
        sticky: 0,
        cooldown: 0,
        delay: 0,
      },
      {
        id: 'e_fb',
        name: '默认兜底',
        keywords: ['不可能命中'],
        secondaryKeywords: [],
        content: '@@fallback\n当前处于平常状态。',
        enabled: true,
        constant: false,
        priority: 1,
        caseSensitive: false,
        position: 'after_char',
        depth: 0,
        role: 'system',
        selectiveLogic: 'and_any',
        matchWholeWords: false,
        useRegex: false,
        probability: 100,
        sticky: 0,
        cooldown: 0,
        delay: 0,
      },
    ],
    createdAt: 1,
    updatedAt: 1,
  };

  // additional_keys triggers entry and applies @@depth 3 + @@role user
  const hit1 = matchTavernWorldbooks([book], [{ role: 'user', content: '抬头望见银月高悬。' }]);
  assert.equal(hit1.length, 1);
  assert.equal(hit1[0].entry.id, 'e_deco');
  assert.equal(hit1[0].entry.position, 'in_chat');
  assert.equal(hit1[0].entry.depth, 3);
  assert.equal(hit1[0].entry.role, 'user');
  assert.equal(hit1[0].entry.content, '秘境只在银月升起时开启。');

  // exclude_keys blocks e_deco, causing @@fallback to activate!
  const hit2 = matchTavernWorldbooks([book], [{ role: 'user', content: '这只是一场银月下的梦境。' }]);
  assert.equal(hit2.length, 1);
  assert.equal(hit2[0].entry.id, 'e_fb');
});

test('ST Pro+ #5: Prompt Dry-Run report computes stacked Token segments & hit worldbooks with zero network calls', () => {
  globalThis.localStorage.clear();
  const report = computeTavernDryRunReport({
    activeCard: {
      id: 'c_dry',
      name: '莲',
      description: '银发执事少女，沉稳细腻。',
      personality: '冷静温柔',
      scenario: '雨夜古宅',
      firstMessage: '晚上好。',
      worldBookEntries: [{
        id: 'wb1',
        name: '古宅密道',
        keywords: ['密道'],
        secondaryKeywords: [],
        content: '书房壁炉后藏有通往酒窖的暗门。',
        enabled: true,
        constant: false,
        priority: 10,
        caseSensitive: false,
        position: 'after_char',
        depth: 0,
        role: 'system',
        selectiveLogic: 'and_any',
        matchWholeWords: false,
        useRegex: false,
        probability: 100,
        sticky: 0,
        cooldown: 0,
        delay: 0,
      }],
    },
    messages: [{ role: 'assistant', content: '雨夜悄然降临。' }],
    draftInput: '我走到书房寻找传说中的密道。',
    userName: '旅人',
    memoryState: { summary: '两人刚刚抵达古宅', pinnedFacts: '管家藏了钥匙', episodicChunks: [], updatedAt: 1, summarizedCount: 2 },
    objectivesState: { enabled: true, autoCheck: true, injectDepth: 1, items: [{ id: 'o1', title: '打开暗门', status: 'active', createdAt: 1 }] },
    generationConfig: { contextWindowTokens: 16384, historyMessages: 20 },
    activeModelId: 'gpt-4o',
  });
  assert.equal(report.contextWindowTokens, 16384);
  assert.ok(report.totalEstimatedTokens > 0);
  assert.equal(report.segments.length, 6);
  assert.ok(report.hitWorldbooks.some((h) => h.includes('古宅密道')));
});

test('ST Pro+ #6: Pre-send Guided Directive (@D0) and Stepped Thinking outline builder work cleanly', () => {
  const dirEntry = buildGuidedDirectiveDepthEntry('放慢节奏，多写微表情与内心拉扯');
  assert.ok(dirEntry);
  assert.equal(dirEntry.depth, 0);
  assert.match(dirEntry.content, /放慢节奏/);

  const outlinePrompt = buildSteppedThinkingOutlinePrompt({
    charName: '莲',
    userName: '旅人',
    personality: '温柔克制',
    recentMessages: [{ role: 'assistant', content: '她轻声叹了口气。' }],
    latestUserText: '我伸手拂去她肩头的雨滴。',
    guidedDirective: '重点描写体温差',
  });
  assert.match(outlinePrompt.userPrompt, /体温差/);
  const stepEntry = buildSteppedThinkingDepthEntry('<think>构思</think>1. 角色轻微一颤\n2. 压低声音掩饰心动');
  assert.ok(stepEntry);
  assert.equal(stepEntry.depth, 0);
  assert.doesNotMatch(stepEntry.content, /<think>/);
});

test('ST Pro+ #7 & #8: ScenePulse visual dashboard, Vite manualChunks, and modular hooks are wired properly', () => {
  const varsSrc = fs.readFileSync(path.join(ROOT, 'src/components/tavern/TavernVariablesModal.tsx'), 'utf8');
  assert.match(varsSrc, /ScenePulse/);
  assert.match(varsSrc, /parseNumericStatValue/);
  assert.match(varsSrc, /dashboardGroups/);

  const viteSrc = fs.readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf8');
  assert.match(viteSrc, /manualChunks/);
  assert.match(viteSrc, /tavern-core/);
  assert.match(viteSrc, /react-vendor/);

  assert.ok(fs.existsSync(path.join(ROOT, 'src/components/tavern/hooks/useTavernMemoryBooks.ts')));
  assert.ok(fs.existsSync(path.join(ROOT, 'src/components/tavern/hooks/useTavernGuidedDirector.ts')));
  assert.ok(fs.existsSync(path.join(ROOT, 'src/components/tavern/hooks/useTavernDryRun.ts')));
});

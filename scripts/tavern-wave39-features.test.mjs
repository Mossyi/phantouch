import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import esbuild from 'esbuild';

const ROOT = process.cwd();

async function loadBundledModule(relPath) {
  const abs = path.resolve(ROOT, relPath);
  const res = await esbuild.build({
    entryPoints: [abs],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    target: 'es2022',
    logLevel: 'silent',
    plugins: [
      {
        name: 'stub-capacitor',
        setup(build) {
          build.onResolve({ filter: /^@capacitor/ }, (args) => ({ path: args.path, namespace: 'cap-stub' }));
          build.onLoad({ filter: /.*/, namespace: 'cap-stub' }, () => ({
            contents: 'export const Capacitor = { isNativePlatform: () => false, getPlatform: () => "web" }; export const CapacitorHttp = {}; export const Filesystem = {}; export const Directory = {}; export const Encoding = {}; export const BleClient = {}; export const registerPlugin = () => ({}); export const numbersToDataView = () => new DataView(new ArrayBuffer(0)); export const dataViewToNumbers = () => []; export default {};',
            loader: 'js',
          }));
        },
      },
    ],
  });
  const code = res.outputFiles[0].text;
  const dataUrl = `data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`;
  return import(dataUrl);
}

const createMemoryStorage = () => {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    clear: () => { map.clear(); },
    key: (i) => Array.from(map.keys())[i] ?? null,
    get length() { return map.size; },
  };
};

test('Wave 39-1: Author Note characterNotePosition (replace/before/after) & /note-interval slash command', async () => {
  const an = await loadBundledModule('src/core/tavern/tavernAuthorNote.ts');
  const norm = an.normalizeTavernAuthorNote({ enabled: true, note: '保持悬疑慢热', frequency: 3, characterNotePosition: 'before' });
  assert.equal(norm.frequency, 3);
  assert.equal(norm.characterNotePosition, 'before');

  const beforeMerge = an.composeAuthorNoteWithCardDepthPrompt(norm, '角色卡内置导演规则');
  assert.equal(beforeMerge.mergedNote, '保持悬疑慢热\n\n角色卡内置导演规则');
  assert.equal(beforeMerge.replaceCardDepthPrompt, true);

  const replaceMerge = an.composeAuthorNoteWithCardDepthPrompt({ ...norm, characterNotePosition: 'replace' }, '角色卡内置导演规则');
  assert.equal(replaceMerge.mergedNote, '保持悬疑慢热');

  const afterMerge = an.composeAuthorNoteWithCardDepthPrompt({ ...norm, characterNotePosition: 'after' }, '角色卡内置导演规则');
  assert.equal(afterMerge.mergedNote, '角色卡内置导演规则\n\n保持悬疑慢热');

  const slash = await loadBundledModule('src/core/tavern/tavernSlashCommands.ts');
  let appliedInterval = 0;
  await slash.executeTavernSlashScript('/note-interval 4', {
    cardId: 'c1',
    charName: '角色',
    userName: '旅人',
    getVariables: () => ({}),
    setVariables: () => {},
    notice: () => {},
    manageAuthorNoteInterval: (n) => { appliedInterval = n || 0; return `ok:${n}`; },
  });
  assert.equal(appliedInterval, 4);
});

test('Wave 39-2: TTS paragraph-by-paragraph queue & custom regex sanitization', async () => {
  const voice = await loadBundledModule('src/core/tavern/tavernVoice.ts');
  const raw = '【系统提示：体力-10】第一段对话，语气轻柔。\n\n第二段长描写。这一句应该独立切分，用来验证分段播报能够快速产出首段！第三句紧随其后。';
  const cleaned = voice.prepareTavernSpeechText(raw, {
    applyRegex: true,
    regexPattern: '/【[^】]+】/g',
  });
  assert.ok(!cleaned.includes('系统提示'));
  assert.ok(cleaned.includes('第一段对话'));

  const queue = voice.prepareTavernSpeechParagraphs(raw, {
    applyRegex: true,
    regexPattern: '/【[^】]+】/g',
  }, 40);
  assert.ok(queue.length >= 2);
  assert.equal(queue[0], '第一段对话，语气轻柔。');
});

test('Wave 39-3: Worldbook Timed Effects inspector, manual set/clear & slash commands', async () => {
  const prevStorage = globalThis.localStorage;
  globalThis.localStorage = createMemoryStorage();
  try {
    const wb = await loadBundledModule('src/core/tavern/tavernWorldbooks.ts');
    const books = [{
      id: 'b1',
      name: '魔法设定集',
      enabled: true,
      entries: [
        { id: 'e_fire', name: '火球术', enabled: true, keywords: ['火球'], content: '炎爆术', sticky: 3, cooldown: 5 },
        { id: 'e_late', name: '终局真相', enabled: true, keywords: ['真相'], content: '秘密', delay: 10 },
      ],
    }];

    const setRes = wb.setWorldbookTimedEffectTurns('card_1', '火球术', 'cooldown', 4, 5, books);
    assert.equal(setRes.ok, true);
    assert.equal(setRes.remainingTurns, 4);

    const getRes = wb.getWorldbookTimedEffectTurns('card_1', '火球术', 'cooldown', 5, 6, books);
    assert.equal(getRes.found, true);
    assert.equal(getRes.remainingTurns, 4);

    const status = wb.inspectWorldbookTimedEffects('card_1', 5, 6, books);
    assert.equal(status.length, 2);
    assert.equal(status.find((s) => s.entryId === 'e_fire')?.effect, 'cooldown');
    assert.equal(status.find((s) => s.entryId === 'e_late')?.effect, 'delay');
    assert.equal(status.find((s) => s.entryId === 'e_late')?.remainingTurns, 4);

    assert.equal(wb.clearSingleWorldbookTimedEffect('card_1', 'b1', 'e_fire'), true);
    const afterClear = wb.inspectWorldbookTimedEffects('card_1', 5, 6, books);
    assert.equal(afterClear.length, 1);

    const slash = await loadBundledModule('src/core/tavern/tavernSlashCommands.ts');
    let cmdHit = '';
    await slash.executeTavernSlashScript('/wi-set-timed-effect effect=sticky turns=3 火球术', {
      cardId: 'card_1',
      charName: '角色',
      userName: '旅人',
      getVariables: () => ({}),
      setVariables: () => {},
      notice: () => {},
      setWorldbookTimedEffect: (q, eff, t) => { cmdHit = `${q}:${eff}:${t}`; return cmdHit; },
    });
    assert.equal(cmdHit, '火球术:sticky:3');
  } finally {
    globalThis.localStorage = prevStorage;
  }
});

test('Wave 39-4: MacroDiagnostics catches unclosed braces, unknown macros, orphan outlets, uninitialized vars & legacy tags', async () => {
  const diag = await loadBundledModule('src/core/tavern/tavernMacroDiagnostics.ts');
  const report = diag.diagnoseTavernMacros({
    sources: [
      { label: '角色卡 · 描述', text: '你好 <USER>，我是 {{char}}。血量 {{getvar::hp}}，未知 {{foobar_typo}}，未闭合 {{user' },
      { label: '破甲预设', text: '{{outlet::missing_slot}} {{setvar::mp::100}} {{getvar::mp}}' },
    ],
    knownVariableKeys: ['gold'],
    definedOutletNames: ['status_bar'],
  });

  assert.ok(report.errorCount >= 1);
  assert.ok(report.items.some((i) => i.code === 'unclosed_brace'));
  assert.ok(report.items.some((i) => i.code === 'unknown_macro' && i.token.includes('foobar_typo')));
  assert.ok(report.items.some((i) => i.code === 'uninitialized_var' && i.token.includes('hp')));
  assert.ok(!report.items.some((i) => i.code === 'uninitialized_var' && i.token.includes('mp')));
  assert.ok(report.items.some((i) => i.code === 'orphan_outlet' && i.token.includes('missing_slot')));
  assert.ok(report.items.some((i) => i.code === 'orphan_outlet' && i.token.includes('status_bar')));
  assert.ok(report.items.some((i) => i.code === 'legacy_placeholder' && i.token === '<USER>'));
});

test('Wave 39-5: Generation config normalizes continueOnSend, smoothStreamingNoThink & TTS paragraph/regex flags', async () => {
  const gen = await loadBundledModule('src/core/tavern/tavernGeneration.ts');
  const normalized = gen.normalizeTavernGenerationConfig({
    continueOnSend: true,
    smoothStreamingNoThink: true,
    ttsNarrateByParagraphs: true,
    ttsApplyRegex: true,
    ttsRegexPattern: '/\\[[^\\]]+\\]/g',
  });
  assert.equal(normalized.continueOnSend, true);
  assert.equal(normalized.smoothStreamingNoThink, true);
  assert.equal(normalized.ttsNarrateByParagraphs, true);
  assert.equal(normalized.ttsApplyRegex, true);
  assert.equal(normalized.ttsRegexPattern, '/\\[[^\\]]+\\]/g');
});

test('Wave 39-6: Source invariants, 3 lazy modal extractions & OTA uploader smart diff checks', () => {
  const chatSrc = ((readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernChatTab.tsx'), 'utf8') + '\n' + readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernChatModalsHost.tsx'), 'utf8')) + '\n' + readFileSync(path.resolve(ROOT, 'src/components/tavern/tavernSlashExecutor.ts'), 'utf8'));
  const promptSrc = readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernPromptInspectorModal.tsx'), 'utf8');
  const apiSrc = ((readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernApiTab.tsx'), 'utf8') + '\n' + readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernApiAdvancedModelSection.tsx'), 'utf8')) + '\n' + readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernApiGenerationSection.tsx'), 'utf8') + '\n' + readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernApiGenWorldInfoAndGuardPanel.tsx'), 'utf8'));
  const uploadSrc = readFileSync(path.resolve(ROOT, 'scripts/upload-release.mjs'), 'utf8');

  assert.equal(chatSrc.includes('\u597d\u611f'), false, 'TavernChatTab must not contain forbidden substring');
  assert.ok(chatSrc.includes('data-tavern-header-actions="slim"'));
  assert.ok(chatSrc.includes('data-composer-row="slim"'));
  assert.ok(chatSrc.includes("import('./TavernAuthorNoteModal')"));
  assert.ok(chatSrc.includes("import('./TavernMemoryModal')"));
  assert.ok(chatSrc.includes("import('./TavernGroupChatModal')"));
  assert.ok(chatSrc.includes('diagnoseTavernMacros'));
  assert.ok(chatSrc.includes('prepareTavernSpeechParagraphs'));
  assert.ok(chatSrc.includes('smoothStreamingNoThink'));
  assert.ok(promptSrc.includes("activeView === 'diag'"));
  assert.ok(promptSrc.includes("activeView === 'wi_timed'"));
  assert.ok(apiSrc.includes('continueOnSend'));
  assert.ok(apiSrc.includes('smoothStreamingNoThink'));
  assert.ok(apiSrc.includes('ttsNarrateByParagraphs'));
  assert.ok(uploadSrc.includes('fetchLiveR2Hashes'));
});

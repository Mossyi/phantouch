import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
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
  });
  const code = res.outputFiles[0].text;
  const dataUrl = `data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`;
  return import(dataUrl);
}

function withMockLocalStorage(fn) {
  const store = new Map();
  const prev = globalThis.localStorage;
  globalThis.localStorage = {
    get length() { return store.size; },
    key: (i) => Array.from(store.keys())[i] ?? null,
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(String(k), String(v)); },
    removeItem: (k) => { store.delete(String(k)); },
    clear: () => { store.clear(); },
  };
  try {
    return fn(store);
  } finally {
    if (prev === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prev;
  }
}

test('Wave 35 #1: Macros 2.0 block setvar/setglobalvar (# whitespace), shorthands & string transforms', async () => {
  const macros = await loadBundledModule('src/core/tavern/tavernMacros.ts');
  withMockLocalStorage(() => {
    const vars = {};
    const out = macros.expandTavernMacros(
      '{{setvar::mood}}\n  微雨初晴  \n{{/setvar}}{{#setvar::raw}}  keep  {{/setvar}}{{setglobalvar::era}}星历2099{{/setglobalvar}}M=[{{.mood}}]|R=[{{.raw}}]|G=[{{$era}}]|U={{upper::hello}}|L={{lower::WORLD}}|T={{trim::  abc  }}|REP={{replace::a-b-a::a::X}}',
      { char: '莲', user: '旅人', variables: vars },
    );
    assert.equal(out, 'M=[微雨初晴]|R=[  keep  ]|G=[星历2099]|U=HELLO|L=world|T=abc|REP=X-b-X');
    assert.equal(vars.mood, '微雨初晴');
    assert.equal(vars.raw, '  keep  ');

    // Read-only sandbox must not mutate variables via block setvar
    const roVars = { mood: '原值' };
    const roOut = macros.expandTavernMacros(
      '{{setvar::mood}}被改写{{/setvar}}{{.mood}}',
      { char: '莲', user: '旅人', variables: roVars, readOnly: true },
    );
    assert.equal(roOut, '原值');
    assert.equal(roVars.mood, '原值');
  });
});

test('Wave 35 #2: STscript flow control (/delay, /beep, /abort), arithmetic (/add /sub /mul /div) & utility commands', async () => {
  const slash = await loadBundledModule('src/core/tavern/tavernSlashCommands.ts');
  const names = new Set(slash.TAVERN_SLASH_COMMAND_CATALOG.map((c) => c.name));
  for (const required of ['delay', 'beep', 'abort', 'add', 'sub', 'mul', 'div', 'char-get', 'clipboard-set', 'branch-create', 'checkpoint-list']) {
    assert.ok(names.has(required), `Missing slash command catalog entry: ${required}`);
  }

  let copied = '';
  let createdBranch = '';
  const notices = [];
  const vars = {};
  const host = {
    charName: '林岚',
    getVariables: () => vars,
    updateVariables: (p) => Object.assign(vars, p),
    notice: (m) => notices.push(m),
    sendMessage: () => {},
    insertSystemNote: () => {},
    copyToClipboard: (t) => { copied = t; },
    createBranch: (title) => { createdBranch = title || 'auto'; },
    getCharacterField: (f) => (f === 'scenario' ? '雨夜咖啡馆' : '林岚'),
    listCheckpoints: () => '★ 主线 (12楼)\n支线A (5楼)',
  };

  // Arithmetic pipeline: (10 + 5 - 3) * 4 / 2 = 24
  const mathRes = await slash.executeTavernSlashScript('/add 10 5 | /sub 3 | /mul 4 | /div 2', host);
  assert.equal(mathRes.handled, true);
  assert.equal(mathRes.pipe, '24');

  // Divide by zero safety
  const zeroRes = await slash.executeTavernSlashScript('/div 10 0', host);
  assert.equal(zeroRes.pipe, '0');

  // /char-get + /clipboard-set
  const charRes = await slash.executeTavernSlashScript('/char-get scenario | /clipboard-set', host);
  assert.equal(charRes.pipe, '雨夜咖啡馆');
  assert.equal(copied, '雨夜咖啡馆');

  // /branch-create & /checkpoint-list
  await slash.executeTavernSlashScript('/branch-create 平行线', host);
  assert.equal(createdBranch, '平行线');
  const cpRes = await slash.executeTavernSlashScript('/checkpoint-list', host);
  assert.match(cpRes.pipe, /主线/);

  // /delay 5ms & /beep & /abort stops remaining pipeline steps
  const abortRes = await slash.executeTavernSlashScript('/delay 5 | /beep | /abort 触发停机 | /setvar shouldNotRun=1', host);
  assert.equal(abortRes.abortedReason, '触发停机');
  assert.equal(vars.shouldNotRun, undefined);
});

test('Wave 35 #3: ST Regex debugStRegexScripts reports durationMs, totalDurationMs & charDelta', async () => {
  const rxMod = await loadBundledModule('src/core/tavern/tavernRegexScripts.ts');
  const trace = rxMod.debugStRegexScripts(
    '正文<debug>内部信息</debug>结尾',
    [
      {
        id: 'rx1',
        scriptName: '去除调试标签',
        findRegex: '/<debug>[\\s\\S]*?<\\/debug>/gi',
        replaceString: '',
        trimStrings: [],
        placement: [2],
        disabled: false,
        markdownOnly: true,
        promptOnly: false,
        runOnEdit: false,
        substituteRegex: 0,
      },
    ],
    { placement: 'ai_output', mode: 'display', depth: 0 },
  );
  assert.equal(trace.output, '正文结尾');
  assert.equal(trace.matchedScriptCount, 1);
  assert.equal(typeof trace.totalDurationMs, 'number');
  assert.equal(trace.steps[0].charDelta, '正文结尾'.length - '正文<debug>内部信息</debug>结尾'.length);
  assert.equal(typeof trace.steps[0].durationMs, 'number');
});

test('Wave 35 #4 & #5: Waifu portrait resolver & wallpaper lighting filters + pinned collections', async () => {
  const wpMod = await loadBundledModule('src/core/tavern/tavernWallpaperFilters.ts');
  const waifuMod = await loadBundledModule('src/components/tavern/TavernWaifuPortraitBar.tsx');

  withMockLocalStorage(() => {
    const saved = wpMod.saveTavernWallpaperFilters({ brightness: 80, saturation: 125, vignette: 45 });
    assert.equal(saved.brightness, 80);
    assert.equal(saved.saturation, 125);
    assert.equal(saved.vignette, 45);
    assert.equal(wpMod.buildWallpaperFilterCss(4, saved), 'blur(4px) brightness(80%) saturate(125%)');
    assert.match(wpMod.buildWallpaperVignetteBackground(saved.vignette), /radial-gradient/);

    const pinned = wpMod.togglePinnedSceneBackground('bg_rain');
    assert.deepEqual(pinned.pinnedBgIds, ['bg_rain']);
    const unpinned = wpMod.togglePinnedSceneBackground('bg_rain');
    assert.deepEqual(unpinned.pinnedBgIds, []);

    wpMod.saveTavernWaifuMode(true);
    assert.equal(wpMod.loadTavernWaifuMode(), true);
  });

  const resolved = waifuMod.resolveWaifuPortraitUrl(
    {
      id: 'c1',
      name: '小满',
      avatar: 'https://example.com/avatar.png',
      v3Assets: { 'smile.png': 'https://example.com/smile.png' },
    },
    'smile',
  );
  assert.equal(resolved, 'https://example.com/smile.png');
});

test('Wave 35 #6 & #8: Character Card Revision Time-Machine & Hardware AI Soft Intensity Scaler + Sparkline', async () => {
  const revMod = await loadBundledModule('src/core/tavern/tavernCardRevisions.ts');
  const hwMod = await loadBundledModule('src/core/tavern/tavernHardwareDispatch.ts');

  withMockLocalStorage(() => {
    const cardV1 = {
      id: 'card_tm',
      name: '初版角色',
      tag: '日常',
      description: '旧人设描述',
      avatar: 'data:image/png;base64,HUGE',
      firstMessage: '你好。',
    };
    const r1 = revMod.recordCardRevision(cardV1, '编辑前备份');
    assert.ok(r1);
    // Identical snapshot deduplicates
    const rDup = revMod.recordCardRevision(cardV1, '重复快照');
    assert.equal(rDup.id, r1.id);
    assert.equal(revMod.listCardRevisions('card_tm').length, 1);

    const cardV2 = { ...cardV1, name: '新版角色', description: '全新设定', avatar: 'data:image/png;base64,NEW_AVATAR' };
    const diffs = revMod.diffCardRevisionFields(cardV2, r1.snapshot);
    assert.equal(diffs.length, 2);
    const rolledBack = revMod.applyCardRevisionToCard(cardV2, r1);
    assert.equal(rolledBack.name, '初版角色');
    assert.equal(rolledBack.description, '旧人设描述');
    assert.equal(rolledBack.avatar, 'data:image/png;base64,NEW_AVATAR', 'Rollback must preserve current avatar/media');
  });

  // Hardware soft intensity scaler (strictly downward only)
  assert.equal(hwMod.setTavernAiIntensityScale(0.5), 0.5);
  assert.equal(hwMod.scaleAiHardwareIntensity(40), 20);
  assert.equal(hwMod.scaleAiHardwareIntensity(0), 0);
  assert.equal(hwMod.setTavernAiIntensityScale(1.5), 1, 'Scale must never exceed 1.0');
  assert.equal(hwMod.scaleAiHardwareIntensity(40), 40);

  const pts = hwMod.extractAuditLogIntensityPoints([
    { id: '1', source: 'emergency_stop', label: '急停', summary: 'stop', ok: true, timestamp: 3 },
    { id: '2', source: 'shock_tag', label: 'A通道 30档', summary: '强度 30', ok: true, timestamp: 2 },
    { id: '3', source: 'tool_call', label: '波浪脉冲', summary: '拒绝', ok: false, timestamp: 1 },
  ]);
  assert.equal(pts.length, 2);
  assert.equal(pts[1].value, 30);
  assert.equal(pts[0].ok, false);
});

test('Wave 35 #7 & invariants: FemboyTrainingView 7 lazy tabs, slim layout & forbidden word check', () => {
  const femboySrc = fs.readFileSync(path.resolve(ROOT, 'src/views/FemboyTrainingView.tsx'), 'utf8');
  const chatSrc = fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernChatTab.tsx'), 'utf8');

  for (const modName of ['WardrobeDiaryTab', 'HypnosisAsmrTab', 'CertificateTab', 'PavlovLabTab', 'BarbieLabTab', 'YoloVisionTab', 'DungeonView']) {
    assert.ok(femboySrc.includes(`lazy(() => import(`) && femboySrc.includes(modName), `Expected ${modName} lazy-loaded`);
  }
  assert.equal(chatSrc.includes('好感'), false, 'Forbidden word must not exist in TavernChatTab.tsx');
  assert.ok(chatSrc.includes('data-tavern-header-actions="slim"'));
  assert.ok(chatSrc.includes('data-composer-row="slim"'));
  assert.match(chatSrc, /isLoading \? \(\s*<TavernStreamingBubble/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Buffer } from 'node:buffer';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const ROOT = process.cwd();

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

const makeLocalStorage = (opts = {}) => {
  const map = new Map();
  return {
    get length() { return map.size; },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      if (opts.failWhen && opts.failWhen(k, v)) {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      }
      map.set(String(k), String(v));
    },
    removeItem: (k) => { map.delete(String(k)); },
    clear: () => { map.clear(); },
  };
};

test('Round13 #1: locked disabled in_prompt persona still injects via sessionKey, and deleted locked persona falls back for bound worldbooks', async () => {
  const prevStorage = globalThis.localStorage;
  globalThis.localStorage = makeLocalStorage();
  try {
    const {
      setChatLockedPersonaId,
      resolveTavernPlayerPromptInjections,
      getPersonaBoundWorldbookIds,
    } = await loadBundledModule('../src/core/tavern/tavernPlayerPresets.ts');

    const profile = {
      identity: '旅人',
      presets: [
        {
          id: 'persona_locked',
          name: '暗影刺客',
          description: '隐藏身份',
          prompt: '你是夜行刺客，习惯保持沉默。',
          enabled: false,
          position: 'in_prompt',
          boundCardIds: ['other_card'],
          boundWorldbookIds: ['wb_locked'],
          updatedAt: 1,
        },
        {
          id: 'persona_enabled',
          name: '白银骑士',
          description: '常规身份',
          prompt: '你是守卫王都的白银骑士。',
          enabled: true,
          position: 'in_prompt',
          boundWorldbookIds: ['wb_enabled'],
          updatedAt: 2,
        },
      ],
    };

    const sessionKey = 'session_card_a';
    assert.equal(setChatLockedPersonaId(sessionKey, 'persona_locked'), true);

    const injected = resolveTavernPlayerPromptInjections(profile, 'card_a', sessionKey);
    assert.equal(injected.activePresets.length, 1);
    assert.equal(injected.activePresets[0].id, 'persona_locked');
    assert.ok(
      injected.inPromptContext.includes('暗影刺客') && injected.inPromptContext.includes('你是夜行刺客'),
      `locked disabled in_prompt persona must be injected into inPromptContext, got: ${injected.inPromptContext}`,
    );

    assert.deepEqual(
      getPersonaBoundWorldbookIds(profile, 'card_a', sessionKey),
      ['wb_locked'],
    );

    // If locked persona was deleted from profile, getPersonaBoundWorldbookIds must fall back to enabled presets
    const profileAfterDelete = {
      identity: profile.identity,
      presets: [profile.presets[1]],
    };
    assert.deepEqual(
      getPersonaBoundWorldbookIds(profileAfterDelete, 'card_a', sessionKey),
      ['wb_enabled'],
    );
  } finally {
    globalThis.localStorage = prevStorage;
  }
});

test('Round13 #2: tavernRemoteSync wraps WebDAV JSON.parse safely and avoids committing unapplied remote hashes in merge mode', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/core/tavern/tavernRemoteSync.ts'), 'utf8');

  // WebDAV fetchRemoteEnvelope must wrap JSON.parse in try/catch with friendly Chinese error
  const fetchFnIdx = src.indexOf('const fetchRemoteEnvelope');
  assert.ok(fetchFnIdx > 0, 'fetchRemoteEnvelope not found');
  const fetchFnBody = src.slice(fetchFnIdx, fetchFnIdx + 1200);
  assert.match(fetchFnBody, /try\s*\{\s*parsed\s*=\s*JSON\.parse\(res\.text\)/, 'WebDAV JSON.parse must be wrapped in try/catch');

  // pullTavernDataFromNas must gate nextHashes updates on whether the item was actually applied/overwritten
  const pullFnIdx = src.indexOf('export const pullTavernDataFromNas');
  assert.ok(pullFnIdx > 0, 'pullTavernDataFromNas not found');
  const pullFnBody = src.slice(pullFnIdx, pullFnIdx + 12000);
  // In merge mode, archive/worldbooks/presets only record remote hash when local was empty
  assert.match(pullFnBody, /if \(merged\.matchesRemote\)\s*nextHashes\[key\]\s*=\s*await computeDeterministicHashAsync\('archive'/);
  const archiveStore = fs.readFileSync(path.join(ROOT, 'src/core/tavern/tavernData.ts'), 'utf8');
  assert.match(archiveStore, /matchesRemote: current\.length === 0 && accepted\.length === input\.length/);
  assert.match(pullFnBody, /if\s*\(localBooks\.length === 0\)\s*\{\s*nextHashes\[key\]\s*=\s*await computeDeterministicHashAsync\('worldbooks'/);
  // In card/session branches, nextHashes is updated inside the applied branch, never inside the skipped else branch
  assert.match(pullFnBody, /result\.sessionsRestored \+= 1;\s*nextHashes\[key\]\s*=\s*await computeDeterministicHashAsync\('session'/);
  assert.doesNotMatch(pullFnBody, /result\.skipped \+= 1;[\s\S]{0,120}nextHashes\[key\]\s*=/);
});

test('Round13 #3: deduceTavernEmotion parses Chinese [emotion:...] tags and parseLlmEmotionLabel strips <thinking>/<thought>/<reasoning>', async () => {
  const { deduceTavernEmotion, parseLlmEmotionLabel } = await loadBundledModule('../src/core/tavern/tavernEmotions.ts');

  const zhHalfColon = deduceTavernEmotion({ text: '[emotion:害羞] 才没有呢……' });
  assert.equal(zhHalfColon.source, 'tag');
  assert.equal(zhHalfColon.emotion, 'blush');
  assert.equal(zhHalfColon.cleanedReply, '才没有呢……');

  const zhFullColon = deduceTavernEmotion({ text: '[emotion：微笑] 欢迎回来！' });
  assert.equal(zhFullColon.source, 'tag');
  assert.equal(zhFullColon.emotion, 'smile');
  assert.equal(zhFullColon.cleanedReply, '欢迎回来！');

  assert.equal(parseLlmEmotionLabel('<thinking>User said something cheeky, character feels smug</thinking>\nsmug'), 'smug');
  assert.equal(parseLlmEmotionLabel('<reasoning>clearly angry</reasoning> blush'), 'blush');
  assert.equal(parseLlmEmotionLabel('<thought>happy?</thought> crying'), 'sad');

  // UI TavernStreamingBubble must strip explicit [emotion:...] tag via cleanedReply
  const itemSrc = fs.readFileSync(path.join(ROOT, 'src/components/tavern/TavernMessageItem.tsx'), 'utf8');
  const streamIdx = itemSrc.indexOf('export const TavernStreamingBubble');
  assert.ok(streamIdx > 0);
  const streamBody = itemSrc.slice(streamIdx);
  assert.match(streamBody, /streamingEmotionResult\?\.source === 'tag'[\s\S]{0,120}streamingEmotionResult\.cleanedReply/);
  assert.match(streamBody, /content=\{displayText\}/);
});

test('Round13 #4: TavernMessageItem restricts rendered citation links to http(s) URLs only', () => {
  const itemSrc = fs.readFileSync(path.join(ROOT, 'src/components/tavern/TavernMessageItem.tsx'), 'utf8');
  const citeIdx = itemSrc.indexOf('ST 1.19 联网搜索引用来源');
  assert.ok(citeIdx > 0, 'citation section not found');
  const citeBlock = itemSrc.slice(citeIdx, citeIdx + 1200);
  assert.match(citeBlock, /\^https\?:\\\/\\\//i, 'citations must filter with /^https?:\\/\\//i');
  assert.match(citeBlock, /href=\{safeUrl\}/, 'anchor must bind trimmed safeUrl');
});

test('Round13 #5: tavernVariables parses JSON inside {{setvar::...}}, concatenates non-numeric {{addvar::...}}, and prevents stat_data divergence on oversize values', async () => {
  const { applyMvuVariableUpdates } = await loadBundledModule('../src/core/tavern/tavernVariables.ts');

  const resJson = applyMvuVariableUpdates('结果：{{setvar::bag::{"gold":10,"item":"key"}}} 与 {{setvar::nested::{"a":{"b":1}}}}', {});
  assert.ok(resJson.changedKeys.includes('bag'));
  assert.equal(resJson.nextVariables.bag, '{"gold":10,"item":"key"}');
  assert.equal(resJson.nextVariables.nested, '{"a":{"b":1}}');
  assert.equal(resJson.cleanedReply, '结果： 与');

  const resAddStr = applyMvuVariableUpdates('{{addvar::log::获得钥匙}}', { log: '进入地牢；' });
  assert.ok(resAddStr.changedKeys.includes('log'));
  assert.equal(resAddStr.nextVariables.log, '进入地牢；获得钥匙');

  const resAddNum = applyMvuVariableUpdates('{{addvar::score::5}}', { score: '10' });
  assert.ok(resAddNum.changedKeys.includes('score'));
  assert.equal(resAddNum.nextVariables.score, '15');

  // Oversize stat_data commit must not diverge next[key] from stat_data
  const hugePayload = 'x'.repeat(25_000);
  const resHuge = applyMvuVariableUpdates(`<UpdateVariable>_.set('hp', '${hugePayload}');</UpdateVariable>`, {
    hp: '100',
    stat_data: JSON.stringify({ hp: '100' }),
  });
  assert.equal(resHuge.nextVariables.hp, '100', 'oversize update rejected by commitStatData must keep next[key] in sync with stat_data');
  assert.equal(JSON.parse(resHuge.nextVariables.stat_data).hp, '100');
});

test('Round13 #6: tavernVectorMemory clears API key on origin change, preserves transient key on storage quota error, and handles non-JSON embedding responses', async () => {
  const prevStorage = globalThis.localStorage;
  const prevFetch = globalThis.fetch;
  let shouldFailStorage = false;
  globalThis.localStorage = makeLocalStorage({
    failWhen: () => shouldFailStorage,
  });

  try {
    const {
      saveTavernVectorConfig,
      loadTavernVectorConfig,
      fetchOpenAIEmbeddings,
    } = await loadBundledModule('../src/core/tavern/tavernVectorMemory.ts');

    const saved = saveTavernVectorConfig({
      enabled: true,
      baseUrl: 'https://api.openai.com/v1',
      apiKey: 'sk-secret-openai-key',
      rememberApiKey: true,
      model: 'text-embedding-3-small',
    });
    assert.equal(saved.apiKey, 'sk-secret-openai-key');
    assert.equal(saved.rememberApiKey, true);

    // Changing baseUrl origin while passing the old key back must clear the key
    const changedOrigin = saveTavernVectorConfig({
      baseUrl: 'https://evil-proxy.example.com/v1',
      apiKey: 'sk-secret-openai-key',
    });
    assert.equal(changedOrigin.apiKey, '', 'API key must be cleared when switching endpoint origin');
    assert.equal(changedOrigin.rememberApiKey, false);

    // Explicitly supplying a brand new key for the new origin is allowed
    const withNewKey = saveTavernVectorConfig({
      baseUrl: 'https://custom-embed.example.com/v1',
      apiKey: 'sk-new-origin-key',
      rememberApiKey: false,
    });
    assert.equal(withNewKey.apiKey, 'sk-new-origin-key');

    // Quota failure during save must NOT clobber transientVectorApiKey
    shouldFailStorage = true;
    const failedSave = saveTavernVectorConfig({
      baseUrl: 'https://other.example.com/v1',
      apiKey: '',
    });
    assert.equal(failedSave.apiKey, 'sk-new-origin-key');
    shouldFailStorage = false;
    assert.equal(loadTavernVectorConfig().apiKey, 'sk-new-origin-key');

    // Non-JSON response from embedding endpoint throws clean Chinese error instead of raw SyntaxError
    globalThis.fetch = async () => new Response('<html><body>502 Bad Gateway</body></html>', {
      status: 200,
      headers: { 'Content-Type': 'text/html' },
    });
    await assert.rejects(
      () => fetchOpenAIEmbeddings(['hello'], {
        ...withNewKey,
        baseUrl: 'https://custom-embed.example.com/v1',
        apiKey: 'sk-new-origin-key',
      }),
      /非 JSON 响应/,
    );
  } finally {
    globalThis.localStorage = prevStorage;
    globalThis.fetch = prevFetch;
  }
});

test('Round13 #7-10: UI hygiene fixes (TavernPlayerPresetsTab hydration sync, MessageFinderPanel unmount timer cleanup, TavernStoryHub backdrop close, tavernImageStorage min 1px resize)', () => {
  // #7: TavernPlayerPresetsTab syncs identity draft when clean on storage hydration (with React 18 batching-safe prevSaved snapshot)
  const presetsTabSrc = fs.readFileSync(path.join(ROOT, 'src/components/tavern/TavernPlayerPresetsTab.tsx'), 'utf8');
  assert.match(presetsTabSrc, /lastSavedIdentityRef\s*=\s*useRef\(profile\.identity\)/);
  assert.match(presetsTabSrc, /const prevSaved = lastSavedIdentityRef\.current;[\s\S]*?setIdentity\(\(prev\)\s*=>\s*\(prev === prevSaved \? nextProfile\.identity : prev\)\)/);

  // #8: MessageFinderPanel clears debounce timer on unmount
  const finderSrc = fs.readFileSync(path.join(ROOT, 'src/components/tavern/MessageFinderPanel.tsx'), 'utf8');
  assert.match(finderSrc, /useEffect\(\(\)\s*=>\s*\(\)\s*=>\s*\{\s*if\s*\(debounceTimerRef\.current\)\s*clearTimeout\(debounceTimerRef\.current\);\s*\},\s*\[\]\)/);

  // #9: TavernStoryHub closes on backdrop click while preventing clicks inside dialog from closing it
  const hubSrc = fs.readFileSync(path.join(ROOT, 'src/components/tavern/TavernStoryHub.tsx'), 'utf8');
  assert.match(hubSrc, /className="story-hub-overlay"\s+onClick=\{props\.onClose\}/);
  assert.match(hubSrc, /className="story-hub-dialog"[\s\S]{0,160}onClick=\{event => event\.stopPropagation\(\)\}/);

  // #10: tavernImageStorage clamps fallback resize dimensions to >= 1
  const imgSrc = fs.readFileSync(path.join(ROOT, 'src/core/tavern/tavernImageStorage.ts'), 'utf8');
  assert.match(imgSrc, /Math\.max\(1,\s*Math\.round\(width \* 0\.75\)\)/);
  assert.match(imgSrc, /Math\.max\(1,\s*Math\.round\(height \* 0\.75\)\)/);
});

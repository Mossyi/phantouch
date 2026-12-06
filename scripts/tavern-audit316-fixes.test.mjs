import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';

const names = ['tavernData', 'tavernChatRepository', 'tavernCardTrash', 'tavernCardOverrides',
  'tavernJailbreak', 'tavernGeneration', 'tavernCustomTts', 'tavernBackgrounds', 'tavernJsonl', 'tavernRegexScripts'];
const bundle = buildSync({
  stdin: { contents: names.map((name, i) => 'export * as m' + i + ' from "./src/core/tavern/' + name + '.ts";').join('\n'),
    resolveDir: process.cwd(), loader: 'ts' },
  format: 'cjs', platform: 'node', bundle: true, write: false, logLevel: 'error',
}).outputFiles[0].text;
const require = createRequire(import.meta.url);
const chat = readFileSync('src/components/tavern/TavernChatTab.tsx', 'utf8');
const cardsUi = readFileSync('src/components/tavern/TavernCardsTab.tsx', 'utf8');

function fixture(t, idb) {
  const values = new Map();
  const storage = {
    fail: () => false,
    get length() { return values.size; },
    key: (i) => [...values.keys()][i] ?? null,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      if (storage.fail(key, String(value))) throw new DOMException('fixture quota', 'QuotaExceededError');
      values.set(key, String(value));
    },
    removeItem: (key) => values.delete(key),
  };
  for (const [key, value] of Object.entries({ localStorage: storage, indexedDB: idb })) {
    const prev = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() => {
      if (prev) Object.defineProperty(globalThis, key, prev);
      else delete globalThis[key];
    });
  }
  const m = { exports: {} };
  new Function('require', 'module', 'exports', bundle)(require, m, m.exports);
  const [data, repo, trash, overrides, jb, gen, tts, bg, jsonl, rx] = names.map((_, i) => m.exports['m' + i]);
  return { storage, data, repo, trash, overrides, jb, gen, tts, bg, jsonl, rx };
}

const message = { id: 'fixture_msg', role: 'user', content: 'Neutral fixture.', timestamp: 1700000000000 };
const card = { id: 'fixture_card', name: 'Fixture', source: 'imported_json' };

test('#1 failure in both storage backends preserves card, chat, archive, memory and trash state; confirmed IDB-only deletion works', async (t) => {
  const { data, storage, repo, trash } = fixture(t, new IDBFactory());
  const store = data.TavernStore.getInstance();
  await store.hydrateLargeData();
  assert.equal(await store.addCardAsync(card), true);
  assert.equal(await store.saveSessionAsync(card.id, [message]), true);
  assert.ok(await store.saveChatArchiveAsync(card.id, [message]));
  const memoryKey = 'ycy_tavern_memory_' + card.id;
  storage.setItem(memoryKey, 'fixture memory');
  const removesCard = (key, value) => key === 'ycy_tavern_cards' && !JSON.parse(value).some((entry) => entry.id === card.id);
  storage.fail = removesCard;
  let rejectIdb = true;
  let attemptedIdb = 0;
  const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (row, ...keys) {
    if (row?.key && typeof row.value === 'string' && removesCard(row.key, row.value)) {
      attemptedIdb++;
      if (rejectIdb) throw new DOMException('fixture IDB quota', 'QuotaExceededError');
    }
    return put.call(this, row, ...keys);
  };
  t.after(() => { IDBObjectStore.prototype.put = put; });
  assert.equal(store.deleteCard(card.id), false);
  assert.equal((await repo.loadTavernKvBlob('ycy_tavern_cards')).value.includes(card.id), true);
  assert.equal(attemptedIdb, 0);
  const failed = await trash.moveCardToTavernTrashAsync(card, () => store.deleteCardAsync(card.id));
  assert.equal(failed.ok, false);
  assert.deepEqual(failed.entries, []);
  assert.ok(store.getCards().some((entry) => entry.id === card.id));
  assert.ok((await store.getSessionAsync(card.id)).some((entry) => entry.id === message.id));
  assert.equal((await store.getChatArchivesAsync(card.id)).length, 1);
  assert.equal(storage.getItem(memoryKey), 'fixture memory');
  rejectIdb = false;
  assert.equal((await trash.moveCardToTavernTrashAsync(card, () => store.deleteCardAsync(card.id))).ok, true);
  assert.equal((await repo.loadTavernKvBlob('ycy_tavern_cards')).value.includes(card.id), false);
  assert.equal(store.getCards().some((entry) => entry.id === card.id), false);
  assert.equal(storage.getItem(memoryKey), null);
  assert.equal(trash.loadTavernCardTrash()[0].card.id, card.id);
  assert.equal([...cardsUi.matchAll(/store\.deleteCardAsync\(/g)].length, 3);
});

test('#1 concurrent insert is not reverted when an in-flight delete fails', async (t) => {
  const { data } = fixture(t);
  const store = data.TavernStore.getInstance();
  assert.equal(await store.addCardAsync(card), true);
  const realSave = store.saveCardsAsync.bind(store);
  let fail, entered;
  const enteredSave = new Promise((resolve) => { entered = resolve; });
  store.saveCardsAsync = () => {
    store.saveCardsAsync = realSave;
    entered();
    return new Promise((resolve) => { fail = resolve; });
  };
  const pending = store.deleteCardAsync(card.id);
  await enteredSave;
  assert.equal(await store.addCardAsync({ ...card, id: 'fixture_other' }), true);
  fail(false);
  assert.equal(await pending, false);
  assert.ok(store.getCards().some((entry) => entry.id === card.id));
  assert.ok(store.getCards().some((entry) => entry.id === 'fixture_other'));
});

test('#2 card connection applies to its own runtime route and does not change the following unbound card', (t) => {
  const { data, overrides, storage } = fixture(t);
  const { resolveCardEffectiveModelConfig: resolve } = overrides;
  const globalConfig = Object.freeze({ ...data.DEFAULT_TAVERN_MODEL_CONFIG, baseUrl: 'https://default.example.invalid/v1' });
  const profile = { ...globalConfig, id: 'personal', name: 'Personal', baseUrl: 'https://role.example.invalid/v1', model: 'fixture-test' };
  const options = { override: null, profiles: [profile] };
  assert.equal(resolve({ ...card, preferredProfileId: profile.id }, globalConfig, options).config.baseUrl, profile.baseUrl);
  assert.equal(resolve({ ...card, preferredProfileId: 'missing' }, globalConfig, options).config, globalConfig);
  assert.equal(resolve({ id: 'unbound' }, globalConfig, options).config, globalConfig);
  assert.equal(storage.length, 0);
  assert.doesNotMatch(chat, /lastAutoBoundCardIdRef|resolveCardAutoBindPlan/);
  assert.match(chat, /resolveCardEffectiveModelConfig\(activeCard, globalTavernModelConfig\)/);
  assert.match(chat, /resolveCardEffectiveModelConfig\(speaker, baseTavernModelConfig\)/);
});

test('#3 card preset wins over connection preset and model auto-match only for its own chat', (t) => {
  const { overrides, jb } = fixture(t);
  const config = { enabled: true, autoMatchByModel: true, activePresetId: 'auto',
    presets: [{ id: 'auto', name: 'Auto', modelMatch: 'fixture', entries: [] },
      { id: 'locked', name: 'Locked', modelMatch: '', entries: [] },
      { id: 'bound_profile', name: 'Profile', modelMatch: '', entries: [] }] };
  const resolved = overrides.resolveCardEffectiveJailbreakConfig(
    { ...card, preferredPresetId: 'locked' }, config, null, { boundPresetId: 'bound_profile' },
  );
  assert.equal(jb.resolveActiveTavernJailbreakPreset(resolved.config, 'fixture-model').preset.id, 'locked');
  assert.equal(jb.resolveActiveTavernJailbreakPreset(config, 'fixture-model').preset.id, 'auto');
  assert.equal(overrides.resolveCardEffectiveJailbreakConfig(card, config, null, { boundPresetId: 'bound_profile' }).config.activePresetId, 'bound_profile');
  assert.equal(config.autoMatchByModel, true);
});

test('#4 split marker and ignored server stop are gated before speech; final flush preserves pre-stop text', (t) => {
  const { gen, tts } = fixture(t);
  const filter = gen.applyStreamingClientStopStrings;
  const marker = '\nNext speaker:';
  const prefix = 'This line is retained!';
  const extra = 'This sentence is not queued!';
  const buf = new tts.StreamingSpeechSentenceBuffer(8);
  assert.equal(filter(prefix + '\nNext spe', [marker]), prefix);
  assert.deepEqual(buf.push(filter(prefix + '\nNext spe', [marker])), [prefix]);
  assert.deepEqual(buf.push(filter(prefix + marker + extra, [marker])), []);
  assert.deepEqual(buf.flush(gen.applyClientStopStrings(prefix + marker + extra, [marker]).text), []);
  const clientStops = gen.mergeCustomStoppingStrings(['one','two','three','four'], [marker], undefined, gen.MAX_CLIENT_STOP_STRINGS);
  assert.equal(clientStops.length, 5);
  assert.equal(filter(prefix + marker + extra, clientStops), prefix);
  assert.match(chat, /const effectiveStopStrings = effectiveClientStops.slice\(0, 4\)/);
  const think = '<think>' + marker + '</think>' + prefix;
  assert.equal(filter(think, [marker]), think);
  assert.match(chat, /applyStreamingClientStopStrings\(processReplyWithJailbreakPreset\(fullText, compiled, true\), dzmmStopStrings\)/);
  assert.match(chat, /applyStreamingClientStopStrings\(\s+stitchTavernJailbreakPrefill\(fullText,[^\n]+\n\s+effectiveClientStops/);
  assert.match(chat, /clientStopStrings = effectiveClientStops/);
});

test('#5 auto-scene matches honour the latest wallpaper lock and still switch when unlocked', (t) => {
  const { bg } = fixture(t);
  const a = chat.indexOf('      // 动态场景背景库自动切图');
  const b = chat.indexOf('\n      // ', chat.indexOf('场景已自动切换', a));
  const body = new Function('isOOC','store','autoBgSwitch','sceneBackgrounds','matchSceneBackgroundForText','splitImmersiveReply',
    'reply','immersiveBodyText','activeCard','effectiveSceneWallpaper','setCardWallpaperOverride','effectiveSceneWallpaperOverlay',
    'showFeatureNotice',chat.slice(a,b));
  const launch = (locked) => {
    const switches = [];
    body(false,{ getCards: () => [{...card,sceneWallpaperLocked:locked}] },true,
      [{name:'Garden',keywords:['garden'],imageUrl:'data:image/png;base64,fixture'}],bg.matchSceneBackgroundForText,
      ()=>({record:null}),'A quiet garden.',x=>x,card,'',x=>switches.push(x),0.5,()=>{});
    return switches.length;
  };
  assert.equal(launch(true), 0);
  assert.equal(launch(false), 1);
});

test('#6 audio labels survive the durable store and JSONL round trip including audio-only rows', async (t) => {
  const { data, jsonl } = fixture(t, new IDBFactory());
  const store = data.TavernStore.getInstance();
  await store.hydrateLargeData();
  assert.equal(await store.addCardAsync(card), true);
  const original = { ...message, content: '', audioLabels: [' a.wav ', '中文.ogg'] };
  assert.equal(await store.saveSessionAsync(card.id, [original]), true);
  const loaded = (await store.getSessionAsync(card.id))[0];
  assert.deepEqual(loaded.audioLabels, ['a.wav','中文.ogg']);
  assert.equal(loaded.content,'（发送了音频）');
  const output = jsonl.exportSillyTavernJsonl(card,'User',[{ ...original, audioDataUrl:'raw-audio-not-exported' }]);
  assert.doesNotMatch(output,/raw-audio-not-exported/);
  assert.deepEqual(jsonl.parseSillyTavernJsonl(output).messages[0].audioLabels, loaded.audioLabels);
});

test('#7 only matching applied regex rule revisions are skipped; depth rules still run and metadata round-trips', (t) => {
  const { data, jsonl, rx } = fixture(t);
  const early = rx.normalizeStRegexScript({ id:'first', findRegex:'/^Hello/', replaceString:'Hello!', placement:[2] });
  const late = rx.normalizeStRegexScript({ id:'later', findRegex:'/world/', replaceString:'earth', placement:[2], minDepth:2 });
  const keys = [];
  const content = rx.applyPersistentStRegexOnCommit('Hello world',[early,late],'ai_output',undefined,
    (script)=>keys.push(rx.getTavernPersistentRegexRuleKey(script)));
  const persisted = data.normalizeTavernMessages([{ ...message, role:'assistant', content,
    persistentRegexContentKey:rx.getTavernPersistentRegexContentKey(content),persistentRegexRuleKeys:keys }])[0];
  const reloaded = jsonl.parseSillyTavernJsonl(jsonl.exportSillyTavernJsonl(card,'User',[persisted])).messages[0];
  assert.deepEqual(reloaded.persistentRegexRuleKeys,[rx.getTavernPersistentRegexRuleKey(early)]);
  const eligible = rx.getStRegexScriptsForStoredMessage([early,late],reloaded);
  assert.deepEqual(eligible.map((entry)=>entry.id),['later']);
  assert.equal(rx.applyStRegexScripts(content,eligible,{placement:'ai_output',mode:'prompt',depth:2}),'Hello! earth');
  const edited = {...early,replaceString:'Hi'};
  assert.deepEqual(rx.getStRegexScriptsForStoredMessage([edited,late],reloaded).map((entry)=>entry.id),['first','later']);
  assert.deepEqual(rx.getStRegexScriptsForStoredMessage([early,late],{...reloaded,persistentRegexRuleKeys:undefined}).map((entry)=>entry.id),['later']);
});


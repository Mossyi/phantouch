import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import 'fake-indexeddb/auto';

import {
  createNasSyncServer,
  deriveServerAuthKeyHex,
} from '../deploy/fnos-nas-sync/server.mjs';

const createMemoryStorage = () => {
  const store = new Map();
  return {
    get length() { return store.size; },
    key: (index) => ([...store.keys()][index] ?? null),
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => { store.set(key, String(value)); },
    removeItem: (key) => { store.delete(key); },
    clear: () => { store.clear(); },
  };
};

globalThis.localStorage = createMemoryStorage();
if (typeof globalThis.window === 'undefined') {
  globalThis.window = new EventTarget();
}

const capacitorStubPlugin = {
  name: 'stub-capacitor',
  setup(b) {
    b.onResolve({ filter: /^@capacitor\/core$/ }, () => ({
      path: '@capacitor/core',
      namespace: 'cap-stub',
    }));
    b.onLoad({ filter: /.*/, namespace: 'cap-stub' }, () => ({
      contents: `
        export const Capacitor = { isNativePlatform: () => false };
        export const CapacitorHttp = { request: async () => { throw new Error('stub'); } };
      `,
      loader: 'js',
    }));
  },
};

const loadBundledSuite = async () => {
  const resolveDir = fileURLToPath(new URL('../src/core/tavern', import.meta.url));
  const result = await build({
    stdin: {
      contents: `
        export * as syncCrypto from './tavernSyncCrypto.ts';
        export * as remoteSync from './tavernRemoteSync.ts';
        export * as tavernData from './tavernData.ts';
        export * as worldbooksMod from './tavernWorldbooks.ts';
        export * as signInMod from './signInCodeEngine.ts';
      `,
      resolveDir,
      loader: 'ts',
    },
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    plugins: [capacitorStubPlugin],
  });
  const code = result.outputFiles[0].text;
  return import(`data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`);
};

const { syncCrypto, remoteSync, tavernData, worldbooksMod, signInMod } = await loadBundledSuite();

const startTempServer = async (passphrase, extraOptions = {}) => {
  const dataDir = extraOptions.dataDir || await fs.mkdtemp(path.join(os.tmpdir(), 'ycy-nas-sync-test-'));
  const ownsDataDir = !extraOptions.dataDir;
  const server = createNasSyncServer({ passphrase, dataDir, ...extraOptions });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  return {
    baseUrl,
    dataDir,
    close: async () => {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
      if (ownsDataDir) {
        await fs.rm(dataDir, { recursive: true, force: true });
      }
    },
  };
};

test('YCY-E2EE-V1 client and fnOS server derive byte-identical authKey & reject tampering', async () => {
  const passphrase = 'Feiniu-NAS-Strong-Pass-2026!';
  const clientAuthKey = await syncCrypto.deriveSyncAuthKeyHex(passphrase);
  const serverAuthKey = deriveServerAuthKeyHex(passphrase);
  assert.equal(clientAuthKey, serverAuthKey);
  assert.equal(clientAuthKey.length, 64);

  const secretCard = {
    id: 'card_secret_1',
    name: '机密角色卡·莲',
    description: '只应以密文形式出现在 HTTP 和 NAS 磁盘上的剧情设定',
  };

  const env1 = await syncCrypto.encryptSyncPayload(secretCard, passphrase, 'home_nas');
  const env2 = await syncCrypto.encryptSyncPayload(secretCard, passphrase, 'home_nas');
  assert.notEqual(env1.salt, env2.salt);
  assert.notEqual(env1.iv, env2.iv);
  assert.notEqual(env1.ct, env2.ct);
  assert.equal(JSON.stringify(env1).includes('机密角色卡'), false);

  const decrypted = await syncCrypto.decryptSyncPayload(env1, passphrase, 'home_nas');
  assert.deepEqual(decrypted, secretCard);

  // Wrong passphrase rejected before decryption
  await assert.rejects(
    () => syncCrypto.decryptSyncPayload(env1, 'Wrong-Passphrase-9999!', 'home_nas'),
    /端到端解密校验失败/,
  );

  // Wrong vault rejected
  await assert.rejects(
    () => syncCrypto.decryptSyncPayload(env1, passphrase, 'other_vault'),
    /Vault/,
  );

  // 1-bit ciphertext tamper rejected
  const tamperedCt = {
    ...env1,
    ct: `${env1.ct.slice(0, -2)}${env1.ct.endsWith('AA') ? 'BB' : 'AA'}`,
  };
  await assert.rejects(
    () => syncCrypto.decryptSyncPayload(tamperedCt, passphrase, 'home_nas'),
    /端到端解密校验失败/,
  );

  const strong = syncCrypto.generateStrongSyncPassphrase();
  assert.match(strong, /^[A-HJ-NP-Za-km-z2-9]{5}(?:-[A-HJ-NP-Za-km-z2-9]{5}){3}$/);
});

test('fnOS Docker sync server enforces anti-replay HMAC auth, zero-knowledge disk storage, and versioned history', async () => {
  const passphrase = 'FnOS-Docker-Test-Secret-888!';
  const srv = await startTempServer(passphrase, { maxHistoryVersions: 3 });

  try {
    // Health endpoint works without exposing secret
    const healthRes = await fetch(`${srv.baseUrl}/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = await healthRes.json();
    assert.equal(healthJson.ok, true);
    assert.equal(healthJson.algorithm, 'YCY-E2EE-V1');

    // Unauthenticated manifest rejected
    const unauthRes = await fetch(`${srv.baseUrl}/api/v1/manifest`);
    assert.equal(unauthRes.status, 400);

    // Wrong passphrase rejected with 401
    const badHeaders = await syncCrypto.signSyncRequest({
      method: 'GET',
      path: '/api/v1/ping',
      passphrase: 'Incorrect-Password-123!',
      vaultId: 'default',
    });
    const badRes = await fetch(`${srv.baseUrl}/api/v1/ping`, { headers: badHeaders });
    assert.equal(badRes.status, 401);

    // Stale timestamp (>5 min) rejected
    const staleHeaders = await syncCrypto.signSyncRequest({
      method: 'GET',
      path: '/api/v1/ping',
      passphrase,
      vaultId: 'default',
      timestamp: Date.now() - 10 * 60 * 1000,
    });
    const staleRes = await fetch(`${srv.baseUrl}/api/v1/ping`, { headers: staleHeaders });
    assert.equal(staleRes.status, 401);

    // Valid signed request succeeds once, then replay with same nonce is rejected
    const goodHeaders = await syncCrypto.signSyncRequest({
      method: 'GET',
      path: '/api/v1/ping',
      passphrase,
      vaultId: 'default',
    });
    const okRes = await fetch(`${srv.baseUrl}/api/v1/ping`, { headers: goodHeaders });
    assert.equal(okRes.status, 200);
    const replayRes = await fetch(`${srv.baseUrl}/api/v1/ping`, { headers: goodHeaders });
    assert.equal(replayRes.status, 401);

    // Upload 4 versions of the same card -> disk has ZERO plaintext and keeps 3 rolling history snapshots
    for (let ver = 1; ver <= 4; ver += 1) {
      const payload = { id: 'card_roll', name: `绝密角色版本${ver}`, secretNote: `PRIVATE_TOKEN_${ver}` };
      const envelope = await syncCrypto.encryptSyncPayload(payload, passphrase, 'default');
      const body = JSON.stringify({
        envelope,
        contentHash: syncCrypto.sha256Hex(JSON.stringify(payload)),
        updatedAt: Date.now() + ver,
      });
      const headers = {
        ...(await syncCrypto.signSyncRequest({
          method: 'PUT',
          path: '/api/v1/items/card/card_roll',
          body,
          passphrase,
          vaultId: 'default',
        })),
        'Content-Type': 'application/json',
      };
      const putRes = await fetch(`${srv.baseUrl}/api/v1/items/card/card_roll`, {
        method: 'PUT',
        headers,
        body,
      });
      assert.equal(putRes.status, 200);
    }

    const diskBlob = await fs.readFile(path.join(srv.dataDir, 'vaults', 'default', 'items', 'card', 'card_roll.ycyenc'), 'utf8');
    const diskIndex = await fs.readFile(path.join(srv.dataDir, 'vaults', 'default', 'index.json'), 'utf8');
    assert.equal(diskBlob.includes('绝密角色版本'), false);
    assert.equal(diskBlob.includes('PRIVATE_TOKEN_'), false);
    assert.equal(diskIndex.includes('绝密角色版本'), false);

    const historyFiles = await fs.readdir(path.join(srv.dataDir, 'vaults', 'default', 'history', 'card', 'card_roll'));
    assert.equal(historyFiles.length, 3);
  } finally {
    await srv.close();
  }
});

test('End-to-end real-time push -> wipe local -> encrypted pull recovery & zero API key leakage', async () => {
  const passphrase = 'RealTime-Sync-E2EE-Pass-2026!';
  const srv = await startTempServer(passphrase);

  try {
    globalThis.localStorage.clear();
    const store = tavernData.TavernStore.getInstance();
    await store.hydrateLargeData();

    // Configure an API key in tavern model config and ensure it NEVER syncs to NAS
    store.setTavernModelConfig({
      provider: 'custom',
      baseUrl: 'https://example.invalid/v1',
      apiKey: 'sk-SUPER-SECRET-NEVER-UPLOAD-TO-NAS',
      model: 'test-model',
      rememberApiKey: true,
    });

    const cardId = 'card_fnos_sync_demo';
    await store.addCardAsync({
      id: cardId,
      name: '飞牛加密测试角色',
      avatar: '🦊',
      tagline: '验证实时加密同步',
      description: '一段需要同步到飞牛 NAS 的设定文本',
      greeting: '欢迎回来，主人。',
      source: 'custom',
      lastChattedAt: Date.now(),
    });

    const messages = [
      { id: 'm1', role: 'assistant', content: '欢迎回来，主人。', timestamp: Date.now() - 2000 },
      { id: 'm2', role: 'user', content: '把这段长对话实时加密传到飞牛 NAS！', timestamp: Date.now() - 1000 },
      { id: 'm3', role: 'assistant', content: '已通过 YCY-E2EE-V1 密文信封同步完成。', timestamp: Date.now() },
    ];
    await store.saveSessionAsync(cardId, messages);
    await store.saveChatArchiveAsync(cardId, messages, 'save', '飞牛同步前手动存档');
    worldbooksMod.saveTavernWorldbooks([
      {
        id: 'wb_fnos_1',
        name: '飞牛测试世界书',
        description: '验证世界书同步',
        enabled: true,
        entries: [
          {
            id: 'e1',
            name: '秘密规则',
            keywords: ['飞牛'],
            secondaryKeywords: [],
            content: '这条世界书条目在 NAS 上也是完全加密的。',
            enabled: true,
            priority: 100,
            caseSensitive: false,
          },
        ],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
    ]);

    const config = remoteSync.saveTavernNasSyncConfig({
      enabled: true,
      mode: 'nas_server',
      endpointUrl: srv.baseUrl,
      vaultId: 'fnos_main',
      passphrase,
      realtimeAutoSync: true,
    });

    // Ensure SignInCodeEngine plaintext backup NEVER includes NAS sync passphrase
    const plainBackupJson = await signInMod.SignInCodeEngine.generateCompleteBackup();
    assert.equal(plainBackupJson.includes(passphrase), false);
    assert.equal(plainBackupJson.includes('ycy_tavern_nas_sync_config_v1'), false);

    // 1. Test connection
    const conn = await remoteSync.testNasSyncConnection(config);
    assert.equal(conn.ok, true);

    // 2. Full incremental push
    const push1 = await remoteSync.pushTavernDataToNas({ fullScan: true, configOverride: config });
    assert.equal(push1.ok, true);
    assert.ok(push1.uploaded >= 4, `expected at least 4 uploaded items, got ${push1.uploaded}`);

    // 3. Second push with no changes skips everything
    const push2 = await remoteSync.pushTavernDataToNas({ fullScan: true, configOverride: config });
    assert.equal(push2.ok, true);
    assert.equal(push2.uploaded, 0);

    // 4. Verify API key never leaked into any NAS file (even inside decrypted presets)
    const manifestRes = await fetch(`${srv.baseUrl}/api/v1/manifest`, {
      headers: await syncCrypto.signSyncRequest({
        method: 'GET',
        path: '/api/v1/manifest',
        passphrase,
        vaultId: 'fnos_main',
      }),
    });
    const manifestJson = await manifestRes.json();
    assert.ok(manifestJson.items[`card:${cardId}`]);
    assert.ok(manifestJson.items[`session:${cardId}`]);
    assert.ok(manifestJson.items[`archive:${cardId}`]);
    assert.ok(manifestJson.items['worldbooks:all']);
    assert.ok(manifestJson.items['presets:all']);

    const presetsDisk = await fs.readFile(path.join(srv.dataDir, 'vaults', 'fnos_main', 'items', 'presets', 'all.ycyenc'), 'utf8');
    const decryptedPresets = await syncCrypto.decryptSyncPayload(presetsDisk, passphrase, 'fnos_main');
    assert.equal(JSON.stringify(decryptedPresets).includes('sk-SUPER-SECRET-NEVER-UPLOAD-TO-NAS'), false);

    // 5. Simulate losing local card + chat + archives + worldbooks, then pull from NAS!
    store.deleteCard(cardId);
    worldbooksMod.saveTavernWorldbooks([]);
    assert.equal(store.getCards().some((c) => c.id === cardId), false);
    assert.equal(await store.getSessionAsync(cardId), null);

    const pullRes = await remoteSync.pullTavernDataFromNas('merge', config);
    assert.equal(pullRes.ok, true);
    assert.ok(pullRes.cardsRestored >= 1);
    assert.ok(pullRes.sessionsRestored >= 1);
    assert.ok(pullRes.archivesRestored >= 1);
    assert.ok(pullRes.worldbooksRestored >= 1);

    const restoredCard = store.getCards().find((c) => c.id === cardId);
    assert.ok(restoredCard);
    assert.equal(restoredCard.name, '飞牛加密测试角色');

    const restoredSession = await store.getSessionAsync(cardId);
    assert.ok(restoredSession);
    assert.equal(restoredSession.length, 3);
    assert.equal(restoredSession[1].content, '把这段长对话实时加密传到飞牛 NAS！');

    const restoredArchives = await store.getChatArchivesAsync(cardId);
    assert.equal(restoredArchives.length, 1);
    assert.equal(restoredArchives[0].title, '飞牛同步前手动存档');

    const restoredBooks = worldbooksMod.loadTavernWorldbooks();
    assert.ok(restoredBooks.some((b) => b.id === 'wb_fnos_1'));
  } finally {
    await srv.close();
  }
});

test('Docker Web Console: zero-cleartext challenge login, multi-disk switch + migration, restart persistence, and history rollback', async () => {
  const passphrase = 'WebConsole-MultiDisk-2026!';
  const workspaceRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'ycy-fnos-multidisk-'));
  const configDir = path.join(workspaceRoot, 'config');
  const storageRootsDir = path.join(workspaceRoot, 'storage');
  const disk1 = path.join(storageRootsDir, '盘1-主存储');
  const disk2 = path.join(storageRootsDir, '盘2-备份盘');
  await fs.mkdir(disk1, { recursive: true });
  await fs.mkdir(disk2, { recursive: true });

  const srv1 = await startTempServer(passphrase, {
    dataDir: disk1,
    storageRootsDir,
    configDir,
  });

  try {
    // 1. Web Console HTML serves cleanly
    const htmlRes = await fetch(`${srv1.baseUrl}/`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.ok(html.includes('选择保存磁盘'));

    // 2. Unauthenticated admin overview rejected
    const unauthOverview = await fetch(`${srv1.baseUrl}/admin/api/overview`);
    assert.equal(unauthOverview.status, 401);

    // 3. Challenge-response login (zero cleartext passphrase)
    const chRes = await fetch(`${srv1.baseUrl}/admin/api/challenge`, { method: 'POST', body: '{}' });
    const chJson = await chRes.json();
    assert.equal(chJson.ok, true);

    // Wrong proof rejected
    const badLogin = await fetch(`${srv1.baseUrl}/admin/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ challengeId: chJson.challengeId, proof: '0'.repeat(64) }),
    });
    assert.equal(badLogin.status, 401);

    // Valid proof gets HttpOnly session cookie
    const ch2Json = await (await fetch(`${srv1.baseUrl}/admin/api/challenge`, { method: 'POST', body: '{}' })).json();
    const authKeyHex = deriveServerAuthKeyHex(passphrase);
    const proof = crypto.createHmac('sha256', Buffer.from(authKeyHex, 'hex')).update(ch2Json.challenge, 'utf8').digest('hex');
    const loginRes = await fetch(`${srv1.baseUrl}/admin/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ challengeId: ch2Json.challengeId, proof }),
    });
    assert.equal(loginRes.status, 200);
    const setCookie = loginRes.headers.get('set-cookie') || '';
    assert.ok(setCookie.includes('ycy_admin_session='));
    const cookieHeader = setCookie.split(';')[0];

    // 4. Upload v1 and v2 of a card onto disk1
    for (const ver of ['v1_initial', 'v2_overwritten']) {
      const payload = { id: 'card_migrate', name: `测试角色-${ver}` };
      const envelope = await syncCrypto.encryptSyncPayload(payload, passphrase, 'default');
      const body = JSON.stringify({
        envelope,
        contentHash: syncCrypto.sha256Hex(JSON.stringify(payload)),
        updatedAt: Date.now(),
      });
      const putRes = await fetch(`${srv1.baseUrl}/api/v1/items/card/card_migrate`, {
        method: 'PUT',
        headers: {
          ...(await syncCrypto.signSyncRequest({
            method: 'PUT',
            path: '/api/v1/items/card/card_migrate',
            body,
            passphrase,
            vaultId: 'default',
          })),
          'Content-Type': 'application/json',
        },
        body,
      });
      assert.equal(putRes.status, 200);
    }

    // 5. Overview discovers both disks
    const overviewRes = await fetch(`${srv1.baseUrl}/admin/api/overview`, {
      headers: { Cookie: cookieHeader },
    });
    assert.equal(overviewRes.status, 200);
    const overview = await overviewRes.json();
    assert.equal(overview.disks.length, 2);
    assert.ok(overview.disks.some((d) => d.id === 'mount:盘1-主存储' && d.active));
    assert.ok(overview.disks.some((d) => d.id === 'mount:盘2-备份盘' && d.writable));

    // 6. Path traversal in subdir is rejected
    const badSubdirRes = await fetch(`${srv1.baseUrl}/admin/api/storage/select`, {
      method: 'POST',
      headers: { Cookie: cookieHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({ diskId: 'mount:盘2-备份盘', subdir: '../escape', migrateData: true }),
    });
    assert.equal(badSubdirRes.status, 400);

    // 7. Switch to disk2 with subdir & migrate existing encrypted blobs
    const switchRes = await fetch(`${srv1.baseUrl}/admin/api/storage/select`, {
      method: 'POST',
      headers: { Cookie: cookieHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({ diskId: 'mount:盘2-备份盘', subdir: 'tavern_vault', migrateData: true }),
    });
    assert.equal(switchRes.status, 200);
    const switchJson = await switchRes.json();
    assert.equal(switchJson.ok, true);
    assert.equal(path.resolve(switchJson.activeDataDir), path.resolve(disk2, 'tavern_vault'));
    assert.ok(switchJson.migratedFiles >= 2);

    // Update maxHistoryVersions setting
    const settingsRes = await fetch(`${srv1.baseUrl}/admin/api/settings`, {
      method: 'POST',
      headers: { Cookie: cookieHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({ maxHistoryVersions: 15 }),
    });
    assert.equal(settingsRes.status, 200);

    // 8. List history on migrated disk2 and rollback to v1_initial
    const histRes = await fetch(`${srv1.baseUrl}/admin/api/history?vault=default&kind=card&id=card_migrate`, {
      headers: { Cookie: cookieHeader },
    });
    const histJson = await histRes.json();
    assert.equal(histJson.snapshots.length, 1);

    const restoreRes = await fetch(`${srv1.baseUrl}/admin/api/history/restore`, {
      method: 'POST',
      headers: { Cookie: cookieHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        vault: 'default',
        kind: 'card',
        id: 'card_migrate',
        filename: histJson.snapshots[0].filename,
      }),
    });
    assert.equal(restoreRes.status, 200);

    // Verify client now downloads rolled-back v1_initial from disk2
    const getRes = await fetch(`${srv1.baseUrl}/api/v1/items/card/card_migrate`, {
      headers: await syncCrypto.signSyncRequest({
        method: 'GET',
        path: '/api/v1/items/card/card_migrate',
        passphrase,
        vaultId: 'default',
      }),
    });
    assert.equal(getRes.status, 200);
    const getJson = await getRes.json();
    const decryptedAfterRollback = await syncCrypto.decryptSyncPayload(getJson.envelope, passphrase, 'default');
    assert.equal(decryptedAfterRollback.name, '测试角色-v1_initial');
  } finally {
    await srv1.close();
  }

  // 9. Restart server and verify disk2/tavern_vault + maxHistoryVersions persisted in config/settings.json
  const srv2 = await startTempServer(passphrase, {
    dataDir: disk1,
    storageRootsDir,
    configDir,
  });
  try {
    const pingRes = await fetch(`${srv2.baseUrl}/api/v1/ping`, {
      headers: await syncCrypto.signSyncRequest({
        method: 'GET',
        path: '/api/v1/ping',
        passphrase,
        vaultId: 'default',
      }),
    });
    assert.equal(pingRes.status, 200);
    const pingJson = await pingRes.json();
    assert.equal(path.resolve(pingJson.activeDataDir), path.resolve(disk2, 'tavern_vault'));
    assert.equal(pingJson.maxHistoryVersions, 15);
    assert.equal(pingJson.itemCount, 1);
  } finally {
    await srv2.close();
    await fs.rm(workspaceRoot, { recursive: true, force: true });
  }
});

test('Anti-overwrite shrink guard: accidentally clearing chat on phone NEVER overwrites or deletes NAS backup', async () => {
  const passphrase = 'ShrinkGuard-Protect-2026!';
  const srv = await startTempServer(passphrase);

  try {
    globalThis.localStorage.clear();
    const store = tavernData.TavernStore.getInstance();
    await store.hydrateLargeData();

    const cardId = 'card_protect_chat';
    await store.addCardAsync({
      id: cardId,
      name: '珍贵长剧情角色',
      avatar: '🌙',
      tagline: '防误清保护测试',
      description: '角色卡一直在手机里，只是聊天不小心被清空了',
      greeting: '你好呀，旅人。',
      source: 'custom',
      lastChattedAt: Date.now(),
    });

    const richMessages = [
      { id: 'm1', role: 'assistant', content: '你好呀，旅人。', timestamp: Date.now() - 5000 },
      { id: 'm2', role: 'user', content: '第一轮对话', timestamp: Date.now() - 4000 },
      { id: 'm3', role: 'assistant', content: '第一轮回复', timestamp: Date.now() - 3000 },
      { id: 'm4', role: 'user', content: '第二轮珍贵剧情', timestamp: Date.now() - 2000 },
      { id: 'm5', role: 'assistant', content: '第二轮长篇回复', timestamp: Date.now() - 1000 },
      { id: 'm6', role: 'user', content: '第三轮关键转折', timestamp: Date.now() },
    ];
    await store.saveSessionAsync(cardId, richMessages);

    const config = remoteSync.saveTavernNasSyncConfig({
      enabled: true,
      mode: 'nas_server',
      endpointUrl: srv.baseUrl,
      vaultId: 'guard_vault',
      passphrase,
      realtimeAutoSync: true,
    });

    // 1. 首次同步：6 条消息安全加密落盘到 NAS
    const initialPush = await remoteSync.pushTavernDataToNas({ fullScan: true, configOverride: config });
    assert.equal(initialPush.ok, true);
    assert.ok(initialPush.uploaded >= 2);

    // 2. 场景 A：手机端误点清空会话（角色卡仍在）
    store.clearSession(cardId);
    const pushAfterClear = await remoteSync.pushTavernDataToNas({ fullScan: true, configOverride: config });
    assert.equal(pushAfterClear.ok, true);
    assert.equal(pushAfterClear.deleted, 0);

    // 3. 场景 B：重进角色卡后手机本地重新生成了仅 1 条开场白 -> 客户端防误清拦截
    await store.saveSessionAsync(cardId, [
      { id: 'fresh_greeting', role: 'assistant', content: '你好呀，旅人。', timestamp: Date.now() },
    ]);
    const pushAfterGreeting = await remoteSync.pushTavernDataToNas({ fullScan: true, configOverride: config });
    assert.equal(pushAfterGreeting.ok, true);
    assert.ok(pushAfterGreeting.protectedCount >= 1, 'client guard should protect existing NAS session');

    // 4. 场景 C：即使手机本地同步状态缓存也被清掉（模拟重装 App），直接推送 1 条开场白 -> NAS 服务端同样拦截不覆盖！
    globalThis.localStorage.removeItem(remoteSync.TAVERN_NAS_SYNC_STATE_KEY);
    const pushFromFreshPhone = await remoteSync.pushTavernDataToNas({ fullScan: true, configOverride: config });
    assert.equal(pushFromFreshPhone.ok, true);
    assert.ok(pushFromFreshPhone.protectedCount >= 1, 'server shrink guard should reject empty/greeting overwrite');

    // 5. 场景 D：点「从 NAS 合并恢复」，6 条完整珍贵对话一键秒找回！
    const pullRes = await remoteSync.pullTavernDataFromNas('merge', config);
    assert.equal(pullRes.ok, true);
    assert.equal(pullRes.sessionsRestored, 1);

    const recovered = await store.getSessionAsync(cardId);
    assert.ok(recovered);
    assert.equal(recovered.length, 6);
    assert.equal(recovered[5].content, '第三轮关键转折');
  } finally {
    await srv.close();
  }
});

test('Audit regressions: bare IP auto-http, /admin suffix strip, MAX_HISTORY_VERSIONS=0, explicit_reset clear on pull', async () => {
  // 1. Bare LAN IP auto-prepends http:// and strips /admin or /health suffixes
  assert.equal(remoteSync.normalizeNasEndpointUrl('192.168.1.50:8788', 'nas_server'), 'http://192.168.1.50:8788');
  assert.equal(remoteSync.normalizeNasEndpointUrl('http://192.168.1.50:8788/admin/', 'nas_server'), 'http://192.168.1.50:8788');
  assert.equal(remoteSync.normalizeNasEndpointUrl('http://100.64.0.8:8788/health', 'nas_server'), 'http://100.64.0.8:8788');

  // 2. MAX_HISTORY_VERSIONS=0 is honored instead of falling back to 10
  const passphrase = 'Audit-Regression-2026!';
  const srv = await startTempServer(passphrase, { maxHistoryVersions: 0 });
  try {
    const pingRes = await fetch(`${srv.baseUrl}/api/v1/ping`, {
      headers: await syncCrypto.signSyncRequest({
        method: 'GET',
        path: '/api/v1/ping',
        passphrase,
        vaultId: 'default',
      }),
    });
    const pingJson = await pingRes.json();
    assert.equal(pingJson.maxHistoryVersions, 0);

    // 3. Restoring a session from NAS clears ycy_tavern_explicit_reset_<cardId>
    globalThis.localStorage.clear();
    const store = tavernData.TavernStore.getInstance();
    await store.hydrateLargeData();
    const cardId = 'card_reset_flag_test';
    await store.addCardAsync({
      id: cardId,
      name: '重置标记测试卡',
      avatar: '✨',
      tagline: '验证恢复后清理显式重置标记',
      description: '测试',
      greeting: '你好',
      source: 'custom',
      lastChattedAt: Date.now(),
    });
    await store.saveSessionAsync(cardId, [
      { id: 'm1', role: 'assistant', content: '你好', timestamp: Date.now() - 1000 },
      { id: 'm2', role: 'user', content: '测试消息', timestamp: Date.now() },
    ]);
    const config = remoteSync.saveTavernNasSyncConfig({
      enabled: true,
      mode: 'nas_server',
      endpointUrl: srv.baseUrl,
      vaultId: 'default',
      passphrase,
    });
    await remoteSync.pushTavernDataToNas({ fullScan: true, configOverride: config });

    store.clearSession(cardId);
    globalThis.localStorage.setItem(`ycy_tavern_explicit_reset_${cardId}`, '1');
    const pullRes = await remoteSync.pullTavernDataFromNas('merge', config);
    assert.equal(pullRes.ok, true);
    assert.equal(pullRes.sessionsRestored, 1);
    assert.equal(globalThis.localStorage.getItem(`ycy_tavern_explicit_reset_${cardId}`), null);
  } finally {
    await srv.close();
  }
});

test('Deep audit regressions: malformed peer-container cookies, reserved subdir vaults, empty-disk fullScan re-upload, and mid-upload dirty retention', async () => {
  const passphrase = 'DeepAudit-SecondPass-2026!';
  const workspaceRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'ycy-deep-audit-'));
  const configDir = path.join(workspaceRoot, 'config');
  const storageRootsDir = path.join(workspaceRoot, 'storage');
  const disk1 = path.join(storageRootsDir, '盘1-主存储');
  const disk2 = path.join(storageRootsDir, '盘2-空盘');
  await fs.mkdir(disk1, { recursive: true });
  await fs.mkdir(disk2, { recursive: true });

  const srv = await startTempServer(passphrase, { dataDir: disk1, storageRootsDir, configDir });
  try {
    // 1. Login and send malformed unrelated cookie from another Docker app sharing the same NAS IP
    const chJson = await (await fetch(`${srv.baseUrl}/admin/api/challenge`, { method: 'POST', body: '{}' })).json();
    const authKeyHex = deriveServerAuthKeyHex(passphrase);
    const proof = crypto.createHmac('sha256', Buffer.from(authKeyHex, 'hex')).update(chJson.challenge, 'utf8').digest('hex');
    const loginRes = await fetch(`${srv.baseUrl}/admin/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ challengeId: chJson.challengeId, proof }),
    });
    const sessionCookie = (loginRes.headers.get('set-cookie') || '').split(';')[0];
    const overviewRes = await fetch(`${srv.baseUrl}/admin/api/overview`, {
      headers: { Cookie: `fnos_other_app=broken%ZZvalue; ${sessionCookie}` },
    });
    assert.equal(overviewRes.status, 200);

    // 2. Reserved subdir name 'vaults' is rejected to prevent recursive copy loop
    const badSubdirRes = await fetch(`${srv.baseUrl}/admin/api/storage/select`, {
      method: 'POST',
      headers: { Cookie: sessionCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ diskId: 'mount:盘1-主存储', subdir: 'vaults', migrateData: true }),
    });
    assert.equal(badSubdirRes.status, 400);

    // 3. Push card to disk1 -> switch NAS to empty disk2 WITHOUT migrating -> fullScan re-uploads everything!
    globalThis.localStorage.clear();
    const store = tavernData.TavernStore.getInstance();
    await store.hydrateLargeData();
    const cardId = 'card_empty_disk_reupload';
    await store.addCardAsync({
      id: cardId,
      name: '换空盘重传验证卡',
      avatar: '💾',
      tagline: '验证远端清单实时比对',
      description: '切到空盘后应重新上传',
      greeting: '你好',
      source: 'custom',
      lastChattedAt: Date.now(),
    });
    const config = remoteSync.saveTavernNasSyncConfig({
      enabled: true,
      mode: 'nas_server',
      endpointUrl: srv.baseUrl,
      vaultId: 'default',
      passphrase,
      realtimeAutoSync: false,
    });
    const firstPush = await remoteSync.pushTavernDataToNas({ fullScan: true, configOverride: config });
    assert.equal(firstPush.ok, true);
    assert.ok(firstPush.uploaded >= 1);

    // Switch NAS to empty disk2 without migrating
    const switchRes = await fetch(`${srv.baseUrl}/admin/api/storage/select`, {
      method: 'POST',
      headers: { Cookie: sessionCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ diskId: 'mount:盘2-空盘', subdir: '', migrateData: false }),
    });
    assert.equal(switchRes.status, 200);

    // Tapping fullScan again detects disk2 is empty and re-uploads instead of skipping via stale local hashes!
    const rePush = await remoteSync.pushTavernDataToNas({ fullScan: true, configOverride: config });
    assert.equal(rePush.ok, true);
    assert.ok(rePush.uploaded >= 1, `expected fullScan to re-upload onto empty disk2, got uploaded=${rePush.uploaded}`);

    // 4. Mid-upload new mutation is preserved in pendingKeys rather than wiped when in-flight push finishes
    const card2Id = 'card_mid_upload_new';
    await store.addCardAsync({
      id: card2Id,
      name: '上传中途新改卡',
      avatar: '⚡',
      tagline: '测试并发入队不丢',
      description: '测试',
      greeting: '嗨',
      source: 'custom',
      lastChattedAt: Date.now(),
    });
    remoteSync.queueTavernSyncMutation({ kind: 'card', id: cardId, action: 'upsert' });
    let injectedMidFlight = false;
    remoteSync.setTavernSyncHttpTransport(async (req) => {
      if (!injectedMidFlight && req.method === 'PUT') {
        injectedMidFlight = true;
        remoteSync.queueTavernSyncMutation({ kind: 'card', id: card2Id, action: 'upsert' });
      }
      const res = await fetch(req.url, {
        method: req.method,
        headers: req.headers,
        body: req.method === 'GET' || req.method === 'DELETE' ? undefined : req.body,
      });
      return { status: res.status, text: await res.text() };
    });
    try {
      // Change description (a persisted TavernCharacterCard field) so PUT actually executes
      await store.upsertCardFromSyncAsync({
        ...store.getCards().find((c) => c.id === cardId),
        description: '更新后触发真正 PUT 的新设定',
      });
      await remoteSync.pushTavernDataToNas({ fullScan: false, configOverride: config });
      assert.equal(injectedMidFlight, true, 'expected PUT transport to run and inject mid-flight mutation');
      const postState = remoteSync.loadTavernNasSyncState();
      assert.ok(
        postState.pendingKeys.includes(`card:${card2Id}`),
        `expected mid-upload key card:${card2Id} to remain pending, got ${JSON.stringify(postState.pendingKeys)}`,
      );
    } finally {
      remoteSync.setTavernSyncHttpTransport(null);
    }
  } finally {
    await srv.close();
    await fs.rm(workspaceRoot, { recursive: true, force: true });
  }
});

test('Performance & reliability: large archives use Gzip+WebCrypto (>70% smaller) and auto-retry OkHttp unexpected end of stream', async () => {
  const passphrase = 'Perf-Gzip-Retry-2026!';
  // 1. Large repetitive archive JSON compresses dramatically with gzip
  const largePayload = {
    cardId: 'card_big',
    archives: Array.from({ length: 20 }, (_, i) => ({
      id: `arch_${i}`,
      title: `长剧情存档 ${i}`,
      messages: Array.from({ length: 10 }, (__, j) => ({
        id: `m_${i}_${j}`,
        role: j % 2 === 0 ? 'user' : 'assistant',
        content: '这是一段很长的中文剧情对话记录，用于验证 Gzip 压缩叠加原生 WebCrypto 加密后的体积缩减与无损还原。'.repeat(8),
      })),
    })),
  };
  const rawSize = Buffer.byteLength(JSON.stringify(largePayload), 'utf8');
  const envelope = await syncCrypto.encryptSyncPayload(largePayload, passphrase, 'perf_vault');
  assert.equal(envelope.enc, 'gzip');
  assert.ok(envelope.ct.length < rawSize * 0.25, `expected gzip ciphertext < 25% of raw size (${rawSize}), got ${envelope.ct.length}`);
  const restored = await syncCrypto.decryptSyncPayload(envelope, passphrase, 'perf_vault');
  assert.deepEqual(restored, largePayload);

  // 2. Transient OkHttp "unexpected end of stream" auto-retries with fresh nonce and succeeds
  const srv = await startTempServer(passphrase);
  try {
    globalThis.localStorage.clear();
    const store = tavernData.TavernStore.getInstance();
    await store.hydrateLargeData();
    const cardId = 'card_retry_eof';
    await store.addCardAsync({
      id: cardId,
      name: '断流自动重试验证卡',
      avatar: '🚀',
      description: '超长设定内容'.repeat(400),
      greeting: '你好',
      source: 'custom',
      lastChattedAt: Date.now(),
    });
    const config = remoteSync.saveTavernNasSyncConfig({
      enabled: true,
      mode: 'nas_server',
      endpointUrl: srv.baseUrl,
      vaultId: 'default',
      passphrase,
      realtimeAutoSync: false,
    });
    let putFailuresInjected = 0;
    remoteSync.setTavernSyncHttpTransport(async (req) => {
      if (req.method === 'PUT' && putFailuresInjected < 1) {
        putFailuresInjected += 1;
        throw new Error('unexpected end of stream on com.android.okhttp.Address@34cfa848');
      }
      const res = await fetch(req.url, {
        method: req.method,
        headers: req.headers,
        body: req.method === 'GET' || req.method === 'DELETE' ? undefined : req.body,
      });
      return { status: res.status, text: await res.text() };
    });
    try {
      const pushRes = await remoteSync.pushTavernDataToNas({ fullScan: true, configOverride: config });
      assert.equal(putFailuresInjected, 1);
      assert.equal(pushRes.ok, true);
      assert.equal(pushRes.failed, 0);
      assert.ok(pushRes.uploaded >= 1);
    } finally {
      remoteSync.setTavernSyncHttpTransport(null);
    }
  } finally {
    await srv.close();
  }
});

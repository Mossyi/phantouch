import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const core = (name) => 'src/core/' + name + '.ts';
const tv = (name) => 'src/components/tavern/' + name + '.tsx';
const chat = read(tv('TavernChatTab'));
const diag = read(tv('TavernHardwareDiagCard'));
const dmSource = read(core('deviceManager'));
const memo = new Map();
const load = (name) => {
  if (!memo.has(name)) memo.set(name, build({
    entryPoints: [core(name)], bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'silent',
  }).then((r) => import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].text).toString('base64'))));
  return memo.get(name);
};
const turn = () => new Promise((resolve) => setImmediate(resolve));
function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}
async function manager(fn) {
  const { DeviceManager } = await load('deviceManager');
  const device = new DeviceManager();
  device.simulator.destroy();
  try { return await fn(device); }
  finally {
    device.stopCoyoteStreamLoop();
    device.stopDglabStreamLoop();
    device.stopOpossumStreamLoop();
    device.clearEmsOperations();
    device.clearEnemaOperations();
    device.invalidateScheduledOutputStop('ems');
  }
}
function bleMode(d, category) {
  d.currentMode = 'ble';
  d.currentState.connectionMode = 'ble';
  for (const key of ['ems', 'toy', 'enema', 'sensor']) {
    d.currentState.devices[key].isConnected = key === category;
    d.bleManagers[key].isConnected = () => key === category;
  }
  return d.bleManagers[category];
}

test('#1 delayed compound write cannot send its second packet after a latched emergency', () => manager(async (d) => {
  const ble = bleMode(d, 'enema');
  const first = deferred();
  const entries = [];
  ble.sendPacket = async () => { entries.push('output'); if (entries.length === 1) await first.promise; };
  ble.sendStopPacket = async () => { entries.push('stop'); return { status: 'sent_unconfirmed' }; };
  const request = d.enemaDrain(1);
  await turn();
  await d.latchEmergencyStop();
  first.resolve();
  assert.match(await request, /取消|中止/);
  await turn();
  assert.equal(entries.filter((entry) => entry === 'output').length, 1);
  assert.equal(d.getSafetyConfig().emergencyLock, true);
}));

test('#2 BLE stop timeout is per device and an unrelated transport still attempts its stop', () => manager(async (d) => {
  const ble = bleMode(d, 'toy');
  ble.sendPacket = () => new Promise(() => {});
  const enema = d.bleManagers.enema;
  let called = 0;
  enema.isConnected = () => true;
  enema.sendStopPacket = async () => { called++; return { status: 'sent_unconfirmed' }; };
  d.setHardwareWriteTimeoutMs(200);
  const report = await d.emergencyStopDetailed();
  assert.equal(called, 1);
  assert.equal(report.devices.toy.status, 'failed');
  assert.equal(report.devices.enema.status, 'sent_unconfirmed');
  assert.equal(ble.getLastStopResult().status, 'failed');
  d.updateSafetyConfig({ emergencyLock: false });
  assert.equal(d.getSafetyConfig().emergencyLock, true);
}));

test('#3 unpaired Socket is disconnected and its aggregate result is not a successful stop', () => manager(async (d) => {
  d.currentMode = 'dglab';
  const report = await d.emergencyStopDetailed();
  assert.equal(report.devices.dglab.status, 'disconnected');
  assert.equal(report.ok, false);
  assert.doesNotMatch(report.summary, /已彻底关闭/);
  assert.match(diag, /ok: report\.ok/);
  assert.match(chat, /ok: report\.ok, summary: report\.summary/);
}));

test('#4 Bridge must echo the stop epoch before it is treated as confirmed', async () => {
  const { YCYIMBridgeClient } = await load('bridge/ycyImClient');
  const mock = new YCYIMBridgeClient();
  let echoed, sent;
  mock.fetchJsonWithTimeout = async (_url, init) => {
    sent = JSON.parse(init.body);
    return { response: { ok: true }, data: { success: true, stopConfirmed: true, opEpoch: echoed } };
  };
  echoed = 1;
  assert.equal((await mock.sendEmergencyStop(2)).status, 'sent_unconfirmed');
  assert.equal(sent.opEpoch, 2);
  echoed = 3;
  assert.equal((await mock.sendEmergencyStop(3)).status, 'confirmed');
});

test('#5 stop intention closes the shared round even when the receiver refuses stop', async () => {
  const { makeTavernHardwareTurn } = await load('tavern/tavernHardwareDispatch');
  const state = makeTavernHardwareTurn();
  assert.ok(state.acquire(true));
  assert.equal(state.stopped, true);
  assert.equal(state.acquire(false), false);
  assert.equal(state.allowNativeRetry, false);
  assert.match(chat, /worldbookHardwareRuntime = \{ authorize: authorizeRoundHardware/);
  assert.match(chat, /executeShockTagCommands\(effectiveShockBatch, DeviceManager\.getInstance\(\), authorizeRoundHardware\)/);
});

test('#6 provenance and live role/branch/safety epoch must all still match', async () => {
  const { canDispatchTavernHardware: can } = await load('tavern/tavernHardwareDispatch');
  const origin = { source: 'manual', cardId: 'card', sessionId: 'a', isOOC: false, stopEpoch: 1 };
  const live = { cardId: 'card', sessionId: 'a', authorized: true, immersive: false, stopEpoch: 1 };
  assert.equal(can(origin, live), true);
  for (const source of ['sandbox', 'preview', 'auto_script']) assert.equal(can({ ...origin, source }, live), false);
  assert.equal(can({ ...origin, isOOC: true }, live), false);
  for (const patch of [{ cardId: 'other' }, { sessionId: 'b' }, { authorized: false }, { immersive: true }, { stopEpoch: 2 }]) {
    assert.equal(can(origin, { ...live, ...patch }), false);
  }
  assert.match(chat, /handleSendRef\.current\?\.\(trimmed, false, 'sandbox'\)/);
});

test('#7 setting the pump ceiling to zero cancels an idle but still scheduled pattern', () => manager(async (d) => {
  d.currentState.enema.activePattern = 'test';
  d.currentState.enema.peristalticState = 0;
  d.currentState.enema.waterPumpState = 0;
  const generation = d.enemaOperationGeneration;
  d.updateSafetyConfig({ maxEnemaDurationSec: 0 });
  assert.ok(d.enemaOperationGeneration > generation);
  assert.equal(d.getState().enema.activePattern, null);
  assert.match(await d.playEnemaPattern('test'), /拒绝/);
}));

test('#8 old auxiliary pump must acknowledge idle before new operation is sent', () => manager(async (d) => {
  const ble = bleMode(d, 'enema');
  d.currentState.enema.waterPumpState = 1;
  let writes = 0;
  ble.sendPacket = async () => { writes++; };
  const pending = d.enemaFill(1);
  await turn();
  assert.equal(writes, 2); // stop and status query only
  assert.equal(d.getState().enema.waterPumpState, 1);
  for (const acknowledge of d.enemaIdleWaiters) acknowledge(); // fake idle report
  await pending;
  assert.equal(writes, 3);
}));

test('#9 late pulse cannot install a stale stop timer; stop button is independent of busy', () => manager(async (d) => {
  const ble = bleMode(d, 'ems');
  ble.getEmsProtocolVersion = () => 'v2';
  const first = deferred();
  let calls = 0;
  ble.sendPacket = async () => { if (++calls === 1) await first.promise; };
  const old = d.setEmsStrength('A', 1, 2);
  await turn();
  const newer = d.setEmsStrength('A', 1);
  first.resolve();
  await Promise.all([old, newer]);
  assert.equal(d.scheduledOutputStopTimers.emsA, undefined);
  assert.match(diag, /<button\s+type="button"\s+onClick=\{\(\) => void handleSoftStop\(\)\}/);
}));

test('#10 startup and history-triggered automation are hosted without hardware capabilities', () => {
  const auto = chat.slice(chat.indexOf('const runAutoQuickReplies'), chat.indexOf('const executeSlashInput'));
  assert.match(auto, /trigger = 'startup'/);
  assert.doesNotMatch(auto, /executeHardwareCommand:/);
  assert.match(chat, /'regenerate'\);\s*if \(eco\.automationIds\.length > 0\) void runAutomationQuickReplies/);
});

test('#11 after one actuation attempt a retried LLM client is text-only; audit is written at dispatch', async () => {
  const { makeTavernHardwareTurn } = await load('tavern/tavernHardwareDispatch');
  const state = makeTavernHardwareTurn();
  assert.equal(state.allowNativeRetry, true);
  assert.equal(state.acquire(false), true);
  assert.equal(state.allowNativeRetry, false);
  assert.match(chat, /hardwareTurn\.allowNativeRetry/);
  assert.match(chat, /onHardwareToolResult: \(entry\) => \{\s*nativeActuationLogs\.push\(entry\);\s*recordTavernHardwareAuditLog/);
});

test('#12 tool examples are not actions and malformed inputs fail closed', async () => {
  const { parseShockTagCommands } = await load('tavern/tavernShockTagBridge');
  const example = '<shock>{"tool":"emergency_stop"}</shock>';
  const ticks = String.fromCharCode(96);
  assert.equal(parseShockTagCommands(ticks + example + ticks).length, 0);
  assert.equal(parseShockTagCommands('> ' + example).length, 0);
  assert.equal(parseShockTagCommands(ticks.repeat(3) + '\n' + example + '\n' + ticks.repeat(3)).length, 0);
  assert.equal(parseShockTagCommands(example).length, 1);
  const invalid = (partial) => '<shock>' + JSON.stringify({ tool: 'set_ems_strength', strength: 0, ...partial }) + '</shock>';
  for (const args of [{ channel: 'other' }, { duration_sec: -1 }, { strength: 'NaN' }, { duration_sec: false }]) {
    assert.equal(parseShockTagCommands(invalid(args)).length, 0);
  }
});

test('#13 safety-cap failure keeps V3 output unavailable', () => manager(async (d) => {
  const ble = bleMode(d, 'ems');
  ble.getEmsProtocolVersion = () => 'coyote_v3';
  let writes = 0;
  ble.sendPacket = async () => { writes++; throw Error('fake caps failure'); };
  await assert.rejects(() => d.syncCoyoteV3HardwareLimits(), /fake caps failure/);
  assert.match(await d.setEmsStrength('A', 1), /未同步/);
  assert.equal(writes, 1);
  assert.match(read(core('bluetooth/bleManager')), /buildBFPacket\(0, 0,/);
}));

test('#14 an unsuccessful worldbook action is not considered issued; EMS hold uses only the target channel', () => {
  const book = read(core('tavern/hardwareLorebook'));
  assert.match(book, /result = await dev\.setEmsStrength\(channel, level, hold\)/);
  assert.doesNotMatch(book, /scheduleOutputStop\('ems'/);
  assert.match(book, /return report\(result, stopEpoch === dev\.getEmergencyStopEpoch\(\) && accepted\(result\)\)/);
  assert.match(book, /if \(!issued\) return false;\s*this\.lastTriggeredAt\.set/);
  assert.match(dmSource, /this\.scheduleOutputStop\('ems', holdSeconds, target\)/);
});

test('#15 audit failures are visible while retaining the in-memory entry', async () => {
  const audit = await load('tavern/tavernHardwareAuditLog');
  const saved = globalThis.localStorage;
  globalThis.localStorage = { getItem: () => null, setItem: () => { throw Error('fake quota'); } };
  try {
    audit.recordTavernHardwareAuditLog({ source: 'hardware_lorebook', tool: 'mock', label: '模拟', summary: '拒绝', ok: false });
    assert.equal(audit.isTavernHardwareAuditPersisted(), false);
    assert.equal(audit.loadTavernHardwareAuditLogs()[0].ok, false);
    assert.match(diag, /仅本次会话（未落盘）/);
  } finally {
    if (saved === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = saved;
  }
});

test('#16 diagnostics distinguish Socket pairing and an unconfirmed stop', () => {
  assert.match(diag, /emsOnline = isSocket \? devState\.connectionStatus === 'connected'/);
  assert.match(diag, /socketStopUnconfirmed \? '停止待确认' : emsOnline \? '已配对' : '未配对'/);
  assert.doesNotMatch(chat, /好感/);
  assert.match(chat, /data-tavern-header-actions="slim"/);
  assert.match(chat, /data-composer-row="slim"/);
});
test('#2 a late write downgrades only its device until compensation is confirmed', () => manager(async (d) => {
  const toy = bleMode(d, 'toy');
  const delayed = deferred();
  toy.sendPacket = () => delayed.promise;
  let toyStops = 0;
  toy.sendStopPacket = async () => { toyStops++; return { status: 'confirmed' }; };
  const enema = d.bleManagers.enema;
  enema.isConnected = () => true;
  let enemaStops = 0;
  enema.sendStopPacket = async () => { enemaStops++; return { status: 'confirmed' }; };
  const outstanding = d.enqueueHardwareWrite('toy', () => toy.sendPacket());
  const cancelled = assert.rejects(outstanding, /取消/);
  await turn();
  const stop = await d.emergencyStopDetailed();
  assert.equal(stop.devices.toy.status, 'sent_unconfirmed');
  assert.equal(stop.devices.enema.status, 'confirmed');
  assert.equal(d.getSafetyConfig().emergencyLock, true);

  delayed.resolve();
  await cancelled;
  await turn();
  assert.equal(toyStops, 2);
  assert.equal(enemaStops, 1);
  assert.equal(d.getLastEmergencyStopReport().devices.toy.status, 'confirmed');
  assert.equal(d.getSafetyConfig().emergencyLock, true, '确认后仍需用户主动解锁');
}));

test('#9/#14 the fake clock issues only the current timer and its own channel', (context) => manager(async (d) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const stops = [];
  d.setEmsStrength = async (channel, value) => { stops.push([channel, value]); return 'stopped'; };
  d.scheduleOutputStop('ems', 2, 'A');
  d.scheduleOutputStop('ems', 2, 'B');
  d.invalidateScheduledOutputStop('ems', 'A');
  context.mock.timers.tick(2000);
  assert.deepEqual(stops, [['B', 0]]);
}));

test('#13 V3 stays disabled until an acknowledged cap write resolves', () => manager(async (d) => {
  const ems = bleMode(d, 'ems');
  ems.getEmsProtocolVersion = () => 'coyote_v3';
  const acknowledgement = deferred();
  ems.sendPacket = async (_packet, _svc, _char, _eligible, requiresResponse) => {
    assert.equal(requiresResponse, true);
    return acknowledgement.promise;
  };
  const sync = d.syncCoyoteV3HardwareLimits();
  await turn();
  assert.equal(d.coyoteLimitsReady, false);
  acknowledgement.resolve();
  await sync;
  assert.equal(d.coyoteLimitsReady, true);
}));

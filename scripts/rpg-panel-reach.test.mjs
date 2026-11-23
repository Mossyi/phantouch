import assert from 'node:assert/strict';
import test from 'node:test';
import { Buffer } from 'node:buffer';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

test('旧存档没有 fun 时，转折开关和称号佩戴不会抛错', async () => {
  const entryPoint = fileURLToPath(new URL('../src/core/tavern/tavernRpg.ts', import.meta.url));
  const result = await build({ entryPoints: [entryPoint], bundle: true, format: 'esm', platform: 'node', write: false, logLevel: 'silent' });
  const rpg = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
  const state = rpg.createRpgState('contract', { char: '林夏', user: '学员' });
  delete state.fun;
  const off = rpg.setTensionEnabled(state, false);
  assert.equal(off.fun.tension.enabled, false);
  assert.equal(off.day, state.day);
  assert.equal(off.points, state.points);
  const worn = rpg.equipRpgTitle(off, 'clean_week');
  assert.equal(worn.fun.equipped, null);
  const unlocked = rpg.equipRpgTitle({ ...off, fun: { ...off.fun, unlocked: ['clean_week'] } }, 'clean_week');
  assert.equal(unlocked.fun.equipped, 'clean_week');
});

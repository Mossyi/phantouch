import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('横向滚动区允许左右滑动，不受竖向手势限制', () => {
  const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
  const horizontal = css.slice(css.indexOf('.overflow-x-auto'));
  assert.match(horizontal, /touch-action:\s*pan-x pan-y/);
  assert.equal(css.includes('.overflow-x-auto,\n  [class*="overflow-y-auto"]'), false);
});

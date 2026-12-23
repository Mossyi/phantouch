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

test('Wave 31 #1: Generation config normalizes touchSwipeGestures, doubleTapEditMessage, collapseLongOldMessages', async () => {
  const gen = await loadBundledModule('src/core/tavern/tavernGeneration.ts');

  // Defaults omit true flags (enabled by default unless explicitly false)
  const d = gen.normalizeTavernGenerationConfig({});
  assert.equal(d.touchSwipeGestures, undefined);
  assert.equal(d.doubleTapEditMessage, undefined);
  assert.equal(d.collapseLongOldMessages, undefined);

  // Explicit false flags are preserved
  const off = gen.normalizeTavernGenerationConfig({
    touchSwipeGestures: false,
    doubleTapEditMessage: false,
    collapseLongOldMessages: false,
  });
  assert.equal(off.touchSwipeGestures, false);
  assert.equal(off.doubleTapEditMessage, false);
  assert.equal(off.collapseLongOldMessages, false);
});

test('Wave 31 #2: Slash Command Browser catalog & modal wiring', async () => {
  const slash = await loadBundledModule('src/core/tavern/tavernSlashCommands.ts');
  assert.ok(Array.isArray(slash.TAVERN_SLASH_COMMAND_CATALOG));
  assert.ok(slash.TAVERN_SLASH_COMMAND_CATALOG.length >= 50, 'Slash catalog should expose 50+ commands');
  const categories = new Set(slash.TAVERN_SLASH_COMMAND_CATALOG.map((c) => c.category));
  assert.ok(categories.has('chat') && categories.has('prompt') && categories.has('vars') && categories.has('script'));

  const modalsSrc = fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernChatToolsModals.tsx'), 'utf8')
    + '\n' + fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernReferenceModals.tsx'), 'utf8');
  assert.ok(modalsSrc.includes('export const TavernSlashCommandBrowserModal'), 'Must export TavernSlashCommandBrowserModal');
  assert.ok(modalsSrc.includes('STscript 管道试跑条'), 'Must include interactive pipeline runner bar');
});

test('Wave 31 #3-#6: Slim 4-button mobile header, swipe-to-roll, double-tap edit, long collapse, WaveVisualizer & bundle split', () => {
  const chatSrc = fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernChatTab.tsx'), 'utf8');
  assert.equal(chatSrc.includes('好感'), false, 'TavernChatTab.tsx must never contain 好感');
  assert.ok(chatSrc.includes('data-tavern-header-actions="slim"'), 'Mobile header actions must use slim 4-button layout');
  assert.ok(chatSrc.includes('showHeaderMoreMenu'), 'Secondary header tools must live inside header more popover');
  assert.ok(chatSrc.includes('showSlashBrowserModal'), 'TavernChatTab must wire TavernSlashCommandBrowserModal');
  assert.ok(chatSrc.includes('左滑新抽一条候选回复'), 'Swiping left past final candidate must roll a new swipe');
  assert.ok(chatSrc.includes('onDoubleClickEdit={stableMsgHandlers.onDoubleClickEdit}'), 'Must wire double-tap quick edit');

  const msgSrc = fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernMessageItem.tsx'), 'utf8');
  assert.ok(msgSrc.includes('onDoubleClick='), 'TavernMessageItem must support double-click quick edit');
  assert.ok(msgSrc.includes('data-no-double-tap="true"'), 'Collapse toggle must opt out of double-tap edit');
  assert.match(msgSrc, /messageDepth >= 2 && !searchQuery\.trim\(\) && length > 1200/);
  assert.match(msgSrc, /wrapProse=\{wrapOldProse\}/, 'Immersive prose must share the old-message fold');
  assert.ok(msgSrc.includes('swipeOffsetX'), 'TavernMessageItem must render live horizontal swipe feedback');

  const diagSrc = fs.readFileSync(path.resolve(ROOT, 'src/components/tavern/TavernHardwareDiagCard.tsx'), 'utf8');
  assert.ok(diagSrc.includes('data-hardware-wave-visualizer="true"'), 'TavernHardwareDiagCard must embed live WaveVisualizer');
  assert.ok(diagSrc.includes('waveCanvasRef'), 'WaveVisualizer must render dual-channel oscilloscope canvas');

  const viteSrc = fs.readFileSync(path.resolve(ROOT, 'vite.config.ts'), 'utf8');
  assert.ok(viteSrc.includes('tavern-media-ext'), 'vite.config.ts must split tavern-media-ext chunk');
  assert.ok(viteSrc.includes('tavern-features-ext'), 'vite.config.ts must split tavern-features-ext chunk');
});

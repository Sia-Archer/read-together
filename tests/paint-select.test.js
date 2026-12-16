const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '../web/reader.html'), 'utf8');
const code = html.slice(html.indexOf('const PAINT_HOLD_MS'), html.indexOf('function bindPaintGestures()'));
const pending = html.slice(html.indexOf('function pendingFromParagraph('), html.indexOf('function pendingFromNativeSelection()'));

function paintContext(caretAt) {
  const shown = [];
  const ctx = {
    R: { ch: 0, chapters: [{ title: '第一章', paragraphs: ['一二三四五六七八九十', '下一段'] }], pendingSel: null, suppressReaderClickUntil: 0 },
    PaintSelect: { enabled: false, timer: 0, active: true, paraIdx: 0, anchorOff: 4, focusOff: 4, range: null },
    rFlow: { classList: { add() {}, remove() {} }, querySelector: () => ({}) },
    document: {
      createRange: () => ({ setStart() {}, setEnd() {} }),
      createTreeWalker: () => ({ nextNode: () => null }),
      caretRangeFromPoint: (x) => caretAt(x),
    },
    NodeFilter: { SHOW_TEXT: 4 },
    selectionTools: { classList: { add: (name) => shown.push(name) } },
    clamp: (value, min, max) => Math.min(max, Math.max(min, value)),
    pointInParagraph: (node) => node,
    positionSelectionTools() {},
    clearNativeSelection() { ctx.cleared = true; },
    makeSelectionClientId: () => 'client',
    clearTimeout() {}, Date, Math,
  };
  vm.createContext(ctx);
  vm.runInContext(pending + code, ctx);
  ctx.shown = shown;
  return ctx;
}

const caret = (paraIdx, off) => ({ startContainer: { paraIdx, off }, startOffset: off });

test('dragging forward paints from the held character to the finger', () => {
  const ctx = paintContext(() => caret(0, 8));
  ctx.movePaintFocus(1, 1);
  ctx.finishPaint();
  assert.equal(ctx.R.pendingSel.quote, '五六七八');
  assert.deepEqual([ctx.R.pendingSel.startOff, ctx.R.pendingSel.endOff], [4, 8]);
  assert.deepEqual(ctx.shown, ['show']);
});

test('dragging backward keeps the held character painted', () => {
  const ctx = paintContext(() => caret(0, 1));
  ctx.movePaintFocus(1, 1);
  ctx.finishPaint();
  assert.equal(ctx.R.pendingSel.quote, '二三四五');
});

test('a long press without moving paints one character', () => {
  const ctx = paintContext(() => caret(0, 4));
  ctx.finishPaint();
  assert.equal(ctx.R.pendingSel.quote, '五');
});

test('leaving the paragraph stops at its edge instead of crossing it', () => {
  const ctx = paintContext(() => caret(1, 2));
  ctx.movePaintFocus(1, 1);
  ctx.finishPaint();
  assert.equal(ctx.R.pendingSel.quote, '五六七八九十');
  assert.equal(ctx.R.pendingSel.paraIdx, 0);
});

test('touch mode is independent of hover and CSS highlight support', () => {
  assert.match(html, /enabled: matchMedia\('\(pointer: coarse\)'\)\.matches/);
  assert.match(html, /:root\.paint-select \.reader-flow, :root\.paint-select \.reader-flow \* \{\s*-webkit-touch-callout: none; -webkit-user-select: none; user-select: none;/);
  assert.match(html, /::highlight\(books-paint\) \{ background-color: color-mix\(in srgb, var\(--human\) 30%, transparent\); \}/);
});

test('first real touch overrides desktop media hints, a short tap still clicks once and a mouse restores selection', () => {
  const events = {}, clicks = [];
  const ctx = paintContext(() => caret(0, 4));
  ctx.PaintSelect.active = false;
  ctx.rViewport = { addEventListener(type, fn) { events[type] = fn; } };
  ctx.rFlow.addEventListener = () => {};
  ctx.document.querySelector = () => null;
  ctx.document.documentElement = { classList: { toggle() {} } };
  ctx.setTimeout = () => 1;
  ctx.MouseEvent = class { constructor(type, init) { this.clientX = init.clientX; } };
  vm.runInContext(html.slice(html.indexOf('function setPaintMode('), html.indexOf('const SET_KEY =')) +
    html.slice(html.indexOf('function bindPaintGestures()'), html.indexOf('function positionPaintHandles(')), ctx);
  const touch = { identifier: 4, clientX: 300, clientY: 50 };
  const start = { touches: [touch], cancelable: true, preventDefault() { this.defaultPrevented = true; },
    target: { dispatchEvent(event) { clicks.push(event.clientX); } } };
  events.touchstart(start);
  assert.equal(start.defaultPrevented, true);
  assert.equal(ctx.PaintSelect.enabled, true);
  events.touchend({ changedTouches: [touch], touches: [] });
  events.touchstart(start);
  events.touchcancel();
  assert.deepEqual(clicks, [300]);
  events.pointerdown({ pointerType: 'mouse' });
  assert.equal(ctx.PaintSelect.enabled, false);
});

test('reader uses character rectangles if both caret APIs are missing', () => {
  const ctx = paintContext(() => null);
  const para = { dataset: { i: '3' } };
  ctx.document.elementFromPoint = () => ({ closest: () => para });
  ctx.rFlow.contains = element => element === para;
  ctx.document.createTreeWalker = () => {
    let text = { length: 8 };
    return { nextNode() { const node = text; text = null; return node; } };
  };
  ctx.document.createRange = () => ({
    setStart(node, off) { this.from = off; }, setEnd(node, off) { this.to = off; },
    getClientRects() { return [{ left: this.from * 16, right: this.to * 16, width: 16, top: 0, bottom: 20 }]; },
  });
  assert.equal(ctx.caretPointAt(66, 10).off, 4);
  assert.equal(ctx.caretPointAt(78, 10).off, 5);
});

test('each handle updates the same paragraph and cannot cross the opposite end', () => {
  const ctx = paintContext(() => caret(0, 7));
  vm.runInContext(html.slice(html.indexOf('function adjustPaintBoundary('), html.indexOf('function bindPaintHandle(')), ctx);
  ctx.movePaintFocus(0, 0);
  ctx.finishPaint();
  ctx.adjustPaintBoundary(true, 1);
  ctx.adjustPaintBoundary(false, 9);
  assert.equal(ctx.R.pendingSel.quote, '二三四五六七八九');
  ctx.adjustPaintBoundary(false, 0);
  assert.equal(ctx.R.pendingSel.quote, '二');
  ctx.adjustPaintBoundary(false, 999);
  ctx.adjustPaintBoundary(true, 999);
  assert.equal(ctx.R.pendingSel.quote, '十');
});

test('a handle inside a combined emoji keeps the whole character', () => {
  const ctx = paintContext(() => caret(0, 0));
  const text = '甲👩‍💻乙';
  const [start, end] = ctx.wholeCharacters(text, 2, 3);
  assert.equal(text.slice(start, end), '👩‍💻');
});

test('copy writes only the adjusted quote, and a denial leaves it selected', async () => {
  const writes = [];
  const ctx = paintContext(() => caret(0, 7));
  ctx.movePaintFocus(0, 0);
  ctx.finishPaint();
  ctx.navigator = { clipboard: { writeText(text) { writes.push(text); } } };
  ctx.toast = message => { ctx.message = message; };
  vm.runInContext(html.slice(html.indexOf('async function copyPendingSelection('), html.indexOf("document.getElementById('selection-copy').addEventListener")), ctx);
  await ctx.copyPendingSelection();
  assert.deepEqual(writes, ['五六七']);
  assert.equal(ctx.cleared, true);
  ctx.cleared = false;
  ctx.navigator.clipboard = undefined;
  ctx.document.createElement = () => ({ style: {}, select() {}, setSelectionRange() {}, remove() {} });
  ctx.document.body = { appendChild() {} };
  ctx.document.execCommand = () => false;
  await ctx.copyPendingSelection();
  assert.equal(ctx.cleared, false);
  assert.match(ctx.message, /复制失败/);
});

const translation = {};
vm.runInNewContext(html.slice(html.indexOf('function initialLanguages('), html.indexOf('const translationSheet =')), translation);
const pair = { sourceLanguage: 'en', targetLanguage: 'zh' };

test('translation offers editable language defaults based only on the selected text', () => {
  for (const [text, expected] of [['小花', 'zh,en'], ['The sun', 'en,zh'], ['こんばんは', 'ja,zh'], ['안녕', 'ko,zh']]) {
    assert.equal(translation.initialLanguages(text).join(','), expected);
  }
});

test('unavailable browser, same language and download prompt do not create a translator', async () => {
  const { signal } = new AbortController();
  const api = { create: () => assert.fail('unexpected translation'), availability: async () => 'unavailable' };
  const check = async (provider, langs = pair) => (await translation.translateLocally(provider, langs, 'test', signal, false)).state;
  assert.equal(await check(undefined), 'missing');
  assert.equal(await check(api, { ...pair, targetLanguage: 'en' }), 'same');
  assert.equal(await check(api), 'unavailable');
  api.availability = async () => 'downloadable';
  assert.equal(await check(api), 'confirm');
});

test('browser receives just the quote and releases its language resources even on error', async () => {
  const { signal } = new AbortController();
  let releases = 0;
  const api = {
    availability: async () => 'available',
    create: async options => {
      assert.equal(options.signal, signal);
      assert.equal(options.sourceLanguage, 'en');
      return {
        translate: async text => {
          if (text === 'bad') throw Error('translation failed');
          assert.equal(text, 'spring');
          return '春天';
        },
        destroy() { releases++; },
      };
    },
  };
  assert.equal((await translation.translateLocally(api, pair, 'spring', signal, false)).result, '春天');
  await assert.rejects(translation.translateLocally(api, pair, 'bad', signal, true), /translation failed/);
  assert.equal(releases, 2);
});

test('closing the sheet cancels work even if the browser resolves creation late', async () => {
  const task = new AbortController();
  let released = false;
  const api = {
    availability: async () => 'available',
    create: async () => {
      task.abort();
      return { translate() { assert.fail('stale selection'); }, destroy() { released = true; } };
    },
  };
  await translation.translateLocally(api, pair, 'test', task.signal, true);
  assert.ok(released);
});

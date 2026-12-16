'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '../web/reader.html'), 'utf8');
function section(start, end) {
  const from = html.indexOf(start);
  const to = html.indexOf(end, from);
  assert.ok(from >= 0 && to > from, start);
  return html.slice(from, to);
}

function target() {
  const handlers = {};
  return {
    addEventListener(type, handler) { handlers[type] = handler; },
    emit(type, props = {}) { handlers[type]({ preventDefault() {}, ...props }); },
    getBoundingClientRect: () => ({ left: 10, right: 90, top: 10, bottom: 50 }),
  };
}

function setup() {
  const write = target();
  const share = target();
  const sheetMask = target();
  const classes = new Set();
  const sheet = { dataset: {}, classList: {
    contains: name => classes.has(name),
    add: name => classes.add(name),
    remove: name => classes.delete(name),
  } };
  sheetMask.classList = sheet.classList;
  const frames = [];
  const calls = [];
  const ctx = {
    sheet, sheetMask, reader: target(), exitReader() { calls.push('exit'); },
    window: { ...target(), innerWidth: 375, innerHeight: 812 },
    document: {
      ...target(), querySelectorAll: () => [sheet],
      getElementById: (id) => ({ 'selection-write': write, 'selection-share': share })[id],
    },
    R: { pendingSel: { chapter: 0 }, chapters: [], layoutWidth: 375, layoutHeight: 812 },
    clearNativeSelection({ keepPending } = {}) { if (!keepPending) ctx.R.pendingSel = null; },
    openSheet(mode) { calls.push(mode); sheet.classList.add('open'); },
    savePendingSelection() { calls.push('share'); return null; },
    stopDetailPolling() {},
    requestAnimationFrame(fn) { frames.push(fn); },
    relayout() { calls.push('layout'); },
  };
  vm.runInNewContext([
    section("reader.addEventListener('click',", '/* ── 选字划线'),
    section('let selectionTap =', '/* ── 横滑翻页'),
    section('function closeSheet()', 'function mergeDetailComment('),
    section('let resizeDeferred =', '/* ── 工具条'),
  ].join('\n'), ctx);
  return { ...ctx, calls, write, share, flush: () => frames.splice(0).forEach(fn => fn()) };
}

const finger = { identifier: 7, clientX: 40, clientY: 30 };
const click = { detail: 1, clientX: 40, clientY: 30 };
function tap(button, end = finger) {
  button.emit('touchstart', { touches: [finger] });
  button.emit('touchend', { changedTouches: [end], touches: [] });
}

test('touch opens one annotation and a retargeted click cannot dismiss it', () => {
  const { write, calls, sheetMask, sheet, document, reader } = setup();
  tap(write);
  write.emit('click', click);
  sheetMask.emit('click', click);
  const back = { target: { closest: selector => selector === '#r-back' }, detail: 0 };
  reader.emit('click', back);
  assert.deepEqual(calls, ['create']);
  assert.ok(sheet.classList.contains('open'));
  document.emit('touchstart');
  sheetMask.emit('click', click);
  assert.ok(!sheet.classList.contains('open'));
  reader.emit('click', back);
  assert.deepEqual(calls, ['create', 'exit']);
});

test('release outside, cancellation, keyboard and fresh pointer input remain distinct', () => {
  const { share, calls, document } = setup();
  tap(share, { ...finger, clientX: 95 });
  share.emit('touchstart', { touches: [finger] });
  share.emit('touchcancel');
  share.emit('touchend', { changedTouches: [finger], touches: [] });
  assert.deepEqual(calls, []);
  tap(share);
  share.emit('click', click);
  assert.deepEqual(calls, ['share']);
  share.emit('click', { ...click, detail: 0 });
  document.emit('pointerdown');
  share.emit('click', click);
  assert.deepEqual(calls, ['share', 'share', 'share']);
});

test('temporary keyboard resize preserves the selection without reflow on close', () => {
  const { write, window, calls, R, closeSheet, flush } = setup();
  tap(write);
  window.innerHeight = 480;
  window.emit('resize');
  assert.ok(R.pendingSel);
  window.innerHeight = 812;
  window.emit('resize');
  closeSheet();
  flush();
  assert.deepEqual(calls, ['create']);
});

test('rotation waits until close, height-only changes still repaginate', () => {
  const { write, window, calls, closeSheet, flush } = setup();
  window.innerHeight = 700;
  window.emit('resize');
  tap(write);
  window.innerWidth = 812;
  window.innerHeight = 375;
  window.emit('resize');
  window.emit('resize');
  assert.deepEqual(calls, ['layout', 'create']);
  closeSheet();
  flush();
  assert.deepEqual(calls, ['layout', 'create', 'layout']);
});

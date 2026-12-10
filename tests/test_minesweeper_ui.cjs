const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const E = require('../static/js/minesweeper-engine.js');

class Element {
  constructor() {
    this.children = []; this.dataset = {}; this.listeners = {};
    this.style = {setProperty() {}};
  }
  append(child) { this.children.push(child); }
  replaceChildren() { this.children = []; }
  setAttribute() {}
  setCustomValidity() {}
  addEventListener(type, handler) { this.listeners[type] = handler; }
  closest(selector) { return selector === '[data-index]' && this.dataset.index !== undefined ? this : null; }
  getClientRects() { return [{}]; }
}

function launch() {
  const elements = new Map(Array.from(fs.readFileSync(path.join(__dirname, '../templates/partials/minesweeper.html'), 'utf8').matchAll(/id="([^"]+)"/g), m => [m[1], new Element()]));
  let saved = JSON.stringify({state: E.create(9, 9, 10), elapsed: 0});
  let now = 0, pending = null;
  const context = {
    window: {Minesweeper: E, addEventListener() {}},
    document: {hidden: false, getElementById: id => elements.get(id), createElement: () => new Element(), addEventListener() {}},
    localStorage: {getItem: () => saved, setItem: (_, value) => saved = value},
    performance: {now: () => now}, setInterval() {},
    setTimeout: callback => { pending = callback; return 1; }, clearTimeout: () => { pending = null; },
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../static/js/minesweeper.js'), 'utf8'), context);
  const grid = elements.get('ms-grid'), cell = grid.children[0].children[0];
  const event = {target: cell, pointerType: 'touch', clientX: 0, clientY: 0, preventDefault() {}};
  return {
    fire: (type, extra = {}) => grid.listeners[type]({...event, ...extra}),
    hold: () => { now += 500; const callback = pending; pending = null; if (callback) callback(); },
    snapshot: () => JSON.parse(saved),
  };
}

test('touch hold followed by native context menu and click places one flag', () => {
  const ui = launch();
  ui.fire('pointerdown'); ui.hold(); ui.fire('contextmenu'); ui.fire('pointerup'); ui.fire('click');
  assert.equal(ui.snapshot().state.cells[0].flagged, true);
  assert.equal(ui.snapshot().state.status, 'ready');
});

test('native touch context menu before the hold timer places one flag', () => {
  const ui = launch();
  ui.fire('pointerdown'); ui.fire('contextmenu'); ui.hold(); ui.fire('pointerup'); ui.fire('click');
  assert.equal(ui.snapshot().state.cells[0].flagged, true);
  assert.equal(ui.snapshot().state.status, 'ready');
});

test('mouse context menus place and remove flags', () => {
  const ui = launch();
  ui.fire('contextmenu', {pointerType: 'mouse'});
  assert.equal(ui.snapshot().state.cells[0].flagged, true);
  ui.fire('contextmenu', {pointerType: 'mouse'});
  assert.equal(ui.snapshot().state.cells[0].flagged, false);
});

test('dragging on touch cancels hold to allow scrolling', () => {
  const ui = launch();
  ui.fire('pointerdown'); ui.fire('pointermove', {clientX: 20}); ui.hold(); ui.fire('pointerup');
  assert.equal(ui.snapshot().state.cells[0].flagged, false);
});

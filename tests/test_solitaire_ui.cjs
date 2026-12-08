const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const E = require('../static/js/solitaire-engine.js');
const S = require('../static/js/solitaire-stats.js');
const L = require('../static/js/solitaire-layout.js');

// A small DOM harness exercises the real UI event handlers and saved-game startup.
class Element {
  constructor() {
    this.children = []; this.dataset = {}; this.style = {setProperty() {}};
    this.listeners = {}; this.className = ''; this.clientWidth = 1000;
    this.classList = {
      add: name => this.classList.toggle(name, true),
      contains: name => this.className.split(' ').includes(name),
      toggle: (name, force) => {
        const active = force === undefined ? !this.classList.contains(name) : force;
        this.className = this.className.split(' ').filter(x => x && x !== name).concat(active ? [name] : []).join(' ');
        return active;
      },
    };
  }
  setAttribute() {}
  append(...children) { for (const child of children) { child.parent = this; this.children.push(child); } }
  replaceChildren(...children) { this.children.forEach(c => c.parent = null); this.children = []; this.append(...children); }
  addEventListener(name, handler) { this.listeners[name] = handler; }
  matches(selector) {
    if (selector === '[data-ref]') return !!this.dataset.ref;
    if (selector === '[data-stock]') return !!this.dataset.stock;
    if (selector === '[data-destination]') return !!this.dataset.destination;
    return selector.startsWith('.') && this.classList.contains(selector.slice(1));
  }
  closest(selector) { return this.matches(selector) ? this : this.parent?.closest(selector) || null; }
  querySelectorAll(selector) {
    const parts = selector.split(' '), last = parts.pop();
    return this.children.flatMap(child => [child, ...child.querySelectorAll('*')]).filter(child =>
      (selector === '*' || child.matches(last)) && (!parts.length || child.parent?.closest(parts[0])));
  }
  getClientRects() { return [{}]; }
  getBoundingClientRect() { return {top: 200}; }
}
function launch() {
  const state = E.deal();
  const cards = [state.stock, ...state.tableau].flat();
  const ace = cards.find(c => c.suit === 'clubs' && c.rank === 1);
  state.stock = cards.filter(c => c !== ace).map(c => ({...c, up: false}));
  state.tableau = [[{...ace, up: true}], [], [], [], [], [], []];
  assert.ok(E.valid(state));
  const elements = new Map(Array.from(fs.readFileSync('templates/partials/solitaire.html', 'utf8').matchAll(/id="([^"]+)"/g), m => [m[1], new Element()]));
  const root = elements.get('solitaire'), board = elements.get('sol-board'); root.append(board);
  let saved = JSON.stringify({state, undo: []});
  const frames = [];
  const window = {Solitaire: E, SolitaireStats: S, SolitaireLayout: L, innerHeight: 800, addEventListener() {}};
  const context = {
    window, document: {hidden: false, body: new Element(), getElementById: id => elements.get(id), createElement: () => new Element(), addEventListener() {}},
    localStorage: {getItem: () => saved, setItem: (_, value) => saved = value},
    performance: {now: () => 0}, requestAnimationFrame: callback => { frames.push(callback); return frames.length; }, cancelAnimationFrame() {},
    ResizeObserver: class {observe() {}}, MutationObserver: class {observe() {}}, setInterval() {},
  };
  vm.runInNewContext(fs.readFileSync('static/js/solitaire.js', 'utf8'), context);
  frames.forEach(callback => callback());
  const card = board.querySelectorAll('[data-ref]')[0];
  return {board, card, snapshot: () => JSON.parse(saved)};
}
test('UI starts with a saved deal and first click keeps the card available to double-click', () => {
  const {board, card} = launch();
  assert.ok(card); board.listeners.click({target: card, detail: 1});
  assert.ok(card.classList.contains('is-selected'));
  assert.equal(card.classList.contains('is-dragging'), false);
  assert.ok(board.querySelectorAll('[data-ref]').includes(card));
});
test('two clicks send an Ace to a foundation exactly once', () => {
  const {board, card, snapshot} = launch();
  board.listeners.click({target: card, detail: 1});
  board.listeners.click({target: card, detail: 2});
  assert.equal(snapshot().state.foundations[0][0].rank, 1);
  assert.equal(snapshot().state.moves, 1);
  assert.equal(snapshot().state.tableau[0].length, 0);
});
test('native double-click handler sends a card to a foundation', () => {
  const {board, card, snapshot} = launch();
  board.listeners.dblclick({target: card, preventDefault() {}});
  assert.equal(snapshot().state.foundations[0].length, 1);
  assert.equal(snapshot().state.moves, 1);
});

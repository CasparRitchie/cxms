/* Klondike rules, independent of the page so saved games and moves can be tested. */
(function (root) {
  'use strict';
  const suits = ['clubs', 'diamonds', 'spades', 'hearts'];
  const colour = c => ['diamonds', 'hearts'].includes(c.suit) ? 'red' : 'black';
  const clone = s => JSON.parse(JSON.stringify(s));
  function deal(draw = 3, random = Math.random) {
    const deck = suits.flatMap(suit => Array.from({length: 13}, (_, i) => ({suit, rank: i + 1, up: false})));
    for (let i = 51; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    const tableau = Array.from({length: 7}, (_, i) => {
      const pile = deck.splice(0, i + 1); pile[i].up = true; return pile;
    });
    return {version: 1, stock: deck, waste: [], foundations: [[], [], [], []], tableau, draw, moves: 0};
  }
  function valid(s) {
    if (!s || s.version !== 1 || ![1, 3].includes(s.draw) || !Number.isInteger(s.moves) || s.moves < 0 ||
        !Array.isArray(s.stock) || !Array.isArray(s.waste) || !Array.isArray(s.tableau) || s.tableau.length !== 7 ||
        !Array.isArray(s.foundations) || s.foundations.length !== 4) return false;
    const piles = [s.stock, s.waste, ...s.tableau, ...s.foundations];
    if (!piles.every(Array.isArray)) return false;
    const cards = piles.flat();
    if (cards.length !== 52 || !cards.every(c => c && suits.includes(c.suit) && Number.isInteger(c.rank) && c.rank >= 1 && c.rank <= 13 && typeof c.up === 'boolean')) return false;
    if (new Set(cards.map(c => c.suit + c.rank)).size !== 52) return false;
    return s.stock.every(c => !c.up) && s.waste.every(c => c.up) &&
      s.foundations.every(p => p.every((c, i) => c.up && c.rank === i + 1 && c.suit === p[0].suit)) &&
      s.tableau.every(p => (!p.length || p[p.length - 1].up) && p.every((c, i) => i === 0 || !p[i - 1].up || (c.up && p[i - 1].rank === c.rank + 1 && colour(p[i - 1]) !== colour(c))));
  }
  function drawCards(s) {
    if (!s.stock.length && !s.waste.length) return false;
    if (!s.stock.length) { s.stock = s.waste.reverse(); s.stock.forEach(c => c.up = false); s.waste = []; }
    else for (let i = 0, n = Math.min(s.draw, s.stock.length); i < n; i++) {
      const c = s.stock.pop(); c.up = true; s.waste.push(c);
    }
    s.moves++; return true;
  }
  function pile(s, ref) { return ref.type === 'waste' ? s.waste : ['tableau', 'foundations'].includes(ref.type) ? s[ref.type][ref.pile] : null; }
  function move(s, from, to) {
    const source = pile(s, from), target = pile(s, to);
    if (!source || !target || source === target || !['tableau', 'foundations'].includes(to.type)) return false;
    const index = from.type === 'tableau' ? from.index : source.length - 1;
    if (!Number.isInteger(index) || index < 0 || index >= source.length) return false;
    const cards = source.slice(index), c = cards[0], top = target[target.length - 1];
    if (!cards.every(c => c.up)) return false;
    if (to.type === 'foundations') {
      if (cards.length !== 1 || (top ? c.suit !== top.suit || c.rank !== top.rank + 1 : c.rank !== 1)) return false;
    } else {
      if (top ? !top.up || colour(top) === colour(c) || top.rank !== c.rank + 1 : c.rank !== 13) return false;
      if (!cards.every((card, i) => !i || (cards[i - 1].rank === card.rank + 1 && colour(cards[i - 1]) !== colour(card)))) return false;
    }
    target.push(...source.splice(index));
    if (source.length && from.type === 'tableau') source[source.length - 1].up = true;
    s.moves++; return true;
  }
  const won = s => s.foundations.every(p => p.length === 13);
  const canFinish = s => !won(s) && s.tableau.every(p => p.every(c => c.up));
  function finish(s) {
    if (!canFinish(s)) return false;
    const cards = [s.stock, s.waste, ...s.tableau, ...s.foundations].flat();
    s.foundations = suits.map(suit => cards.filter(c => c.suit === suit).sort((a, b) => a.rank - b.rank).map(c => ({...c, up: true})));
    s.stock = []; s.waste = []; s.tableau = Array.from({length: 7}, () => []); s.moves++; return true;
  }
  const api = {suits, colour, clone, deal, valid, drawCards, move, won, canFinish, finish};
  if (typeof module !== 'undefined') module.exports = api;
  else root.Solitaire = api;
})(typeof window !== 'undefined' ? window : globalThis);

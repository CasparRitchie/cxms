const {test} = require('node:test');
const assert = require('node:assert/strict');
const E = require('../static/js/solitaire-engine.js');
const c = (rank, suit = 'clubs', up = true) => ({rank, suit, up});
const empty = () => ({version: 1, tableau: Array.from({length: 7}, () => []), stock: [], waste: [], foundations: [[], [], [], []], draw: 3, moves: 0});
test('deals 52 unique cards, seven columns and 24 stock cards', () => {
  for (let i = 0; i < 100; i++) {
    const s = E.deal(); assert.ok(E.valid(s)); assert.equal(s.stock.length, 24);
    assert.deepEqual(s.tableau.map(p => p.length), [1,2,3,4,5,6,7]);
    assert.equal(s.tableau.flat().filter(c => c.up).length, 7);
  }
});
test('draw-three, partial final draw and recycling preserve order', () => {
  const s = empty(); s.stock = [c(1,'clubs',false), c(2,'clubs',false), c(3,'clubs',false), c(4,'clubs',false)];
  E.drawCards(s); assert.deepEqual(s.waste.map(c => c.rank), [4,3,2]);
  E.drawCards(s); assert.deepEqual(s.waste.map(c => c.rank), [4,3,2,1]);
  E.drawCards(s); assert.equal(s.waste.length, 0); assert.ok(s.stock.every(c => !c.up));
  E.drawCards(s); assert.deepEqual(s.waste.map(c => c.rank), [4,3,2]);
});
test('draw-one reveals only one card', () => { const s = E.deal(1); E.drawCards(s); assert.equal(s.stock.length, 23); assert.equal(s.waste.length, 1); assert.ok(E.valid(s)); });
test('tableau moves alternate colour, move sequences and reveal hidden cards', () => {
  const s = empty(); s.tableau[0] = [c(9,'clubs',false), c(7,'hearts'), c(6)]; s.tableau[1] = [c(8)];
  assert.ok(E.move(s, {type:'tableau',pile:0,index:1}, {type:'tableau',pile:1}));
  assert.equal(s.tableau[0][0].up,true); assert.equal(s.tableau[1].length,3);
  assert.equal(E.move(s, {type:'tableau',pile:1,index:1}, {type:'tableau',pile:2}),false);
});
test('rejects same colour, hidden cards and invalid sequences', () => {
  const s = empty(); s.tableau[0]=[c(7),c(6,'spades')]; s.tableau[1]=[c(8,'hearts')];
  assert.equal(E.move(s,{type:'tableau',pile:0,index:0},{type:'tableau',pile:1}),false);
  s.tableau[0]=[c(7,'hearts')]; assert.equal(E.move(s,{type:'tableau',pile:0,index:0},{type:'tableau',pile:1}),false);
  s.tableau[0]=[c(7,'clubs',false)]; assert.equal(E.move(s,{type:'tableau',pile:0,index:0},{type:'tableau',pile:1}),false);
});
test('only Kings go into empty columns; foundations build from Ace by suit', () => {
  const s = empty(); s.waste=[c(12)]; assert.equal(E.move(s,{type:'waste'},{type:'tableau',pile:0}),false);
  s.waste=[c(13)]; assert.ok(E.move(s,{type:'waste'},{type:'tableau',pile:0}));
  s.waste=[c(2)]; assert.equal(E.move(s,{type:'waste'},{type:'foundations',pile:0}),false);
  s.waste=[c(1)]; assert.ok(E.move(s,{type:'waste'},{type:'foundations',pile:0}));
  s.waste=[c(2,'hearts')]; assert.equal(E.move(s,{type:'waste'},{type:'foundations',pile:0}),false);
  s.waste=[c(2)]; assert.ok(E.move(s,{type:'waste'},{type:'foundations',pile:0}));
});
test('Finish waits for hidden tableau cards and completes all 52 cards', () => {
  const s=E.deal(); assert.equal(E.canFinish(s),false); assert.equal(E.finish(s),false);
  const before=E.clone(s); s.waste=s.tableau.flat().map(c=>({...c,up:true})); s.tableau=Array.from({length:7},()=>[]);
  assert.ok(E.valid(s)); assert.ok(E.canFinish(s)); assert.ok(E.finish(s)); assert.ok(E.valid(s)); assert.ok(E.won(s));
  assert.equal(E.canFinish(s),false); assert.ok(!E.won(before));
});
test('saved states round-trip and corrupt or duplicate cards are rejected', () => {
  const s=E.deal(); E.drawCards(s); assert.ok(E.valid(JSON.parse(JSON.stringify(s))));
  const corrupt=E.clone(s); corrupt.stock[0]=corrupt.stock[1]; assert.equal(E.valid(corrupt),false);
  assert.equal(E.valid({version:1}),false); assert.equal(E.valid(null),false);
});

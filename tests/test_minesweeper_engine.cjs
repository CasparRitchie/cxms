const {test} = require('node:test');
const assert = require('node:assert/strict');
const E = require('../static/js/minesweeper-engine.js');
function fixture(mines) {
  const s = E.create(9, 9, mines.length); s.status = 'playing';
  mines.forEach(i => s.cells[i].mine = true);
  s.cells.forEach((c, i) => c.adjacent = E.neighbors(s, i).filter(j => s.cells[j].mine).length);
  return s;
}
test('standard Windows presets and custom limits', () => {
  assert.deepEqual(E.presets.beginner,[9,9,10]); assert.deepEqual(E.presets.intermediate,[16,16,40]); assert.deepEqual(E.presets.expert,[16,30,99]);
  assert.ok(E.configValid(30,30,891)); assert.ok(!E.configValid(9,9,73));
  for (const args of [[0,9,1],[9,31,1],[9,9,0],[9,9,1.5],[NaN,9,1]]) assert.throws(()=>E.create(...args));
});
test('first click and all its neighbours are safe at every preset and maximum density', () => {
  for (const config of [...Object.values(E.presets), [9,9,72], [30,30,891]]) {
    for (const first of [0, Math.floor(config[0]/2)*config[1]+Math.floor(config[1]/2), config[0]*config[1]-1]) {
      const s=E.create(...config); assert.ok(E.reveal(s,first));
      assert.equal(s.cells.filter(c=>c.mine).length,config[2]);
      assert.ok([first,...E.neighbors(s,first)].every(i=>!s.cells[i].mine));
      assert.ok(E.valid(s)); assert.notEqual(s.status,'lost');
    }
  }
});
test('neighbours do not wrap over a row boundary', () => {
  const s=E.create(9,9,10);
  assert.deepEqual(E.neighbors(s,0),[1,9,10]);
  assert.deepEqual(E.neighbors(s,8),[7,16,17]);
  assert.equal(E.neighbors(s,40).length,8);
});
test('empty areas clear iteratively and winning does not require manual flags', () => {
  const s=fixture([80]); assert.ok(E.reveal(s,0)); assert.equal(s.status,'won');
  assert.equal(s.cells.filter(c=>c.revealed).length,80); assert.ok(s.cells[80].flagged); assert.ok(E.valid(s));
});
test('flags protect squares, can be removed, and do not start a ready game', () => {
  const s=E.create(9,9,10); assert.ok(E.flag(s,0)); assert.equal(s.status,'ready');
  assert.equal(E.reveal(s,0),false); assert.equal(s.cells[0].revealed,false);
  assert.ok(E.flag(s,0)); assert.equal(s.cells[0].flagged,false); assert.ok(E.reveal(s,0));
  assert.equal(E.flag(s,0),false);
});
test('a mined square loses and the game cannot change afterwards', () => {
  const s=fixture([0,80]); assert.ok(E.reveal(s,0)); assert.equal(s.status,'lost'); assert.equal(s.exploded,0); assert.ok(E.valid(s));
  assert.equal(E.reveal(s,1),false); assert.equal(E.flag(s,1),false); assert.equal(E.chord(s,1),false);
});
test('chording requires matching flags and opens safe neighbours', () => {
  const s=fixture([0,80]); E.reveal(s,10); assert.equal(E.chord(s,10),false);
  E.flag(s,0); assert.ok(E.chord(s,10)); assert.equal(s.cells[1].revealed,true); assert.notEqual(s.status,'lost'); assert.ok(E.valid(s));
});
test('wrong flags with the right count can explode a mine when chording', () => {
  const s=fixture([0,80]); E.reveal(s,10); E.flag(s,1); assert.ok(E.chord(s,10)); assert.equal(s.status,'lost'); assert.equal(s.exploded,0);
});
test('won and ready states round-trip; corrupt saves are rejected', () => {
  for (const s of [E.create(9,9,10), fixture([80])]) {
    if(s.status==='playing') E.reveal(s,0);
    assert.ok(E.valid(JSON.parse(JSON.stringify(s))));
  }
  const s=fixture([0,80]); s.cells[1].adjacent=0; assert.equal(E.valid(s),false);
  assert.equal(E.valid(null),false); assert.equal(E.valid({version:1}),false);
  const bad=E.create(9,9,10); bad.cells.pop(); assert.equal(E.valid(bad),false);
});

const {test} = require('node:test');
const assert = require('node:assert/strict');
const S = require('../static/js/solitaire-stats.js');
const L = require('../static/js/solitaire-layout.js');
test('a deal counts once and records completion time once across undo/reloads', () => {
  const session = S.freshSession(), totals = S.readTotals();
  S.start(session, totals); S.start(session, totals); session.elapsedMs = 180000;
  assert.ok(S.complete(session, totals));
  const restored = S.readSession(JSON.parse(JSON.stringify(session)), {moves: 20});
  assert.equal(S.complete(restored, totals), false);
  assert.deepEqual(totals, {started: 1, completed: 1, timed: 1, totalMs: 180000, bestMs: 180000});
});
test('abandoned games affect win rate but not average or best completion time', () => {
  const totals=S.readTotals();
  S.start(S.freshSession(), totals);
  for (const ms of [240000, 120000]) {
    const session=S.freshSession(); S.start(session, totals); session.elapsedMs=ms; S.complete(session, totals);
  }
  assert.equal(totals.started,3); assert.equal(totals.completed,2);
  assert.equal(totals.totalMs/totals.timed,180000); assert.equal(totals.bestMs,120000);
});
test('legacy games keep their board but cannot provide a full completion time', () => {
  const totals=S.readTotals(), session=S.readSession(null,{moves:12});
  S.start(session,totals); session.elapsedMs=60000; S.complete(session,totals);
  assert.equal(totals.completed,1); assert.equal(totals.timed,0); assert.equal(totals.bestMs,null);
  assert.equal(S.readSession(null,{moves:0}).eligible,true);
});
test('invalid statistics are recovered and time formatting supports long games', () => {
  assert.equal(S.readTotals({started:NaN}).started,0);
  assert.equal(S.readSession({elapsedMs:-5},{moves:0}).elapsedMs,0);
  assert.equal(S.format(90500),'1:30'); assert.equal(S.format(3600000),'60:00');
});
test('long desktop and mobile stacks fit the available viewport without cropping', () => {
  const tableau=Array.from({length:7},()=>[]);
  tableau[0]=Array.from({length:19},(_,i)=>({up:i>=6}));
  for (const [width,height] of [[1000,480],[1000,650],[390,460],[320,440],[740,480]]) {
    const layout=L.fit(width,height,tableau);
    assert.ok(layout.width<=width, `${width}: fits horizontally`);
    assert.ok(layout.height<=height+.01, `${width}x${height}: fits vertically, actual ${layout.height}`);
    assert.ok(layout.cardWidth>=38); assert.ok(layout.step>=20);
  }
});
test('short viewports preserve readable cards and permit scrolling when physically necessary', () => {
  const layout=L.fit(320,220,[Array.from({length:20},()=>({up:true}))]);
  assert.equal(layout.cardWidth,38); assert.ok(layout.height>220);
});

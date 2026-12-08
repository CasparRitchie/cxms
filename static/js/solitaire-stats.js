/* Persistent per-deal timing and lifetime totals. Undo never rewinds these. */
(function (root) {
  'use strict';
  const number = n => Number.isFinite(n) && n >= 0;
  const integer = n => Number.isSafeInteger(n) && n >= 0;
  function freshSession(eligible = true) {
    return {started: false, completed: false, elapsedMs: 0, eligible};
  }
  function readSession(value, state) {
    if (value && typeof value.started === 'boolean' && typeof value.completed === 'boolean' &&
        typeof value.eligible === 'boolean' && number(value.elapsedMs) && (!value.completed || value.started)) return {...value};
    // Older saved deals keep their cards, but cannot supply a full completion time.
    return freshSession(state.moves === 0);
  }
  function readTotals(value) {
    if (value && ['started', 'completed', 'timed'].every(k => integer(value[k])) && number(value.totalMs) &&
        (value.bestMs === null || number(value.bestMs)) && value.completed <= value.started && value.timed <= value.completed) return {...value};
    return {started: 0, completed: 0, timed: 0, totalMs: 0, bestMs: null};
  }
  function start(session, totals) {
    if (session.started) return;
    session.started = true; totals.started++;
  }
  function complete(session, totals) {
    if (session.completed) return false;
    start(session, totals); session.completed = true; totals.completed++;
    if (session.eligible) {
      totals.timed++; totals.totalMs += session.elapsedMs;
      totals.bestMs = totals.bestMs === null ? session.elapsedMs : Math.min(totals.bestMs, session.elapsedMs);
    }
    return true;
  }
  function format(ms) {
    const seconds = Math.floor(ms / 1000), minutes = Math.floor(seconds / 60);
    return `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
  }
  const api = {freshSession, readSession, readTotals, start, complete, format};
  if (typeof module !== 'undefined') module.exports = api;
  else root.SolitaireStats = api;
})(typeof window !== 'undefined' ? window : globalThis);

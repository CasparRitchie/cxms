/* Classic Minesweeper rules, independent of the page. */
(function (root) {
  'use strict';
  const presets = {beginner: [9, 9, 10], intermediate: [16, 16, 40], expert: [16, 30, 99]};
  function configValid(rows, cols, mines) {
    return [rows, cols, mines].every(Number.isInteger) && rows >= 9 && rows <= 30 && cols >= 9 && cols <= 30 && mines >= 1 && mines <= rows * cols - 9;
  }
  function create(rows, cols, mines) {
    if (!configValid(rows, cols, mines)) throw new Error('Choose 9–30 rows and columns, and 1 to (rows × columns − 9) mines.');
    return {version: 1, rows, cols, mines, status: 'ready', exploded: null,
      cells: Array.from({length: rows * cols}, () => ({mine: false, adjacent: 0, revealed: false, flagged: false}))};
  }
  function neighbors(s, index) {
    const row = Math.floor(index / s.cols), col = index % s.cols, result = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const y = row + dy, x = col + dx;
      if ((dy || dx) && y >= 0 && y < s.rows && x >= 0 && x < s.cols) result.push(y * s.cols + x);
    }
    return result;
  }
  function plant(s, first, random) {
    const safe = new Set([first, ...neighbors(s, first)]);
    const positions = s.cells.map((_, i) => i).filter(i => !safe.has(i));
    for (let i = positions.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1)); [positions[i], positions[j]] = [positions[j], positions[i]];
    }
    positions.slice(0, s.mines).forEach(i => s.cells[i].mine = true);
    s.cells.forEach((c, i) => c.adjacent = neighbors(s, i).filter(j => s.cells[j].mine).length);
    s.status = 'playing';
  }
  function checkWin(s) {
    if (s.cells.every(c => c.mine || c.revealed)) {
      s.status = 'won'; s.cells.forEach(c => { if (c.mine) c.flagged = true; });
    }
  }
  function flood(s, index) {
    const queue = [index];
    while (queue.length) {
      const i = queue.pop(), cell = s.cells[i];
      if (cell.revealed || cell.flagged) continue;
      if (cell.mine) { s.exploded = i; s.status = 'lost'; return; }
      cell.revealed = true;
      if (!cell.adjacent) neighbors(s, i).forEach(j => { if (!s.cells[j].revealed && !s.cells[j].mine) queue.push(j); });
    }
  }
  function reveal(s, i, random = Math.random) {
    if (!Number.isInteger(i) || !s.cells[i] || !['ready', 'playing'].includes(s.status) || s.cells[i].flagged || s.cells[i].revealed) return false;
    if (s.status === 'ready') plant(s, i, random);
    flood(s, i); if (s.status !== 'lost') checkWin(s); return true;
  }
  function flag(s, i) {
    if (!Number.isInteger(i) || !s.cells[i] || !['ready', 'playing'].includes(s.status) || s.cells[i].revealed) return false;
    s.cells[i].flagged = !s.cells[i].flagged; return true;
  }
  function chord(s, i) {
    const c = s.cells[i];
    if (!c || s.status !== 'playing' || !c.revealed || !c.adjacent) return false;
    const around = neighbors(s, i);
    if (around.filter(j => s.cells[j].flagged).length !== c.adjacent || !around.some(j => !s.cells[j].revealed && !s.cells[j].flagged)) return false;
    for (const j of around) { flood(s, j); if (s.status === 'lost') return true; }
    checkWin(s); return true;
  }
  function valid(s) {
    if (!s || s.version !== 1 || !configValid(s.rows, s.cols, s.mines) || !['ready', 'playing', 'won', 'lost'].includes(s.status) || !Array.isArray(s.cells) || s.cells.length !== s.rows * s.cols) return false;
    if (!s.cells.every(c => c && ['mine', 'revealed', 'flagged'].every(k => typeof c[k] === 'boolean') && Number.isInteger(c.adjacent) && c.adjacent >= 0 && c.adjacent <= 8 && !(c.revealed && c.flagged) && !(c.mine && c.revealed))) return false;
    const mines = s.cells.filter(c => c.mine).length;
    if (s.status === 'ready') return mines === 0 && s.exploded === null && s.cells.every(c => !c.revealed && !c.adjacent);
    if (mines !== s.mines || !s.cells.every((c, i) => c.adjacent === neighbors(s, i).filter(j => s.cells[j].mine).length)) return false;
    if (s.status === 'lost') return Number.isInteger(s.exploded) && !!s.cells[s.exploded]?.mine;
    return s.exploded === null && (s.status === 'won' ? s.cells.every(c => c.mine || c.revealed) : s.cells.some(c => !c.mine && !c.revealed));
  }
  const api = {presets, configValid, create, neighbors, reveal, flag, chord, valid};
  if (typeof module !== 'undefined') module.exports = api;
  else root.Minesweeper = api;
})(typeof window !== 'undefined' ? window : globalThis);

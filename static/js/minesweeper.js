(() => {
  'use strict';
  const root = document.getElementById('minesweeper');
  if (!root) return;
  const E = window.Minesweeper, key = 'cxms.minesweeper.v1';
  const $ = id => document.getElementById(`ms-${id}`);
  const grid = $('grid'), settings = $('settings'), form = $('form');
  let state = null, elapsed = 0, flagMode = false, focusIndex = 0;
  let totals = {started: 0, won: 0, best: {}};
  let lastTick = performance.now(), running = false, lastSave = lastTick;
  let cells = [], press = null, suppressClick = null;
  const flagIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M5 2h2v2h12v10H7v6h5v2H2v-2h3z"/></svg>';
  const mineIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1v22M1 12h22M4 4l16 16M4 20L20 4" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="7" fill="currentColor"/><circle cx="10" cy="9" r="2" fill="white"/></svg>';
  const wrongIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 5 14 14M5 19 19 5" fill="none" stroke="currentColor" stroke-width="3"/></svg>';
  const fingerprint = s => `${s.rows}x${s.cols}:${s.mines}`;
  const time = ms => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
  function readConfig() { return ['rows', 'cols', 'mines'].map(id => Number($(id).value)); }
  function setConfig(rows, cols, mines) {
    $('rows').value = rows; $('cols').value = cols; $('mines').value = mines;
    $('preset').value = Object.keys(E.presets).find(k => E.presets[k].every((v, i) => v === [rows, cols, mines][i])) || 'custom';
    updateConfig();
  }
  function updateConfig() {
    const [rows, cols, mines] = readConfig(), max = rows * cols - 9;
    $('mines').max = Number.isFinite(max) ? Math.max(1, max) : 1;
    $('mines').setCustomValidity(E.configValid(rows, cols, mines) ? '' : 'Choose 9–30 rows and columns. Leave at least nine squares without mines.');
    $('config-note').textContent = E.configValid(rows, cols, mines)
      ? `${rows * cols} squares · ${mines} mines (${Math.round(mines / (rows * cols) * 100)}%). Your first square and its neighbours are always safe.`
      : 'Choose 9–30 rows and columns, and 1 to ' + Math.max(1, max || 1) + ' mines.';
  }
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved) {
      if (E.valid(saved.state)) { state = saved.state; elapsed = Number.isFinite(saved.elapsed) && saved.elapsed >= 0 ? saved.elapsed : 0; }
      if (saved.totals && Number.isSafeInteger(saved.totals.started) && saved.totals.started >= 0 && Number.isSafeInteger(saved.totals.won) && saved.totals.won >= 0 && saved.totals.won <= saved.totals.started) {
        totals.started = saved.totals.started; totals.won = saved.totals.won;
        if (saved.totals.best && typeof saved.totals.best === 'object') {
          for (const [k, v] of Object.entries(saved.totals.best)) if (/^\d+x\d+:\d+$/.test(k) && Number.isFinite(v) && v >= 0) totals.best[k] = v;
        }
      }
      if (Array.isArray(saved.config) && E.configValid(...saved.config)) setConfig(...saved.config);
    }
  } catch (_) { /* A damaged or unavailable save must not prevent a new game. */ }
  function save() {
    try {
      const config = readConfig();
      localStorage.setItem(key, JSON.stringify({state, elapsed, totals, config: E.configValid(...config) ? config : state ? [state.rows, state.cols, state.mines] : E.presets.beginner}));
      $('save').textContent = 'Saved on this device';
    } catch (_) { $('save').textContent = 'Saving unavailable in this browser'; }
  }
  function tick() {
    const now = performance.now();
    if (running) elapsed += Math.max(0, now - lastTick);
    lastTick = now;
    running = !!state && state.status === 'playing' && !document.hidden && !settings.open && root.getClientRects().length > 0;
    $('clock').textContent = time(elapsed);
  }
  function message() {
    if (!state) return 'Choose a difficulty or customise the board, then press Start game.';
    if (state.status === 'won') return `Minefield cleared! You won in ${time(elapsed)}. Choose New game for another board.`;
    if (state.status === 'lost') return `You hit a mine after ${time(elapsed)}. Choose New game to try again.`;
    if (state.status === 'ready') return 'Pick your first square. It and its neighbours are safe.';
    return flagMode ? 'Flag mode is on. Tap an unopened square to place or remove a flag.' : 'Reveal squares, or right-click / press and hold to flag. Tap a number to clear correctly flagged neighbours.';
  }
  function buildBoard() {
    grid.replaceChildren(); cells = [];
    if (!state) return;
    grid.style.setProperty('--ms-cols', state.cols);
    grid.setAttribute('aria-rowcount', state.rows); grid.setAttribute('aria-colcount', state.cols);
    for (let r = 0; r < state.rows; r++) {
      const row = document.createElement('div'); row.className = 'ms-row'; row.setAttribute('role', 'row'); row.setAttribute('aria-rowindex', r + 1);
      for (let c = 0; c < state.cols; c++) {
        const button = document.createElement('button'); button.type = 'button'; button.className = 'ms-cell'; button.dataset.index = r * state.cols + c;
        button.setAttribute('role', 'gridcell'); button.setAttribute('aria-colindex', c + 1);
        row.append(button); cells.push(button);
      }
      grid.append(row);
    }
  }
  function render() {
    const active = !!state;
    $('toolbar').hidden = !active; $('scroll').hidden = !active; $('summary').hidden = !active;
    $('continue').hidden = !active;
    $('status').textContent = message();
    $('flag-mode').setAttribute('aria-pressed', String(flagMode)); $('flag-mode').textContent = `Flag mode: ${flagMode ? 'on' : 'off'}`;
    if (!state) return;
    $('remaining').textContent = state.mines - state.cells.filter(c => c.flagged).length;
    const ended = ['won', 'lost'].includes(state.status);
    state.cells.forEach((c, i) => {
      const button = cells[i], showMine = ended && c.mine, wrong = state.status === 'lost' && c.flagged && !c.mine;
      button.className = 'ms-cell' + (c.revealed ? ' is-open' : '') + (c.flagged ? ' is-flagged' : '') + (showMine ? ' is-mine' : '') + (i === state.exploded ? ' is-exploded' : '') + (wrong ? ' is-wrong' : '') + (ended ? ' is-ended' : '');
      button.dataset.number = c.revealed ? c.adjacent : '';
      button.innerHTML = wrong ? wrongIcon : showMine ? mineIcon : c.flagged ? flagIcon : c.revealed && c.adjacent ? String(c.adjacent) : '';
      const label = wrong ? 'Incorrect flag' : showMine ? 'Mine' : c.flagged ? 'Flagged square' : c.revealed ? c.adjacent ? `${c.adjacent} adjacent mines` : 'Empty square' : 'Unopened square';
      button.setAttribute('aria-label', `Row ${Math.floor(i / state.cols) + 1}, column ${i % state.cols + 1}: ${label}`);
      button.tabIndex = i === focusIndex ? 0 : -1;
    });
    const best = totals.best[fingerprint(state)];
    $('summary').textContent = `${state.cols} columns × ${state.rows} rows · ${state.mines} mines · Started: ${totals.started} · Won: ${totals.won} · Best for this size and mine count: ${best === undefined ? '—' : time(best)}`;
  }
  function act(action) {
    if (!state) return;
    tick();
    const previous = state.status;
    if (!action()) return;
    if (previous === 'ready' && state.status !== 'ready') totals.started++;
    if (state.status === 'won' && previous !== 'won') {
      const k = fingerprint(state); totals.won++; totals.best[k] = Math.min(totals.best[k] ?? Infinity, elapsed);
    }
    if (['won', 'lost'].includes(state.status)) running = false;
    tick(); save(); render();
  }
  form.addEventListener('submit', event => {
    event.preventDefault(); updateConfig(); if (!form.reportValidity()) return;
    if (state?.status === 'playing' && !window.confirm('Start a new game? Your current minefield will be replaced.')) return;
    tick(); state = E.create(...readConfig()); elapsed = 0; running = false; focusIndex = 0; flagMode = false;
    settings.open = false; buildBoard(); tick(); save(); render();
  });
  $('preset').addEventListener('change', () => { const preset = E.presets[$('preset').value]; if (preset) setConfig(...preset); else updateConfig(); });
  ['rows', 'cols', 'mines'].forEach(id => $(id).addEventListener('input', () => { $('preset').value = 'custom'; updateConfig(); }));
  $('new').onclick = () => { tick(); settings.open = true; tick(); $('preset').focus({preventScroll: true}); settings.scrollIntoView({block: 'nearest', behavior: 'smooth'}); };
  $('continue').onclick = () => { settings.open = false; tick(); save(); };
  settings.addEventListener('toggle', () => { tick(); save(); });
  $('flag-mode').onclick = () => { flagMode = !flagMode; render(); };
  const indexOf = target => { const el = target.closest('[data-index]'); return el ? Number(el.dataset.index) : null; };
  grid.addEventListener('click', event => {
    const i = indexOf(event.target); if (i === null) return;
    if (suppressClick && suppressClick.index === i && performance.now() < suppressClick.until) { suppressClick = null; event.preventDefault(); return; }
    focusIndex = i;
    act(() => flagMode ? E.flag(state, i) : state.cells[i].revealed ? E.chord(state, i) : E.reveal(state, i));
  });
  grid.addEventListener('dblclick', event => { const i = indexOf(event.target); if (i !== null) { event.preventDefault(); act(() => E.chord(state, i)); } });
  grid.addEventListener('contextmenu', event => {
    const i = indexOf(event.target); if (i === null) return;
    event.preventDefault();
    // Touch browsers may dispatch a context menu as well as our hold timer.
    // Keep that gesture from toggling the same flag twice.
    if (suppressClick && suppressClick.index === i && performance.now() < suppressClick.until) return;
    const touch = !!press || event.pointerType === 'touch' || event.pointerType === 'pen';
    cancelPress();
    if (touch) suppressClick = {index: i, until: Infinity};
    focusIndex = i; act(() => E.flag(state, i));
  });
  function cancelPress() { if (press) clearTimeout(press.timer); press = null; }
  grid.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse') return;
    cancelPress(); const i = indexOf(event.target); if (i === null) return;
    press = {x: event.clientX, y: event.clientY, timer: setTimeout(() => {
      suppressClick = {index: i, until: Infinity}; focusIndex = i;
      act(() => E.flag(state, i)); press = null;
    }, 500)};
  });
  grid.addEventListener('pointermove', event => { if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 8) cancelPress(); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(type => grid.addEventListener(type, () => {
    if (suppressClick) suppressClick.until = performance.now() + 750;
    cancelPress();
  }));
  grid.addEventListener('focusin', event => { const i = indexOf(event.target); if (i !== null) { cells[focusIndex].tabIndex = -1; focusIndex = i; cells[i].tabIndex = 0; } });
  grid.addEventListener('keydown', event => {
    const i = indexOf(event.target); if (i === null) return;
    let next = i;
    if (event.key.toLowerCase() === 'f') { event.preventDefault(); act(() => E.flag(state, i)); return; }
    if (event.key === 'ArrowLeft') next = i % state.cols ? i - 1 : i;
    else if (event.key === 'ArrowRight') next = i % state.cols < state.cols - 1 ? i + 1 : i;
    else if (event.key === 'ArrowUp') next = Math.max(i % state.cols, i - state.cols);
    else if (event.key === 'ArrowDown') next = i + state.cols < cells.length ? i + state.cols : i;
    else if (event.key === 'Home') next = i - i % state.cols;
    else if (event.key === 'End') next = i - i % state.cols + state.cols - 1;
    else return;
    event.preventDefault(); cells[focusIndex].tabIndex = -1; focusIndex = next; cells[next].tabIndex = 0; cells[next].focus();
  });
  document.addEventListener('visibilitychange', () => { cancelPress(); tick(); save(); });
  window.addEventListener('pagehide', () => { tick(); running = false; save(); });
  window.addEventListener('pageshow', () => { lastTick = performance.now(); running = false; tick(); });
  const tab = root.closest('.game-tab');
  if (tab) new MutationObserver(() => { cancelPress(); tick(); save(); }).observe(tab, {attributes: true, attributeFilter: ['style']});
  setInterval(() => { tick(); if (running && performance.now() - lastSave >= 10000) { save(); lastSave = performance.now(); } }, 1000);
  if (state) { setConfig(state.rows, state.cols, state.mines); settings.open = false; }
  updateConfig(); buildBoard(); render(); tick();
})();

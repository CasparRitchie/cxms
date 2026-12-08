(() => {
  'use strict';
  const root = document.getElementById('solitaire');
  if (!root) return;
  const E = window.Solitaire, S = window.SolitaireStats, key = 'cxms.solitaire.v1', board = document.getElementById('sol-board');
  const status = document.getElementById('sol-status'), saveLabel = document.getElementById('sol-save');
  let state, savedData, undo = [], selected = null, storageOK = true;
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved && E.valid(saved.state)) {
      state = saved.state; savedData = saved;
      undo = Array.isArray(saved.undo) ? saved.undo.slice(-100).filter(E.valid) : [];
    }
  } catch (_) { storageOK = false; }
  state = state || E.deal();
  let session = S.readSession(savedData?.session, state), totals = S.readTotals(savedData?.totals);
  if (!session.started && state.moves > 0) {
    S.start(session, totals);
    // Wins predating statistics have no reliable time to record.
    if (E.won(state)) S.complete(session, totals);
  }
  let lastTick = performance.now(), running = false, lastSave = lastTick, layoutFrame, dragging = false;
  const symbols = {clubs: '♣', diamonds: '♦', spades: '♠', hearts: '♥'};
  const ranks = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  function save() {
    try { localStorage.setItem(key, JSON.stringify({state, undo, session, totals})); storageOK = true; }
    catch (_) { storageOK = false; }
    saveLabel.textContent = storageOK ? 'Saved on this device' : 'Saving unavailable in this browser';
  }
  function commit(action, message, countsAsPlay = true) {
    updateClock();
    const before = E.clone(state);
    if (!action()) return false;
    if (countsAsPlay) S.start(session, totals);
    if (E.won(state)) { S.complete(session, totals); running = false; }
    undo.push(before); undo = undo.slice(-100); selected = null; dragging = false;
    updateClock(); save(); render();
    status.textContent = E.won(state) ? 'You won! All four foundations are complete. Play again whenever you like.' : message;
    return true;
  }
  function card(c, ref, index) {
    const el = document.createElement('button'); el.type = 'button';
    el.className = 'sol-card ' + (c.up ? E.colour(c) : 'sol-back');
    if (c.up) {
      const label = `<span class="sol-rank">${ranks[c.rank]}</span><span class="sol-suit">${symbols[c.suit]}\uFE0E</span>`;
      el.innerHTML = `<span class="sol-corner" aria-hidden="true">${label}</span><span class="sol-pip" aria-hidden="true">${symbols[c.suit]}\uFE0E</span><span class="sol-corner sol-bottom" aria-hidden="true">${label}</span>`;
      el.setAttribute('aria-label', `${ranks[c.rank]} of ${c.suit}`);
      if (ref) {
        el.dataset.ref = JSON.stringify(ref); el.draggable = true;
        const active = selected && selected.type === ref.type && selected.pile === ref.pile && (ref.type !== 'tableau' || index >= selected.index);
        el.classList.toggle('is-selected', !!active); el.setAttribute('aria-pressed', String(!!active));
      } else el.disabled = true;
    } else { el.setAttribute('aria-label', 'Face-down card'); el.disabled = true; }
    return el;
  }
  function slot(label, destination) {
    const el = document.createElement('div'); el.className = 'sol-slot';
    el.dataset.destination = JSON.stringify(destination);
    const button = document.createElement('button'); button.type = 'button'; button.className = 'sol-empty'; button.textContent = label;
    button.setAttribute('aria-label', destination.type === 'foundations' ? 'Empty foundation: place an Ace' : 'Empty column: place a King');
    el.append(button); return el;
  }
  function render() {
    board.replaceChildren();
    const top = document.createElement('div'); top.className = 'sol-top';
    const stock = document.createElement('button'); stock.type = 'button'; stock.className = 'sol-stock ' + (state.stock.length ? 'sol-back' : ''); stock.dataset.stock = 'true';
    stock.textContent = state.stock.length ? '' : '↻'; stock.setAttribute('aria-label', state.stock.length ? `Draw ${state.draw} cards, ${state.stock.length} remaining` : 'Recycle waste into deck');
    stock.disabled = !state.stock.length && !state.waste.length; top.append(stock);
    const waste = document.createElement('div'); waste.className = 'sol-waste';
    const visible = state.waste.slice(-(state.draw + 1));
    visible.forEach((c, i) => { const el = card(c, i === visible.length - 1 ? {type: 'waste'} : null); el.style.left = `${Math.max(0, i - Math.max(0, visible.length - state.draw)) * 50}%`; waste.append(el); });
    top.append(waste);
    state.foundations.forEach((p, i) => {
      const el = slot(symbols[E.suits[i]], {type: 'foundations', pile: i}); el.classList.add('sol-foundation');
      if (p.length) {
        el.replaceChildren();
        if (p.length > 1) el.append(card(p[p.length - 2], null));
        el.append(card(p[p.length - 1], {type: 'foundations', pile: i}));
      }
      top.append(el);
    });
    board.append(top);
    const columns = document.createElement('div'); columns.className = 'sol-columns';
    state.tableau.forEach((p, i) => {
      const el = slot('K', {type: 'tableau', pile: i});
      if (p.length) el.replaceChildren();
      p.forEach((c, j) => { const b = card(c, c.up ? {type: 'tableau', pile: i, index: j} : null, j); b.style.setProperty('--row', j); el.append(b); });
      columns.append(el);
    });
    board.append(columns);
    updateSelection();
    scheduleLayout();
    renderStats();
    document.getElementById('sol-undo').disabled = !undo.length;
    document.getElementById('sol-finish').disabled = !E.canFinish(state);
    document.getElementById('sol-moves').textContent = `${state.moves} ${state.moves === 1 ? 'move' : 'moves'} · ${state.foundations.flat().length}/52`;
    document.getElementById('sol-draw').value = state.draw;
    if (E.canFinish(state)) status.textContent = 'All hidden cards revealed! Finish is ready to collect the remaining cards.';
    if (E.won(state)) status.textContent = 'You won! All four foundations are complete.';
  }
  function destination(target) { const el = target.closest('[data-destination]'); return el ? JSON.parse(el.dataset.destination) : null; }
  board.addEventListener('click', event => {
    if (event.target.closest('[data-stock]')) { commit(() => E.drawCards(state), 'Deck updated. Choose your next move.'); return; }
    const el = event.target.closest('[data-ref]'), ref = el ? JSON.parse(el.dataset.ref) : null, to = destination(event.target);
    // Keep the first-click card in the DOM and visible for the second click.
    // Repeated taps also provide the same shortcut on a phone.
    if (selected && ref && JSON.stringify(selected) === JSON.stringify(ref)) {
      sendToFoundation(ref); return;
    }
    if (selected && to && commit(() => E.move(state, selected, to), 'Card moved.')) return;
    if (ref) {
      selected = ref;
      updateSelection();
      status.textContent = 'Choose a destination. Double-click or tap the same card again to send it to a foundation.';
    }
    else if (selected && !to) { selected = null; updateSelection(); status.textContent = 'Selection cleared.'; }
    else if (selected) { status.textContent = 'That move is not allowed. Build down in alternating colours, or up by suit on foundations.'; }
  });
  board.addEventListener('dblclick', event => {
    const el = event.target.closest('[data-ref]');
    if (!el) return;
    event.preventDefault();
    sendToFoundation(JSON.parse(el.dataset.ref));
  });
  board.addEventListener('dragstart', event => {
    const el = event.target.closest('[data-ref]'); if (!el) return;
    dragging = true; selected = JSON.parse(el.dataset.ref); event.dataTransfer.setData('text/plain', el.dataset.ref); event.dataTransfer.effectAllowed = 'move';
    // Let the browser capture its drag image before hiding the source cards.
    requestAnimationFrame(() => { if (selected) updateSelection(); });
  });
  board.addEventListener('dragover', event => { if (selected && destination(event.target)) event.preventDefault(); });
  board.addEventListener('drop', event => { event.preventDefault(); const to = destination(event.target); if (selected && to) commit(() => E.move(state, selected, to), 'Card moved.'); });
  board.addEventListener('dragend', () => { dragging = false; selected = null; updateSelection(); });
  root.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    if (selected) { selected = null; render(); status.textContent = 'Cards put back.'; }
    else if (root.classList.contains('sol-expanded')) document.getElementById('sol-expand').click();
  });
  document.getElementById('sol-new').onclick = () => {
    if (!E.won(state) && !window.confirm('Start a new game? Your current deal will be replaced.')) return;
    updateClock(); state = E.deal(state.draw); session = S.freshSession(); running = false; lastTick = performance.now(); undo = []; selected = null; updateClock(); save(); render(); status.textContent = 'New game dealt. Good luck!';
  };
  document.getElementById('sol-undo').onclick = () => { if (!undo.length) return; updateClock(); state = undo.pop(); selected = null; updateClock(); save(); render(); status.textContent = 'Last move undone.'; };
  document.getElementById('sol-finish').onclick = () => commit(() => E.finish(state), 'You won!');
  document.getElementById('sol-draw').onchange = event => commit(() => { state.draw = Number(event.target.value); return true; }, 'Draw setting updated. Your current deal continues.', false);
  function sendToFoundation(ref) {
    if (!ref) return;
    for (let i = 0; i < 4; i++) {
      if (commit(() => E.move(state, ref, {type: 'foundations', pile: i}), 'Card sent to foundation.')) return;
    }
    status.textContent = 'That card cannot go to a foundation yet. Choose a column or press Escape to clear the selection.';
  }
  function updateSelection() {
    board.querySelectorAll('[data-ref]').forEach(button => {
      const source = JSON.parse(button.dataset.ref);
      const active = selected && source.type === selected.type && source.pile === selected.pile && (source.type !== 'tableau' || source.index >= selected.index);
      button.classList.toggle('is-selected', !!active);
      button.classList.toggle('is-dragging', !!active && dragging);
      button.setAttribute('aria-pressed', String(!!active));
    });

  }
  function renderStats() {
    document.getElementById('sol-clock').textContent = S.format(session.elapsedMs);
    document.getElementById('sol-started').textContent = totals.started;
    document.getElementById('sol-completed').textContent = totals.completed;
    document.getElementById('sol-win-rate').textContent = `${totals.started ? Math.round(totals.completed / totals.started * 100) : 0}%`;
    document.getElementById('sol-average').textContent = totals.timed ? S.format(totals.totalMs / totals.timed) : '—';
    document.getElementById('sol-best').textContent = totals.bestMs === null ? '—' : S.format(totals.bestMs);
  }
  function updateClock() {
    const now = performance.now();
    if (running) session.elapsedMs += Math.max(0, now - lastTick);
    lastTick = now;
    running = session.started && !session.completed && !document.hidden && root.getClientRects().length > 0;
    renderStats();
  }
  function fitBoard() {
    if (!root.getClientRects().length) return;
    const availableWidth = root.clientWidth;
    const viewportHeight = window.visualViewport?.height || window.innerHeight;
    const availableHeight = Math.max(220, viewportHeight - board.getBoundingClientRect().top - 12);
    const layout = window.SolitaireLayout.fit(availableWidth, availableHeight, state.tableau);
    board.style.width = `${layout.width}px`;
    board.style.setProperty('--step', `${layout.step}px`);
    board.style.setProperty('--gap', `${layout.gap}px`);
    board.style.setProperty('--padding', `${layout.padding}px`);
    board.style.setProperty('--row-gap', `${layout.rowGap}px`);
    board.style.setProperty('--rank-size', `${Math.min(26, layout.step - 3, Math.max(16, layout.cardWidth * .32))}px`);
    board.style.setProperty('--pip-size', `${Math.max(20, layout.cardWidth * .42)}px`);
    board.querySelectorAll('.sol-columns .sol-slot').forEach((column, i) => {
      let offset = 0;
      column.querySelectorAll('.sol-card').forEach((card, j) => {
        card.style.top = `${offset}px`;
        if (j < state.tableau[i].length - 1) offset += state.tableau[i][j].up ? layout.step : layout.hiddenStep;
      });
      column.style.marginBottom = `${offset}px`;
    });
  }
  function scheduleLayout() { cancelAnimationFrame(layoutFrame); layoutFrame = requestAnimationFrame(fitBoard); }
  document.getElementById('sol-expand').onclick = event => {
    const expanded = root.classList.toggle('sol-expanded');
    document.body.classList.toggle('sol-no-scroll', expanded);
    event.currentTarget.textContent = expanded ? 'Exit expanded view' : 'Expand game';
    event.currentTarget.setAttribute('aria-pressed', String(expanded));
    scheduleLayout();
  };
  window.addEventListener('resize', scheduleLayout);
  window.visualViewport?.addEventListener('resize', scheduleLayout);
  new ResizeObserver(scheduleLayout).observe(root);
  // The Games page switches tabs without navigating away.
  const gameTab = root.closest('.game-tab');
  if (gameTab) new MutationObserver(() => { updateClock(); save(); scheduleLayout(); }).observe(gameTab, {attributes: true, attributeFilter: ['style']});
  document.addEventListener('visibilitychange', () => { updateClock(); save(); scheduleLayout(); });
  window.addEventListener('pagehide', () => { updateClock(); running = false; save(); });
  window.addEventListener('pageshow', () => { lastTick = performance.now(); running = false; updateClock(); scheduleLayout(); });
  setInterval(() => {
    updateClock();
    if (performance.now() - lastSave >= 10000) { if (running) save(); lastSave = performance.now(); }
  }, 1000);
  save(); render(); updateClock();
})();

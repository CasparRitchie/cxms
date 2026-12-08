/* Fit both card rows and the longest column without cropping the board. */
(function (root) {
  'use strict';
  function fit(width, height, tableau) {
    const padding = width < 600 ? 6 : 12, gap = width < 600 ? 5 : 12, rowGap = 16;
    const counts = tableau.map(p => ({
      hidden: p.slice(0, -1).filter(c => !c.up).length,
      visible: p.slice(0, -1).filter(c => c.up).length,
    }));
    let cardWidth = Math.min(110, (width - padding * 2 - gap * 6) / 7);
    const hiddenStep = 5;
    const minStep = 20;
    const stack = step => Math.max(0, ...counts.map(p => p.hidden * hiddenStep + p.visible * step));
    // Preserve legible rank labels, then reduce card size for very long stacks.
    const allowedCardHeight = (height - padding * 2 - rowGap - stack(minStep)) / 2;
    cardWidth = Math.max(Math.min(38, cardWidth), Math.min(cardWidth, allowedCardHeight * .705));
    const cardHeight = cardWidth / .705;
    let step = Math.min(29, Math.max(minStep, cardWidth * .34));
    while (step > minStep && cardHeight * 2 + stack(step) + padding * 2 + rowGap > height) step = Math.max(minStep, step - 1);
    return {cardWidth, cardHeight, step, hiddenStep, gap, padding, rowGap,
      width: cardWidth * 7 + gap * 6 + padding * 2,
      height: cardHeight * 2 + stack(step) + padding * 2 + rowGap};
  }
  if (typeof module !== 'undefined') module.exports = {fit};
  else root.SolitaireLayout = {fit};
})(typeof window !== 'undefined' ? window : globalThis);

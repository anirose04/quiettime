/* quiet time — 2048: how a tile looks. Each theme only turns a tile value into a face (an HTML
   string) and a spoken label; the rules and the saved board never depend on the theme, so a new
   theme is one more entry in THEMES (and, if it has pictures, a line in sw.js).
   numbers: a serif numeral, the same size on every tile, on a cream or green tile.
   cupcakes: a cupcake illustration per value from 2 to 4096. The artwork stops at 4096; past it
   the game goes on, and those tiles show the top cupcake with a small tag naming their value, so
   every tile can still be told apart. */
(function (root) {
  'use strict';
  const tier = v => Math.round(Math.log2(v));   // 2 → 1, 4 → 2, … 2048 → 11

  // numbers: background and ink per tier, a quiet run of creams into greens to match the page,
  // from cream through sage to deep fern, with one warm wheat tile kept for 2048 so the big one
  // stands out; the darker greens take cream ink. past the table the last colours repeat, deeper
  const INK = '#293b29', CREAM = '#f6f2e4';
  const NUMBER_COLOURS = [
    null,
    ['#f6f1e1', INK],   // 2     cream
    ['#ebe4cc', INK],   // 4     oat
    ['#dfdcbc', INK],   // 8     parchment
    ['#d0d8b4', INK],   // 16    pale sage
    ['#bfcfa6', INK],   // 32    light sage
    ['#abc196', INK],   // 64    sage
    ['#95b083', INK],   // 128   fern
    ['#819e72', INK],   // 256   moss
    ['#6b8a5f', CREAM], // 512   leaf
    ['#58764f', CREAM], // 1024  forest
    ['#e6d396', INK],   // 2048  wheat
    ['#4a6844', CREAM], // 4096  deep fern
    ['#dcd3b2', INK],   // 8192  linen
    ['#a9b98f', INK],   // 16384 lichen
    ['#7c9168', CREAM], // 32768 olive leaf
    ['#3f5a3c', CREAM], // 65536 pine
  ];
  function numberColours(v) {
    const t = tier(v);
    if (t < NUMBER_COLOURS.length) return NUMBER_COLOURS[t];
    // beyond the table: cycle the last four, each lap a little deeper
    const k = (t - 13) % 4, lap = Math.floor((t - 13) / 4);
    const [bg, fg] = NUMBER_COLOURS[13 + k];
    return [`color-mix(in srgb, ${bg} ${Math.max(55, 100 - lap * 12)}%, #1d2a1d)`, lap > 1 ? '#f6f2e4' : fg];
  }
  const numbers = {
    id: 'numbers',
    name: 'numbers',
    face(v) {
      const [bg, fg] = numberColours(v);
      return `<span class="t48-num" style="--bg:${bg};--fg:${fg}" data-digits="${String(v).length}">${v}</span>`;
    },
    label: v => String(v),
  };

  // cupcakes, smallest to largest (the approved progression). Pictures are named by flavour, so
  // the order lives only in this list.
  const CUPCAKES = [
    [2, 'vanilla bean'], [4, 'pumpkin spice'], [8, 'german chocolate'], [16, 'lemon meringue'],
    [32, 'blueberry'], [64, 'red velvet'], [128, 'strawberry cheesecake'], [256, 'cookies and cream'],
    [512, 'funfetti'], [1024, 'dubai chocolate'], [2048, 'durian'], [4096, 'carrot cake'],
  ].map(([value, name]) => ({ value, name, src: `assets/cupcakes/${name.replace(/ /g, '-')}.png` }));
  const TOP = CUPCAKES[CUPCAKES.length - 1];
  const cupcakeFor = v => CUPCAKES.find(c => c.value === v) || TOP;
  const cupcakes = {
    id: 'cupcakes',
    name: 'cupcakes',
    face(v) {
      const c = cupcakeFor(v);
      const tag = v > TOP.value ? `<span class="t48-tag">${v}</span>` : '';
      return `<span class="t48-cake"><img src="${c.src}" alt="" draggable="false" decoding="async">${tag}</span>`;
    },
    label(v) { return `${cupcakeFor(v).name}, ${v}`; },
    menu: CUPCAKES,
    pictures: CUPCAKES.map(c => c.src),
  };

  root.Twenty48Themes = { THEMES: { numbers, cupcakes }, ORDER: ['numbers', 'cupcakes'], CUPCAKES };
})(typeof window !== 'undefined' ? window : globalThis);

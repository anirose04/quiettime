/* quiet time — 2048: how a tile looks. Each theme only turns a tile value into a face (an HTML
   string) and a spoken label; the rules and the saved board never depend on the theme, so a new
   theme is one more entry in THEMES (and, if it has pictures, a line in sw.js).
   numbers: a serif numeral, the same size on every tile, on a soft colour from cat nap's palette.
   cupcakes: a cupcake illustration per value from 2 to 4096. The artwork stops at 4096; past it
   the game goes on, and those tiles show the top cupcake with a small tag naming their value, so
   every tile can still be told apart. */
(function (root) {
  'use strict';
  const tier = v => Math.round(Math.log2(v));   // 2 → 1, 4 → 2, … 2048 → 11

  // numbers: background and ink per tier, from cat nap's soft region colours. Warm first (cream,
  // peach, terracotta, rose, mauve), then cool (lavender, blue, teal, sage), with gold kept for
  // 2048 so the big one stands out; past the table the last colours repeat, deeper
  const INK = '#293b29';
  const NUMBER_COLOURS = [
    null,
    ['#f4eedb', INK], // 2     cream
    ['#e9dfc3', INK], // 4     oat
    ['#e6b89c', INK], // 8     peach
    ['#c98f6b', INK], // 16    terracotta
    ['#d7a6a1', INK], // 32    rose
    ['#b38b9e', INK], // 64    mauve
    ['#b9b2c9', INK], // 128   lavender
    ['#a8c0c8', INK], // 256   blue
    ['#7f9e98', INK], // 512   teal
    ['#afc3a2', INK], // 1024  sage
    ['#d9c27a', INK], // 2048  gold
    ['#8fa57a', INK], // 4096  moss
    ['#c4ca8f', INK], // 8192  olive
    ['#a6896f', INK], // 16384 bark
    ['#9c8aa8', INK], // 32768 deep lavender
    ['#5f7f78', '#f6f2e4'], // 65536 deep teal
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

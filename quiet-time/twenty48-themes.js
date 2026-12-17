/* quiet time — 2048: how a tile looks. Each theme only turns a tile value into a face (an HTML
   string) and a spoken label; the rules and the saved board never depend on the theme, so a new
   theme is one more entry in THEMES (and, if it has pictures, a line in sw.js).
   numbers: a serif numeral on a soft pastel tile, a new colour for every value.
   cupcakes: a cupcake illustration per value from 2 to 4096. The artwork stops at 4096; past it
   the game goes on, and those tiles show the top cupcake with a small tag naming their value, so
   every tile can still be told apart. */
(function (root) {
  'use strict';
  const tier = v => Math.round(Math.log2(v));   // 2 → 1, 4 → 2, … 2048 → 11

  // numbers: background and ink per tier; past the table the last colours repeat, darker
  const NUMBER_COLOURS = [
    null,
    ['#f4eedb', '#293b29'], // 2     cream
    ['#ebe2c4', '#293b29'], // 4     oat
    ['#f2d4b4', '#293b29'], // 8     peach
    ['#ecbea0', '#293b29'], // 16    apricot
    ['#e6a99b', '#293b29'], // 32    rose
    ['#d98f8e', '#2a2020'], // 64    berry
    ['#ede0a0', '#293b29'], // 128   butter
    ['#ddc977', '#293b29'], // 256   honey
    ['#cfe1ab', '#293b29'], // 512   pistachio
    ['#a9cc95', '#1f2f20'], // 1024  sage
    ['#a8cfd6', '#1f2f20'], // 2048  sky
    ['#c4b7e0', '#26223a'], // 4096  lavender
    ['#8fa8cf', '#f6f2e4'], // 8192  cornflower
    ['#9b86c2', '#f6f2e4'], // 16384 violet
    ['#b77a93', '#f6f2e4'], // 32768 plum
    ['#6f9a86', '#f6f2e4'], // 65536 pine
  ];
  function numberColours(v) {
    const t = tier(v);
    if (t < NUMBER_COLOURS.length) return NUMBER_COLOURS[t];
    // beyond the table: cycle the last four, each lap a little deeper
    const k = (t - 13) % 4, lap = Math.floor((t - 13) / 4);
    const [bg, fg] = NUMBER_COLOURS[13 + k];
    return [`color-mix(in srgb, ${bg} ${Math.max(55, 100 - lap * 12)}%, #1d2a1d)`, fg];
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

  // cupcakes, smallest to largest
  // a light-to-rich arc: plain, then fruit, then spice, then chocolate, and durian as the rare top.
  // Pictures are named by flavour, so reordering is only this list.
  const CUPCAKES = [
    [2, 'vanilla bean'], [4, 'lemon meringue'], [8, 'blueberry'], [16, 'strawberry cheesecake'],
    [32, 'funfetti'], [64, 'red velvet'], [128, 'pumpkin spice'], [256, 'carrot cake'],
    [512, 'cookies and cream'], [1024, 'german chocolate'], [2048, 'dubai chocolate'], [4096, 'durian'],
  ].map(([value, name]) => ({ value, name, src: `assets/cupcakes/${name.replace(/ /g, '-')}.jpg` }));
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

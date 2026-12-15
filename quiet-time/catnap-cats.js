/* quiet time — cat nap: the cats (and the plain stars, for anyone who'd rather place stars).
   Ten original little cat faces, drawn as inline SVG on one 100 × 100 grid so they all share
   the same size, outline and proportions. They are made to read at a phone's 10 × 10 cell
   (about 30px): a big round head, small ears, two eyes, a tiny nose, and one clear fur pattern.
   Each cat has open eyes and closed (sleeping) eyes; the board switches between them with the
   --cn-awake / --cn-asleep custom properties, so a finished puzzle can tuck everyone in.
   Purely cosmetic: which cat sleeps where never changes the puzzle. */
(function (root) {
  'use strict';
  const LINE = '#3b332d';
  const HEAD = 'M50 92c-23 0-40-12-40-32 0-10 3-18 8-25l1-24c0-3 3-4 5-3l17 12c3-1 6-1 9-1s6 0 9 1l17-12c2-1 5 0 5 3l1 24c5 7 8 15 8 25 0 20-17 32-40 32z';
  const EARS_IN = 'M24 18l1 14 11-6z M76 18l-1 14-11-6z';

  // markings are drawn inside the head (clipped to it), between the fur and the face
  const CATS = [
    { id: 'ginger', name: 'ginger', fur: '#e3a46c', ear: '#f2c3a8', marks: `<path d="M50 24v12M41 26l2 10M59 26l-2 10" stroke="#c07842" stroke-width="4.5" stroke-linecap="round"/><path d="M12 58h11M12 66h10M88 58H77M88 66H78" stroke="#c07842" stroke-width="4" stroke-linecap="round"/>` },
    { id: 'tuxedo', name: 'tuxedo', fur: '#3d3838', ear: '#c99a9a', dark: true, marks: `<path d="M50 40c-5 10-20 14-20 28 0 12 10 20 20 20s20-8 20-20c0-14-15-18-20-28z" fill="#f4efe6"/>` },
    { id: 'calico', name: 'calico', fur: '#f6efe3', ear: '#efbcae', marks: `<path d="M8 8h40c-2 14-12 22-26 24-7 1-11 6-14 12z" fill="#dc9a60"/><path d="M92 8H58c4 12 12 20 24 22 6 1 9 4 10 8z" fill="#45403d"/><ellipse cx="78" cy="84" rx="14" ry="9" fill="#dc9a60"/>` },
    { id: 'grey', name: 'grey', fur: '#a9abb0', ear: '#e2b9b9', marks: `<path d="M44 24l2 10M50 22v12M56 24l-2 10" stroke="#84868d" stroke-width="4" stroke-linecap="round"/><ellipse cx="50" cy="74" rx="15" ry="11" fill="#c9cbcf"/>` },
    { id: 'cream', name: 'cream', fur: '#f1dcb6', ear: '#f0bfae', marks: `<path d="M44 26l2 8M50 24v10M56 26l-2 8" stroke="#dcbb88" stroke-width="4" stroke-linecap="round"/><ellipse cx="50" cy="74" rx="15" ry="11" fill="#f8ecd6"/>` },
    { id: 'black', name: 'black', fur: '#353131', ear: '#b88b8f', dark: true, marks: '' },
    { id: 'tabby', name: 'brown tabby', fur: '#a98262', ear: '#e3b29f', marks: `<path d="M42 22l3 12M50 20v14M58 22l-3 12" stroke="#6b4d36" stroke-width="4.5" stroke-linecap="round"/><path d="M10 54l13 3M10 64l12 1M90 54l-13 3M90 64l-12 1" stroke="#6b4d36" stroke-width="4" stroke-linecap="round"/><ellipse cx="50" cy="75" rx="14" ry="10" fill="#d9bea2"/>` },
    { id: 'siamese', name: 'siamese', fur: '#f1e5d0', ear: '#7a5a48', marks: `<ellipse cx="50" cy="68" rx="22" ry="18" fill="#8a6650" opacity=".85"/><path d="M8 8l14 0 2 26-14 6zM92 8H78l-2 26 14 6z" fill="#7a5a48"/>` },
    { id: 'white', name: 'white', fur: '#fbf8f1', ear: '#f2b9b4', marks: `<path d="M47 26l1 7M53 26l-1 7" stroke="#e8e0d2" stroke-width="3.5" stroke-linecap="round"/>` },
    { id: 'tortie', name: 'tortoiseshell', fur: '#4a3a32', ear: '#c99486', dark: true, marks: `<path d="M50 12c-6 10-4 20 0 28 4-8 6-18 0-28z" fill="#c98a55"/><path d="M8 40c10-2 18 4 20 14-8 4-16 2-22-4z" fill="#c98a55"/><path d="M92 62c-10-4-18 0-22 8 6 6 16 6 24 2z" fill="#9a6040"/><circle cx="70" cy="34" r="6" fill="#9a6040"/>` },
    { id: 'blue', name: 'russian blue', fur: '#8d97a3', ear: '#d6b2b6', marks: `<path d="M45 24l2 9M50 22v11M55 24l-2 9" stroke="#737d89" stroke-width="3.5" stroke-linecap="round"/>` },
    { id: 'bicolor', name: 'ginger and white', fur: '#fbf6ec', ear: '#f2bfae', marks: `<path d="M0 0h100v40c-12-8-22-6-30 2-6-4-14-4-20 0-6-4-14-4-20 0-8-8-18-10-30-2z" fill="#e3a46c"/><path d="M50 22v10M43 24l2 8M57 24l-2 8" stroke="#c07842" stroke-width="4" stroke-linecap="round"/>` }
  ];

  function face(cat) {
    // every cat has the same round dark eyes with a little highlight; on dark fur a thin cream
    // rim keeps them visible
    const eye = '#2e2925';
    const shut = cat.dark ? '#f3e9d6' : LINE;
    const rim = cat.dark ? ` stroke="#f3e9d6" stroke-width="2"` : '';
    const open = `<g class="cn-eyes-open" style="opacity:var(--cn-awake,1);transition:opacity var(--cn-dur,.7s)">` +
      `<ellipse cx="35" cy="57" rx="5.6" ry="6.6" fill="${eye}"${rim}/><ellipse cx="65" cy="57" rx="5.6" ry="6.6" fill="${eye}"${rim}/>` +
      `<circle cx="37" cy="54.5" r="1.8" fill="#fffaf0"/><circle cx="67" cy="54.5" r="1.8" fill="#fffaf0"/></g>`;
    const closed = `<g class="cn-eyes-shut" style="opacity:var(--cn-asleep,0);transition:opacity var(--cn-dur,.7s)" fill="none" stroke="${shut}" stroke-width="3.6" stroke-linecap="round">` +
      `<path d="M28 57q7 6 14 0M58 57q7 6 14 0"/></g>`;
    const mouthInk = cat.dark ? '#f3e9d6' : LINE;
    return open + closed +
      `<ellipse cx="25" cy="69" rx="6" ry="3.6" fill="#ef9f9a" opacity="${cat.dark ? .45 : .55}"/><ellipse cx="75" cy="69" rx="6" ry="3.6" fill="#ef9f9a" opacity="${cat.dark ? .45 : .55}"/>` +
      `<path d="M45.9 64.8C45.9 62.9 54.1 62.9 54.1 64.8C54.1 66 51.8 67.5 50 68.3C48.2 67.5 45.9 66 45.9 64.8Z" fill="#e48f8f" stroke="#e48f8f" stroke-width="1" stroke-linejoin="round"/>` +
      `<path d="M44 71q3 3 6 0q3 3 6 0" fill="none" stroke="${mouthInk}" stroke-width="2.4" stroke-linecap="round"/>`;
  }

  // one shared clip path for the markings, added to the page once
  function ensureDefs() {
    if (typeof document === 'undefined' || document.getElementById('cn-defs')) return;
    const wrap = document.createElement('div');
    wrap.innerHTML = `<svg id="cn-defs" width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs><clipPath id="cn-head"><path d="${HEAD}"/></clipPath></defs></svg>`;
    document.body.append(wrap.firstChild);
  }

  function catSVG(index) {
    const cat = CATS[((index % CATS.length) + CATS.length) % CATS.length];
    return `<svg class="cn-cat cn-cat-${cat.id}" viewBox="0 0 100 100" aria-hidden="true" focusable="false">` +
      `<path d="${HEAD}" fill="${cat.fur}"/>` +
      `<path d="${EARS_IN}" fill="${cat.ear}"/>` +
      (cat.marks ? `<g clip-path="url(#cn-head)">${cat.marks}</g>` : '') +
      face(cat) +
      `<path d="${HEAD}" fill="none" stroke="${LINE}" stroke-width="4" stroke-linejoin="round"/>` +
      `<g class="cn-zzz" style="opacity:var(--cn-asleep,0);transition:opacity var(--cn-dur,.7s) .3s"><path d="M80 4h9l-9 9h9" fill="none" stroke="#fffaf0" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></g>` +
      `</svg>`;
  }

  // a plain soft star for star mode
  function starSVG() {
    return `<svg class="cn-star" viewBox="0 0 100 100" aria-hidden="true" focusable="false">` +
      `<path d="M50 9c3 0 5 2 6 4l9 19 21 3c5 1 7 7 3 10L74 60l4 21c1 5-4 9-9 6L50 77 31 87c-5 3-10-1-9-6l4-21-15-15c-4-3-2-9 3-10l21-3 9-19c1-2 3-4 6-4z" fill="#f3e2a4" stroke="${LINE}" stroke-width="4.5" stroke-linejoin="round"/>` +
      `<path d="M50 24l5 11" stroke="#fffaf0" stroke-width="4" stroke-linecap="round" opacity=".8"/></svg>`;
  }

  root.CatNapCats = { CATS, catSVG, starSVG, ensureDefs };
})(window);

/* quiet time — cat nap: makes puzzles off the main thread so the page never stalls */
importScripts('catnap-engine.js');
onmessage = e => {
  const { job, level, seed } = e.data;
  let puzzle = null;
  try { puzzle = CatNapEngine.generate(level, seed, { maxMs: 15000 }).puzzle; } catch (err) { puzzle = null; }
  postMessage({ job, puzzle });
};

// Finds every dictionary word that can be traced in a grid: a path through
// touching cubes (diagonals count), each cube at most once, at least three
// letters, with "Qu" counting as two.
(function (root) {
  'use strict';

  const Grid = typeof module !== 'undefined' ? require('./grid.js') : root.Grid;

  // Points by number of letters: 3–4 → 1, 5 → 2, 6 → 3, 7 → 5, 8 or more → 11.
  function score(word) {
    const n = word.length;
    return n < 3 ? 0 : n <= 4 ? 1 : n === 5 ? 2 : n === 6 ? 3 : n === 7 ? 5 : 11;
  }

  // Best first: more points, then longer, then alphabetical.
  function compare(a, b) {
    return b.score - a.score || b.word.length - a.word.length || (a.word < b.word ? -1 : a.word > b.word ? 1 : 0);
  }

  // grid: an array of size² cubes ("a" … "z", "qu"), as from Grid.parseGrid.
  // Returns { words: [{ word, score, path }], count, total }, words sorted best
  // first. path lists the cells used, in order, for one way to trace the word.
  function solve(grid, dictionary) {
    const size = Math.round(Math.sqrt(grid.length));
    if (size * size !== grid.length) throw new Error(`Grid must be square; got ${grid.length} cubes`);
    const near = Grid.neighbours(size);
    const used = new Uint8Array(grid.length);
    const path = [];
    const found = new Map();

    const visit = (cell, node, word) => {
      const cube = grid[cell];
      node = dictionary.walk(node, cube);
      if (node < 0) return;
      word += cube;
      used[cell] = 1;
      path.push(cell);
      if (dictionary.isWord(node) && word.length >= 3 && !found.has(word)) {
        found.set(word, { word, score: score(word), path: path.slice() });
      }
      for (const next of near[cell]) if (!used[next]) visit(next, node, word);
      path.pop();
      used[cell] = 0;
    };

    for (let cell = 0; cell < grid.length; cell++) {
      if (grid[cell]) visit(cell, 0, '');
    }
    const words = [...found.values()].sort(compare);
    return { words, count: words.length, total: words.reduce((sum, w) => sum + w.score, 0) };
  }

  // Whether a path is a fair trace of its word in the grid: touching cells,
  // none repeated, spelling the word. Used by the tests as an independent check.
  function validPath(grid, word, path) {
    const size = Math.round(Math.sqrt(grid.length));
    if (new Set(path).size !== path.length) return false;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i];
      const dr = Math.abs(Math.floor(a / size) - Math.floor(b / size));
      const dc = Math.abs((a % size) - (b % size));
      if (dr > 1 || dc > 1 || (dr === 0 && dc === 0)) return false;
    }
    return path.map((cell) => grid[cell]).join('') === word;
  }

  const api = { solve, score, compare, validPath };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Solver = api;
})(globalThis);

// The letter grid: reading what the user typed into cubes, which cubes touch,
// and rolling a random grid from a set of cube faces.
//
// A cube is a lower-case string: one letter, or "qu", which sits on one cube and
// counts as two letters. A grid is an array of cubes, row by row.
(function (root) {
  'use strict';

  // A common modern set of 16 cubes, one string of six faces each. "Q" stands
  // for the "Qu" face.
  const CUBES = [
    'AAEEGN', 'ABBJOO', 'ACHOPS', 'AFFKPS',
    'AOOTTW', 'CIMOTU', 'DEILRX', 'DELRVY',
    'DISTTY', 'EEGHNW', 'EEINSU', 'EHRTVW',
    'EIOSST', 'ELRTTY', 'HIMNQU', 'HLNNRZ',
  ];

  // The older set, as commonly listed. Only used to help read photos of a board.
  const CLASSIC_CUBES = [
    'AACIOT', 'ABILTY', 'ABJMOQ', 'ACDEMP',
    'ACELRS', 'ADENVZ', 'AHMORS', 'BIFORX',
    'DENOSW', 'DKNOTU', 'EEFHIY', 'EGKLUY',
    'EGINTV', 'EHINPS', 'ELPSTU', 'GILRUW',
  ];

  // Splits text into cubes. Spaces and anything not a letter separate nothing,
  // so "QU E T R", "quetr" and "Qu-e-t-r" all read the same. A "q" takes a
  // following "u" with it, and a lone "q" becomes "qu" too, since no cube has a
  // bare Q.
  //
  // With { blanks: true }, ".", "_" or "-" stands for an empty cube and gives "".
  function parseCubes(text, { blanks = false } = {}) {
    const letters = String(text).toLowerCase().replace(blanks ? /[^a-z._-]/g : /[^a-z]/g, '');
    const cubes = [];
    for (let i = 0; i < letters.length; i++) {
      if ('._-'.includes(letters[i])) cubes.push('');
      else if (letters[i] === 'q') {
        cubes.push('qu');
        if (letters[i + 1] === 'u') i++;
      } else cubes.push(letters[i]);
    }
    return cubes;
  }

  // Exactly size × size cubes, or an error saying what is wrong.
  function parseGrid(text, size = 4) {
    const cubes = parseCubes(text);
    if (cubes.length !== size * size) {
      throw new Error(`A ${size}×${size} grid needs ${size * size} cubes; found ${cubes.length}`);
    }
    return cubes;
  }

  // For each cell, the cells that touch it, sideways or diagonally.
  const neighbourCache = new Map();
  function neighbours(size) {
    if (neighbourCache.has(size)) return neighbourCache.get(size);
    const list = [];
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        const near = [];
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const r = row + dr, c = col + dc;
            if ((dr || dc) && r >= 0 && r < size && c >= 0 && c < size) near.push(r * size + c);
          }
        }
        list.push(near);
      }
    }
    neighbourCache.set(size, list);
    return list;
  }

  // Shuffles the cubes into the cells and shows one face of each.
  // random() returns numbers in [0, 1), like Math.random.
  function randomGrid(random = Math.random, cubes = CUBES) {
    const order = cubes.slice();
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    return order.map((faces) => {
      const face = faces[Math.floor(random() * faces.length)].toLowerCase();
      return face === 'q' ? 'qu' : face;
    });
  }

  // "qu" → "Qu", "e" → "E", for showing a cube.
  const label = (cube) => cube ? cube[0].toUpperCase() + cube.slice(1) : '';

  const api = { CUBES, CLASSIC_CUBES, parseCubes, parseGrid, neighbours, randomGrid, label };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Grid = api;
})(globalThis);

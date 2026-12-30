'use strict';
// Checks the solver against the whole shipped word list, with a second,
// deliberately plain search: for each dictionary word in turn, try to lay it
// on the grid letter by letter. The two share nothing but the grid.
const test = require('node:test');
const assert = require('node:assert/strict');
const Grid = require('../src/grid.js');
const { Dictionary } = require('../src/dictionary.js');
const { solve, validPath } = require('../src/solver.js');
const list = require('../dict/enable.js');

const dictionary = Dictionary.from(list.words, list.name);
const allWords = list.words.split('\n');

function canTrace(grid, word) {
  const size = Math.sqrt(grid.length);
  const touching = (a, b) => a !== b
    && Math.abs(Math.floor(a / size) - Math.floor(b / size)) <= 1
    && Math.abs((a % size) - (b % size)) <= 1;
  const from = (cell, at, used) => {
    if (!word.startsWith(grid[cell], at)) return false;
    at += grid[cell].length;
    if (at === word.length) return true;
    used.add(cell);
    for (let next = 0; next < grid.length; next++) {
      if (!used.has(next) && touching(cell, next) && from(next, at, used)) return true;
    }
    used.delete(cell);
    return false;
  };
  for (let cell = 0; cell < grid.length; cell++) if (from(cell, 0, new Set())) return true;
  return false;
}

test('the dictionary keeps every playable ENABLE word', () => {
  assert.equal(dictionary.size, list.count);
  assert.ok(dictionary.size > 170000);
  for (const word of ['quiet', 'aqua', 'zyzzyva', 'cat']) assert.ok(dictionary.has(word), word);
  for (const word of ['qat', 'at', 'xyzzy']) assert.ok(!dictionary.has(word), word);
});

let seed = 12345;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const grids = [
  Grid.parseGrid('QU E T R  A I N S  L O P E  D M U C'),
  Grid.parseGrid('S E R S  P A T G  L I N E  S E R S'), // a famously rich grid
  ...Array.from({ length: 4 }, () => Grid.randomGrid(random)),
];

for (const grid of grids) {
  test(`finds exactly the traceable words in ${grid.map(Grid.label).join(' ')}`, () => {
    const result = solve(grid, dictionary);
    const expected = allWords.filter((word) => canTrace(grid, word)).sort();
    assert.deepEqual(result.words.map((w) => w.word).sort(), expected);
    for (const { word, path } of result.words) assert.ok(validPath(grid, word, path), word);
  });
}

test('solving is instant', () => {
  const start = performance.now();
  for (let i = 0; i < 100; i++) solve(Grid.randomGrid(random), dictionary);
  const each = (performance.now() - start) / 100;
  assert.ok(each < 20, `${each.toFixed(1)} ms per grid`);
});

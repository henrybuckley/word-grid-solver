'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Grid = require('../src/grid.js');
const { Dictionary } = require('../src/dictionary.js');
const { solve, score, validPath } = require('../src/solver.js');

const words = (result) => result.words.map((w) => w.word).sort();

// A B C D
// E F G H
// I J K L
// M N O P
const ALPHABET = Grid.parseGrid('abcd efgh ijkl mnop');

test('rows, columns and both diagonals are traced; jumps and wrap-around are not', () => {
  const yes = ['abc', 'aei', 'afk', 'dgj', 'mjg', 'abf', 'dcbae', 'ponmi', 'afkpl', 'pol', 'dhl', 'efa'];
  const no = [
    'abd', // b to d skips c
    'aep', // e to p is far
    'dei', // d ends row one, e starts row two: next in reading order, not touching
    'hij', // the same at the end of row two
    'mia', // i to a is two rows up
    'pmn', // p to m across the bottom row
    'aba', // a used twice
  ];
  const result = solve(ALPHABET, Dictionary.from([...yes, ...no]));
  assert.deepEqual(words(result), yes.slice().sort());
  for (const { word, path } of result.words) assert.ok(validPath(ALPHABET, word, path), word);
});

test('corners have three neighbours, edges five, the middle eight', () => {
  const near = Grid.neighbours(4);
  assert.deepEqual(near[0].slice().sort((a, b) => a - b), [1, 4, 5]);
  assert.deepEqual(near[3].slice().sort((a, b) => a - b), [2, 6, 7]);
  assert.deepEqual(near[12].slice().sort((a, b) => a - b), [8, 9, 13]);
  assert.deepEqual(near[15].slice().sort((a, b) => a - b), [10, 11, 14]);
  assert.deepEqual(near[7].slice().sort((a, b) => a - b), [2, 3, 6, 10, 11]);
  assert.deepEqual(near[5].slice().sort((a, b) => a - b), [0, 1, 2, 4, 6, 8, 9, 10]);
});

test('no cube is used twice in one word', () => {
  // L E V Z
  // Z Z Z Z ...: one E, so "level" and "eve" cannot be made, "lev" can.
  const grid = Grid.parseGrid('levz zzzz zzzz zzzz');
  const result = solve(grid, Dictionary.from(['level', 'eve', 'lev', 'vee', 'zzz', 'zzzzzzzzzzzzzzzzz']));
  // Twelve Zs in touching cells make "zzz", but never seventeen.
  assert.deepEqual(words(result), ['lev', 'zzz']);
});

test('two copies of a letter are two cubes', () => {
  const grid = Grid.parseGrid('eve x  xxxx xxxx xxxx');
  assert.deepEqual(words(solve(grid, Dictionary.from(['eve', 'veve']))), ['eve']);
});

test('Qu is one cube holding two letters', () => {
  // Qu I T E
  // S A X X
  // X X X X
  // X X X X
  const grid = Grid.parseGrid('QU I T E  S A X X  X X X X  X X X X');
  assert.equal(grid[0], 'qu');
  const dictionary = Dictionary.from([
    'quit', 'quite', 'quits', 'quai', 'squat', 'suqs',
    'uit', // the U is fixed to the Q, so cannot start a word
    'qit', 'quuit',
  ]);
  const result = solve(grid, dictionary);
  // quits: S does not touch T. quai: Qu–A–I. squat: S–Qu–A–T, all touching.
  assert.deepEqual(words(result), ['quai', 'quit', 'quite', 'squat']);
  const quite = result.words.find((w) => w.word === 'quite');
  assert.deepEqual(quite.path, [0, 1, 2, 3]); // four cubes, five letters
  assert.equal(quite.score, 2); // scored on letters
  assert.equal(result.words.find((w) => w.word === 'quit').score, 1);
});

test('a three-letter word may use only two cubes when one is Qu', () => {
  const grid = Grid.parseGrid('qu a xx xxxx xxxx xxxx');
  assert.deepEqual(words(solve(grid, Dictionary.from(['qua']))), ['qua']);
});

test('scores: 3–4 letters 1, 5 → 2, 6 → 3, 7 → 5, 8 or more → 11', () => {
  const table = { ab: 0, abc: 1, abcd: 1, abcde: 2, abcdef: 3, abcdefg: 5, abcdefgh: 11, abcdefghijklmnop: 11 };
  for (const [word, points] of Object.entries(table)) assert.equal(score(word), points, word);
});

test('results come best first with the right totals', () => {
  const result = solve(ALPHABET, Dictionary.from(['abc', 'afkpl', 'dcbae', 'ponmi', 'aei', 'abfgc']));
  assert.deepEqual(result.words.map((w) => w.word), ['abfgc', 'afkpl', 'dcbae', 'ponmi', 'abc', 'aei']);
  assert.equal(result.count, 6);
  assert.equal(result.total, 4 * 2 + 2);
});

test('reading cubes from typed or pasted text', () => {
  const expect = ['qu', 'e', 't', 'r'];
  assert.deepEqual(Grid.parseCubes('QU E T R'), expect);
  assert.deepEqual(Grid.parseCubes('quetr'), expect);
  assert.deepEqual(Grid.parseCubes('q e t r'), expect); // a lone Q is Qu
  assert.deepEqual(Grid.parseCubes('Qu-E, t\nR'), expect);
  assert.deepEqual(Grid.parseCubes('quu'), ['qu', 'u']);
  assert.deepEqual(Grid.parseCubes('a.qu_b', { blanks: true }), ['a', '', 'qu', '', 'b']);
  assert.deepEqual(Grid.parseCubes('a.b'), ['a', 'b']); // dots are ignored unless asked for
  assert.throws(() => Grid.parseGrid('abc'), /needs 16 cubes; found 3/);
});

test('a random grid shows one face of each of the 16 cubes', () => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let round = 0; round < 50; round++) {
    const grid = Grid.randomGrid(random);
    assert.equal(grid.length, 16);
    // Match every shown face to a different cube that has it.
    const free = Grid.CUBES.map((faces) => faces.toLowerCase().replace('q', '1'));
    const match = (i, left) => i === grid.length || left.some((faces, k) =>
      faces.includes(grid[i] === 'qu' ? '1' : grid[i]) && match(i + 1, left.filter((_, j) => j !== k)));
    assert.ok(match(0, free), grid.join(' '));
  }
});

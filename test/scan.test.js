'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Scan = require('../src/scan.js');
const Grid = require('../src/grid.js');
const Glyphs = require('../src/glyphs.js');
const heldOut = require('./fixtures/heldout-glyphs.json');
const { photo, random } = require('./synth.js');

const templates = Scan.prepareTemplates(Glyphs.load());
const CORNERS = [[120, 90], [540, 130], [565, 565], [80, 520]];
const near = (a, b, tolerance = 1e-6) => Math.abs(a - b) < tolerance;

test('the perspective map sends the unit square to the marked corners, and back', () => {
  const map = Scan.squareToQuad(CORNERS);
  [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([u, v], k) => {
    const [x, y] = Scan.apply(map, u, v);
    assert.ok(near(x, CORNERS[k][0]) && near(y, CORNERS[k][1]), `corner ${k}`);
  });
  const back = Scan.invert(map);
  const [u, v] = Scan.apply(back, ...Scan.apply(map, 0.3, 0.7));
  assert.ok(near(u, 0.3) && near(v, 0.7));
  // Straight lines stay straight: the middle of the square lands where the
  // quadrilateral's diagonals cross.
  const [cx, cy] = Scan.apply(map, 0.5, 0.5);
  const cross = (p, q, r, s) => {
    const d = (p[0] - q[0]) * (r[1] - s[1]) - (p[1] - q[1]) * (r[0] - s[0]);
    const a = p[0] * q[1] - p[1] * q[0], b = r[0] * s[1] - r[1] * s[0];
    return [(a * (r[0] - s[0]) - (p[0] - q[0]) * b) / d, (a * (r[1] - s[1]) - (p[1] - q[1]) * b) / d];
  };
  const [dx, dy] = cross(CORNERS[0], CORNERS[2], CORNERS[1], CORNERS[3]);
  assert.ok(near(cx, dx) && near(cy, dy));
});

test('corners can be marked in any order', () => {
  const shuffled = [CORNERS[2], CORNERS[0], CORNERS[3], CORNERS[1]];
  assert.deepEqual(Scan.orderCorners(shuffled), CORNERS);
});

test('the assignment is the cheapest one', () => {
  const rnd = random(99);
  const permutations = (n) => n === 1 ? [[0]] : permutations(n - 1).flatMap((p) =>
    Array.from({ length: n }, (_, k) => [...p.slice(0, k), n - 1, ...p.slice(k)]));
  for (let round = 0; round < 20; round++) {
    const cost = Array.from({ length: 6 }, () => Array.from({ length: 6 }, () => Math.floor(rnd() * 20)));
    const total = (p) => p.reduce((s, j, i) => s + cost[i][j], 0);
    const best = Math.min(...permutations(6).map(total));
    const found = Scan.assignment(cost);
    assert.equal(new Set(found).size, 6);
    assert.equal(total(found), best);
  }
});

test('single letters in unseen fonts are read at any quarter turn', () => {
  let right = 0, inTopThree = 0, total = 0;
  for (const [font, letters] of Object.entries(heldOut)) {
    for (const [key, b64] of Object.entries(letters)) {
      const cube = key.replace('_', ''); // m_ is an underlined m
      const glyph = Scan.cleanGlyph(Float32Array.from(Buffer.from(b64, 'base64')), 64);
      for (let turn = 0; turn < 4; turn++) {
        const p = Scan.toProbabilities(Scan.matchGlyph(Scan.rotate(glyph, turn), templates));
        const order = Scan.LETTERS.slice().sort((a, b) => p[b] - p[a]);
        total++;
        if (order[0] === cube) right++;
        if (order.slice(0, 3).includes(cube)) inTopThree++;
        else console.log(`  ${font} ${cube} turned ${turn}: read as ${order.slice(0, 3)}`);
      }
    }
  }
  assert.ok(right / total > 0.92, `${right} of ${total} first choice`);
  assert.ok(inTopThree / total > 0.98, `${inTopThree} of ${total} in the top three`);
});

test('a square-on, clean photo is read exactly', () => {
  // No M or W: without an underline those are the same shape turned round.
  const cubes = Grid.parseGrid('QU E T R  A I N S  L O P E  D B U C');
  const image = photo(cubes, { corners: [[40, 40], [600, 40], [600, 600], [40, 600]], noise: 0, blur: 0, turns: new Array(16).fill(0) });
  const result = Scan.readBoard(image, [[40, 40], [600, 40], [600, 600], [40, 600]], templates);
  assert.deepEqual(result.cubes, cubes);
});

test('photos in perspective, with turned cubes, uneven light and noise: nearly every cube read, most misreadings flagged', () => {
  let cells = 0, right = 0, wrongUnflagged = 0;
  for (const font of Object.keys(heldOut)) {
    for (let seed = 1; seed <= 6; seed++) {
      const rnd = random(seed * 7919);
      const cubes = Grid.randomGrid(rnd);
      const image = photo(cubes, { font, corners: CORNERS, seed });
      // The corners are marked a few pixels out, as by a finger.
      const marked = CORNERS.map(([x, y]) => [x + (rnd() - 0.5) * 10, y + (rnd() - 0.5) * 10]);
      const result = Scan.readBoard(image, marked, templates);
      cubes.forEach((cube, i) => {
        cells++;
        if (result.cubes[i] === cube) right++;
        else if (!result.doubtful[i]) wrongUnflagged++;
      });
    }
  }
  assert.ok(right / cells > 0.97, `${right} of ${cells} right`);
  assert.ok(wrongUnflagged <= 2, `${wrongUnflagged} wrong without a flag`);
});

test('an RGBA photo reads the same as a grey one', () => {
  const cubes = Grid.randomGrid(random(5));
  const gray = photo(cubes, { corners: CORNERS, seed: 5 });
  const rgba = { width: gray.width, height: gray.height, data: new Uint8ClampedArray(gray.data.length * 4) };
  gray.data.forEach((v, i) => rgba.data.set([v, v, v, 255], i * 4));
  assert.deepEqual(Scan.readBoard(rgba, CORNERS, templates).cubes, Scan.readBoard(gray, CORNERS, templates).cubes);
});

test('a blank cell gives no letter and is flagged', () => {
  const image = { width: 100, height: 100, data: new Uint8ClampedArray(100 * 100).fill(200) };
  const result = Scan.readBoard(image, [[0, 0], [100, 0], [100, 100], [0, 100]], templates);
  assert.ok(result.glyphs.every((g) => g === null));
  assert.ok(result.doubtful.every(Boolean));
});

test('the cube sets have 16 cubes of six faces', () => {
  for (const set of Object.values(Scan.CUBE_SETS)) {
    assert.equal(set.length, 16);
    for (const cube of set) assert.match(cube, /^[A-Z]{6}$/);
  }
});

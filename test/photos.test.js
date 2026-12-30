'use strict';
// Real photos of a real (worn, classic-style) board, with the corners marked by
// hand and the letters as a person reads them. These guard against changes
// that make reading real boards worse; they are not a promise of accuracy on
// other boards or cameras. Photos: test/fixtures/photos/*.jpg, converted to
// *.gray.gz by tools/photo-fixtures.js. A null letter is one too worn or
// ambiguous to say for sure, and is not counted.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const Scan = require('../src/scan.js');
const Glyphs = require('../src/glyphs.js');

const templates = Scan.prepareTemplates(Glyphs.load());

function load(name) {
  const bytes = zlib.gunzipSync(fs.readFileSync(path.join(__dirname, 'fixtures', 'photos', `${name}.gray.gz`)));
  const end = bytes.indexOf(10);
  return { ...JSON.parse(bytes.subarray(0, end)), data: new Uint8Array(bytes.subarray(end + 1)) };
}

// Corners in the 1000-pixel-wide fixtures, top-left first. On these cubes the
// bar by M, W, N and Z marks the bottom of the letter.
const BOARDS = [
  ['board1', [[222, 12], [740, 15], [755, 552], [220, 545]],
    ['h', 't', 'b', 'i', 'e', 'i', 'h', 's', 'e', 'qu', 'o', 'l', 'g', 'f', 'e', 'n']], // last: N, confirmed by the owner
  ['board2', [[148, 10], [692, 12], [692, 550], [152, 555]],
    ['c', 'b', 'y', 'o', 'r', 'z', 'l', 'x', 'r', 'o', 'r', 'u', 'e', 'f', 'e', null]], // the Z: confirmed by the owner
  ['board3', [[142, 15], [685, 25], [682, 550], [152, 555]],
    ['c', 'w', 'd', 'i', 'h', 's', 'o', 'i', 'e', 'r', 'u', 'o', 'n', 's', 'e', null]], // the W: confirmed by the owner
  ['board4', [[172, 0], [708, 10], [715, 545], [165, 555]],
    ['l', 'w', 'i', 'u', null, 'o', 'b', 'l', 'l', 'l', 'u', 't', 'e', 'f', 'n', 'u']],
];

test('real photos: most cubes read, and nearly every misreading flagged', () => {
  let counted = 0, right = 0, wrongUnflagged = 0;
  const report = [];
  for (const [name, corners, truth] of BOARDS) {
    const result = Scan.readBoard(load(name), corners, templates);
    const misses = [];
    truth.forEach((cube, i) => {
      if (cube === null) return;
      counted++;
      if (result.cubes[i] === cube) right++;
      else {
        misses.push(`${cube}→${result.cubes[i] || '?'}${result.doubtful[i] ? '' : '!'}`);
        if (!result.doubtful[i]) wrongUnflagged++;
      }
    });
    report.push(`${name}: ${misses.join(' ') || 'all right'}`);
  }
  console.log(`  ${right} of ${counted} right (! = wrong and not flagged)\n  ${report.join('\n  ')}`);
  assert.ok(right >= 57, `${right} of ${counted} right`);
  assert.ok(wrongUnflagged <= 1, `${wrongUnflagged} wrong without a flag`);
});

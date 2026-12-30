'use strict';
// Made-up photos of a board, for testing the reader: light cubes with dark
// letters in a font the templates never saw, each turned a random number of
// quarter turns, on a dark tray, seen in perspective, unevenly lit, blurred and
// noisy.
const Scan = require('../src/scan.js');
const heldOut = require('./fixtures/heldout-glyphs.json');

const decode = (b64) => Uint8Array.from(Buffer.from(b64, 'base64'));

function random(seed) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

// cubes: 16 cube strings. corners: where the board's corners land in the photo.
function photo(cubes, { font = 'Trebuchet MS', corners, width = 640, height = 640, seed = 1, noise = 12, blur = 1, turns } = {}) {
  const rnd = random(seed);
  const letters = cubes.map((cube, i) => ({
    pixels: decode(heldOut[font][cube]),
    turn: turns ? turns[i] : Math.floor(rnd() * 4),
  }));
  // Board space: 0–4 across and down, slightly beyond for the tray.
  const toBoard = Scan.invert(Scan.squareToQuad(corners));
  const gray = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [u, v] = Scan.apply(toBoard, x + 0.5, y + 0.5);
      const bx = u * 4, by = v * 4;
      let value = 55; // the tray
      const col = Math.floor(bx), row = Math.floor(by);
      if (col >= 0 && col < 4 && row >= 0 && row < 4) {
        const fx = bx - col, fy = by - row;
        const face = fx > 0.06 && fx < 0.94 && fy > 0.06 && fy < 0.94;
        if (face) {
          value = 215 - 25 * Math.max(Math.abs(fx - 0.5), Math.abs(fy - 0.5)); // a little darker to the rim
          // The letter fills the middle 70% of the face.
          let gx = (fx - 0.15) / 0.7, gy = (fy - 0.15) / 0.7;
          if (gx >= 0 && gx < 1 && gy >= 0 && gy < 1) {
            const { pixels, turn } = letters[row * 4 + col];
            for (let t = 0; t < turn; t++) [gx, gy] = [gy, 1 - gx]; // undo a clockwise turn
            const g = pixels[Math.min(63, Math.floor(gy * 64)) * 64 + Math.min(63, Math.floor(gx * 64))];
            value = value * (g / 255) + 35 * (1 - g / 255);
          }
        } else value = 90; // gaps between cubes
      }
      // Light falling off across the photo.
      value *= 0.75 + 0.35 * (x / width) * (1 - 0.3 * y / height);
      gray[y * width + x] = value;
    }
  }
  // Box blur, then noise.
  let out = gray;
  for (let pass = 0; pass < blur; pass++) {
    const b = new Float32Array(out.length);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let s = 0, n = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const X = x + dx, Y = y + dy;
          if (X >= 0 && X < width && Y >= 0 && Y < height) { s += out[Y * width + X]; n++; }
        }
        b[y * width + x] = s / n;
      }
    }
    out = b;
  }
  const data = new Uint8ClampedArray(width * height);
  for (let i = 0; i < data.length; i++) data[i] = out[i] + (rnd() - 0.5) * 2 * noise;
  return { width, height, data };
}

module.exports = { photo, random };

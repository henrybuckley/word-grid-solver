// Reading a board from a photo. Nothing here touches the page, so the tests can
// run it on made-up photos.
//
//  1. The user marks the four corners of the 16 cubes. A perspective map
//     (homography) takes the unit square onto that quadrilateral, so the photo
//     can be sampled as if taken square on, and cut into 16 cells.
//  2. Each cell is turned into a clean black-and-white letter: split into ink
//     and face by Otsu's threshold, keep the blobs near the middle (the letter,
//     not the cube's edge or shadow), and scale them to fill a 32 × 32 box.
//  3. That is compared with letter shapes drawn from several fonts (glyphs.js)
//     at all four quarter turns, since cubes face every way.
//  4. The 16 faces must come from 16 different cubes. Choosing the cube for
//     each cell that best fits the whole board (the assignment problem) fixes
//     many single misreadings. If no known cube set fits, letters are read
//     independently.
//
// Images are { width, height, data }, data either RGBA (as from a canvas) or
// one grey byte per pixel.
(function (root) {
  'use strict';

  const Grid = typeof module !== 'undefined' ? require('./grid.js') : root.Grid;

  const GLYPH = 32; // side of a cleaned letter
  const FIT = 26; // the letter's longer side inside that box
  const LETTERS = 'abcdefghijklmnopqrstuvwxyz'.split('').map((c) => (c === 'q' ? 'qu' : c));

  // ---- Geometry ---------------------------------------------------------------

  // The map from the unit square to a quadrilateral, corners in order round the
  // edge starting from (0, 0): [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] are the
  // images of (0,0), (1,0), (1,1), (0,1). Returned as a 3 × 3 matrix, row by row.
  function squareToQuad(corners) {
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = corners;
    const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
    const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
    let g = 0, h = 0;
    if (Math.abs(dx3) > 1e-9 || Math.abs(dy3) > 1e-9) {
      const det = dx1 * dy2 - dx2 * dy1;
      g = (dx3 * dy2 - dx2 * dy3) / det;
      h = (dx1 * dy3 - dx3 * dy1) / det;
    }
    return [
      x1 - x0 + g * x1, x3 - x0 + h * x3, x0,
      y1 - y0 + g * y1, y3 - y0 + h * y3, y0,
      g, h, 1,
    ];
  }

  function apply(m, u, v) {
    const w = m[6] * u + m[7] * v + m[8];
    return [(m[0] * u + m[1] * v + m[2]) / w, (m[3] * u + m[4] * v + m[5]) / w];
  }

  function invert(m) {
    const [a, b, c, d, e, f, g, h, i] = m;
    const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g;
    const det = a * A + b * B + c * C;
    return [
      A / det, (c * h - b * i) / det, (b * f - c * e) / det,
      B / det, (a * i - c * g) / det, (c * d - a * f) / det,
      C / det, (b * g - a * h) / det, (a * e - b * d) / det,
    ];
  }

  // Puts four points in order round their centre, so a corner dragged past
  // another still gives a sensible quadrilateral. Starts from the top-left one.
  function orderCorners(points) {
    const cx = points.reduce((s, p) => s + p[0], 0) / 4;
    const cy = points.reduce((s, p) => s + p[1], 0) / 4;
    const sorted = points.slice().sort((p, q) => Math.atan2(p[1] - cy, p[0] - cx) - Math.atan2(q[1] - cy, q[0] - cx));
    let first = 0;
    sorted.forEach((p, k) => { if (p[0] + p[1] < sorted[first][0] + sorted[first][1]) first = k; });
    return sorted.slice(first).concat(sorted.slice(0, first));
  }

  // ---- Pixels -----------------------------------------------------------------

  // Brightness 0–255 per pixel as a Float32Array.
  function toGray(image) {
    const { width, height, data } = image;
    const n = width * height;
    if (data.length === n) return Float32Array.from(data);
    const gray = new Float32Array(n);
    for (let i = 0, j = 0; i < n; i++, j += 4) gray[i] = 0.299 * data[j] + 0.587 * data[j + 1] + 0.114 * data[j + 2];
    return gray;
  }

  function sample(gray, width, height, x, y) {
    x = Math.min(width - 1.001, Math.max(0, x - 0.5));
    y = Math.min(height - 1.001, Math.max(0, y - 0.5));
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    const i = y0 * width + x0;
    return (gray[i] * (1 - fx) + gray[i + 1] * fx) * (1 - fy) + (gray[i + width] * (1 - fx) + gray[i + width + 1] * fx) * fy;
  }

  // The cell at row, col of an n × n board, seen square on, as size × size grey
  // values. inset trims that fraction of the cell from each side, to leave out
  // the gaps between cubes. When the photo has many pixels per patch pixel,
  // each patch pixel averages several samples, so noise is smoothed rather
  // than picked up at random.
  function cellPatch(gray, width, height, map, row, col, { size = 64, inset = 0.08, n = 4 } = {}) {
    const patch = new Float32Array(size * size);
    const span = 1 - 2 * inset;
    const at = (px, py) => apply(map, (col + inset + span * px / size) / n, (row + inset + span * py / size) / n);
    const [ax, ay] = at(0, 0), [bx, by] = at(size, size);
    const footprint = Math.hypot(bx - ax, by - ay) / Math.SQRT2 / size;
    const k = Math.max(1, Math.min(4, Math.round(footprint)));
    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        let sum = 0;
        for (let sy = 0; sy < k; sy++) {
          for (let sx = 0; sx < k; sx++) {
            const [x, y] = at(px + (sx + 0.5) / k, py + (sy + 0.5) / k);
            sum += sample(gray, width, height, x, y);
          }
        }
        patch[py * size + px] = sum / (k * k);
      }
    }
    return patch;
  }

  // A 3 × 3 average, to calm noise before deciding what is ink.
  function smooth(patch, size) {
    const out = new Float32Array(patch.length);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let s = 0, n = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const X = x + dx, Y = y + dy;
          if (X >= 0 && X < size && Y >= 0 && Y < size) { s += patch[Y * size + X]; n++; }
        }
        out[y * size + x] = s / n;
      }
    }
    return out;
  }

  // Otsu's threshold: the grey level that best splits values into two groups.
  function otsu(values) {
    const hist = new Float64Array(256);
    for (const v of values) hist[Math.max(0, Math.min(255, v | 0))]++;
    const total = values.length;
    let sum = 0;
    for (let t = 0; t < 256; t++) sum += t * hist[t];
    let below = 0, sumBelow = 0, best = 0, threshold = 128;
    for (let t = 0; t < 256; t++) {
      below += hist[t];
      if (!below) continue;
      const above = total - below;
      if (!above) break;
      sumBelow += t * hist[t];
      const m0 = sumBelow / below, m1 = (sum - sumBelow) / above;
      const between = below * above * (m0 - m1) ** 2;
      if (between > best) { best = between; threshold = t + 0.5; }
    }
    return threshold;
  }

  // Turns a cell into a clean letter: GLYPH × GLYPH values, 1 for ink.
  // Returns null for a cell with no clear letter in it.
  function cleanGlyph(patch, size = Math.round(Math.sqrt(patch.length))) {
    patch = smooth(patch, size);
    // The threshold comes from the middle of the cell, which is face and letter;
    // the rim can hold shadows and the cube's edges, which would pull it off.
    const middle = [];
    for (let y = Math.floor(size * 0.2); y < Math.ceil(size * 0.8); y++) {
      for (let x = Math.floor(size * 0.2); x < Math.ceil(size * 0.8); x++) middle.push(patch[y * size + x]);
    }
    const threshold = otsu(middle);
    let dark = 0, darkSum = 0, lightSum = 0;
    for (const v of patch) {
      if (v < threshold) { dark++; darkSum += v; } else lightSum += v;
    }
    if (!dark || dark === patch.length) return null;
    if (lightSum / (patch.length - dark) - darkSum / dark < 30) return null; // too little contrast
    // Ink is the smaller group: dark letters on light cubes, or the reverse.
    const inkIsDark = dark <= patch.length / 2;
    const ink = new Uint8Array(patch.length);
    for (let i = 0; i < patch.length; i++) ink[i] = (patch[i] < threshold) === inkIsDark ? 1 : 0;

    // Blobs of touching ink pixels.
    const label = new Int32Array(patch.length).fill(-1);
    const blobs = [];
    for (let start = 0; start < patch.length; start++) {
      if (!ink[start] || label[start] >= 0) continue;
      const blob = { area: 0, sx: 0, sy: 0, x0: size, y0: size, x1: -1, y1: -1, edge: false, pixels: [] };
      const stack = [start];
      label[start] = blobs.length;
      while (stack.length) {
        const i = stack.pop();
        const x = i % size, y = (i - x) / size;
        blob.area++; blob.sx += x; blob.sy += y; blob.pixels.push(i);
        if (x < blob.x0) blob.x0 = x;
        if (x > blob.x1) blob.x1 = x;
        if (y < blob.y0) blob.y0 = y;
        if (y > blob.y1) blob.y1 = y;
        if (x === 0 || y === 0 || x === size - 1 || y === size - 1) blob.edge = true;
        for (const j of [x > 0 ? i - 1 : -1, x < size - 1 ? i + 1 : -1, y > 0 ? i - size : -1, y < size - 1 ? i + size : -1]) {
          if (j >= 0 && ink[j] && label[j] < 0) { label[j] = blobs.length; stack.push(j); }
        }
      }
      blobs.push(blob);
    }
    // The letter's main stroke: the biggest blob whose middle is near the
    // middle of the cell. Then any other blobs clear of the cell's edge that are
    // not specks (the u of Qu, the parts of a broken stroke).
    const central = (b) => {
      const cx = b.sx / b.area / size, cy = b.sy / b.area / size;
      return cx > 0.2 && cx < 0.8 && cy > 0.2 && cy < 0.8;
    };
    // Shadows and the edges of the cube reach the rim of the cell; a letter
    // only does if the corners were marked a little off, and then its middle is
    // still near the cell's middle.
    const span = (b) => Math.max(b.x1 - b.x0, b.y1 - b.y0) / size;
    const rim = (b) => b.edge && (span(b) > 0.8 || !central(b));
    const candidates = blobs.filter((b) => !rim(b));
    const main = candidates.filter(central).sort((a, b) => b.area - a.area)[0];
    if (!main || main.area < patch.length * 0.01) return null;
    const keep = candidates.filter((b) => b === main || (!b.edge && b.area >= main.area * 0.04 && (central(b) || b.area >= main.area * 0.2)));
    let x0 = size, y0 = size, x1 = -1, y1 = -1;
    const mask = new Uint8Array(patch.length);
    for (const b of keep) {
      for (const i of b.pixels) mask[i] = 1;
      x0 = Math.min(x0, b.x0); y0 = Math.min(y0, b.y0); x1 = Math.max(x1, b.x1); y1 = Math.max(y1, b.y1);
    }
    return fitBox(mask, size, x0, y0, x1 + 1, y1 + 1);
  }

  // Scales the box [x0, x1) × [y0, y1) of mask so its longer side is FIT,
  // centred in GLYPH × GLYPH, keeping its shape. Each output pixel averages
  // a 3 × 3 spread of samples, so edges come out soft.
  function fitBox(mask, size, x0, y0, x1, y1) {
    const out = new Float32Array(GLYPH * GLYPH);
    const w = x1 - x0, h = y1 - y0;
    const scale = Math.max(w, h) / FIT; // source pixels per output pixel
    const ox = x0 + w / 2 - (GLYPH / 2) * scale, oy = y0 + h / 2 - (GLYPH / 2) * scale;
    for (let y = 0; y < GLYPH; y++) {
      for (let x = 0; x < GLYPH; x++) {
        let sum = 0;
        for (let sy = 0; sy < 3; sy++) {
          for (let sx = 0; sx < 3; sx++) {
            const X = Math.floor(ox + (x + (sx + 0.5) / 3) * scale);
            const Y = Math.floor(oy + (y + (sy + 0.5) / 3) * scale);
            if (X >= x0 && X < x1 && Y >= y0 && Y < y1) sum += mask[Y * size + X];
          }
        }
        out[y * GLYPH + x] = sum / 9;
      }
    }
    return out;
  }

  // ---- Matching -----------------------------------------------------------------

  // A quarter turn clockwise, turns times.
  function rotate(glyph, turns) {
    let g = glyph;
    for (let t = 0; t < (turns & 3); t++) {
      const r = new Float32Array(g.length);
      for (let y = 0; y < GLYPH; y++) for (let x = 0; x < GLYPH; x++) r[x * GLYPH + (GLYPH - 1 - y)] = g[y * GLYPH + x];
      g = r;
    }
    return g;
  }

  // Blurred, minus its mean, scaled to length 1: the dot product of two of
  // these is their correlation, near 1 for the same shape. The blur forgives
  // small differences in stroke weight and position.
  function signature(glyph) {
    let g = glyph;
    for (let pass = 0; pass < 2; pass++) {
      const b = new Float32Array(g.length);
      for (let y = 0; y < GLYPH; y++) {
        for (let x = 0; x < GLYPH; x++) {
          let s = 0, n = 0;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              const X = x + dx, Y = y + dy;
              if (X >= 0 && X < GLYPH && Y >= 0 && Y < GLYPH) { s += g[Y * GLYPH + X]; n++; }
            }
          }
          b[y * GLYPH + x] = s / n;
        }
      }
      g = b;
    }
    let mean = 0;
    for (const v of g) mean += v;
    mean /= g.length;
    let norm = 0;
    for (let i = 0; i < g.length; i++) { g[i] -= mean; norm += g[i] * g[i]; }
    norm = Math.sqrt(norm) || 1;
    for (let i = 0; i < g.length; i++) g[i] /= norm;
    return g;
  }

  const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

  // Templates: { cube: [glyph, ...] } (one glyph per font) → signatures.
  // "m_" holds underlined m's: some sets underline M, W, N and Z, the letters
  // that turn into each other, to show which way up they are.
  function prepareTemplates(glyphs) {
    const prepared = [];
    for (const [key, list] of Object.entries(glyphs)) {
      const cube = key.replace('_', '');
      if (!LETTERS.includes(cube)) continue;
      for (const glyph of list) prepared.push({ cube, underlined: key.endsWith('_'), sig: signature(glyph) });
    }
    return prepared;
  }

  // Pairs that are one shape turned round; without an underline to say which
  // way up, reading one as the other is a guess.
  const TWINS = { m: 'w', w: 'm', n: 'z', z: 'n' };

  // How well a cleaned letter matches each cube letter: the best correlation
  // over fonts and quarter turns, as { cube: score }.
  // Also says, as scores.underlined, whether the best match overall was an
  // underlined letter.
  function matchGlyph(glyph, templates) {
    const scores = Object.fromEntries(LETTERS.map((c) => [c, -1]));
    let best = -2, underlined = false;
    for (let t = 0; t < 4; t++) {
      const sig = signature(rotate(glyph, t));
      for (const template of templates) {
        const s = dot(sig, template.sig);
        if (s > scores[template.cube]) scores[template.cube] = s;
        if (s > best) { best = s; underlined = template.underlined; }
      }
    }
    Object.defineProperty(scores, 'underlined', { value: underlined, enumerable: false });
    return scores;
  }

  // Scores → probabilities. Correlations of a true match are typically 0.1–0.3
  // above the runner-up; the temperature turns that into strong odds.
  function toProbabilities(scores, temperature = 0.03) {
    const best = Math.max(...Object.values(scores));
    const p = {};
    let sum = 0;
    for (const c of LETTERS) { p[c] = Math.exp((scores[c] - best) / temperature); sum += p[c]; }
    for (const c of LETTERS) p[c] /= sum;
    return p;
  }

  // ---- Cubes --------------------------------------------------------------------

  // Minimum-cost assignment of rows to columns in a square cost matrix
  // (the Hungarian method). Returns, for each row, its column.
  function assignment(cost) {
    const n = cost.length;
    const u = new Float64Array(n + 1), v = new Float64Array(n + 1);
    const p = new Int32Array(n + 1), way = new Int32Array(n + 1);
    for (let i = 1; i <= n; i++) {
      p[0] = i;
      let j0 = 0;
      const minv = new Float64Array(n + 1).fill(Infinity);
      const used = new Uint8Array(n + 1);
      do {
        used[j0] = 1;
        const i0 = p[j0];
        let delta = Infinity, j1 = 0;
        for (let j = 1; j <= n; j++) {
          if (used[j]) continue;
          const cur = cost[i0 - 1][j - 1] - u[i0] - v[j];
          if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
          if (minv[j] < delta) { delta = minv[j]; j1 = j; }
        }
        for (let j = 0; j <= n; j++) {
          if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else minv[j] -= delta;
        }
        j0 = j1;
      } while (p[j0] !== 0);
      do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
    }
    const result = new Array(n);
    for (let j = 1; j <= n; j++) result[p[j] - 1] = j - 1;
    return result;
  }

  const faces = (cube) => [...new Set(cube.toLowerCase().replace(/q/g, '1').split(''))].map((c) => (c === '1' ? 'qu' : c));

  // Best letters for the cells given one cube set: { cubes, cost }.
  function fitCubeSet(probabilities, set) {
    const floor = 1e-6;
    const choice = [];
    const cost = probabilities.map((p, cell) => set.map((cube, k) => {
      let best = Infinity, letter = null;
      for (const f of faces(cube)) {
        const c = -Math.log(Math.max(floor, p ? p[f] : 1 / 26));
        if (c < best) { best = c; letter = f; }
      }
      (choice[cell] ||= [])[k] = letter;
      return best;
    }));
    const cubeFor = assignment(cost);
    return {
      cubes: cubeFor.map((k, cell) => choice[cell][k]),
      cost: cubeFor.reduce((s, k, cell) => s + cost[cell][k], 0),
    };
  }

  const CUBE_SETS = { modern: Grid.CUBES, classic: Grid.CLASSIC_CUBES };

  // ---- The whole board ----------------------------------------------------------

  // image: as described at the top. corners: four [x, y] points in the image,
  // the outer corners of the 4 × 4 cubes, in any order. templates: from
  // prepareTemplates. cubeSet: 'auto' (the best-fitting known set, or none if
  // none fits), 'modern', 'classic' or 'none'.
  //
  // Returns { cubes, doubtful, glyphs, guesses, set } with an entry per cell:
  // the letter read, whether to check it, the cleaned letter (or null) and the
  // three likeliest letters with their probabilities.
  function readBoard(image, corners, templates, { cubeSet = 'auto', n = 4 } = {}) {
    const gray = toGray(image);
    const map = squareToQuad(orderCorners(corners));
    const glyphs = [], probabilities = [], underlined = [];
    for (let row = 0; row < n; row++) {
      for (let col = 0; col < n; col++) {
        const glyph = cleanGlyph(cellPatch(gray, image.width, image.height, map, row, col, { n }));
        glyphs.push(glyph);
        const scores = glyph && matchGlyph(glyph, templates);
        probabilities.push(scores ? toProbabilities(scores) : null);
        underlined.push(Boolean(scores && scores.underlined));
      }
    }
    const likeliest = probabilities.map((p) => (p ? LETTERS.slice().sort((a, b) => p[b] - p[a]) : []));
    const free = { cubes: likeliest.map((l) => l[0] || ''), cost: 0 };
    free.cost = probabilities.reduce((s, p, i) => s + (p ? -Math.log(Math.max(1e-6, p[free.cubes[i]])) : 0), 0);

    let chosen = free, set = 'none';
    if (n === 4 && cubeSet !== 'none') {
      const names = cubeSet === 'auto' ? Object.keys(CUBE_SETS) : [cubeSet];
      for (const name of names) {
        const fit = fitCubeSet(probabilities, CUBE_SETS[name]);
        // In auto, a set must explain the board nearly as well as free reading:
        // a board from an unknown set should not be forced into a known one.
        const allowance = cubeSet === 'auto' ? 8 : Infinity;
        if (fit.cost - free.cost < allowance && (set === 'none' || fit.cost < chosen.cost)) { chosen = fit; set = name; }
      }
    }
    const doubtful = chosen.cubes.map((cube, i) => {
      const p = probabilities[i];
      return !p || !cube || p[cube] < 0.7 || cube !== free.cubes[i] || (cube in TWINS && !underlined[i]);
    });
    const guesses = probabilities.map((p, i) => likeliest[i].slice(0, 3).map((c) => [c, p[c]]));
    return { cubes: chosen.cubes, doubtful, glyphs, guesses, set };
  }

  const api = {
    GLYPH, LETTERS, CUBE_SETS,
    squareToQuad, apply, invert, orderCorners, toGray, cellPatch, otsu, cleanGlyph, fitBox,
    rotate, signature, prepareTemplates, matchGlyph, toProbabilities, assignment, fitCubeSet, readBoard,
  };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Scan = api;
})(globalThis);

// The photo dialog: choose or take a photo, drag four handles onto the board's
// corners, see what is read, and put it in the grid. The reading itself is in
// scan.js.
(function () {
  'use strict';

  const Scan = globalThis.Scan;
  const { label } = globalThis.Grid;
  const $ = (id) => document.getElementById(id);
  const dialog = $('scan'), canvas = $('scanCanvas'), ctx = canvas.getContext('2d');
  const readEl = $('scanRead'), status = $('scanStatus'), cubeSet = $('cubeSet');
  const MAX_SIDE = 1200; // photos are scaled down to this before reading
  const HANDLE = 14; // handle radius, CSS pixels

  let templates = null;
  let photo = null; // { bitmap, image: {width, height, data} }
  let corners = null; // four [x, y] in photo pixels
  let result = null;
  let view = { scale: 1, x: 0, y: 0 }; // photo pixels → canvas CSS pixels
  // Each finger (or the mouse) holding a corner: pointer id → corner index.
  // Several can be held at once. lastMoved gets the magnifier.
  const held = new Map();
  let lastMoved = -1;

  // ---- Loading a photo -----------------------------------------------------------

  async function open(file) {
    if (!file) return;
    status.textContent = 'Opening the photo…';
    if (!dialog.open) show();
    try {
      const bitmap = await createImageBitmap(file); // follows the photo's own rotation
      const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
      const width = Math.round(bitmap.width * scale), height = Math.round(bitmap.height * scale);
      const off = new OffscreenCanvas(width, height);
      const offCtx = off.getContext('2d');
      offCtx.drawImage(bitmap, 0, 0, width, height);
      photo = { bitmap: off, image: offCtx.getImageData(0, 0, width, height) };
      // On a phone the photo area takes the photo's own shape.
      $('scanStage').style.aspectRatio = `${width} / ${height}`;
      // Start with a square in the middle; boards are usually photographed so.
      const side = Math.min(width, height) * 0.92;
      const x0 = (width - side) / 2, y0 = (height - side) / 2;
      corners = [[x0, y0], [x0 + side, y0], [x0 + side, y0 + side], [x0, y0 + side]];
      layout();
      read();
      if (phone()) dialog.scrollIntoView({ block: 'start' });
    } catch (error) {
      status.textContent = `Could not open that photo (${error.message}).`;
    }
  }

  // On a phone the dialog replaces the page in the normal flow rather than
  // floating over it: in the Claude app the page's frame can be taller than
  // the screen, and a full-height overlay then hides its buttons off screen.
  const phone = () => matchMedia('(max-width: 760px)').matches;
  function show() {
    if (phone()) {
      document.body.classList.add('scanning');
      dialog.show();
      dialog.scrollIntoView({ block: 'start' });
    } else dialog.showModal();
  }
  dialog.addEventListener('close', () => {
    document.body.classList.remove('scanning');
    $('board').scrollIntoView({ block: 'start' });
  });

  for (const id of ['photoFile', 'photoFile2']) {
    $(id).addEventListener('change', (event) => {
      open(event.target.files[0]);
      event.target.value = ''; // so the same photo can be chosen again
    });
  }

  // ---- Drawing ----------------------------------------------------------------

  function layout() {
    const box = canvas.parentElement.getBoundingClientRect();
    const dpr = devicePixelRatio || 1;
    canvas.width = Math.round(box.width * dpr);
    canvas.height = Math.round(box.height * dpr);
    canvas.style.width = box.width + 'px';
    canvas.style.height = box.height + 'px';
    if (photo) {
      const { width, height } = photo.image;
      const scale = Math.min(box.width / width, box.height / height);
      view = { scale, x: (box.width - width * scale) / 2, y: (box.height - height * scale) / 2 };
    }
    draw();
  }

  const toView = ([x, y]) => [view.x + x * view.scale, view.y + y * view.scale];
  const toPhoto = ([x, y]) => [(x - view.x) / view.scale, (y - view.y) / view.scale];

  function draw() {
    const dpr = devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!photo) return;
    const { width, height } = photo.image;
    ctx.drawImage(photo.bitmap, view.x, view.y, width * view.scale, height * view.scale);

    // The 4 × 4 grid as the reader will cut it.
    const map = Scan.squareToQuad(Scan.orderCorners(corners));
    const at = (u, v) => toView(Scan.apply(map, u, v));
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#7aa7ffcc';
    ctx.beginPath();
    for (let k = 0; k <= 4; k++) {
      ctx.moveTo(...at(k / 4, 0)); ctx.lineTo(...at(k / 4, 1));
      ctx.moveTo(...at(0, k / 4)); ctx.lineTo(...at(1, k / 4));
    }
    ctx.stroke();
    // What was read, in each cell's corner; amber where unsure.
    if (result) {
      ctx.font = '600 15px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      result.cubes.forEach((cube, i) => {
        const [x, y] = at((i % 4) / 4 + 0.012, Math.floor(i / 4) / 4 + 0.012);
        const text = label(cube) || '?';
        ctx.fillStyle = '#0b0e14cc';
        ctx.fillRect(x, y, ctx.measureText(text).width + 8, 20);
        ctx.fillStyle = result.doubtful[i] ? '#f0b44c' : '#e4e8ef';
        ctx.fillText(text, x + 4, y + 3);
      });
    }
    for (const [k, p] of corners.entries()) {
      const [x, y] = toView(p);
      ctx.beginPath();
      ctx.arc(x, y, HANDLE, 0, Math.PI * 2);
      ctx.fillStyle = [...held.values()].includes(k) ? '#7aa7ff' : '#7aa7ff66';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#fff';
      ctx.stroke();
    }
    if (held.size && lastMoved >= 0) loupe(corners[lastMoved]);
  }

  // A magnified view around the corner being dragged, in the canvas corner
  // furthest from it, as a finger hides what is under it.
  function loupe(point) {
    const size = 140, zoom = 3;
    const [hx, hy] = toView(point);
    const w = canvas.width / (devicePixelRatio || 1), h = canvas.height / (devicePixelRatio || 1);
    const lx = hx < w / 2 ? w - size - 10 : 10, ly = hy < h / 2 ? h - size - 10 : 10;
    const half = size / zoom / 2 / view.scale; // photo pixels either side
    ctx.save();
    ctx.beginPath();
    ctx.rect(lx, ly, size, size);
    ctx.clip();
    ctx.fillStyle = '#0b0e14';
    ctx.fillRect(lx, ly, size, size);
    ctx.drawImage(photo.bitmap, point[0] - half, point[1] - half, half * 2, half * 2, lx, ly, size, size);
    ctx.strokeStyle = '#7aa7ff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(lx + size / 2, ly); ctx.lineTo(lx + size / 2, ly + size);
    ctx.moveTo(lx, ly + size / 2); ctx.lineTo(lx + size, ly + size / 2);
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = '#fff';
    ctx.strokeRect(lx, ly, size, size);
  }

  // ---- Dragging the corners --------------------------------------------------

  const pointer = (event) => {
    const r = canvas.getBoundingClientRect();
    return [event.clientX - r.left, event.clientY - r.top];
  };

  canvas.addEventListener('pointerdown', (event) => {
    if (!photo) return;
    const p = pointer(event);
    const taken = [...held.values()];
    let best = -1, bestDistance = event.pointerType === 'mouse' ? 24 : 44;
    corners.forEach((c, k) => {
      if (taken.includes(k)) return; // already under another finger
      const [x, y] = toView(c);
      const d = Math.hypot(x - p[0], y - p[1]);
      if (d < bestDistance) { bestDistance = d; best = k; }
    });
    if (best < 0) return;
    held.set(event.pointerId, best);
    lastMoved = focusCorner = best;
    try { canvas.setPointerCapture(event.pointerId); } catch (error) { /* already gone */ }
    event.preventDefault();
    draw();
  });
  canvas.addEventListener('pointermove', (event) => {
    const k = held.get(event.pointerId);
    if (k === undefined) return;
    const [x, y] = toPhoto(pointer(event));
    const { width, height } = photo.image;
    lastMoved = k;
    corners[k] = [Math.max(0, Math.min(width, x)), Math.max(0, Math.min(height, y))];
    draw();
  });
  // Read again once every corner has been let go.
  const release = (event) => {
    if (!held.delete(event.pointerId)) return;
    if (held.size) draw();
    else read();
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  // Arrow keys nudge the last corner touched, for fine placement.
  let focusCorner = 0;
  canvas.tabIndex = 0;
  canvas.addEventListener('keydown', (event) => {
    const moves = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (event.key === 'Tab' || !photo) return;
    if (/^[1-4]$/.test(event.key)) { focusCorner = Number(event.key) - 1; return; }
    if (!(event.key in moves)) return;
    event.preventDefault();
    const step = (event.shiftKey ? 10 : 1) / view.scale;
    const [dx, dy] = moves[event.key];
    corners[focusCorner] = [corners[focusCorner][0] + dx * step, corners[focusCorner][1] + dy * step];
    draw();
    clearTimeout(nudgeTimer);
    nudgeTimer = setTimeout(read, 250);
  });
  let nudgeTimer = 0;

  // ---- Reading ------------------------------------------------------------------

  function read() {
    if (!photo) return;
    templates ||= Scan.prepareTemplates(globalThis.Glyphs.load());
    const start = performance.now();
    result = Scan.readBoard(photo.image, corners, templates, { cubeSet: cubeSet.value });
    const unsure = result.doubtful.filter(Boolean).length;
    const setName = { modern: 'the modern cube set', classic: 'the classic cube set', none: 'no cube set' }[result.set];
    status.textContent = `Read in ${Math.round(performance.now() - start)} ms, fitted to ${setName}. `
      + (unsure ? `${unsure} unsure, in amber: you can fix them in the grid.` : 'Sure of every cube.');
    showRead();
    draw();
  }

  // The 16 letters read, each with the cleaned shape it was read from, so a
  // misreading can be traced to a badly placed corner or a worn cube.
  function showRead() {
    const grid = document.createElement('div');
    grid.className = 'scan-grid';
    result.cubes.forEach((cube, i) => {
      const cell = document.createElement('div');
      cell.className = 'scan-cell' + (result.doubtful[i] ? ' doubt' : '');
      const glyph = result.glyphs[i];
      const thumb = document.createElement('canvas');
      thumb.width = thumb.height = Scan.GLYPH;
      if (glyph) {
        const img = new ImageData(Scan.GLYPH, Scan.GLYPH);
        glyph.forEach((v, k) => img.data.set([v * 228, v * 232, v * 239, 255], k * 4));
        thumb.getContext('2d').putImageData(img, 0, 0);
      }
      const text = document.createElement('span');
      text.textContent = label(cube) || '?';
      const guesses = result.guesses[i].map(([c, p]) => `${label(c)} ${Math.round(p * 100)}%`).join(', ');
      cell.title = glyph ? `Likeliest: ${guesses}` : 'No letter found here';
      cell.append(thumb, text);
      grid.append(cell);
    });
    readEl.replaceChildren(grid);
  }

  cubeSet.addEventListener('change', read);
  $('scanUse').addEventListener('click', () => {
    if (!result) return;
    globalThis.WordGridApp.setGrid(result.cubes, result.doubtful);
    dialog.close();
  });
  $('scanCancel').addEventListener('click', () => dialog.close());
  addEventListener('resize', () => { if (dialog.open) layout(); });
})();

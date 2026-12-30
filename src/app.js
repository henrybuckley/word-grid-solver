(function () {
  'use strict';

  const { parseCubes, randomGrid, label } = globalThis.Grid;
  const { Dictionary } = globalThis.WordDictionary;
  const { solve } = globalThis.Solver;

  const SIZE = 4;
  const CELLS = SIZE * SIZE;
  const $ = (id) => document.getElementById(id);
  const gridEl = $('grid'), trace = $('trace'), whole = $('whole');
  const totals = $('totals'), wordsEl = $('words'), shown = $('shown');
  const lengthSelect = $('length'), search = $('search');

  let cubes = new Array(CELLS).fill('');
  let dictionary = null;
  let result = null;
  let pinned = null; // the word button whose path stays shown

  // ---- The grid -------------------------------------------------------------

  const cells = [];
  for (let i = 0; i < CELLS; i++) {
    const cell = document.createElement('div');
    cell.className = 'cell';
    cell.setAttribute('role', 'gridcell');
    const input = document.createElement('input');
    Object.assign(input, { type: 'text', autocomplete: 'off', spellcheck: false });
    input.setAttribute('autocapitalize', 'characters');
    input.setAttribute('enterkeyhint', 'next');
    input.setAttribute('aria-label', `Row ${Math.floor(i / SIZE) + 1}, column ${(i % SIZE) + 1}`);
    const step = document.createElement('span');
    step.className = 'step';
    cell.append(input, step);
    gridEl.append(cell);
    cells.push({ cell, input, step });
    input.addEventListener('focus', () => input.select());
    input.addEventListener('keydown', (event) => onKey(event, i));
    input.addEventListener('input', () => onInput(i));
    input.addEventListener('paste', (event) => {
      event.preventDefault();
      fill(parseCubes(event.clipboardData.getData('text')), i);
    });
  }

  const focus = (i) => cells[Math.max(0, Math.min(CELLS - 1, i))].input.focus();

  // doubt: outline the cube for checking (after reading a photo). Any other
  // change to the cube clears it.
  function setCube(i, cube, doubt = false) {
    cubes[i] = cube;
    cells[i].input.value = label(cube);
    cells[i].cell.classList.toggle('doubt', doubt);
  }

  const scanNote = $('scanNote');
  function updateScanNote() {
    const n = cells.filter(({ cell }) => cell.classList.contains('doubt')).length;
    scanNote.hidden = !n;
    scanNote.textContent = `Read from the photo. Check the ${n === 1 ? 'cube' : `${n} cubes`} outlined in amber: type over any that are wrong.`;
  }

  // Puts several cubes in, from cell `from` onwards; a full grid's worth
  // replaces the whole grid wherever it was pasted.
  function fill(list, from) {
    if (!list.length) return;
    if (list.length >= CELLS) from = 0;
    list.slice(0, CELLS - from).forEach((cube, k) => setCube(from + k, cube));
    focus(Math.min(CELLS - 1, from + list.length));
    changed();
  }

  function onKey(event, i) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key;
    const moves = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -SIZE, ArrowDown: SIZE };
    if (key in moves) {
      event.preventDefault();
      const to = i + moves[key];
      if (to >= 0 && to < CELLS) focus(to);
    } else if (key === 'Backspace') {
      event.preventDefault();
      if (cubes[i]) setCube(i, '');
      else if (i > 0) { setCube(i - 1, ''); focus(i - 1); }
      changed();
    } else if (key === 'Delete') {
      event.preventDefault();
      setCube(i, '');
      changed();
    } else if (key === 'Enter') {
      event.preventDefault();
      solveNow(true);
    } else if (key === 'Home' || key === 'End') {
      event.preventDefault();
      focus(key === 'Home' ? 0 : CELLS - 1);
    } else if (/^[a-z]$/i.test(key)) {
      event.preventDefault();
      setCube(i, parseCubes(key)[0]);
      if (i < CELLS - 1) focus(i + 1);
      else cells[i].input.select();
      changed();
    } else if (key.length === 1 && key !== 'Tab') {
      event.preventDefault(); // digits, punctuation: not a cube
    }
  }

  // Phone keyboards often send no usable key, so read what landed in the box.
  function onInput(i) {
    // If the old letter was not replaced, keep only what was typed beside it.
    let value = cells[i].input.value;
    const old = label(cubes[i]);
    if (old && value.length > old.length) {
      if (value.startsWith(old)) value = value.slice(old.length);
      else if (value.endsWith(old)) value = value.slice(0, -old.length);
    }
    const list = parseCubes(value);
    if (list.length <= 1) {
      setCube(i, list[0] || '');
      if (list.length && i < CELLS - 1) focus(i + 1);
      changed();
    } else fill(list, i);
  }

  // The grid as text, blank (a dot) for an empty cube, without trailing empties.
  // The address uses '-', as it keeps to letters, digits and hyphens.
  const gridText = (gap, blank = '.') => cubes.map((c) => label(c) || blank).join(gap).replace(/[-.\s]+$/, '');

  // The letter box: the rows of four separated by dashes, as in
  // QuETR-AINS-LOPE-DMUC, with '.' for an empty cube. trailing ends a full row
  // with its dash too, so typing runs straight on into the next row.
  // typed: how many cubes were typed, empty ones included, so empties typed
  // at the end are kept while typing.
  function wholeText(trailing = false, typed = 0) {
    let n = CELLS;
    while (n > 0 && !cubes[n - 1]) n--;
    n = Math.max(n, Math.min(typed, CELLS));
    let text = '';
    for (let i = 0; i < n; i++) {
      text += cubes[i] === 'qu' ? 'Q' : label(cubes[i]) || '.'; // Qu takes one character here
      if ((i + 1) % SIZE === 0 && i + 1 < CELLS && (i + 1 < n || trailing)) text += '-';
    }
    return text;
  }

  // Draw the letter box's text as small tiles, one per cube (Qu as one),
  // following the field's scroll so they stay under the caret.
  const tilesEl = $('wholeTiles').firstElementChild;
  function drawTiles() {
    const parts = [...whole.value];
    tilesEl.replaceChildren(...parts.map((part) => {
      const span = document.createElement('span');
      if (part === '-') { span.className = 'dash'; span.textContent = part; return span; }
      span.className = part === '.' ? 'tile empty' : part === 'Q' ? 'tile qu' : 'tile';
      span.textContent = part; // invisible: keeps the room the letters take in the box
      if (part !== '.') span.dataset.l = part === 'Q' ? 'Qu' : part; // drawn on the tile
      return span;
    }));
    fitTiles();
    tilesEl.style.transform = `translateX(${-whole.scrollLeft}px)`;
  }
  // Shrink the letters if needed so every cube fits in the box, even 16 Qu.
  // Width grows in step with the font size, so one measurement says how much.
  const wholeBox = $('wholeBox');
  function fitTiles() {
    const style = getComputedStyle(whole);
    const room = whole.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 3; // 3: the caret
    const fit = parseFloat(wholeBox.style.getPropertyValue('--whole-fit')) || 1;
    const natural = tilesEl.getBoundingClientRect().width / fit;
    const next = natural > room && room > 0 ? Math.floor((room / natural) * 1000) / 1000 : 1;
    if (next !== fit) wholeBox.style.setProperty('--whole-fit', next);
  }
  addEventListener('resize', () => { fitTiles(); followScroll(); });
  const followScroll = () => requestAnimationFrame(() => { tilesEl.style.transform = `translateX(${-whole.scrollLeft}px)`; });
  for (const type of ['scroll', 'keyup', 'click', 'select', 'focus', 'blur']) whole.addEventListener(type, followScroll);

  // After any change to the cubes: keep the text field and the address in step,
  // and solve if the grid is full.
  function changed() {
    updateScanNote();
    if (document.activeElement !== whole) whole.value = wholeText();
    drawTiles();
    const filled = cubes.filter(Boolean).length;
    try { // a sandboxed frame may refuse to change the address
      history.replaceState(null, '', filled ? '#' + gridText('', '-').toLowerCase() : location.pathname + location.search);
    } catch (error) { /* the grid just isn't kept in the address */ }
    if (filled === CELLS) solveNow(false);
    else {
      result = null;
      unpin();
      showTrace(null);
      totals.textContent = `Fill all 16 cubes to solve (${CELLS - filled} to go)`;
      wordsEl.replaceChildren();
      shown.textContent = '';
    }
  }

  // Only letters can be typed or pasted here: anything else is refused, and a
  // paste keeps just its letters. The dashes are put in by the page, and a dot
  // only shows a cube left empty some other way (Clear, a scan).
  const letters = (text) => (text || '').replace(/[^a-z]/gi, '');
  // In the box each cube is one character, so every tile gets the same room:
  // Qu is kept as a lone Q there (and drawn as Qu). Text coming in has its
  // "qu" turned into that Q; text copied out gets its u back.
  const toBox = (text) => text.replace(/qu/gi, 'Q');
  const fromBox = (text) => text.replace(/q/gi, 'Qu');
  const insertLetters = (text, inputType) => {
    if (!text) return;
    whole.setRangeText(text, whole.selectionStart, whole.selectionEnd, 'end');
    whole.dispatchEvent(new InputEvent('input', { inputType, data: text, bubbles: true }));
  };
  whole.addEventListener('beforeinput', (event) => {
    if (/^insert(Text|ReplacementText)$/.test(event.inputType) && event.data && letters(event.data) !== event.data) {
      event.preventDefault();
      insertLetters(letters(event.data), event.inputType);
    }
  });
  whole.addEventListener('paste', (event) => {
    event.preventDefault();
    insertLetters(toBox(letters(event.clipboardData && event.clipboardData.getData('text'))), 'insertFromPaste');
  });
  for (const type of ['copy', 'cut']) {
    whole.addEventListener(type, (event) => {
      const { selectionStart: from, selectionEnd: to } = whole;
      if (from === to || !event.clipboardData) return;
      event.preventDefault();
      event.clipboardData.setData('text/plain', fromBox(whole.value.slice(from, to)));
      if (type === 'cut') {
        whole.setRangeText('', from, to, 'end');
        whole.dispatchEvent(new InputEvent('input', { inputType: 'deleteByCut', bubbles: true }));
      }
    });
  }

  // Dashes are only separators, so they are dropped before reading. After
  // every change the text is redrawn as capitals with the dashes put in, and
  // the caret is put back after the same cube.
  let before = '';
  whole.addEventListener('input', (event) => {
    let text = whole.value, caret = whole.selectionStart;
    const atEnd = caret === text.length, type = event.inputType || '';
    // Backspace over a dash takes the cube before it too, as there is nothing
    // else to delete there.
    if (type === 'deleteContentBackward' && caret > 0 && before[caret] === '-' && text === before.slice(0, caret) + before.slice(caret + 1)) {
      text = text.slice(0, caret - 1) + text.slice(caret);
      caret--;
    }
    // One character, one cube: a q is Qu, a dot an empty cube.
    const read = (part) => [...part.replace(/[^a-z.]/gi, '').toLowerCase()].map((c) => (c === '.' ? '' : c === 'q' ? 'qu' : c));
    const list = read(text), cubesBefore = read(text.slice(0, caret)).length;
    for (let i = 0; i < CELLS; i++) setCube(i, list[i] || '');
    whole.value = wholeText(atEnd && !/^delete/.test(type), list.length);
    // The caret goes after the same number of cubes as before.
    let at = 0;
    if (atEnd) at = whole.value.length;
    else for (let n = 0; n < cubesBefore && at < whole.value.length; at++) if (whole.value[at] !== '-') n++;
    whole.setSelectionRange(at, at);
    before = whole.value;
    changed();
  });
  whole.addEventListener('focus', () => { before = whole.value; });
  whole.addEventListener('keydown', (event) => { if (event.key === 'Enter') solveNow(true); });
  whole.addEventListener('change', () => changed()); // tidy the text once left

  $('random').addEventListener('click', () => {
    randomGrid().forEach((cube, i) => setCube(i, cube));
    changed();
  });
  $('clear').addEventListener('click', () => {
    cubes.fill('');
    cubes.forEach((_, i) => setCube(i, ''));
    changed();
    focus(0);
  });
  $('solve').addEventListener('click', () => solveNow(true));

  // ---- Solving and the list ----------------------------------------------------

  function solveNow(fromUser) {
    if (!dictionary) return;
    const missing = cubes.findIndex((c) => !c);
    if (missing >= 0) {
      if (fromUser) focus(missing);
      return;
    }
    result = solve(cubes, dictionary);
    unpin();
    showTrace(null);
    totals.textContent = `${result.count} word${result.count === 1 ? '' : 's'}, ${result.total} point${result.total === 1 ? '' : 's'}`;
    render();
    // On a phone the list is below the grid; take the user to it.
    if (fromUser && matchMedia('(max-width: 760px)').matches) $('results').scrollIntoView({ behavior: 'smooth' });
  }

  function render() {
    if (!result) return;
    const length = Number(lengthSelect.value);
    const text = search.value.toLowerCase().replace(/[^a-z]/g, '');
    const list = result.words.filter(({ word }) =>
      (!length || (length === 8 ? word.length >= 8 : word.length === length)) && (!text || word.includes(text)));
    const filtered = list.length !== result.words.length;
    shown.textContent = filtered ? `${list.length} shown, ${list.reduce((s, w) => s + w.score, 0)} points` : '';

    const groups = new Map();
    for (const entry of list) {
      if (!groups.has(entry.score)) groups.set(entry.score, []);
      groups.get(entry.score).push(entry);
    }
    const fragment = document.createDocumentFragment();
    for (const [points, entries] of groups) {
      const group = document.createElement('section');
      group.className = 'group';
      const heading = document.createElement('h3');
      heading.textContent = `${points} point${points === 1 ? '' : 's'}`;
      const count = document.createElement('span');
      count.textContent = ` ${entries.length} word${entries.length === 1 ? '' : 's'}`;
      heading.append(count);
      const ul = document.createElement('ul');
      for (const entry of entries) {
        const li = document.createElement('li');
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'word';
        button.textContent = entry.word;
        button.setAttribute('aria-pressed', 'false');
        button.entry = entry;
        li.append(button);
        ul.append(li);
      }
      group.append(heading, ul);
      fragment.append(group);
    }
    if (!list.length) {
      const p = document.createElement('p');
      p.className = 'empty';
      p.textContent = result.words.length ? 'No words match the filters.' : 'No words in this grid.';
      fragment.append(p);
    }
    unpin();
    showTrace(null);
    wordsEl.replaceChildren(fragment);
  }

  lengthSelect.addEventListener('change', render);
  search.addEventListener('input', render);

  // ---- Showing a word's path -----------------------------------------------

  function showTrace(entry) {
    cells.forEach(({ cell, step }) => {
      cell.classList.remove('on', 'first');
      step.textContent = '';
    });
    trace.replaceChildren();
    if (!entry) return;
    const box = gridEl.getBoundingClientRect();
    trace.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);
    const points = entry.path.map((i, k) => {
      const { cell, step } = cells[i];
      cell.classList.add('on');
      if (k === 0) cell.classList.add('first');
      step.textContent = k + 1;
      const r = cell.getBoundingClientRect();
      return [r.left - box.left + r.width / 2, r.top - box.top + r.height / 2];
    });
    const ns = 'http://www.w3.org/2000/svg';
    const line = document.createElementNS(ns, 'polyline');
    line.setAttribute('points', points.map((p) => p.join(',')).join(' '));
    const start = document.createElementNS(ns, 'circle');
    start.setAttribute('cx', points[0][0]);
    start.setAttribute('cy', points[0][1]);
    start.setAttribute('r', 7);
    trace.append(line, start);
  }

  function unpin() {
    if (pinned) pinned.setAttribute('aria-pressed', 'false');
    pinned = null;
    globalThis.WordDefinition.define(null);
  }

  const wordButton = (event) => event.target.closest && event.target.closest('.word');
  wordsEl.addEventListener('pointerover', (event) => {
    const button = wordButton(event);
    if (button && event.pointerType === 'mouse') showTrace(button.entry);
  });
  wordsEl.addEventListener('pointerout', (event) => {
    const button = wordButton(event);
    if (button && event.pointerType === 'mouse' && !button.contains(event.relatedTarget)) showTrace(pinned && pinned.entry);
  });
  wordsEl.addEventListener('focusin', (event) => {
    const button = wordButton(event);
    if (button) showTrace(button.entry);
  });
  wordsEl.addEventListener('focusout', (event) => {
    if (!wordsEl.contains(event.relatedTarget)) showTrace(pinned && pinned.entry);
  });
  wordsEl.addEventListener('click', (event) => {
    const button = wordButton(event);
    if (!button) return;
    const same = pinned === button;
    unpin();
    if (!same) {
      pinned = button;
      button.setAttribute('aria-pressed', 'true');
      globalThis.WordDefinition.define(button.entry.word);
    }
    showTrace(pinned ? pinned.entry : null);
    // On a phone the grid may be off screen; bring it into view.
    if (pinned && gridEl.getBoundingClientRect().bottom < 0) gridEl.scrollIntoView({ behavior: 'smooth' });
  });
  addEventListener('resize', () => showTrace(pinned && pinned.entry));

  // ---- The dictionary -------------------------------------------------------

  function useDictionary(next) {
    dictionary = next;
    $('dictName').textContent = `${next.name}, ${next.size.toLocaleString()} words`;
    changed();
  }

  $('dictFile').addEventListener('change', async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    totals.textContent = 'Loading word list…';
    useDictionary(Dictionary.from(await file.text(), file.name));
  });

  // For the photo reader (scan-ui.js): fill the whole grid.
  globalThis.WordGridApp = {
    setGrid(list, doubtful = []) {
      list.forEach((cube, i) => setCube(i, cube, Boolean(doubtful[i])));
      changed();
      const first = doubtful.findIndex(Boolean);
      if (first >= 0 && !matchMedia('(pointer: coarse)').matches) focus(first); // no keyboard popping up on phones
    },
  };

  // ---- Start ----------------------------------------------------------------

  // The grid comes from, in order: what was on screen before the page was
  // reloaded by a new version (Claude artifacts keep that in claude.hot), the
  // address, or a random roll.
  function begin(saved = {}) {
    const kept = Array.isArray(saved.cubes) && saved.cubes.length === CELLS
      ? saved.cubes.map((c) => (typeof c === 'string' && /^(qu|[a-z])?$/.test(c) ? c : '')) : null;
    const fromAddress = parseCubes(decodeURIComponent(location.hash.slice(1)), { blanks: true });
    const start = kept && kept.some(Boolean) ? kept
      : fromAddress.some(Boolean) ? fromAddress.concat(Array(CELLS).fill('')).slice(0, CELLS) : randomGrid();
    start.forEach((cube, i) => setCube(i, cube));
    whole.value = wholeText();
    drawTiles();
    if (dictionary) changed();
  }
  const hot = globalThis.claude && globalThis.claude.hot;
  if (hot && hot.snapshot) hot.snapshot(() => ({ cubes: cubes.slice() }));
  if (hot && hot.ready) hot.ready(begin);
  else begin((hot && hot.data) || {});
  // Building the trie takes a moment; let the page appear first.
  setTimeout(() => {
    const list = globalThis.WordList;
    if (!list) {
      totals.textContent = 'The word list (dict/enable.js) did not load. Use another… below to load one.';
      return;
    }
    useDictionary(Dictionary.from(list.words, list.name));
  }, 0);
})();

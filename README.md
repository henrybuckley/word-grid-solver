# Word-grid solver

**Open it at <https://henrybuckley.github.io/word-grid-solver/>**

Finds every dictionary word in a Boggle-style 4×4 letter grid. Type the 16
cubes and the list of words appears, best first, with the points for each and
the total. Hover or tap a word to see its path on the grid,
and click or tap it for its definition.

Open `index.html` in a browser. There is nothing to install or build, and it
works opened straight from disk: the word list is loaded as a script, not
fetched, so no local server is needed.

## Rules

- A word is a path through cubes that touch, sideways or diagonally.
- Each cube is used at most once in a word.
- Words have at least 3 letters. **Qu** sits on one cube and counts as two
  letters, so "quit" uses three cubes and scores as four letters.
- Points: 3–4 letters 1, 5 letters 2, 6 letters 3, 7 letters 5, 8 or more 11.

## Typing the grid

- A letter fills the cube and moves on; **Q** becomes **Qu**.
- Arrow keys move, Backspace clears (or steps back when the cube is empty),
  Enter solves. The list also updates by itself as soon as all 16 are filled.
- Paste 16 letters into any cube, or into the **letter box** under the grid, to fill the
  whole grid. Spaces and punctuation are ignored. The letter box takes
  letters only and shows the grid in rows of four with dashes between them
  (`QuETR-AINS-LOPE-DMUC`), put in as you type; a dot there marks a cube
  left empty from the grid.
- **Random grid** rolls the 16 cubes of a common modern set (in `src/grid.js`).
- The address keeps the grid (`index.html#quetrainslopedmuc`), so a grid can be
  bookmarked or shared.

The results can be narrowed to one word length, or searched for words
containing some letters. The **?** button lists all of this on the page.

## Definitions

Selecting a word looks it up in English [Wiktionary](https://en.wiktionary.org)
(text under CC BY-SA) through its public API, and shows up to three senses for
each part of speech. A plural, verb form or variant also shows the word it comes
from. This is the one part that needs the internet, and only the word is sent.
Claude artifacts block such requests, so a copy published as one shows a link
to the Wiktionary entry instead.

## Reading a photo of a board (prototype)

**Scan board** takes a photo with the phone's camera, or opens one on a
computer. Drag the four dots onto the outer corners of the 16 cubes; the
grid drawn over the photo shows how it will be cut, and the letters are read
again each time a dot is let go (arrow keys nudge the last dot, 1–4 pick one).
**Use these letters** fills the grid. Cubes it is unsure of are outlined in
amber: type over any that are wrong, and the outline goes.

How it reads (`src/scan.js`, no page code, so it runs in the tests):

1. A perspective map turns the marked quadrilateral into a square, cut 4 × 4.
2. Each cell's middle is split into ink and face (Otsu's threshold), and the
   blobs near the middle are kept: the letter, not shadows, dirt or the edges
   of the cube's other faces.
3. The letter is scaled to a 32 × 32 box and compared with letters drawn in
   nine system fonts (`src/glyphs.js`), at all four quarter turns.
4. The 16 letters must come from 16 different cubes. If the modern or classic
   set (in `src/grid.js`) explains the board, the best fit to it is used,
   which corrects some misreadings; if neither does, letters are read one by
   one. **Cube set** in the dialog can force a choice.
5. A cube is flagged when the reading is unsure, when the cube set changed it,
   or when it is M, W, N or Z without an underline seen: those are one shape
   turned round. Sets that underline them (as the photographed one does) are
   matched against underlined templates.

On four photos of a worn classic board, with corners placed by hand, it reads
59 of 61 cubes right (three more are too worn to say), and flags both
of its mistakes. Worn letters and the Qu cube are the usual misses. On
made-up photos in fonts it was not built from it reads about 99%.

To make it work from a phone, the page must be opened there: copy the folder
to the phone, or serve it (for example on GitHub Pages). The photo is read on
the device and never sent anywhere.

Tools: `node tools/make-glyphs.js` redraws the templates (needs Edge or
Chrome, headless); `node tools/photo-fixtures.js` turns
`test/fixtures/photos/*.jpg` into the grey images the photo test reads.

## Command line

```
node src/cli.js "QU E T R  A I N S  L O P E  D M U C"
node src/cli.js quetrainslopedmuc --json
node src/cli.js --random
node src/cli.js <grid> --dict words.txt
```

## Dictionary

The shipped list is **ENABLE** (Enhanced North American Benchmark LExicon),
which is in the public domain. It was downloaded on 2026-12-21 from
`https://raw.githubusercontent.com/dolph/dictionary/master/enable1.txt`
(1.74 MB, 172,823 words) and converted to `dict/enable.js`, keeping the
172,698 words a grid can spell (3 letters or more, every Q followed by U).

To use another list, any plain text file with one word per line:

- On the page: **Use another…** under the results loads it for this visit.
- Permanently: `node tools/make-dictionary.js words.txt dict/mywords.js "My
  words" "licence note"`, then point the dictionary `<script>` in
  `index.html` at `dict/mywords.js`.
- From the command line: `--dict words.txt` or `--dict dict/mywords.js`.

The words are held in a trie (`src/dictionary.js`), packed into typed arrays,
so the search abandons a path as soon as no word starts with its letters.
Building it takes a fraction of a second when the page opens; a solve then
takes a few milliseconds.

## Code

- `src/grid.js`: reading cubes from text, which cells touch, random grids.
- `src/dictionary.js`: the trie.
- `src/solver.js`: the search and the scoring.
- `src/cli.js`: the command line.
- `src/app.js`: the page.
- `src/define.js`: looking up and showing a word's definition.
- `src/scan.js`, `src/glyphs.js`: reading a photo; `src/scan-ui.js`: its dialog.

`npm test` (Node's built-in runner) checks hand-worked grids (edges,
corners, no wrap-around between rows, no reused cube, Qu), the scoring, and
six grids against a separate brute-force search over the whole word list.
For photos: the perspective map, the cube assignment, letters in held-out
fonts, made-up photos (`test/synth.js`) and the four real ones.

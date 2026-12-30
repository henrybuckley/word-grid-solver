// Turns the photos in test/fixtures/photos/*.jpg into grey images Node can
// read (*.gray.gz: a JSON header line, then the bytes), for test/photos.test.js.
//
//   node tools/photo-fixtures.js
//
// Decoding happens in headless Edge or Chrome (tools/decode-photo.html); set
// BROWSER to choose one. Photos are scaled to 1000 pixels wide, about what the
// page reads from a phone photo.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { execFileSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const os = require('node:os');
// A throwaway profile, so a browser already open does not get in the way.
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'word-grid-'));

const browser = [
  process.env.BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium',
].filter(Boolean).find((p) => fs.existsSync(p));
if (!browser) throw new Error('No Edge or Chrome found; set BROWSER to one');

const dir = path.join(__dirname, '..', 'test', 'fixtures', 'photos');
const page = pathToFileURL(path.join(__dirname, 'decode-photo.html')).href;
for (const name of fs.readdirSync(dir).filter((f) => /\.jpe?g$/i.test(f))) {
  const src = pathToFileURL(path.join(dir, name)).href;
  const dom = execFileSync(browser, ['--headless=new', '--disable-gpu', `--user-data-dir=${profile}`, '--allow-file-access-from-files',
    '--virtual-time-budget=5000', '--dump-dom', `${page}?max=1000&src=${encodeURIComponent(src)}`], { encoding: 'utf8', maxBuffer: 64e6, stdio: ['ignore', 'pipe', 'ignore'] });
  const text = dom.match(/<pre id="out">([\s\S]*?)<\/pre>/)[1].replace(/&quot;/g, '"');
  if (text === 'error' || !text) throw new Error(`Could not decode ${name}`);
  const { width, height, gray } = JSON.parse(text);
  const out = Buffer.concat([Buffer.from(JSON.stringify({ width, height }) + '\n'), Buffer.from(gray, 'base64')]);
  const file = path.join(dir, name.replace(/\.jpe?g$/i, '.gray.gz'));
  fs.writeFileSync(file, zlib.gzipSync(out, { level: 9 }));
  console.log(`${name} → ${path.basename(file)}: ${width} × ${height}`);
}

#!/usr/bin/env node
// Solves a grid from the command line.
//
//   node src/cli.js "QU E T R  A I N S  L O P E  D M U C"
//   node src/cli.js quetrainslopedmuc --json
//   node src/cli.js --random
//   node src/cli.js <grid> --dict words.txt      (any word list: .txt or a dict/*.js)
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const Grid = require('./grid.js');
const { Dictionary } = require('./dictionary.js');
const { solve } = require('./solver.js');

const DEFAULT_DICT = path.join(__dirname, '..', 'dict', 'enable.js');

function loadDictionary(file) {
  if (file.endsWith('.js')) {
    const list = require(path.resolve(file));
    return Dictionary.from(list.words, list.name);
  }
  return Dictionary.from(fs.readFileSync(file, 'utf8'), path.basename(file));
}

function main(argv) {
  const flags = new Set(argv.filter((a) => a.startsWith('--')));
  const dictAt = argv.indexOf('--dict');
  const dictFile = dictAt >= 0 ? argv[dictAt + 1] : DEFAULT_DICT;
  const text = argv.filter((a, i) => !a.startsWith('--') && !(dictAt >= 0 && i === dictAt + 1)).join(' ');

  if (flags.has('--help') || (!text && !flags.has('--random'))) {
    console.log('Usage: node src/cli.js "<16 cubes>" [--json] [--dict <file>]\n       node src/cli.js --random');
    return text || flags.has('--help') ? 0 : 1;
  }

  let grid;
  try {
    grid = flags.has('--random') ? Grid.randomGrid() : Grid.parseGrid(text);
  } catch (error) {
    console.error(error.message);
    return 1;
  }
  const dictionary = loadDictionary(dictFile);
  const result = solve(grid, dictionary);

  if (flags.has('--json')) {
    console.log(JSON.stringify({ grid, dictionary: dictionary.name, ...result }));
    return 0;
  }
  for (let r = 0; r < 4; r++) {
    console.log('  ' + grid.slice(r * 4, r * 4 + 4).map((c) => Grid.label(c).padEnd(3)).join(''));
  }
  console.log(`\n${result.count} words, ${result.total} points (${dictionary.name})\n`);
  let points = null;
  for (const { word, score } of result.words) {
    if (score !== points) {
      points = score;
      console.log(`\n${score} point${score === 1 ? '' : 's'}:`);
    }
    process.stdout.write(word + ' ');
  }
  console.log();
  return 0;
}

process.exitCode = main(process.argv.slice(2));

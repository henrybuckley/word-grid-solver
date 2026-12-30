// A word list stored as a trie, so the solver can stop following a path the
// moment no word starts with its letters.
//
// The trie lives in a few typed arrays rather than one object per node: the
// ENABLE list makes about 390,000 nodes, which as objects would cost tens of
// megabytes. Each node keeps its letter, its first child and its next sibling,
// so finding a child means walking at most 26 siblings.
//
// Any word list can be used: plain text, one word per line (see
// tools/make-dictionary.js for turning one into a file the page can load).
(function (root) {
  'use strict';

  const MIN_LETTERS = 3;

  // Whether a grid could ever spell this word: letters a–z only, long enough,
  // and every q followed by u, since the only Q is the "Qu" cube.
  function playable(word) {
    return word.length >= MIN_LETTERS && /^[a-z]+$/.test(word) && !/q(?!u)/.test(word);
  }

  class Dictionary {
    constructor(name = 'custom') {
      this.name = name;
      this.size = 0; // words
      this.nodes = 1; // the root, node 0
      this.letter = new Uint8Array(1024);
      this.firstChild = new Int32Array(1024).fill(-1);
      this.nextSibling = new Int32Array(1024).fill(-1);
      this.end = new Uint8Array(1024); // 1 where a word ends
    }

    // Builds from text (one word per line, or any whitespace) or an array.
    // Words are lower-cased; unplayable ones are left out.
    static from(words, name) {
      const dictionary = new Dictionary(name);
      const list = typeof words === 'string' ? words.split(/\s+/) : words;
      for (const word of list) dictionary.add(word.toLowerCase());
      return dictionary;
    }

    add(word) {
      if (!playable(word)) return false;
      let node = 0;
      for (let i = 0; i < word.length; i++) {
        const code = word.charCodeAt(i) - 97;
        let next = this.child(node, code);
        if (next < 0) next = this.addChild(node, code);
        node = next;
      }
      if (this.end[node]) return false;
      this.end[node] = 1;
      this.size++;
      return true;
    }

    // The child of node for letter code 0–25 (a–z), or -1.
    child(node, code) {
      for (let c = this.firstChild[node]; c >= 0; c = this.nextSibling[c]) {
        if (this.letter[c] === code) return c;
      }
      return -1;
    }

    // Follows a string of letters from node; -1 if no word continues that way.
    walk(node, letters) {
      for (let i = 0; i < letters.length && node >= 0; i++) node = this.child(node, letters.charCodeAt(i) - 97);
      return node;
    }

    isWord(node) { return node >= 0 && this.end[node] === 1; }

    has(word) { return this.isWord(this.walk(0, String(word).toLowerCase())); }

    addChild(node, code) {
      if (this.nodes === this.letter.length) this.grow();
      const c = this.nodes++;
      this.letter[c] = code;
      this.nextSibling[c] = this.firstChild[node];
      this.firstChild[node] = c;
      return c;
    }

    grow() {
      const size = this.letter.length * 2;
      const bigger = (Type, old, fill) => {
        const array = new Type(size);
        if (fill !== undefined) array.fill(fill);
        array.set(old);
        return array;
      };
      this.letter = bigger(Uint8Array, this.letter);
      this.firstChild = bigger(Int32Array, this.firstChild, -1);
      this.nextSibling = bigger(Int32Array, this.nextSibling, -1);
      this.end = bigger(Uint8Array, this.end);
    }
  }

  const api = { Dictionary, playable, MIN_LETTERS };
  if (typeof module !== 'undefined') module.exports = api;
  else root.WordDictionary = api;
})(globalThis);

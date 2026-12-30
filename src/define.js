// Looks up what a word means in English Wiktionary, over the internet, and
// shows it in the #definition panel. Only the word itself is sent.
(function () {
  'use strict';

  const API = 'https://en.wiktionary.org/api/rest_v1/page/definition/';
  const PAGE = 'https://en.wiktionary.org/wiki/';
  const SENSES = 3; // shown for each part of speech; the link has the rest
  const panel = document.getElementById('definition');
  const cache = new Map(); // word -> promise of its entry
  let current = null; // the word shown, so a late answer for another is dropped

  // The English senses: [{ part, senses: [{ text, base }] }], or [] if there
  // are none. base is the word this one is a form of ("aah" for "aahed").
  // The API sends HTML; only its text is kept. Nested lists go, as the API
  // repeats their items as senses of their own.
  function read(data) {
    return (data.en || []).filter((entry) => entry.language === 'English').map((entry) => ({
      part: entry.partOfSpeech,
      senses: entry.definitions.map(({ definition }) => {
        const { body } = new DOMParser().parseFromString(definition, 'text/html');
        body.querySelectorAll('style, script, ol, ul, dl').forEach((el) => el.remove());
        const link = body.querySelector('.form-of-definition-link');
        return { text: body.textContent.replace(/\s+/g, ' ').trim(), base: link ? link.textContent.trim() : '' };
      }).filter((sense) => sense.text),
    })).filter((entry) => entry.senses.length);
  }

  function lookUp(word) {
    if (!cache.has(word)) {
      const answer = fetch(API + encodeURIComponent(word), { signal: AbortSignal.timeout(10000) }).then(async (response) => {
        if (response.status === 404) return [];
        if (!response.ok) throw new Error(`Wiktionary answered ${response.status}`);
        return read(await response.json());
      });
      answer.catch(() => cache.delete(word)); // try again next time
      cache.set(word, answer);
    }
    return cache.get(word);
  }

  function make(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text) el.textContent = text;
    return el;
  }

  function show(word, ...content) {
    const heading = make('h3', '', word);
    const link = make('a', '', 'Wiktionary');
    Object.assign(link, { href: PAGE + encodeURIComponent(word), target: '_blank', rel: 'noopener' });
    link.setAttribute('aria-label', `Full entry for ${word} on Wiktionary`);
    heading.append(link);
    panel.replaceChildren(heading, ...content);
    panel.scrollTop = 0;
    panel.hidden = false;
  }

  const list = (entries) => entries.map(({ part, senses }) => {
    const block = make('div', 'sense');
    const ol = make('ol');
    ol.append(...senses.slice(0, SENSES).map((sense) => make('li', '', sense.text)));
    block.append(make('span', 'part', part), ol);
    return block;
  });

  // Shows the word's definition; null hides the panel.
  async function define(word) {
    current = word;
    if (!word) { panel.hidden = true; return; }
    show(word, make('p', 'muted', 'Looking up…'));
    let entries;
    try {
      entries = await lookUp(word);
    } catch (error) {
      if (current === word) show(word, make('p', 'muted', 'Could not reach Wiktionary from this page. The link above opens the entry.'));
      return;
    }
    if (current !== word) return;
    if (!entries.length) {
      show(word, make('p', 'muted', 'Wiktionary has no English definition for this word.'));
      return;
    }
    show(word, ...list(entries));
    // "Plural of aal" says little, so add what the base words mean.
    const bases = [...new Set(entries.flatMap(({ senses }) => senses.slice(0, SENSES).map((s) => s.base)))]
      .filter((base) => base && base !== word).slice(0, 2);
    for (const base of bases) {
      const more = await lookUp(base).catch(() => []);
      if (current !== word) return;
      if (more.length) panel.append(make('h4', '', base), ...list(more));
    }
  }

  globalThis.WordDefinition = { define };
})();

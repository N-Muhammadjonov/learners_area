import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {eligibleWords, gapPrompt, choiceOptions, sentenceFor} from '../modules/vocabulary/game-content.js';
import {acceptsAnswer, normalizeGameAnswer} from '../modules/vocabulary/game-common.js';

const pack = JSON.parse(fs.readFileSync(new URL('../../../services/backend/app/vocabulary_crime_pack.json', import.meta.url), 'utf8'))[0];
// Match the term normalization performed by the actual import endpoint.
const words = pack.words.map((word, index) => ({...word, id: String(index),
  term: word.term.toLowerCase().replace(/^(a|an|the)\s+/, ''), exampleSentence: word.example}));

for (const game of ['cards', 'choice', 'match', 'gap', 'race', 'translation', 'builder']) {
  test(`all 271 Crime cards remain playable in ${game}`, () => {
    assert.equal(words.length, 271);
    assert.deepEqual(eligibleWords(words, game).map(word => word.id), words.map(word => word.id));
  });
}

test('every Crime gap has exactly one authored answer and every spelling variant is accepted', () => {
  let variants = 0;
  for (const word of words) {
    const prompt = gapPrompt(word);
    assert.equal(prompt.split('______').length, 2, word.term);
    assert(acceptsAnswer(word, word.term.toUpperCase()), word.term);
    for (const alias of word.acceptedTranslations ?? []) {
      assert(acceptsAnswer(word, alias), `${word.term}: ${alias}`);
      variants++;
    }
    assert(!acceptsAnswer(word, 'a deliberately unrelated answer'), word.term);
  }
  assert.equal(variants, 31);
});

test('Crime choices have four distinct options with exactly one accepted answer', () => {
  for (const word of words) {
    const options = choiceOptions(word, words);
    assert.equal(options.length, 4, word.term);
    assert.equal(new Set(options.map(normalizeGameAnswer)).size, 4, word.term);
    assert.deepEqual(options.filter(option => acceptsAnswer(word, option)), [word.term], word.term);
  }
});

test('Crime sentence builders retain complete natural sentences within the answer limit', () => {
  for (const word of words) {
    const sentence = sentenceFor(word);
    const tiles = sentence.split(/\s+/);
    assert(tiles.length >= 2 && tiles.length <= 24, word.term);
    assert(sentence.length <= 600, word.term);
    assert.equal(normalizeGameAnswer(tiles.join(' ')), normalizeGameAnswer(word.example), word.term);
  }
});

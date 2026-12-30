import test from 'node:test';
import assert from 'node:assert/strict';
import { SPOTS } from '../src/config.js';
import { bamaPraise } from '../src/ui.js';

test('Bama names the best net at dawn and celebrates a safe Wheel even without a catch', () => {
  const catches = new Map([['alleyM', 8], ['cellarB', 21], ['street', 2]]);
  assert.match(bamaPraise(catches), /end of the cellar caught 21 cats, Bella/);
  for (const spot of SPOTS.filter(s => s.kind === 'floor')) {
    const text = bamaPraise(new Map([[spot.id, 1]]));
    assert.match(text, /caught 1 cat, Bella/);
    assert.doesNotMatch(text, /undefined/);
  }
  catches.clear();
  assert.match(bamaPraise(catches), /Great Wheel is safe, Bella/);
  assert.doesNotMatch(bamaPraise(catches), /net|caught/);
});

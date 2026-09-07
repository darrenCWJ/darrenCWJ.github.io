import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRenderer } from '../lib/markdown.mjs';
import { extractToc } from '../lib/toc.mjs';

let md;
before(async () => { md = await createRenderer(); });

const BODY = `# Post Title

Intro.

## Why Cantonese

Text.

### Google STT

Text.

## Results

Text.
`;

test('extractToc returns one entry per h2 and h3, excluding h1', () => {
  const toc = extractToc(md, BODY);
  assert.equal(toc.length, 3);
  assert.deepEqual(toc.map(e => e.text), ['Why Cantonese', 'Google STT', 'Results']);
  assert.deepEqual(toc.map(e => e.level), [2, 3, 2]);
});

test('extractToc ids match the ids in the rendered HTML', () => {
  const toc = extractToc(md, BODY);
  const html = md.render(BODY);
  for (const entry of toc) {
    assert.match(html, new RegExp(`id="${entry.id}"`), `${entry.id} missing from HTML`);
  }
});

test('extractToc strips inline markup from heading text', () => {
  const toc = extractToc(md, '## Why `ffmpeg` and **speed** matter\n');
  assert.equal(toc[0].text, 'Why ffmpeg and speed matter');
});

test('extractToc returns an empty array when there are no headings', () => {
  assert.deepEqual(extractToc(md, 'Just a paragraph.'), []);
});

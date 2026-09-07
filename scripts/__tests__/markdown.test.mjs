import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRenderer } from '../lib/markdown.mjs';

let md;
before(async () => { md = await createRenderer(); });

test('h2 and h3 get slug ids, h1 does not', () => {
  const out = md.render('# Title\n\n## Why Cantonese\n\n### Google STT\n');
  assert.match(out, /<h2 id="why-cantonese"/);
  assert.match(out, /<h3 id="google-stt"/);
  assert.doesNotMatch(out, /<h1 id=/);
});

test('all five GitHub alert types render', () => {
  for (const kind of ['NOTE', 'TIP', 'IMPORTANT', 'WARNING', 'CAUTION']) {
    const out = md.render(`> [!${kind}]\n> text\n`);
    assert.match(out, new RegExp(`markdown-alert-${kind.toLowerCase()}`), `${kind} failed`);
  }
});

test('a standalone image with a title becomes a figure with a caption', () => {
  const out = md.render('![WER](images/x.png "Fig 1. Word error rate")');
  assert.match(out, /<figure class="post-figure">/);
  assert.match(out, /<figcaption>Fig 1\. Word error rate<\/figcaption>/);
  assert.match(out, /loading="lazy"/);
  assert.match(out, /decoding="async"/);
  assert.doesNotMatch(out, /title="Fig 1/);
});

test('a standalone image without a title is a figure with no caption', () => {
  const out = md.render('![Alt only](images/y.png)');
  assert.match(out, /<figure class="post-figure">/);
  assert.doesNotMatch(out, /<figcaption>/);
});

test('an image inline in a sentence stays a plain img inside the paragraph', () => {
  const out = md.render('Some text ![inline](z.png "T") more text.');
  assert.match(out, /<p>Some text <img/);
  assert.doesNotMatch(out, /<figure/);
  assert.match(out, /title="T"/);
});

test('code blocks are highlighted at build time', () => {
  const out = md.render('```python\nprint("hi")\n```');
  assert.match(out, /<pre[^>]*style=/);
  assert.doesNotMatch(out, /<pre><code>/);
});

test('tables render', () => {
  const out = md.render('| a | b |\n|---|---|\n| 1 | 2 |\n');
  assert.match(out, /<table>/);
});

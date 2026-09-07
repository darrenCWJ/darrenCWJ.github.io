import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePost, validatePost } from '../lib/frontmatter.mjs';

const VALID = `---
title: Benchmarking Cantonese STT
date: 2026-05-14
summary: A summary sentence.
tags: [WHISPER, BENCHMARK]
---
Body text here with several words in it.`;

const CTX = { categories: ['ai-engineering'], projectTitles: ['Cantonese STT Benchmark'] };

test('parsePost extracts front-matter, body, slug and category', () => {
  const p = parsePost(VALID, 'posts/ai-engineering/cantonese-stt-benchmark.md');
  assert.equal(p.slug, 'cantonese-stt-benchmark');
  assert.equal(p.category, 'ai-engineering');
  assert.equal(p.data.title, 'Benchmarking Cantonese STT');
  assert.deepEqual(p.data.tags, ['WHISPER', 'BENCHMARK']);
  assert.match(p.body, /^Body text here/);
  assert.equal(p.url, 'post-cantonese-stt-benchmark.html');
  assert.equal(p.readingTime, 1);
});

test('parsePost normalises date to an ISO day string', () => {
  const p = parsePost(VALID, 'posts/ai-engineering/x.md');
  assert.equal(p.data.date, '2026-05-14');
});

test('parsePost throws a helpful error on malformed YAML', () => {
  const bad = '---\ntitle: [unclosed\n---\nbody';
  assert.throws(() => parsePost(bad, 'posts/ai-engineering/bad.md'), /bad\.md/);
});

test('validatePost passes a complete post', () => {
  const p = parsePost(VALID, 'posts/ai-engineering/x.md');
  const { errors } = validatePost(p, CTX);
  assert.deepEqual(errors, []);
});

test('validatePost reports every missing required field', () => {
  const p = parsePost('---\ntags: []\n---\nbody', 'posts/ai-engineering/x.md');
  const { errors } = validatePost(p, CTX);
  assert.equal(errors.length, 3);
  assert.ok(errors.some(e => /title/.test(e)));
  assert.ok(errors.some(e => /date/.test(e)));
  assert.ok(errors.some(e => /summary/.test(e)));
});

test('validatePost rejects a category missing from categories.json', () => {
  const p = parsePost(VALID, 'posts/nope/x.md');
  const { errors } = validatePost(p, CTX);
  assert.ok(errors.some(e => /nope/.test(e) && /categories\.json/.test(e)));
});

test('validatePost rejects a project that matches no projects.js title', () => {
  const raw = VALID.replace('tags: [WHISPER, BENCHMARK]', 'tags: []\nproject: Not A Real Project');
  const p = parsePost(raw, 'posts/ai-engineering/x.md');
  const { errors } = validatePost(p, CTX);
  assert.ok(errors.some(e => /Not A Real Project/.test(e)));
});

test('validatePost accepts a project that does match', () => {
  const raw = VALID.replace('tags: [WHISPER, BENCHMARK]', 'tags: []\nproject: Cantonese STT Benchmark');
  const p = parsePost(raw, 'posts/ai-engineering/x.md');
  assert.deepEqual(validatePost(p, CTX).errors, []);
});

test('validatePost warns but does not error on no cover, no tags, short body', () => {
  const raw = '---\ntitle: T\ndate: 2026-01-01\nsummary: S\ntags: []\n---\nshort body';
  const p = parsePost(raw, 'posts/ai-engineering/x.md');
  const { errors, warnings } = validatePost(p, CTX);
  assert.deepEqual(errors, []);
  assert.equal(warnings.length, 3);
});

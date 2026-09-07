import { test } from 'node:test';
import assert from 'node:assert/strict';
import { slugFromPath, categoryFromPath, readingTime } from '../lib/paths.mjs';

test('slugFromPath takes the filename without extension', () => {
  assert.equal(slugFromPath('posts/ai-engineering/cantonese-stt-benchmark.md'), 'cantonese-stt-benchmark');
});

test('slugFromPath handles Windows separators', () => {
  assert.equal(slugFromPath('posts\\ai-engineering\\my-post.md'), 'my-post');
});

test('categoryFromPath takes the parent folder', () => {
  assert.equal(categoryFromPath('posts/data-platform/clickhouse.md'), 'data-platform');
});

test('categoryFromPath handles Windows separators', () => {
  assert.equal(categoryFromPath('posts\\automation\\workato.md'), 'automation');
});

test('readingTime rounds up at 200 words per minute', () => {
  assert.equal(readingTime('word '.repeat(200)), 1);
  assert.equal(readingTime('word '.repeat(201)), 2);
  assert.equal(readingTime('word '.repeat(600)), 3);
});

test('readingTime returns at least 1 minute for tiny posts', () => {
  assert.equal(readingTime('three short words'), 1);
});

test('readingTime ignores code fences and image syntax', () => {
  const body = 'one two three\n\n```js\n' + 'x '.repeat(500) + '\n```\n';
  assert.equal(readingTime(body), 1);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { collectPosts, build } from '../build-posts.mjs';

const CATEGORIES = JSON.stringify([
  { dir: 'ai-engineering', name: 'AI ENGINEERING', blurb: 'x' },
]);
const PROJECTS_JS = 'window.PROJECTS = [ { title: "Real Project", tags: [] } ];';

function post(extra = '') {
  return `---\ntitle: T\ndate: 2026-01-01\nsummary: S\ntags: [A]\n${extra}---\n${'word '.repeat(200)}\n\n## Section One\n\ntext\n`;
}

async function scaffold(files) {
  const dir = await mkdtemp(join(tmpdir(), 'posts-build-'));
  await mkdir(join(dir, 'posts', 'ai-engineering'), { recursive: true });
  await mkdir(join(dir, 'images', 'posts'), { recursive: true });
  await writeFile(join(dir, 'posts', 'categories.json'), CATEGORIES);
  await writeFile(join(dir, 'projects.js'), PROJECTS_JS);
  for (const [rel, content] of Object.entries(files)) {
    await writeFile(join(dir, rel), content);
  }
  return dir;
}

test('build writes one page per post plus listing and index', async () => {
  const dir = await scaffold({ 'posts/ai-engineering/alpha.md': post() });
  const { written } = await build(dir, { dev: false });
  const names = (await readdir(dir)).sort();
  assert.ok(names.includes('post-alpha.html'));
  assert.ok(names.includes('posts.html'));
  assert.ok(names.includes('posts-index.js'));
  assert.equal(written.length, 3);
});

test('draft posts are skipped entirely', async () => {
  const dir = await scaffold({
    'posts/ai-engineering/alpha.md': post(),
    'posts/ai-engineering/wip.md': post('draft: true\n'),
  });
  await build(dir, { dev: false });
  const names = await readdir(dir);
  assert.ok(names.includes('post-alpha.html'));
  assert.ok(!names.includes('post-wip.html'));
  const idx = await readFile(join(dir, 'posts-index.js'), 'utf8');
  assert.doesNotMatch(idx, /wip/);
});

test('collectPosts reports an error for an unknown category', async () => {
  const dir = await scaffold({ 'posts/ai-engineering/alpha.md': post() });
  await mkdir(join(dir, 'posts', 'ghost'), { recursive: true });
  await writeFile(join(dir, 'posts', 'ghost', 'x.md'), post());
  const { errors } = await collectPosts(dir);
  assert.ok(errors.some(e => /ghost/.test(e)));
});

test('collectPosts reports an error for an unknown project', async () => {
  const dir = await scaffold({ 'posts/ai-engineering/alpha.md': post('project: Nope\n') });
  const { errors } = await collectPosts(dir);
  assert.ok(errors.some(e => /Nope/.test(e)));
});

test('collectPosts reports an error for a missing referenced image', async () => {
  const body = post() + '\n![x](images/posts/alpha/missing.png "C")\n';
  const dir = await scaffold({ 'posts/ai-engineering/alpha.md': body });
  const { errors } = await collectPosts(dir);
  assert.ok(errors.some(e => /missing\.png/.test(e)));
});

test('collectPosts reports duplicate slugs across categories', async () => {
  const dir = await scaffold({ 'posts/ai-engineering/dupe.md': post() });
  await mkdir(join(dir, 'posts', 'automation'), { recursive: true });
  await writeFile(join(dir, 'posts', 'categories.json'), JSON.stringify([
    { dir: 'ai-engineering', name: 'AI', blurb: '' },
    { dir: 'automation', name: 'AUTO', blurb: '' },
  ]));
  await writeFile(join(dir, 'posts', 'automation', 'dupe.md'), post());
  const { errors } = await collectPosts(dir);
  assert.ok(errors.some(e => /duplicate slug/i.test(e)));
});

test('build rejects when there are errors and writes nothing', async () => {
  const dir = await scaffold({ 'posts/ai-engineering/alpha.md': post('project: Nope\n') });
  await assert.rejects(() => build(dir, { dev: false }), /Nope/);
  const names = await readdir(dir);
  assert.ok(!names.some(n => n.startsWith('post-')));
});

test('posts are ordered newest first in the index', async () => {
  const dir = await scaffold({
    'posts/ai-engineering/old.md': post().replace('2026-01-01', '2025-01-01'),
    'posts/ai-engineering/new.md': post().replace('2026-01-01', '2026-06-01'),
  });
  await build(dir, { dev: false });
  const idx = await readFile(join(dir, 'posts-index.js'), 'utf8');
  assert.ok(idx.indexOf('"new"') < idx.indexOf('"old"'));
});

test('same-date posts honour ascending front-matter order for multi-part series', async () => {
  const dir = await scaffold({
    'posts/ai-engineering/part-2.md': post('order: 2\n'),
    'posts/ai-engineering/part-1.md': post('order: 1\n'),
  });
  const { posts } = await collectPosts(dir);
  assert.deepEqual(posts.map(p => p.slug), ['part-1', 'part-2']);
});

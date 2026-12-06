import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRenderer } from '../lib/markdown.mjs';
import { extractToc } from '../lib/toc.mjs';
import { parsePost } from '../lib/frontmatter.mjs';
import { renderPostPage, renderListingPage } from '../lib/emit.mjs';

const CATEGORIES = [
  { dir: 'ai-engineering', name: 'AI ENGINEERING', blurb: 'Models, evals, agents.', count: 1 },
];

let page;
before(async () => {
  const md = await createRenderer();
  const raw = await readFile(new URL('./fixtures/kitchen-sink.md', import.meta.url), 'utf8');
  const post = parsePost(raw, 'posts/ai-engineering/kitchen-sink.md');
  post.categoryName = 'AI ENGINEERING';
  post.html = md.render(post.body);
  post.toc = extractToc(md, post.body);
  page = await renderPostPage(post, { categories: CATEGORIES, posts: [post] });
});

test('page has no unreplaced template placeholders', () => {
  assert.doesNotMatch(page, /\{\{/);
});

test('page never contains the literal string undefined', () => {
  assert.doesNotMatch(page, /undefined/);
});

test('page carries title, summary and canonical URL', () => {
  assert.match(page, /<title>Kitchen Sink \| Darren Chua<\/title>/);
  assert.match(page, /Exercises every rendering feature/);
  assert.match(page, /post-kitchen-sink\.html/);
});

test('TOC is baked into the HTML with one link per heading', () => {
  const links = page.match(/class="post-toc-link[^"]*"/g) ?? [];
  assert.equal(links.length, 3);
  assert.match(page, /href="#first-section"/);
  assert.match(page, /href="#nested-subsection"/);
  assert.match(page, /href="#second-section"/);
});

test('meta line includes published, updated and reading time', () => {
  assert.match(page, /2026-01-01/);
  assert.match(page, /2026-02-02/);
  assert.match(page, /MIN READ/);
});

test('tags render as chips', () => {
  assert.match(page, /post-tag">FIXTURE</);
  assert.match(page, /post-tag">TEST</);
});

test('cover image renders when present', () => {
  assert.match(page, /class="post-cover"/);
});

test('theme-vars block is present so colours resolve', () => {
  assert.match(page, /<style id="theme-vars">/);
});

test('page does not contain Tailwind bg-background utility class', () => {
  assert.doesNotMatch(page, /bg-background/);
});

test('series posts group cleanly in sidebar, breadcrumb, listing badge and scoped pager', async () => {
  const cats = [{ dir: 'data-platform', name: 'DATA PLATFORM', blurb: 'Pipelines.', count: 3 }];
  const make = (slug, title, series) => ({
    slug, category: 'data-platform', categoryName: 'DATA PLATFORM',
    url: `post-${slug}.html`, readingTime: 5, html: '<p>Body</p>', toc: [],
    data: { title, date: '2026-12-07', summary: 'Summary', tags: [], series },
  });
  const p1 = make('p1', 'Chapter One', 'My Series');
  const p2 = make('p2', 'Chapter Two', 'My Series');
  const solo = make('solo', 'Standalone Note', undefined);
  const all = [p1, p2, solo];

  const html = await renderPostPage(p1, { categories: cats, posts: all });
  assert.match(html, /post-side-series-name">My Series</);
  assert.match(html, /post-side-step">1</);
  assert.match(html, /post-side-step">2</);
  assert.match(html, /DATA PLATFORM \/ MY SERIES/);
  assert.match(html, /Chapter Two &rarr;/);
  assert.doesNotMatch(html, /Standalone Note &rarr;/);

  const listing = await renderListingPage(all, cats, { categories: cats, posts: all });
  assert.match(listing, /post-card-series">My Series · 1\/2</);
  assert.match(listing, /post-card-series">My Series · 2\/2</);
});

# Posts System Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Markdown-authored post system to the static portfolio site, built locally into real HTML pages with a collapsible category sidebar, a sticky TOC rail, and a mobile bottom-sheet section picker.

**Architecture:** Markdown files in `posts/<category>/<slug>.md` are read by a Node ESM build script that parses front-matter, renders HTML with markdown-it, extracts a TOC from the heading tokens, and fills HTML templates. Output is committed and served by GitHub Pages exactly as the site is served today. The build is split into small pure modules under `scripts/lib/` so each stage tests in isolation.

**Tech Stack:** Node 24 (ESM, `.mjs`), `node --test`, markdown-it 15, markdown-it-anchor, markdown-it-github-alerts, @shikijs/markdown-it, gray-matter. No framework, no bundler.

**Spec:** `docs/superpowers/specs/2026-09-08-posts-system-design.md`

## Global Constraints

- **Node ≥ 20** required (shiki floor); local is v24.14.1. All build code is ESM `.mjs`.
- **Post pages must NOT rely on Tailwind utility classes.** `tailwind.css` is a checked-in artifact whose `content` globs cover only `index.html`, `case-study-*.html`, `content.js`, `projects.js`, `case-study-*.js`. Verified missing from the compiled CSS: `sticky`, `top-24`, `overflow-y-auto`, `lg:grid-cols-3`, `xl:block`. **All post-page layout goes in the hand-written `posts.css`.** The only Tailwind classes permitted in post templates are those copied verbatim from `index.html`'s nav block, which are already compiled.
- **`tailwind.config.js` and `tailwind.css` are never modified.**
- **Any Tailwind class added to `index.html` must already exist in `tailwind.css`.** The
  compiled file contains only the utilities the current markup uses — verified absent, for
  example: `px-md`, `py-sm`, `px-xs`, `py-lg`, `px-xl`. Verified present: `px-lg`, `py-md`,
  `px-sm`, `py-xs`, `py-xl`, `p-md`, `md:grid-cols-3`, `space-y-2`, `text-[10px]`,
  `border-amber-500/10`. Before using any class not already in `index.html`, check it:
  `grep -F '.the\:class-name' tailwind.css`. The custom classes `glass-card`, `glow-hover`,
  `thermal-chip` and `scramble` are defined in `index.html`'s inline `<style>`, not in
  `tailwind.css` — usable in `index.html` only, never in post pages.
- **`projects.js`, `content.js`, and all `case-study-*.html` / `case-study-*.js` files are never modified.**
- **Article column ≤ 72ch.** Body text `#e9f0ff`, 17px, line-height 1.75. Panel `#111c33`, border `1px solid rgba(219,230,255,.09)`.
- **Amber `#fbbc00` is an accent only** — never the colour of body prose.
- **Alert accent is cool blue `#5b9bff`.**
- **Breakpoints:** ≥1280px three columns; 1024–1279px sidebar collapsed to zero; <1024px no sidebar/TOC rail, bottom sheet instead.
- **Mobile sheet:** `max-height: 74%`, `overflow-y: auto`. Categories all expanded at ≤8 posts, current-only above; filter box appears only above 12 posts.
- **Every generated file is committed** — `post-*.html`, `posts.html`, `posts-index.js`.
- **Theme variables:** every generated page must include the `<style id="theme-vars">` block copied verbatim from `index.html:35`.
- Commit messages follow `<type>: <description>` (feat, fix, refactor, docs, test, chore).

## File Structure

| File | Responsibility |
|---|---|
| `package.json` | Dev deps and `build:posts` / `dev` / `test` scripts |
| `posts.css` | **All** post + listing page styling (hand-written) |
| `posts-nav.js` | Client chrome: sidebar collapse, TOC scroll-spy, mobile sheet |
| `posts/categories.json` | Category display names, order, blurbs |
| `posts/<category>/<slug>.md` | Post sources |
| `scripts/lib/paths.mjs` | `slugFromPath`, `categoryFromPath`, `readingTime` |
| `scripts/lib/frontmatter.mjs` | `parsePost`, `validatePost` |
| `scripts/lib/markdown.mjs` | `createRenderer`, `figurePlugin` |
| `scripts/lib/toc.mjs` | `extractToc` |
| `scripts/lib/emit.mjs` | `renderPostPage`, `renderListingPage`, `renderIndexJs` |
| `scripts/templates/post.html` | Post page shell |
| `scripts/templates/listing.html` | Listing page shell |
| `scripts/build-posts.mjs` | CLI orchestrator |
| `scripts/dev-server.mjs` | Watch + SSE live reload |
| `scripts/__tests__/*.test.mjs` | Tests |
| `scripts/__tests__/fixtures/kitchen-sink.md` | Every-feature fixture (outside `posts/` deliberately) |

### Shared data shape

Every task uses this `post` object. Defined once here; do not rename fields.

```js
/**
 * @typedef {Object} Post
 * @property {string} slug          "cantonese-stt-benchmark"
 * @property {string} category      "ai-engineering"      (folder name)
 * @property {string} categoryName  "AI ENGINEERING"      (from categories.json)
 * @property {Object} data          front-matter: title, date, updated?, summary,
 *                                  tags[], cover?, project?, draft?
 * @property {string} body          raw Markdown body (front-matter stripped)
 * @property {string} html          rendered article HTML
 * @property {TocEntry[]} toc
 * @property {number} readingTime   whole minutes, minimum 1
 * @property {string} url           "post-cantonese-stt-benchmark.html"
 */

/** @typedef {{ level: 2|3, id: string, text: string }} TocEntry */
```

---

### Task 1: Scaffolding and path helpers

**Files:**
- Create: `package.json`
- Create: `scripts/lib/paths.mjs`
- Create: `scripts/__tests__/paths.test.mjs`
- Modify: `.gitignore`

**Interfaces:**
- Consumes: nothing
- Produces: `slugFromPath(filePath: string): string`, `categoryFromPath(filePath: string): string`, `readingTime(body: string): number`

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "darren-site-posts",
  "private": true,
  "type": "module",
  "scripts": {
    "build:posts": "node scripts/build-posts.mjs",
    "dev": "node scripts/dev-server.mjs",
    "test": "node --test \"scripts/__tests__/**/*.test.mjs\"",
    "test:coverage": "node --test --experimental-test-coverage \"scripts/__tests__/**/*.test.mjs\""
  },
  "devDependencies": {
    "@shikijs/markdown-it": "^4.4.3",
    "gray-matter": "^4.0.3",
    "markdown-it": "^15.0.1",
    "markdown-it-anchor": "^10.0.0",
    "markdown-it-github-alerts": "^1.0.1"
  }
}
```

- [ ] **Step 2: Install and add `node_modules/` to `.gitignore`**

Append to `.gitignore`:

```
# Node
node_modules/
```

Run: `npm install`
Expected: completes, `node_modules/` created, no vulnerabilities reported.

- [ ] **Step 3: Write the failing test**

Create `scripts/__tests__/paths.test.mjs`:

```js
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
```

- [ ] **Step 4: Run the test to verify it fails**

Run: `npm test`
Expected: FAIL — `Cannot find module '../lib/paths.mjs'`

- [ ] **Step 5: Implement `scripts/lib/paths.mjs`**

```js
const WORDS_PER_MINUTE = 200;

/** Normalise Windows separators so both path styles behave identically. */
function segments(filePath) {
  return filePath.replace(/\\/g, '/').split('/').filter(Boolean);
}

export function slugFromPath(filePath) {
  const parts = segments(filePath);
  return parts[parts.length - 1].replace(/\.md$/i, '');
}

export function categoryFromPath(filePath) {
  const parts = segments(filePath);
  return parts[parts.length - 2];
}

export function readingTime(body) {
  const prose = body
    .replace(/```[\s\S]*?```/g, ' ')   // fenced code
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' '); // images
  const words = prose.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / WORDS_PER_MINUTE));
}
```

- [ ] **Step 6: Run the test to verify it passes**

Run: `npm test`
Expected: PASS — 7 tests passing.

- [ ] **Step 7: Commit**

```bash
git add package.json package-lock.json .gitignore scripts/lib/paths.mjs scripts/__tests__/paths.test.mjs
git commit -m "feat: add posts build scaffolding and path helpers"
```

---

### Task 2: Front-matter parsing and validation

**Files:**
- Create: `scripts/lib/frontmatter.mjs`
- Create: `scripts/__tests__/frontmatter.test.mjs`

**Interfaces:**
- Consumes: `slugFromPath`, `categoryFromPath`, `readingTime` from `../lib/paths.mjs`
- Produces:
  - `parsePost(raw: string, filePath: string): { slug, category, data, body, readingTime, url }`
  - `validatePost(post, ctx: { categories: string[], projectTitles: string[] }): { errors: string[], warnings: string[] }`

- [ ] **Step 1: Write the failing test**

Create `scripts/__tests__/frontmatter.test.mjs`:

```js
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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test`
Expected: FAIL — `Cannot find module '../lib/frontmatter.mjs'`

- [ ] **Step 3: Implement `scripts/lib/frontmatter.mjs`**

```js
import matter from 'gray-matter';
import { slugFromPath, categoryFromPath, readingTime } from './paths.mjs';

const REQUIRED = ['title', 'date', 'summary'];
const MIN_WORDS = 150;

/** gray-matter returns a Date for unquoted YAML dates; we want a stable day string. */
function toDayString(value) {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return value == null ? value : String(value);
}

export function parsePost(raw, filePath) {
  let parsed;
  try {
    parsed = matter(raw);
  } catch (cause) {
    throw new Error(`Malformed front-matter in ${filePath}: ${cause.message}`, { cause });
  }
  const data = { ...parsed.data };
  data.date = toDayString(data.date);
  if (data.updated) data.updated = toDayString(data.updated);
  if (!Array.isArray(data.tags)) data.tags = data.tags ? [data.tags] : [];

  const slug = slugFromPath(filePath);
  return {
    slug,
    category: categoryFromPath(filePath),
    data,
    body: parsed.content.trim(),
    readingTime: readingTime(parsed.content),
    url: `post-${slug}.html`,
  };
}

export function validatePost(post, ctx) {
  const errors = [];
  const warnings = [];
  const where = `${post.category}/${post.slug}.md`;

  for (const field of REQUIRED) {
    if (!post.data[field]) errors.push(`${where}: missing required front-matter field "${field}"`);
  }
  if (!ctx.categories.includes(post.category)) {
    errors.push(`${where}: category "${post.category}" has no entry in posts/categories.json`);
  }
  if (post.data.project && !ctx.projectTitles.includes(post.data.project)) {
    errors.push(`${where}: project "${post.data.project}" matches no title in projects.js`);
  }

  if (!post.data.cover) warnings.push(`${where}: no cover image`);
  if (post.data.tags.length === 0) warnings.push(`${where}: no tags`);
  if (post.body.split(/\s+/).filter(Boolean).length < MIN_WORDS) {
    warnings.push(`${where}: body is under ${MIN_WORDS} words`);
  }
  return { errors, warnings };
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test`
Expected: PASS — 16 tests total across both files.

- [ ] **Step 5: Commit**

```bash
git add scripts/lib/frontmatter.mjs scripts/__tests__/frontmatter.test.mjs
git commit -m "feat: parse and validate post front-matter"
```

---

### Task 3: Markdown renderer with alerts, figures and syntax highlighting

**Files:**
- Create: `scripts/lib/markdown.mjs`
- Create: `scripts/__tests__/markdown.test.mjs`

**Interfaces:**
- Consumes: nothing from earlier tasks
- Produces: `createRenderer(): Promise<MarkdownIt>` — **async, must be awaited**; `figurePlugin(md): void`

> The `@shikijs/markdown-it` default export is an async factory. It must be used as
> `md.use(await Shiki({...}))`. This is verified behaviour, not an assumption.

- [ ] **Step 1: Write the failing test**

Create `scripts/__tests__/markdown.test.mjs`:

```js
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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test`
Expected: FAIL — `Cannot find module '../lib/markdown.mjs'`

- [ ] **Step 3: Implement `scripts/lib/markdown.mjs`**

```js
import MarkdownIt from 'markdown-it';
import anchor from 'markdown-it-anchor';
import githubAlerts from 'markdown-it-github-alerts';
import Shiki from '@shikijs/markdown-it';

/** Languages registered with shiki. Adding a language to a post requires adding it here. */
export const LANGS = ['bash', 'javascript', 'typescript', 'python', 'json', 'yaml', 'sql', 'html', 'css'];

export function slugify(text) {
  return text.toLowerCase().replace(/[^\w]+/g, '-').replace(/^-|-$/g, '');
}

/**
 * Turns a paragraph whose only child is an image into a <figure>, using the
 * Markdown title slot as the caption. Images inline within prose are untouched.
 */
export function figurePlugin(md) {
  md.core.ruler.after('inline', 'image_figure', (state) => {
    const t = state.tokens;
    for (let i = 0; i < t.length - 2; i++) {
      if (t[i].type !== 'paragraph_open') continue;
      const inline = t[i + 1];
      if (inline.type !== 'inline' || t[i + 2].type !== 'paragraph_close') continue;
      const kids = inline.children.filter(c => !(c.type === 'text' && !c.content.trim()));
      if (kids.length !== 1 || kids[0].type !== 'image') continue;

      t[i].type = 'figure_open';   t[i].tag = 'figure';   t[i].block = true;
      t[i].attrSet('class', 'post-figure');
      t[i + 2].type = 'figure_close'; t[i + 2].tag = 'figure'; t[i + 2].block = true;
      inline.children = kids;
      kids[0].meta = { figure: true };
    }
  });

  const base = md.renderer.rules.image;
  md.renderer.rules.image = (tokens, idx, opts, env, self) => {
    const tok = tokens[idx];
    const title = tok.attrGet('title');
    tok.attrSet('loading', 'lazy');
    tok.attrSet('decoding', 'async');
    // Only move the title into a figcaption for standalone figures. An image
    // inline in a sentence keeps its title — that is what Markdown means by it.
    if (tok.meta?.figure && title) tok.attrs = tok.attrs.filter(a => a[0] !== 'title');
    const img = base ? base(tokens, idx, opts, env, self) : self.renderToken(tokens, idx, opts);
    return tok.meta?.figure && title
      ? `${img}<figcaption>${md.utils.escapeHtml(title)}</figcaption>`
      : img;
  };
}

export async function createRenderer() {
  const md = MarkdownIt({ html: true, linkify: true, typographer: false });
  md.use(anchor, { level: [2, 3], slugify });
  md.use(githubAlerts);
  md.use(figurePlugin);
  md.use(await Shiki({
    themes: { light: 'github-dark', dark: 'github-dark' },
    langs: LANGS,
  }));
  return md;
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test`
Expected: PASS — all markdown tests green.

- [ ] **Step 5: Commit**

```bash
git add scripts/lib/markdown.mjs scripts/__tests__/markdown.test.mjs
git commit -m "feat: markdown renderer with alerts, figures and shiki highlighting"
```

---

### Task 4: TOC extraction

**Files:**
- Create: `scripts/lib/toc.mjs`
- Create: `scripts/__tests__/toc.test.mjs`

**Interfaces:**
- Consumes: `createRenderer` from `../lib/markdown.mjs`
- Produces: `extractToc(md: MarkdownIt, body: string): TocEntry[]` where `TocEntry = { level: 2|3, id: string, text: string }`

- [ ] **Step 1: Write the failing test**

Create `scripts/__tests__/toc.test.mjs`:

```js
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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test`
Expected: FAIL — `Cannot find module '../lib/toc.mjs'`

- [ ] **Step 3: Implement `scripts/lib/toc.mjs`**

```js
/**
 * Walks the token stream for h2/h3 openings and reads back the id that
 * markdown-it-anchor assigned, so the TOC can never drift from the headings.
 */
export function extractToc(md, body) {
  const tokens = md.parse(body, {});
  const toc = [];
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.type !== 'heading_open') continue;
    if (tok.tag !== 'h2' && tok.tag !== 'h3') continue;
    const id = tok.attrGet('id');
    if (!id) continue;
    const inline = tokens[i + 1];
    const text = (inline?.children ?? [])
      .filter(c => c.type === 'text' || c.type === 'code_inline')
      .map(c => c.content)
      .join('')
      .trim();
    toc.push({ level: Number(tok.tag.slice(1)), id, text });
  }
  return toc;
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test`
Expected: PASS — 4 TOC tests green.

- [ ] **Step 5: Commit**

```bash
git add scripts/lib/toc.mjs scripts/__tests__/toc.test.mjs
git commit -m "feat: extract post TOC from heading tokens"
```

---

### Task 5: Post page template, stylesheet, and first rendered post

**Files:**
- Create: `scripts/templates/post.html`
- Create: `scripts/lib/emit.mjs`
- Create: `posts.css`
- Create: `posts/categories.json`
- Create: `posts/ai-engineering/cantonese-stt-benchmark.md`
- Create: `scripts/__tests__/fixtures/kitchen-sink.md`

**Interfaces:**
- Consumes: `Post` shape from Task 2, `TocEntry` from Task 4
- Produces: `renderPostPage(post: Post, ctx: { categories: Category[], posts: Post[] }): string` where `Category = { dir, name, blurb, count }`

> This task produces the first visible output. It deliberately renders a **static**
> page — sidebar collapse, scroll-spy and the mobile sheet arrive in Tasks 9–11.

- [ ] **Step 1: Create `posts/categories.json`**

```json
[
  { "dir": "ai-engineering", "name": "AI ENGINEERING", "blurb": "Models, evals, agents." },
  { "dir": "data-platform",  "name": "DATA PLATFORM",  "blurb": "Pipelines and warehouses." },
  { "dir": "automation",     "name": "AUTOMATION",     "blurb": "Things that run themselves." }
]
```

- [ ] **Step 2: Create the first post at `posts/ai-engineering/cantonese-stt-benchmark.md`**

```markdown
---
title: Benchmarking Cantonese STT across five providers
date: 2026-05-14
summary: What happened when I ran the same forty minutes of Cantonese audio through Google, ElevenLabs, Whisper, faster-whisper and Tencent.
tags: [WHISPER, BENCHMARK, SPEECH AI]
project: Cantonese STT Benchmark
---

Cantonese is badly served by mainstream speech-to-text. Most providers train
predominantly on Mandarin and treat Cantonese as a dialect variant, which shows
up immediately in word error rate on conversational audio.

## Why Cantonese is hard

Tonal density, heavy code-switching with English, and very little clean training
data in the open. A model that scores well on read speech falls apart on two
people talking over each other in a kitchen.

## The five providers

I tested Google STT, ElevenLabs, OpenAI Whisper, faster-whisper, and Tencent
against the same forty minutes of audio.

> [!NOTE]
> faster-whisper and Whisper share the same weights — the gap between them is
> pure inference tuning, not model quality.

### Rate limits worth knowing

> [!WARNING]
> Tencent rate-limits aggressively above 20 concurrent requests. Batch accordingly
> or you will spend an afternoon debugging phantom failures.

## Method

Each clip ran through every provider with identical audio preprocessing.

```python
for provider in PROVIDERS:
    result = provider.transcribe(clip, language="yue")
    scores[provider.name].append(wer(result.text, clip.reference))
```

## Results

The spread was wider than expected, and the cheapest option was not the worst.

## What I would do differently

Collect more spontaneous conversational audio before trusting any of these numbers.
```

- [ ] **Step 3: Create the test fixture at `scripts/__tests__/fixtures/kitchen-sink.md`**

Lives outside `posts/` on purpose — anything under `posts/` is a real post in a real category and would either ship publicly or fail the category check.

```markdown
---
title: Kitchen Sink
date: 2026-01-01
updated: 2026-02-02
summary: Exercises every rendering feature the build supports.
tags: [FIXTURE, TEST]
cover: images/posts/kitchen-sink/cover.png
---

Opening paragraph with **bold**, _italic_, `code`, and a [link](https://example.com).

## First section

Body text.

### Nested subsection

More body text.

> [!NOTE]
> A note.

> [!TIP]
> A tip.

> [!IMPORTANT]
> Something important.

> [!WARNING]
> A warning.

> [!CAUTION]
> A caution.

![A chart](images/posts/kitchen-sink/chart.png "Fig 1. The caption")

![No caption here](images/posts/kitchen-sink/plain.png)

Text with an ![inline image](images/posts/kitchen-sink/inline.png "T") mid-sentence.

```python
def hello():
    return "world"
```

| Provider | WER |
|---|---|
| Whisper | 0.21 |
| Google | 0.34 |

## Second section

Closing text.
```

- [ ] **Step 4: Create `scripts/templates/post.html`**

Placeholders are `{{name}}`. The `<style id="theme-vars">` block is copied verbatim from `index.html:35`.

```html
<!DOCTYPE html>
<html class="dark" lang="en">
<head>
<meta charset="utf-8"/>
<meta content="width=device-width, initial-scale=1.0" name="viewport"/>
<title>{{title}} | Darren Chua</title>
<meta name="description" content="{{summary}}"/>
<link rel="icon" href="favicon.svg" type="image/svg+xml"/>
<link rel="canonical" href="https://darrencwj.github.io/{{url}}"/>
<meta property="og:type" content="article"/>
<meta property="og:url" content="https://darrencwj.github.io/{{url}}"/>
<meta property="og:title" content="{{title}}"/>
<meta property="og:description" content="{{summary}}"/>
<meta property="og:image" content="{{ogImage}}"/>
<meta name="twitter:card" content="summary_large_image"/>
<meta name="twitter:title" content="{{title}}"/>
<meta name="twitter:description" content="{{summary}}"/>
<meta name="twitter:image" content="{{ogImage}}"/>
<link rel="stylesheet" href="tailwind.css"/>
<style id="theme-vars">:root { --c-background: 7 18 42; --c-surface: 7 18 42; --c-surface-dim: 7 18 42; --c-surface-bright: 47 57 82; --c-surface-container-lowest: 3 13 37; --c-surface-container-low: 16 27 51; --c-surface-container: 21 31 55; --c-surface-container-high: 31 41 66; --c-surface-container-highest: 42 52 78; --c-on-surface: 217 226 255; --c-on-surface-variant: 212 197 171; --c-outline: 156 143 120; --c-outline-variant: 80 69 50; --c-primary: 255 226 171; --c-on-primary: 64 45 0; --c-primary-container: 255 191 0; --c-on-primary-container: 109 80 0; --c-primary-fixed-dim: 251 188 0; --c-secondary-container: 255 86 37; --c-on-secondary-container: 84 17 0; --c-tertiary: 219 230 255; --c-on-tertiary: 35 49 72; --c-on-background: 217 226 255; --c-surface-variant: 42 52 78; --c-surface-tint: 251 188 0; }</style>
<link rel="stylesheet" href="posts.css"/>
<link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@300;400;500;600;700&family=Inter:wght@300;400;500;600;700&family=JetBrains+Mono:wght@400;700&display=swap" rel="stylesheet"/>
<link href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=swap" rel="stylesheet"/>
</head>
<body>

<nav class="post-nav">
  <a class="post-nav-brand" href="index.html">DARREN.CWJ</a>
  <div class="post-nav-links">
    <a href="index.html#projects">Works</a>
    <a href="index.html#timeline">Experience</a>
    <a href="index.html#certs">Certs</a>
    <a href="posts.html" class="is-current">Posts</a>
    <a href="index.html#contact">Connect</a>
  </div>
</nav>

<div class="post-shell">
  <aside class="post-sidebar" id="post-sidebar">{{sidebar}}</aside>
  <button class="post-chev" id="post-chev" type="button" aria-expanded="true"
          aria-controls="post-sidebar" aria-label="Toggle post navigation">&lsaquo;</button>
  <div class="post-scrim" id="post-scrim" hidden></div>

  <main class="post-main">
    <nav class="post-crumb" aria-label="Breadcrumb">
      <a href="index.html">HOME</a> / <a href="posts.html">POSTS</a> / <span>{{categoryName}}</span>
    </nav>
    <h1 class="post-title">{{title}}</h1>
    <div class="post-meta">{{metaLine}}</div>
    <div class="post-tags">{{tags}}</div>
    {{cover}}
    <article class="post-panel">{{content}}</article>
    <nav class="post-pager">{{pager}}</nav>
  </main>

  <aside class="post-toc" id="post-toc">
    <div class="post-toc-head">ON THIS PAGE</div>
    {{toc}}
  </aside>
</div>

<div class="post-sheet-scrim" id="sheet-scrim" hidden></div>
<button class="post-sheet-bar" id="sheet-bar" type="button" aria-expanded="false" aria-controls="post-sheet">
  <span class="post-sheet-bar-text">
    <span class="post-sheet-bar-label">ON THIS PAGE</span>
    <span class="post-sheet-bar-current" id="sheet-current">{{firstSection}}</span>
  </span>
  <span class="post-sheet-caret">&#9652;</span>
</button>
<div class="post-sheet" id="post-sheet" hidden>
  <div class="post-sheet-grab"></div>
  <div class="post-sheet-seg" role="tablist">
    <button type="button" role="tab" id="seg-sections" class="is-on" aria-selected="true">ON THIS PAGE</button>
    <button type="button" role="tab" id="seg-posts" aria-selected="false">ALL POSTS ({{postCount}})</button>
  </div>
  <div class="post-sheet-filter" id="sheet-filter" hidden>
    <input type="search" id="sheet-filter-input" placeholder="Filter posts…" aria-label="Filter posts"/>
  </div>
  <div class="post-sheet-scroll" id="sheet-scroll"></div>
</div>

<script src="posts-index.js"></script>
<script src="posts-nav.js"></script>
</body>
</html>
```

- [ ] **Step 5: Create `posts.css` with the base reading styles**

```css
/* ══ Posts — hand-written. Tailwind's compiled CSS does not cover these pages. ══ */

:root {
  --post-panel:    #111c33;
  --post-line:     rgba(219,230,255,.09);
  --post-body:     #e9f0ff;
  --post-dim:      rgba(219,230,255,.45);
  --post-amber:    #fbbc00;
  --post-blue:     #5b9bff;
  --post-ground:   #070f20;
  --post-sidebar-w: 220px;
  --post-toc-w:     200px;
}

body { background: var(--post-ground); margin: 0; }

/* ── nav ── */
.post-nav {
  position: sticky; top: 0; z-index: 40; height: 64px;
  display: flex; align-items: center; justify-content: space-between;
  padding: 0 32px; background: rgba(2,6,18,.72); backdrop-filter: blur(14px);
  border-bottom: 1px solid rgba(255,191,0,.2);
}
.post-nav-brand {
  font-family: "Space Grotesk", Inter, sans-serif; font-weight: 700; font-size: 20px;
  letter-spacing: -.02em; color: var(--post-amber); text-decoration: none; text-transform: uppercase;
}
.post-nav-links { display: flex; gap: 32px; font-family: "Space Grotesk", Inter, sans-serif;
  font-size: 12px; letter-spacing: .1em; text-transform: uppercase; font-weight: 600; }
.post-nav-links a { color: rgba(217,226,255,.6); text-decoration: none; transition: color .2s; }
.post-nav-links a:hover, .post-nav-links a.is-current { color: var(--post-amber); }
@media (max-width: 767px) { .post-nav-links { display: none; } }

/* ── shell ── */
.post-shell {
  position: relative; display: grid; gap: 32px;
  grid-template-columns: var(--post-sidebar-w) minmax(0, 1fr) var(--post-toc-w);
  max-width: 1400px; margin: 0 auto; padding: 40px 32px 96px;
}
.post-main { min-width: 0; }

/* ── document header ── */
.post-crumb { font-family: "JetBrains Mono", monospace; font-size: 11px; letter-spacing: .1em;
  color: var(--post-dim); margin-bottom: 12px; }
.post-crumb a { color: var(--post-dim); text-decoration: none; }
.post-crumb a:hover { color: var(--post-amber); }
.post-title { font-family: "Space Grotesk", Inter, sans-serif; font-size: 40px; line-height: 1.15;
  letter-spacing: -.02em; color: #f2f6ff; margin: 0 0 10px; }
.post-meta { font-family: "JetBrains Mono", monospace; font-size: 11px; letter-spacing: .08em;
  color: var(--post-dim); margin-bottom: 14px; }
.post-tags { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 24px; }
.post-tag { font-family: "JetBrains Mono", monospace; font-size: 10px; letter-spacing: .1em;
  padding: 4px 9px; border-radius: 2px; color: var(--post-amber);
  background: rgba(255,191,0,.1); border: 1px solid rgba(255,191,0,.3); }
.post-cover { width: 100%; border-radius: 6px; border: 1px solid var(--post-line); margin-bottom: 24px; }

/* ── article ── */
.post-panel {
  background: var(--post-panel); border: 1px solid var(--post-line); border-radius: 6px;
  padding: 36px 40px; max-width: 72ch;
  font-family: Inter, system-ui, sans-serif; font-size: 17px; line-height: 1.75; color: var(--post-body);
}
.post-panel > :first-child { margin-top: 0; }
.post-panel > :last-child { margin-bottom: 0; }
.post-panel p { margin: 0 0 1.15em; }
.post-panel h2, .post-panel h3 {
  font-family: "Space Grotesk", Inter, sans-serif; color: #ffffff;
  border-left: 2px solid var(--post-amber); padding-left: 12px; scroll-margin-top: 96px;
}
.post-panel h2 { font-size: 26px; line-height: 1.25; margin: 2em 0 .7em; }
.post-panel h3 { font-size: 20px; line-height: 1.3; margin: 1.6em 0 .6em; }
.post-panel a { color: var(--post-blue); text-underline-offset: 3px; }
.post-panel strong { color: #ffffff; }
.post-panel ul, .post-panel ol { margin: 0 0 1.15em; padding-left: 1.4em; }
.post-panel li { margin-bottom: .4em; }
.post-panel blockquote { margin: 1.4em 0; padding: 2px 0 2px 16px;
  border-left: 2px solid var(--post-line); color: rgba(233,240,255,.75); font-style: italic; }
.post-panel code { font-family: "JetBrains Mono", monospace; font-size: .88em;
  background: rgba(2,6,18,.7); padding: 2px 5px; border-radius: 3px; }
.post-panel pre { background: var(--post-ground) !important; border: 1px solid var(--post-line);
  border-radius: 4px; padding: 16px 18px; overflow-x: auto; margin: 1.4em 0; font-size: 14px; }
.post-panel pre code { background: none; padding: 0; font-size: inherit; }
.post-panel table { width: 100%; border-collapse: collapse; margin: 1.4em 0; font-size: 15px; display: block;
  overflow-x: auto; }
.post-panel th, .post-panel td { border: 1px solid var(--post-line); padding: 8px 12px; text-align: left; }
.post-panel th { color: var(--post-amber); font-family: "JetBrains Mono", monospace;
  font-size: 11px; letter-spacing: .1em; text-transform: uppercase; }

/* ── figures ── */
.post-figure { margin: 1.8em 0; }
.post-figure img { width: 100%; border-radius: 4px; border: 1px solid var(--post-line); display: block; }
.post-figure figcaption { font-size: 13px; font-style: italic; color: var(--post-dim); margin-top: 8px; }

/* ── alerts ── */
.markdown-alert { border-left: 2px solid var(--post-blue); background: rgba(59,116,216,.14);
  border-radius: 4px; padding: 14px 18px; margin: 1.5em 0; }
.markdown-alert > :last-child { margin-bottom: 0; }
.markdown-alert-title { font-family: "JetBrains Mono", monospace; font-size: 11px;
  letter-spacing: .12em; text-transform: uppercase; color: var(--post-blue);
  margin-bottom: 6px; display: flex; align-items: center; gap: 6px; }
.markdown-alert-title svg { display: none; }
.markdown-alert-tip       { border-left-color: #7ee0a0; background: rgba(126,224,160,.12); }
.markdown-alert-tip       .markdown-alert-title { color: #7ee0a0; }
.markdown-alert-important { border-left-color: #c79bff; background: rgba(199,155,255,.12); }
.markdown-alert-important .markdown-alert-title { color: #c79bff; }
.markdown-alert-warning   { border-left-color: var(--post-amber); background: rgba(255,191,0,.1); }
.markdown-alert-warning   .markdown-alert-title { color: var(--post-amber); }
.markdown-alert-caution   { border-left-color: #ff7a5c; background: rgba(255,122,92,.12); }
.markdown-alert-caution   .markdown-alert-title { color: #ff7a5c; }

/* ── pager ── */
.post-pager { display: flex; justify-content: space-between; gap: 16px; margin-top: 32px; max-width: 72ch; }
.post-pager a { font-family: "JetBrains Mono", monospace; font-size: 11px; letter-spacing: .1em;
  color: var(--post-dim); text-decoration: none; padding: 10px 14px;
  border: 1px solid var(--post-line); border-radius: 4px; max-width: 48%; }
.post-pager a:hover { color: var(--post-amber); border-color: rgba(255,191,0,.3); }

/* Sidebar, TOC rail and mobile sheet are styled in Tasks 9, 10 and 11.
   Until then they are hidden so the article renders cleanly. */
.post-sidebar, .post-chev, .post-scrim, .post-toc,
.post-sheet, .post-sheet-bar, .post-sheet-scrim { display: none; }
.post-shell { grid-template-columns: minmax(0, 1fr); }
```

- [ ] **Step 6: Write the failing test**

Create `scripts/__tests__/emit.test.mjs`:

```js
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRenderer } from '../lib/markdown.mjs';
import { extractToc } from '../lib/toc.mjs';
import { parsePost } from '../lib/frontmatter.mjs';
import { renderPostPage } from '../lib/emit.mjs';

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
```

- [ ] **Step 7: Run the test to verify it fails**

Run: `npm test`
Expected: FAIL — `Cannot find module '../lib/emit.mjs'`

- [ ] **Step 8: Implement `scripts/lib/emit.mjs`**

```js
import { readFile } from 'node:fs/promises';

const SITE = 'https://darrencwj.github.io';
const DEFAULT_OG = `${SITE}/images/og-cover.png`;

const templateCache = new Map();

async function template(name) {
  if (!templateCache.has(name)) {
    const url = new URL(`../templates/${name}.html`, import.meta.url);
    templateCache.set(name, await readFile(url, 'utf8'));
  }
  return templateCache.get(name);
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

/** Replaces every {{key}}; any key absent from values becomes an empty string. */
function fill(tpl, values) {
  return tpl.replace(/\{\{(\w+)\}\}/g, (_, key) => values[key] ?? '');
}

function metaLine(post) {
  const parts = [post.data.date];
  if (post.data.updated) parts.push(`UPDATED ${post.data.updated}`);
  parts.push(`${post.readingTime} MIN READ`);
  return parts.join(' · ');
}

function tocHtml(toc) {
  if (toc.length === 0) return '';
  return `<nav class="post-toc-list">${toc.map(e =>
    `<a class="post-toc-link post-toc-l${e.level}" href="#${e.id}">${escapeHtml(e.text)}</a>`
  ).join('')}</nav>`;
}

function sidebarHtml(categories, posts, currentSlug) {
  const groups = categories.map(cat => {
    const inCat = posts.filter(p => p.category === cat.dir);
    if (inCat.length === 0) return '';
    const isCurrent = inCat.some(p => p.slug === currentSlug);
    const items = inCat.map(p =>
      `<a class="post-side-item${p.slug === currentSlug ? ' is-current' : ''}" href="${p.url}">${escapeHtml(p.data.title)}</a>`
    ).join('');
    return `<div class="post-side-group${isCurrent ? ' is-open' : ''}">`
      + `<button type="button" class="post-side-cat" aria-expanded="${isCurrent}">`
      + `<span class="post-side-caret">&#9656;</span>`
      + `<span class="post-side-name">${escapeHtml(cat.name)}</span>`
      + `<span class="post-side-count">${inCat.length}</span></button>`
      + `<div class="post-side-list">${items}</div></div>`;
  }).join('');
  return `<div class="post-side-label">BROWSE</div>${groups}`;
}

function pagerHtml(post, posts) {
  const siblings = posts.filter(p => p.category === post.category);
  const i = siblings.findIndex(p => p.slug === post.slug);
  const prev = siblings[i - 1];
  const next = siblings[i + 1];
  return (prev ? `<a href="${prev.url}">&larr; ${escapeHtml(prev.data.title)}</a>` : '<span></span>')
       + (next ? `<a href="${next.url}">${escapeHtml(next.data.title)} &rarr;</a>` : '<span></span>');
}

export async function renderPostPage(post, ctx) {
  const tpl = await template('post');
  return fill(tpl, {
    title: escapeHtml(post.data.title),
    summary: escapeHtml(post.data.summary),
    url: post.url,
    ogImage: post.data.cover ? `${SITE}/${post.data.cover}` : DEFAULT_OG,
    categoryName: escapeHtml(post.categoryName),
    metaLine: metaLine(post),
    tags: post.data.tags.map(t => `<span class="post-tag">${escapeHtml(t)}</span>`).join(''),
    cover: post.data.cover
      ? `<img class="post-cover" src="${post.data.cover}" alt="${escapeHtml(post.data.title)}"/>`
      : '',
    content: post.html,
    toc: tocHtml(post.toc),
    sidebar: sidebarHtml(ctx.categories, ctx.posts, post.slug),
    pager: pagerHtml(post, ctx.posts),
    firstSection: post.toc.length ? escapeHtml(post.toc[0].text) : 'Top',
    postCount: String(ctx.posts.length),
  });
}
```

> `renderPostPage` is **async** because it reads the template, which is why the test
> in Step 6 awaits it inside `before`.

- [ ] **Step 9: Run the test to verify it passes**

Run: `npm test`
Expected: PASS — all 8 emit tests green.

- [ ] **Step 10: Commit**

```bash
git add posts.css posts/ scripts/templates/post.html scripts/lib/emit.mjs scripts/__tests__/emit.test.mjs scripts/__tests__/fixtures/
git commit -m "feat: post page template, stylesheet and first post"
```

---

### Task 6: Build orchestrator

**Files:**
- Create: `scripts/build-posts.mjs`
- Create: `scripts/__tests__/build.test.mjs`

**Interfaces:**
- Consumes: everything from Tasks 1–5
- Produces: `collectPosts(rootDir): Promise<{ posts, categories, errors, warnings }>`, `build(rootDir, { dev }): Promise<{ written: string[] }>`, and the `npm run build:posts` command

- [ ] **Step 1: Write the failing test**

Create `scripts/__tests__/build.test.mjs`:

```js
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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test`
Expected: FAIL — `Cannot find module '../build-posts.mjs'`

- [ ] **Step 3: Implement `scripts/build-posts.mjs`**

```js
#!/usr/bin/env node
import { readFile, writeFile, readdir, access } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRenderer } from './lib/markdown.mjs';
import { extractToc } from './lib/toc.mjs';
import { parsePost, validatePost } from './lib/frontmatter.mjs';
import { renderPostPage, renderListingPage, renderIndexJs } from './lib/emit.mjs';

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

async function exists(p) {
  try { await access(p); return true; } catch { return false; }
}

/** Reads project titles out of projects.js without executing arbitrary code. */
async function projectTitles(rootDir) {
  const src = await readFile(join(rootDir, 'projects.js'), 'utf8');
  return [...src.matchAll(/title:\s*"((?:[^"\\]|\\.)*)"/g)].map(m => m[1]);
}

async function markdownFiles(postsDir) {
  const out = [];
  for (const entry of await readdir(postsDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('__')) continue;
    const catDir = join(postsDir, entry.name);
    for (const file of await readdir(catDir)) {
      if (file.endsWith('.md')) out.push(join(catDir, file));
    }
  }
  return out;
}

function referencedImages(body) {
  return [...body.matchAll(/!\[[^\]]*\]\(([^)\s"]+)/g)].map(m => m[1]);
}

export async function collectPosts(rootDir) {
  const postsDir = join(rootDir, 'posts');
  const categories = JSON.parse(await readFile(join(postsDir, 'categories.json'), 'utf8'));
  const catDirs = categories.map(c => c.dir);
  const titles = await projectTitles(rootDir);

  const md = await createRenderer();
  const posts = [];
  const errors = [];
  const warnings = [];
  const seen = new Map();

  for (const file of await markdownFiles(postsDir)) {
    const rel = file.slice(rootDir.length + 1);
    let post;
    try {
      post = parsePost(await readFile(file, 'utf8'), rel);
    } catch (err) {
      errors.push(err.message);
      continue;
    }
    if (post.data.draft === true) continue;

    const result = validatePost(post, { categories: catDirs, projectTitles: titles });
    errors.push(...result.errors);
    warnings.push(...result.warnings);

    if (seen.has(post.slug)) {
      errors.push(`duplicate slug "${post.slug}": ${seen.get(post.slug)} and ${rel}`);
    }
    seen.set(post.slug, rel);

    for (const img of referencedImages(post.body)) {
      if (/^https?:/.test(img)) continue;
      if (!(await exists(join(rootDir, img)))) {
        errors.push(`${rel}: referenced image not found on disk — ${img}`);
      }
    }

    post.categoryName = categories.find(c => c.dir === post.category)?.name ?? post.category;
    post.html = md.render(post.body);
    post.toc = extractToc(md, post.body);
    posts.push(post);
  }

  posts.sort((a, b) => String(b.data.date).localeCompare(String(a.data.date)));
  for (const cat of categories) cat.count = posts.filter(p => p.category === cat.dir).length;

  return { posts, categories, errors, warnings };
}

export async function build(rootDir = REPO_ROOT, { dev = false } = {}) {
  const { posts, categories, errors, warnings } = await collectPosts(rootDir);

  for (const w of warnings) console.warn(`  warn  ${w}`);
  if (errors.length > 0) {
    throw new Error(`Post build failed with ${errors.length} error(s):\n  - ${errors.join('\n  - ')}`);
  }

  const written = [];
  const ctx = { categories, posts, dev };
  for (const post of posts) {
    const name = post.url;
    await writeFile(join(rootDir, name), await renderPostPage(post, ctx), 'utf8');
    written.push(name);
  }
  await writeFile(join(rootDir, 'posts.html'), await renderListingPage(posts, categories, ctx), 'utf8');
  written.push('posts.html');
  await writeFile(join(rootDir, 'posts-index.js'), renderIndexJs(posts, categories), 'utf8');
  written.push('posts-index.js');

  return { written };
}

const isCli = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1].replace(/\\/g, '/')}`).href;
if (isCli) {
  try {
    const { written } = await build();
    console.log(`Built ${written.length} file(s):`);
    for (const f of written) console.log(`  ${f}`);
  } catch (err) {
    console.error(`\n${err.message}\n`);
    // Set the code rather than calling process.exit(): forcing an exit while
    // fs/promises handles are still pending trips a libuv assertion on Windows
    // and reports 127 instead of 1, which would confuse publish.bat's guard.
    process.exitCode = 1;
  }
}
```

- [ ] **Step 4: Add `renderListingPage` and `renderIndexJs` stubs to `scripts/lib/emit.mjs`**

Append to `scripts/lib/emit.mjs`. The listing template arrives in Task 7; this makes the build runnable now.

```js
export function renderIndexJs(posts, categories) {
  const slim = posts.map(p => ({
    slug: p.slug,
    title: p.data.title,
    summary: p.data.summary,
    category: p.category,
    categoryName: p.categoryName,
    date: p.data.date,
    updated: p.data.updated ?? null,
    tags: p.data.tags,
    cover: p.data.cover ?? null,
    readingTime: p.readingTime,
    url: p.url,
    project: p.data.project ?? null,
  }));
  const byProject = {};
  for (const p of posts) if (p.data.project) byProject[p.data.project] = p.url;
  const cats = categories.map(c => ({ dir: c.dir, name: c.name, blurb: c.blurb, count: c.count }));

  return '// Generated by scripts/build-posts.mjs — do not edit by hand.\n'
    + `window.POSTS = ${JSON.stringify(slim, null, 2)};\n`
    + `window.POST_CATEGORIES = ${JSON.stringify(cats, null, 2)};\n`
    + `window.POSTS_BY_PROJECT = ${JSON.stringify(byProject, null, 2)};\n`;
}

export async function renderListingPage(posts, categories, ctx) {
  const tpl = await template('listing');
  const groups = categories.filter(c => c.count > 0).map(cat => {
    const items = posts.filter(p => p.category === cat.dir).map(p =>
      `<a class="post-card" href="${p.url}">`
      + `<h3 class="post-card-title">${escapeHtml(p.data.title)}</h3>`
      + `<div class="post-card-meta">${p.data.date} · ${p.readingTime} MIN</div>`
      + `<p class="post-card-summary">${escapeHtml(p.data.summary)}</p></a>`
    ).join('');
    return `<section class="post-group"><h2 class="post-group-head">`
      + `${escapeHtml(cat.name)} <span class="post-group-count">${cat.count}</span></h2>`
      + `<div class="post-group-items">${items}</div></section>`;
  }).join('');

  return fill(tpl, {
    sidebar: sidebarHtml(categories, posts, null),
    groups,
    postCount: String(posts.length),
  });
}
```

- [ ] **Step 5: Create a minimal `scripts/templates/listing.html`**

Full styling arrives in Task 7; this satisfies the build now. Copy the `<head>` from `scripts/templates/post.html`, changing only `<title>`, description and canonical.

```html
<!DOCTYPE html>
<html class="dark" lang="en">
<head>
<meta charset="utf-8"/>
<meta content="width=device-width, initial-scale=1.0" name="viewport"/>
<title>Posts | Darren Chua</title>
<meta name="description" content="Field notes on AI engineering, data platforms and automation."/>
<link rel="icon" href="favicon.svg" type="image/svg+xml"/>
<link rel="canonical" href="https://darrencwj.github.io/posts.html"/>
<link rel="stylesheet" href="tailwind.css"/>
<style id="theme-vars">:root { --c-background: 7 18 42; --c-surface: 7 18 42; --c-surface-dim: 7 18 42; --c-surface-bright: 47 57 82; --c-surface-container-lowest: 3 13 37; --c-surface-container-low: 16 27 51; --c-surface-container: 21 31 55; --c-surface-container-high: 31 41 66; --c-surface-container-highest: 42 52 78; --c-on-surface: 217 226 255; --c-on-surface-variant: 212 197 171; --c-outline: 156 143 120; --c-outline-variant: 80 69 50; --c-primary: 255 226 171; --c-on-primary: 64 45 0; --c-primary-container: 255 191 0; --c-on-primary-container: 109 80 0; --c-primary-fixed-dim: 251 188 0; --c-secondary-container: 255 86 37; --c-on-secondary-container: 84 17 0; --c-tertiary: 219 230 255; --c-on-tertiary: 35 49 72; --c-on-background: 217 226 255; --c-surface-variant: 42 52 78; --c-surface-tint: 251 188 0; }</style>
<link rel="stylesheet" href="posts.css"/>
<link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@300;400;500;600;700&family=Inter:wght@300;400;500;600;700&family=JetBrains+Mono:wght@400;700&display=swap" rel="stylesheet"/>
</head>
<body>

<nav class="post-nav">
  <a class="post-nav-brand" href="index.html">DARREN.CWJ</a>
  <div class="post-nav-links">
    <a href="index.html#projects">Works</a>
    <a href="index.html#timeline">Experience</a>
    <a href="index.html#certs">Certs</a>
    <a href="posts.html" class="is-current">Posts</a>
    <a href="index.html#contact">Connect</a>
  </div>
</nav>

<div class="post-shell">
  <aside class="post-sidebar" id="post-sidebar">{{sidebar}}</aside>
  <main class="post-main">
    <div class="post-listing-kicker">07. FIELD_NOTES</div>
    <h1 class="post-title">Posts</h1>
    <div class="post-listing-groups">{{groups}}</div>
  </main>
</div>

<script src="posts-index.js"></script>
<script src="posts-nav.js"></script>
</body>
</html>
```

- [ ] **Step 6: Run the tests to verify they pass**

Run: `npm test`
Expected: PASS — all build tests green.

- [ ] **Step 7: Run the real build**

Run: `npm run build:posts`
Expected output:
```
Built 3 file(s):
  post-cantonese-stt-benchmark.html
  posts.html
  posts-index.js
```

- [ ] **Step 8: Verify the build fails loudly on a bad post**

Temporarily change `project:` in `posts/ai-engineering/cantonese-stt-benchmark.md` to `project: Nope`, then run `npm run build:posts`.
Expected: exit code 1 and a message containing `project "Nope" matches no title in projects.js`.
Revert the change and re-run to confirm it builds again.

- [ ] **Step 9: Commit**

```bash
git add scripts/build-posts.mjs scripts/lib/emit.mjs scripts/templates/listing.html scripts/__tests__/build.test.mjs post-cantonese-stt-benchmark.html posts.html posts-index.js
git commit -m "feat: build orchestrator with validation and link integrity checks"
```

---

### Task 7: Listing page styling

**Files:**
- Modify: `posts.css` (append)

**Interfaces:**
- Consumes: the `post-group`, `post-card`, `post-listing-*` class names emitted by `renderListingPage` in Task 6
- Produces: no new JS interfaces

- [ ] **Step 1: Append listing styles to `posts.css`**

```css
/* ══ listing page ══ */
.post-listing-kicker {
  font-family: "Space Grotesk", Inter, sans-serif; font-size: 12px; font-weight: 600;
  letter-spacing: .16em; text-transform: uppercase; color: var(--post-amber); margin-bottom: 8px;
}
.post-listing-groups { margin-top: 32px; }
.post-group { margin-bottom: 44px; }
.post-group-head {
  font-family: "JetBrains Mono", monospace; font-size: 12px; letter-spacing: .16em;
  text-transform: uppercase; color: var(--post-amber); margin: 0 0 16px;
  padding-bottom: 8px; border-bottom: 1px solid rgba(255,191,0,.22);
  display: flex; align-items: center; gap: 10px;
}
.post-group-count { color: var(--post-dim); font-size: 11px; }
.post-group-items { display: grid; gap: 14px; }
.post-card {
  display: block; text-decoration: none; padding: 18px 20px; border-radius: 5px;
  background: var(--post-panel); border: 1px solid var(--post-line);
  transition: border-color .18s, transform .18s;
}
.post-card:hover { border-color: rgba(255,191,0,.35); transform: translateY(-2px); }
.post-card-title {
  font-family: "Space Grotesk", Inter, sans-serif; font-size: 19px; line-height: 1.25;
  color: #f2f6ff; margin: 0 0 6px;
}
.post-card-meta {
  font-family: "JetBrains Mono", monospace; font-size: 10px; letter-spacing: .1em;
  color: var(--post-dim); margin-bottom: 8px;
}
.post-card-summary { font-family: Inter, sans-serif; font-size: 14px; line-height: 1.6;
  color: rgba(233,240,255,.72); margin: 0; }

@media (min-width: 900px) { .post-group-items { grid-template-columns: 1fr 1fr; } }
```

- [ ] **Step 2: Rebuild and inspect**

Run: `npm run build:posts`
Then open `posts.html` in a browser (Task 12 adds the dev server; for now open the file directly).
Expected: category heading with a count, cards in a two-column grid at desktop width, no console errors.

- [ ] **Step 3: Commit**

```bash
git add posts.css posts.html
git commit -m "feat: style the posts listing page"
```

---

### Task 8: Homepage integration

**Files:**
- Modify: `index.html` — nav (lines 330–335), mobile menu (lines 352–357), new section before `<section id="contact">` (line 710), project renderer (line 1237)

**Interfaces:**
- Consumes: `window.POSTS`, `window.POSTS_BY_PROJECT` from `posts-index.js`
- Produces: no new JS interfaces

- [ ] **Step 1: Load `posts-index.js` in the head**

In `index.html`, after `<script src="projects.js"></script>` (line 33), add:

```html
<script src="posts-index.js"></script>
```

- [ ] **Step 2: Add the `Posts` nav link**

In the desktop nav, after the `#projects` link (line 332), add:

```html
    <a href="posts.html" class="text-on-surface/60 hover:text-primary-fixed-dim transition-colors duration-200">Posts</a>
```

In the mobile menu, after the `#projects` link (line 354), add:

```html
  <a href="posts.html" onclick="document.getElementById('mobile-menu').classList.add('hidden')" class="block font-label-caps uppercase text-on-surface/70 hover:text-primary-fixed-dim">Posts</a>
```

- [ ] **Step 3: Add the teaser section immediately before `<section id="contact">`**

```html
<!-- ════════════════════════════════════
     07. FIELD LOGS (Posts teaser)
════════════════════════════════════ -->
<section id="posts-teaser-section" class="py-xl border-t border-amber-500/10" hidden>
  <div class="max-w-7xl mx-auto px-margin">
    <div class="mb-lg flex justify-between items-end flex-wrap gap-md">
      <div>
        <span class="font-label-caps scramble text-label-caps uppercase tracking-widest" style="color:#fbbc00">07. FIELD_NOTES</span>
        <h2 class="font-headline-xl text-headline-xl text-on-surface mt-2">Writing</h2>
      </div>
      <a href="posts.html"
         class="inline-flex items-center gap-2 border border-primary-container/30 px-lg py-md font-label-caps uppercase tracking-widest text-primary-fixed-dim hover:bg-primary-container/10 transition-all"
         style="color:#fbbc00">
        <span class="material-symbols-outlined text-[18px]">article</span>
        All Posts
      </a>
    </div>
    <div id="posts-teaser" class="grid grid-cols-1 md:grid-cols-3 gap-gutter"></div>
  </div>
</section>
```

- [ ] **Step 3b: Renumber the Contact section**

The Contact section's kicker is already `07. OPEN_PROTOCOL`, so inserting `07. FIELD_NOTES`
above it puts two adjacent sections at 07. In `index.html` (around line 738), change Contact's
kicker to `08. OPEN_PROTOCOL`. Change only that number.

Final sequence: `01. EVOLUTION_LOG`, `02. VERIFIED_CERTS`, `03. CAPABILITY_MATRIX`,
`04. ACTIVE_DEPLOYMENTS`, `05. TEMPORAL_LOGS`, `06. CURRENTLY_PROCESSING`,
`07. FIELD_NOTES`, `08. OPEN_PROTOCOL`.

- [ ] **Step 4: Add the teaser renderer**

Inside the same `<script>` block that renders projects, immediately after the closing `}` of the `if (pgEl && window.PROJECTS) { … }` block (line 1257), add:

```js
  // ── Posts teaser ──────────────────────────────────────────────
  var ptEl = document.getElementById('posts-teaser');
  var ptSection = document.getElementById('posts-teaser-section');
  if (ptEl && ptSection && window.POSTS && window.POSTS.length) {
    ptSection.hidden = false;
    ptEl.innerHTML = window.POSTS.slice(0, 3).map(function (p) {
      var tags = p.tags.slice(0, 3).map(function (t) {
        return '<span class="thermal-chip px-2 py-1 text-[10px] font-bold">' + t + '</span>';
      }).join('');
      return '<a href="' + p.url + '" class="glass-card glow-hover transition-all p-md block space-y-2">'
        + '<span class="font-mono text-[10px] tracking-widest" style="color:#fbbc00">' + p.categoryName + '</span>'
        + '<h3 class="font-headline-md text-on-surface" style="font-size:19px">' + p.title + '</h3>'
        + '<p class="font-mono text-[10px] text-on-surface/45">' + p.date + ' · ' + p.readingTime + ' MIN READ</p>'
        + '<p class="text-sm text-on-surface-variant">' + p.summary + '</p>'
        + '<div class="flex flex-wrap gap-1 pt-2">' + tags + '</div></a>';
    }).join('');
  }
```

The section starts with `hidden` and is only revealed when posts exist, so a missing or empty `posts-index.js` degrades to nothing rather than an empty heading.

- [ ] **Step 5: Add the "Read post" button to project cards**

In `index.html`, replace the `var caseStudy = …` assignment (line 1237–1239) with:

```js
      var links = [];
      if (p.caseStudyUrl) {
        links.push('<a href="' + p.caseStudyUrl + '" class="flex items-center gap-1 px-3 py-1 font-label-caps text-[10px] uppercase font-bold transition-all hover:shadow-[0_0_14px_rgba(219,230,255,0.3)]" style="background:rgba(219,230,255,0.08);border:1px solid rgba(219,230,255,0.2);color:#dbe6ff"><span class="material-symbols-outlined text-[13px]">article</span> Read Case Study</a>');
      }
      var postUrl = window.POSTS_BY_PROJECT && window.POSTS_BY_PROJECT[p.title];
      if (postUrl) {
        links.push('<a href="' + postUrl + '" class="flex items-center gap-1 px-3 py-1 font-label-caps text-[10px] uppercase font-bold transition-all hover:shadow-[0_0_14px_rgba(255,191,0,0.3)]" style="background:rgba(255,191,0,0.08);border:1px solid rgba(255,191,0,0.25);color:#fbbc00"><span class="material-symbols-outlined text-[13px]">edit_note</span> Read Post</a>');
      }
      var caseStudy = links.length
        ? '<div class="flex items-center gap-2 pt-3 flex-wrap">' + links.join('') + '</div>'
        : '';
```

- [ ] **Step 6: Verify in the browser**

Open `index.html`. Expected:
- `Posts` appears in the desktop nav and the mobile menu
- A `07. FIELD_NOTES` / `Writing` section sits above Contact with one card
- The **Cantonese STT Benchmark** project card shows an amber **Read Post** button
- Zero console errors

- [ ] **Step 7: Commit**

```bash
git add index.html
git commit -m "feat: surface posts on the homepage nav, teaser and project cards"
```

---

### Task 9: Collapsible sidebar

**Files:**
- Create: `posts-nav.js`
- Modify: `posts.css` (replace the placeholder hiding rule from Task 5)

**Interfaces:**
- Consumes: `#post-sidebar`, `#post-chev`, `#post-scrim`, `.post-side-group`, `.post-side-cat` from the Task 5 template and the Task 6 `sidebarHtml`
- Produces: `localStorage` key `postsSidebarCollapsed` (`"1"` / `"0"`)

- [ ] **Step 1: Remove the placeholder rule from `posts.css`**

Delete these two lines added at the end of Task 5:

```css
.post-sidebar, .post-chev, .post-scrim, .post-toc,
.post-sheet, .post-sheet-bar, .post-sheet-scrim { display: none; }
.post-shell { grid-template-columns: minmax(0, 1fr); }
```

Replace with:

```css
.post-toc, .post-sheet, .post-sheet-bar, .post-sheet-scrim { display: none; }
```

(The TOC rail is enabled in Task 10, the sheet in Task 11.)

- [ ] **Step 2: Append sidebar styles to `posts.css`**

```css
/* ══ sidebar ══ */
.post-sidebar { min-width: 0; overflow: hidden; transition: opacity .2s ease; }
.post-side-label { font-family: "JetBrains Mono", monospace; font-size: 10px;
  letter-spacing: .16em; color: rgba(219,230,255,.35); margin-bottom: 12px; }
.post-side-group { margin-bottom: 4px; }
.post-side-cat {
  display: flex; align-items: center; gap: 8px; width: 100%; cursor: pointer;
  background: none; border: 0; border-bottom: 1px solid rgba(219,230,255,.07);
  padding: 9px 0; text-align: left; font-family: "JetBrains Mono", monospace;
  font-size: 11px; letter-spacing: .12em; color: var(--post-amber);
}
.post-side-caret { transition: transform .18s ease; font-size: 10px; }
.post-side-group.is-open .post-side-caret { transform: rotate(90deg); }
.post-side-name { flex: 1; }
.post-side-count { color: rgba(219,230,255,.4); font-size: 10px; }
.post-side-list { display: none; padding: 6px 0 8px; }
.post-side-group.is-open .post-side-list { display: block; }
.post-side-item {
  display: block; font-family: Inter, sans-serif; font-size: 13px; line-height: 1.4;
  color: rgba(219,230,255,.55); text-decoration: none; padding: 6px 10px; margin-bottom: 2px;
  border-left: 2px solid rgba(219,230,255,.12); border-radius: 0 3px 3px 0;
}
.post-side-item:hover { color: #f2f6ff; }
.post-side-item.is-current { color: #f2f6ff; border-left-color: var(--post-amber);
  background: rgba(255,191,0,.09); }

/* chevron tab — rides the sidebar's outer edge */
.post-chev {
  position: fixed; top: 50%; transform: translateY(-50%); z-index: 45; cursor: pointer;
  width: 18px; height: 52px; display: flex; align-items: center; justify-content: center;
  background: #0d1730; border: 1px solid rgba(255,191,0,.32); border-left: 0;
  border-radius: 0 5px 5px 0; color: var(--post-amber); font-size: 14px; line-height: 1;
  padding: 0; transition: left .28s ease, background .15s;
  left: calc((100vw - min(1400px, 100vw)) / 2 + 32px + var(--post-sidebar-w) - 18px);
}
.post-chev:hover { background: rgba(255,191,0,.18); }

.post-scrim { position: fixed; inset: 64px 0 0 0; z-index: 38; background: rgba(2,6,18,.55); }

/* collapsed: width zero, nothing shown — no icon rail */
.post-shell.is-collapsed { grid-template-columns: 0 minmax(0, 1fr) var(--post-toc-w); }
.post-shell.is-collapsed > .post-sidebar { opacity: 0; pointer-events: none; }
.post-shell.is-collapsed .post-chev { left: 0; }

/* expanded below 1280: overlay rather than push, so the article never reflows */
@media (max-width: 1279px) {
  .post-shell { grid-template-columns: 0 minmax(0, 1fr) var(--post-toc-w); }
  .post-shell > .post-sidebar { opacity: 0; pointer-events: none; }
  .post-shell.is-open > .post-sidebar {
    opacity: 1; pointer-events: auto; position: fixed; left: 0; top: 64px; bottom: 0;
    width: 260px; z-index: 42; background: #0d1730; padding: 20px 18px;
    border-right: 1px solid rgba(255,191,0,.3); box-shadow: 8px 0 30px rgba(0,0,0,.6);
    overflow-y: auto;
  }
  .post-chev { left: 0; }
  .post-shell.is-open .post-chev { left: 260px; }
}

@media (max-width: 1023px) {
  .post-shell { grid-template-columns: minmax(0, 1fr); padding: 28px 20px 96px; }
  .post-chev { display: none; }
  .post-shell.is-open > .post-sidebar { display: none; }
  .post-scrim { display: none; }
  .post-panel { padding: 24px 20px; }
  .post-title { font-size: 30px; }
}
```

- [ ] **Step 3: Create `posts-nav.js` with the sidebar behaviour**

```js
/* Post page navigation chrome. Every block is independently guarded so a
   failure in one feature cannot take down the others or the page. */
(function () {
  'use strict';

  var STORAGE_KEY = 'postsSidebarCollapsed';
  var WIDE = 1280;

  function readCollapsed() {
    try {
      var stored = localStorage.getItem(STORAGE_KEY);
      if (stored === '1') return true;
      if (stored === '0') return false;
    } catch (e) { /* private mode — fall through to the default */ }
    return window.innerWidth < WIDE;
  }

  function writeCollapsed(value) {
    try { localStorage.setItem(STORAGE_KEY, value ? '1' : '0'); } catch (e) { /* ignore */ }
  }

  // ── sidebar collapse ────────────────────────────────────────────
  try {
    var shell = document.querySelector('.post-shell');
    var chev = document.getElementById('post-chev');
    var scrim = document.getElementById('post-scrim');

    if (shell && chev) {
      var narrow = function () { return window.innerWidth < WIDE; };

      var sync = function () {
        var open = narrow() ? shell.classList.contains('is-open')
                            : !shell.classList.contains('is-collapsed');
        chev.innerHTML = open ? '&lsaquo;' : '&rsaquo;';
        chev.setAttribute('aria-expanded', String(open));
        if (scrim) scrim.hidden = !(narrow() && shell.classList.contains('is-open'));
      };

      if (readCollapsed()) shell.classList.add('is-collapsed');

      chev.addEventListener('click', function () {
        if (narrow()) {
          shell.classList.toggle('is-open');
        } else {
          shell.classList.toggle('is-collapsed');
          writeCollapsed(shell.classList.contains('is-collapsed'));
        }
        sync();
      });

      if (scrim) scrim.addEventListener('click', function () {
        shell.classList.remove('is-open');
        sync();
      });

      window.addEventListener('resize', sync);
      sync();
    }
  } catch (e) { /* sidebar unavailable — page still reads fine */ }

  // ── sidebar category accordions ─────────────────────────────────
  try {
    var groups = document.querySelectorAll('.post-side-group');
    Array.prototype.forEach.call(groups, function (group) {
      var button = group.querySelector('.post-side-cat');
      if (!button) return;
      button.addEventListener('click', function () {
        var wasOpen = group.classList.contains('is-open');
        Array.prototype.forEach.call(groups, function (g) {
          g.classList.remove('is-open');
          var b = g.querySelector('.post-side-cat');
          if (b) b.setAttribute('aria-expanded', 'false');
        });
        if (!wasOpen) {
          group.classList.add('is-open');
          button.setAttribute('aria-expanded', 'true');
        }
      });
    });
  } catch (e) { /* accordions unavailable — links still render */ }
}());
```

- [ ] **Step 4: Rebuild and verify**

Run: `npm run build:posts`
Open `post-cantonese-stt-benchmark.html` in a browser at ≥1280px width. Expected:
- Sidebar visible with `AI ENGINEERING` expanded and the current post highlighted
- Chevron `‹` sits on the sidebar's right edge; clicking collapses to zero width and flips to `›`
- Reload — the collapsed state persists
- Narrow the window below 1280px — sidebar auto-hides, chevron parks at the left edge; clicking it overlays the sidebar with a scrim and the article does **not** reflow
- Below 1024px the chevron disappears entirely

- [ ] **Step 5: Commit**

```bash
git add posts.css posts-nav.js post-cantonese-stt-benchmark.html posts.html
git commit -m "feat: collapsible post sidebar with chevron and overlay behaviour"
```

---

### Task 10: TOC rail with scroll-spy

**Files:**
- Modify: `posts.css` (append; remove `.post-toc` from the hidden list)
- Modify: `posts-nav.js` (append)

**Interfaces:**
- Consumes: `#post-toc`, `.post-toc-link` from the Task 5 template and Task 6 `tocHtml`
- Produces: sets `.is-active` on the current `.post-toc-link`; updates `#sheet-current` text (consumed by Task 11)

- [ ] **Step 1: Enable the TOC in `posts.css`**

Change the hidden-elements rule to drop `.post-toc`:

```css
.post-sheet, .post-sheet-bar, .post-sheet-scrim { display: none; }
```

- [ ] **Step 2: Append TOC styles to `posts.css`**

```css
/* ══ TOC rail ══ */
.post-toc { position: sticky; top: 96px; align-self: start; max-height: calc(100vh - 128px);
  overflow-y: auto; min-width: 0; }
.post-toc-head { font-family: "JetBrains Mono", monospace; font-size: 10px; letter-spacing: .16em;
  color: rgba(219,230,255,.5); padding-bottom: 8px; margin-bottom: 10px;
  border-bottom: 1px solid var(--post-line); }
.post-toc-list { display: flex; flex-direction: column; }
.post-toc-link {
  font-family: Inter, sans-serif; font-size: 13px; line-height: 1.45; text-decoration: none;
  color: rgba(219,230,255,.5); padding: 5px 10px; margin-bottom: 2px;
  border-left: 2px solid rgba(219,230,255,.12); transition: color .15s, border-color .15s;
}
.post-toc-link:hover { color: #f2f6ff; }
.post-toc-l3 { padding-left: 22px; font-size: 12px; }
.post-toc-link.is-active { color: var(--post-amber); border-left-color: var(--post-amber); }

@media (max-width: 1023px) { .post-toc { display: none; } }
```

- [ ] **Step 3: Append the scroll-spy to `posts-nav.js`**

Insert before the final `}());`:

```js
  // ── TOC scroll-spy ──────────────────────────────────────────────
  try {
    var tocLinks = document.querySelectorAll('.post-toc-link');
    var barCurrent = document.getElementById('sheet-current');

    if (tocLinks.length && 'IntersectionObserver' in window) {
      var byId = {};
      Array.prototype.forEach.call(tocLinks, function (link) {
        byId[link.getAttribute('href').slice(1)] = link;
      });

      var headings = Object.keys(byId)
        .map(function (id) { return document.getElementById(id); })
        .filter(Boolean);

      var setActive = function (id) {
        Array.prototype.forEach.call(tocLinks, function (l) { l.classList.remove('is-active'); });
        var link = byId[id];
        if (!link) return;
        link.classList.add('is-active');
        if (barCurrent) barCurrent.textContent = link.textContent;
      };

      var visible = new Set();
      var observer = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        });
        // Pick the earliest heading currently on screen; if none, the last one passed.
        var current = headings.filter(function (h) { return visible.has(h.id); })[0];
        if (!current) {
          var passed = headings.filter(function (h) { return h.getBoundingClientRect().top < 120; });
          current = passed[passed.length - 1];
        }
        if (current) setActive(current.id);
      }, { rootMargin: '-88px 0px -70% 0px', threshold: 0 });

      headings.forEach(function (h) { observer.observe(h); });
    }
  } catch (e) { /* scroll-spy unavailable — TOC links still work as anchors */ }
```

- [ ] **Step 4: Rebuild and verify**

Run: `npm run build:posts`
Open the post at ≥1280px. Expected:
- TOC rail on the right listing `Why Cantonese is hard`, `The five providers`, `Rate limits worth knowing` (indented), `Method`, `Results`, `What I would do differently`
- Scrolling highlights the current entry in amber
- Clicking an entry jumps to the heading, which lands clear of the sticky nav (`scroll-margin-top: 96px`)
- Disable JavaScript and reload — the TOC still renders and its links still jump

- [ ] **Step 5: Commit**

```bash
git add posts.css posts-nav.js post-cantonese-stt-benchmark.html
git commit -m "feat: sticky TOC rail with scroll-spy"
```

---

### Task 11: Mobile bottom sheet

**Files:**
- Modify: `posts.css` (append; remove the sheet-hiding rule)
- Modify: `posts-nav.js` (append)

**Interfaces:**
- Consumes: `#sheet-bar`, `#post-sheet`, `#sheet-scrim`, `#seg-sections`, `#seg-posts`, `#sheet-filter`, `#sheet-filter-input`, `#sheet-scroll` from the Task 5 template; `window.POSTS`, `window.POST_CATEGORIES` from `posts-index.js`; `.post-toc-link` from Task 10
- Produces: no new interfaces

- [ ] **Step 1: Remove the sheet-hiding rule from `posts.css`**

Delete:

```css
.post-sheet, .post-sheet-bar, .post-sheet-scrim { display: none; }
```

- [ ] **Step 2: Append sheet styles to `posts.css`**

```css
/* ══ mobile bottom sheet ══ */
.post-sheet-bar, .post-sheet, .post-sheet-scrim { display: none; }

@media (max-width: 1023px) {
  .post-sheet-bar {
    display: flex; position: fixed; left: 0; right: 0; bottom: 0; z-index: 60;
    align-items: center; justify-content: space-between; gap: 12px;
    height: 56px; padding: 0 18px; cursor: pointer; width: 100%;
    background: rgba(13,23,48,.97); backdrop-filter: blur(10px);
    border: 0; border-top: 1px solid rgba(255,191,0,.3); text-align: left;
  }
  .post-sheet-bar-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .post-sheet-bar-label { font-family: "JetBrains Mono", monospace; font-size: 9px;
    letter-spacing: .16em; color: rgba(219,230,255,.45); }
  .post-sheet-bar-current { font-family: "Space Grotesk", Inter, sans-serif; font-size: 14px;
    color: #f2f6ff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .post-sheet-caret { color: var(--post-amber); font-size: 13px; }

  .post-sheet-scrim { display: block; position: fixed; inset: 0; z-index: 61;
    background: rgba(2,6,18,.62); }

  .post-sheet {
    display: flex; flex-direction: column; position: fixed; left: 0; right: 0; bottom: 0;
    z-index: 62; max-height: 74%; padding: 10px 0 0;
    background: #0d1730; border-top: 1px solid rgba(255,191,0,.35);
    border-radius: 12px 12px 0 0; box-shadow: 0 -12px 34px rgba(0,0,0,.6);
  }
  .post-sheet[hidden] { display: none; }
  .post-sheet-grab { width: 34px; height: 4px; border-radius: 2px;
    background: rgba(219,230,255,.28); margin: 0 auto 12px; flex: none; }
  .post-sheet-seg { display: flex; gap: 6px; padding: 0 16px 12px; flex: none; }
  .post-sheet-seg button {
    flex: 1; cursor: pointer; padding: 9px 0; border-radius: 4px;
    font-family: "JetBrains Mono", monospace; font-size: 10px; letter-spacing: .1em;
    color: rgba(219,230,255,.5); background: rgba(219,230,255,.05);
    border: 1px solid rgba(219,230,255,.12);
  }
  .post-sheet-seg button.is-on { color: var(--post-amber);
    background: rgba(255,191,0,.12); border-color: rgba(255,191,0,.4); }
  .post-sheet-filter { padding: 0 16px 10px; flex: none; }
  .post-sheet-filter[hidden] { display: none; }
  .post-sheet-filter input {
    width: 100%; box-sizing: border-box; padding: 9px 12px; border-radius: 4px;
    background: rgba(2,6,18,.7); border: 1px solid rgba(219,230,255,.14);
    color: var(--post-body); font-family: Inter, sans-serif; font-size: 14px;
  }
  .post-sheet-scroll { overflow-y: auto; padding: 0 16px 24px; flex: 1; }

  .sheet-sec { display: block; font-size: 15px; color: rgba(219,230,255,.62);
    padding: 11px 12px; border-radius: 4px; margin-bottom: 4px; text-decoration: none;
    border: 1px solid transparent; }
  .sheet-sec.lvl3 { margin-left: 16px; font-size: 13.5px; color: rgba(219,230,255,.45); }
  .sheet-sec.is-active { color: #f2f6ff; background: rgba(255,191,0,.11);
    border-color: rgba(255,191,0,.35); }

  .sheet-cat { display: flex; align-items: center; gap: 9px; width: 100%; cursor: pointer;
    background: none; border: 0; border-bottom: 1px solid rgba(219,230,255,.07);
    padding: 12px 0; text-align: left; font-family: "JetBrains Mono", monospace;
    font-size: 11px; letter-spacing: .12em; color: var(--post-amber); }
  .sheet-cat-caret { transition: transform .18s ease; font-size: 10px; }
  .sheet-group.is-open .sheet-cat-caret { transform: rotate(90deg); }
  .sheet-cat-name { flex: 1; }
  .sheet-cat-count { color: rgba(219,230,255,.4); }
  .sheet-list { display: none; padding: 6px 0 10px; }
  .sheet-group.is-open .sheet-list { display: block; }
  .sheet-post { display: block; font-size: 14.5px; line-height: 1.35; text-decoration: none;
    color: rgba(219,230,255,.6); padding: 9px 12px; margin-bottom: 3px;
    border-left: 2px solid rgba(219,230,255,.12); border-radius: 0 4px 4px 0; }
  .sheet-post.is-current { color: #f2f6ff; border-left-color: var(--post-amber);
    background: rgba(255,191,0,.09); }
  .sheet-empty { font-size: 14px; color: var(--post-dim); padding: 16px 4px; }

  .post-shell { padding-bottom: 84px; }
}
```

- [ ] **Step 3: Append the sheet behaviour to `posts-nav.js`**

Insert before the final `}());`:

```js
  // ── mobile bottom sheet ─────────────────────────────────────────
  try {
    var bar = document.getElementById('sheet-bar');
    var sheet = document.getElementById('post-sheet');
    var sheetScrim = document.getElementById('sheet-scrim');
    var segSections = document.getElementById('seg-sections');
    var segPosts = document.getElementById('seg-posts');
    var filterWrap = document.getElementById('sheet-filter');
    var filterInput = document.getElementById('sheet-filter-input');
    var scrollArea = document.getElementById('sheet-scroll');

    if (bar && sheet && scrollArea) {
      var EXPAND_ALL_MAX = 8;   // at or below this, every category starts open
      var FILTER_MIN = 12;      // above this, the filter box appears
      var tab = 'sections';
      var openCat = null;
      var allPosts = window.POSTS || [];
      var allCats = window.POST_CATEGORIES || [];
      var currentUrl = location.pathname.split('/').pop();
      var currentCat = (allPosts.filter(function (p) { return p.url === currentUrl; })[0] || {}).category || null;

      var escapeHtml = function (s) {
        return String(s).replace(/[&<>"]/g, function (c) {
          return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
        });
      };

      var renderSections = function () {
        var links = document.querySelectorAll('.post-toc-link');
        if (!links.length) return '<div class="sheet-empty">No sections in this post.</div>';
        return Array.prototype.map.call(links, function (l) {
          var lvl = l.classList.contains('post-toc-l3') ? ' lvl3' : '';
          var active = l.classList.contains('is-active') ? ' is-active' : '';
          return '<a class="sheet-sec' + lvl + active + '" href="' + l.getAttribute('href') + '">'
            + escapeHtml(l.textContent) + '</a>';
        }).join('');
      };

      var renderPosts = function (query) {
        var q = (query || '').trim().toLowerCase();
        var expandAll = allPosts.length <= EXPAND_ALL_MAX;
        var html = '';
        var matched = 0;

        allCats.forEach(function (cat) {
          var inCat = allPosts.filter(function (p) {
            return p.category === cat.dir && (!q || p.title.toLowerCase().indexOf(q) !== -1);
          });
          if (!inCat.length) return;
          matched += inCat.length;
          var open = q ? true : (expandAll || (openCat === null ? cat.dir === currentCat : openCat === cat.dir));
          html += '<div class="sheet-group' + (open ? ' is-open' : '') + '" data-cat="' + cat.dir + '">'
            + '<button type="button" class="sheet-cat" aria-expanded="' + open + '">'
            + '<span class="sheet-cat-caret">&#9656;</span>'
            + '<span class="sheet-cat-name">' + escapeHtml(cat.name) + '</span>'
            + '<span class="sheet-cat-count">' + inCat.length + '</span></button>'
            + '<div class="sheet-list">'
            + inCat.map(function (p) {
                return '<a class="sheet-post' + (p.url === currentUrl ? ' is-current' : '') + '" href="'
                  + p.url + '">' + escapeHtml(p.title) + '</a>';
              }).join('')
            + '</div></div>';
        });

        return matched ? html : '<div class="sheet-empty">No posts match that filter.</div>';
      };

      var render = function () {
        if (tab === 'sections') {
          if (filterWrap) filterWrap.hidden = true;
          scrollArea.innerHTML = renderSections();
        } else {
          if (filterWrap) filterWrap.hidden = allPosts.length <= FILTER_MIN;
          scrollArea.innerHTML = renderPosts(filterInput ? filterInput.value : '');
        }
      };

      var setOpen = function (open) {
        sheet.hidden = !open;
        if (sheetScrim) sheetScrim.hidden = !open;
        bar.setAttribute('aria-expanded', String(open));
        if (open) render();
      };

      bar.addEventListener('click', function () { setOpen(sheet.hidden); });
      if (sheetScrim) sheetScrim.addEventListener('click', function () { setOpen(false); });

      if (segSections) segSections.addEventListener('click', function () {
        tab = 'sections';
        segSections.classList.add('is-on');  segSections.setAttribute('aria-selected', 'true');
        if (segPosts) { segPosts.classList.remove('is-on'); segPosts.setAttribute('aria-selected', 'false'); }
        render();
      });

      if (segPosts) segPosts.addEventListener('click', function () {
        tab = 'posts';
        segPosts.classList.add('is-on');  segPosts.setAttribute('aria-selected', 'true');
        if (segSections) { segSections.classList.remove('is-on'); segSections.setAttribute('aria-selected', 'false'); }
        render();
      });

      if (filterInput) filterInput.addEventListener('input', function () { render(); });

      scrollArea.addEventListener('click', function (event) {
        var catBtn = event.target.closest ? event.target.closest('.sheet-cat') : null;
        if (catBtn) {
          var group = catBtn.parentNode;
          openCat = group.classList.contains('is-open') ? '' : group.getAttribute('data-cat');
          render();
          return;
        }
        if (event.target.closest && event.target.closest('.sheet-sec')) setOpen(false);
      });

      setOpen(false);
    }
  } catch (e) { /* sheet unavailable — nav still reachable via the listing page */ }
```

- [ ] **Step 4: Rebuild and verify at 420px**

Run: `npm run build:posts`
Open the post and set the viewport to 420px wide. Expected:
- No sidebar, no TOC rail, no chevron
- A bottom bar showing `ON THIS PAGE` and the current section
- Tapping it slides up a sheet with two segments; `ALL POSTS (1)` switches lists
- With one post the single category is expanded and no filter box shows
- The sheet does not exceed 74% of the screen and scrolls internally
- Tapping a section closes the sheet and jumps to the heading

- [ ] **Step 5: Commit**

```bash
git add posts.css posts-nav.js post-cantonese-stt-benchmark.html posts.html
git commit -m "feat: mobile bottom sheet with section picker and post browser"
```

---

### Task 12: Dev server, launch config, and publish integration

**Files:**
- Create: `scripts/dev-server.mjs`
- Modify: `.claude/launch.json`
- Modify: `publish.bat`

**Interfaces:**
- Consumes: `build` from `scripts/build-posts.mjs`
- Produces: `npm run dev` on port 4173

- [ ] **Step 1: Create `scripts/dev-server.mjs`**

```js
#!/usr/bin/env node
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { watch } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from './build-posts.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 4173;

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.md': 'text/plain; charset=utf-8',
};

const RELOAD_SNIPPET = `<script>
new EventSource('/__reload').onmessage = function () { location.reload(); };
</script>`;

const clients = new Set();

async function rebuild(reason) {
  try {
    const { written } = await build(ROOT, { dev: true });
    console.log(`  rebuilt ${written.length} file(s) — ${reason}`);
    for (const res of clients) res.write('data: reload\n\n');
  } catch (err) {
    console.error(`\n  BUILD FAILED — ${reason}\n${err.message}\n`);
  }
}

createServer(async (req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);

  if (url === '/__reload') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    res.write('\n');
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }

  const rel = url === '/' ? 'index.html' : url.replace(/^\/+/, '');
  const file = join(ROOT, rel);

  try {
    const info = await stat(file);
    if (info.isDirectory()) throw new Error('directory');
    const ext = extname(file).toLowerCase();
    let body = await readFile(file);
    if (ext === '.html') body = Buffer.concat([body, Buffer.from(RELOAD_SNIPPET)]);
    res.writeHead(200, { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(`404 — ${rel}`);
  }
}).listen(PORT, async () => {
  await rebuild('startup');

  let pending = null;
  const onChange = (label) => () => {
    clearTimeout(pending);
    pending = setTimeout(() => rebuild(label), 120);  // coalesce editor multi-writes
  };

  watch(join(ROOT, 'posts'), { recursive: true }, onChange('posts/'));
  watch(join(ROOT, 'scripts', 'templates'), { recursive: true }, onChange('templates/'));

  console.log(`\n  Dev server  http://localhost:${PORT}/`);
  console.log(`  Posts       http://localhost:${PORT}/posts.html`);
  console.log(`  Watching posts/ and scripts/templates/ — Ctrl+C to stop\n`);
});
```

- [ ] **Step 2: Update `.claude/launch.json`**

```json
{
  "version": "0.0.1",
  "configurations": [
    {
      "name": "site",
      "runtimeExecutable": "node",
      "runtimeArgs": ["scripts/dev-server.mjs"],
      "port": 4173
    }
  ]
}
```

- [ ] **Step 3: Update `publish.bat`**

Replace the whole file:

```bat
@echo off
echo.
echo  Publishing to darrencwj.github.io ...
echo  ----------------------------------------

call npm run build:posts
if errorlevel 1 (
  echo.
  echo  BUILD FAILED - nothing was committed. Fix the errors above and try again.
  pause
  exit /b 1
)

git add -A index.html content.js projects.js favicon.svg case-study-*.html case-study-*.js *-preview.svg images .gitignore posts scripts posts.css posts-nav.js post-*.html posts.html posts-index.js package.json package-lock.json
git diff --cached --quiet && (echo  No changes to publish. && pause && exit /b)

set /p MSG= Commit message (or press Enter for "update site"):
if "%MSG%"=="" set MSG=update site

git commit -m "%MSG%"
git push

echo.
echo  Done! Your site will be live in ~30 seconds at:
echo  https://darrencwj.github.io/
echo.
pause
```

The `if errorlevel 1` guard is the important part: a failing build stops the publish before anything is staged, so a broken post can never reach the live site.

- [ ] **Step 4: Verify the dev server**

Run: `npm run dev`
Expected output includes `rebuilt 3 file(s) — startup` and the two URLs.
Open `http://localhost:4173/post-cantonese-stt-benchmark.html`.
Edit a heading in `posts/ai-engineering/cantonese-stt-benchmark.md` and save.
Expected: console logs `rebuilt 3 file(s) — posts/` and the browser reloads showing the new heading, with the TOC updated.

- [ ] **Step 5: Verify the build guard in `publish.bat`**

Temporarily break a post (set `project: Nope`), then run `publish.bat`.
Expected: `BUILD FAILED - nothing was committed`, and `git status` shows nothing staged.
Revert the change.

- [ ] **Step 6: Run the full test suite with coverage**

Run: `npm run test:coverage`
Expected: all tests pass; line coverage on `scripts/lib/*.mjs` and `scripts/build-posts.mjs` at or above 80%. If any module is below, add tests for the uncovered branches before committing.

- [ ] **Step 7: Commit**

```bash
git add scripts/dev-server.mjs .claude/launch.json publish.bat
git commit -m "feat: live-reload dev server and build-guarded publish"
```

---

## Deliberately Deferred

The spec's file layout lists `.claude/skills/post/SKILL.md` — a skill capturing post
structure and voice for drafting with Claude. **No task in this plan creates it**, on
purpose: its entire content is voice and structure conventions that can only be written
by reading a post Darren is actually happy with. Writing it now would mean inventing a
voice and then having to undo it.

Write it after the first two or three real posts exist, by extracting what those posts
have in common. Nothing else in this plan depends on it.

## Final Verification

Run through the spec's verification list end to end:

- [ ] `npm run build:posts` — clean build, three files generated
- [ ] `npm test` — all pass; `npm run test:coverage` ≥ 80% on build modules
- [ ] `npm run dev`, open the post — zero console errors
- [ ] Edit a `.md`, save — browser reloads with the change
- [ ] Resize through 1280px and 1024px — layout matches the breakpoint table
- [ ] Chevron collapses the sidebar to zero width; expanding below 1280px overlays with a scrim and does not reflow the article
- [ ] Reload — collapse state persisted
- [ ] At 420px — no sidebar, no TOC rail, bottom bar present; sheet opens, both segments work, accordion opens one category at a time, sheet scrolls internally
- [ ] `posts.html` groups by category; homepage teaser shows the latest posts
- [ ] The Cantonese STT Benchmark project card shows a working **Read Post** button
- [ ] Set a bad `project:` value — build fails with a clear message and commits nothing
- [ ] Disable JS — the TOC still renders and its links jump correctly
- [ ] `git status` clean; `case-study-*.html`, `content.js`, `projects.js`, `tailwind.css` all unmodified (`git diff --stat HEAD~12 -- content.js projects.js tailwind.css case-study-*.html` returns nothing)

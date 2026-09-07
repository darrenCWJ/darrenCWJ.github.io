# Posts System — Markdown Articles with Confluence-Style Layout

**Date:** 2026-09-08
**Scope:** New long-form post system: Markdown sources, a local Node build, a post page with
collapsible category sidebar and TOC rail, a listing page, and a homepage teaser.

## Goal

Give the site a place for writing that isn't a full case study — covering both work that can't
be shown as a project (NDA'd, no public repo, still in progress) and standalone pieces that
aren't tied to a project at all. One post type serves both.

Posts are drafted conversationally with Claude, previewed live in the real site styling, and
published through the existing `publish.bat` flow.

## Decisions

| Decision | Choice | Why |
|---|---|---|
| Post role | One type; optional `project` link | Avoids building two systems for one need |
| Authoring format | Markdown + local Node build | Prose in JS string literals is fragile — see `4cf4ca4` |
| Toolchain | Custom ~150-line script + markdown-it | Eleventy would need to own a build that currently doesn't exist |
| Visual style | Dark, reading-tuned (lifted panel) | Keeps brand; fixes amber-on-navy readability |
| Callout syntax | GitHub alerts (`> [!NOTE]`) | Also renders correctly in the GitHub repo view |
| Categories | Folder = category, tags = cross-cutting | A folder can't be typo'd into a duplicate category |
| Navigation | Collapsible sidebar tree + TOC rail | Confluence model; collapse resolves the column conflict |
| Mobile | Bottom-sheet section picker | Thumb zone; dropdowns degrade badly on long lists |
| Existing case studies | Left untouched | Their scroll-driven pipeline animation can't survive Markdown |
| Build location | Local PC, via `publish.bat` | Keeps deploys a file copy — essentially unbreakable |

## Files

### New — authored

```
posts/
  categories.json                       category display names, order, blurbs
  ai-engineering/<slug>.md
  data-platform/<slug>.md
  automation/<slug>.md
images/posts/<slug>/*.png               already covered by publish.bat's `images` glob
scripts/
  build-posts.mjs                       the build
  dev-server.mjs                        watch + live reload
  templates/post.html
  templates/listing.html
package.json
.claude/skills/post/SKILL.md            post structure + voice, for drafting with Claude
```

### New — generated, committed

```
post-<slug>.html                        one per post, TOC pre-rendered
posts.html                              listing page
posts-index.js                          window.POSTS = [...]
```

Post pages sit at the repo root as `post-<slug>.html`, matching the existing
`case-study-<name>.html` convention, so relative paths to `tailwind.css` and `images/`
are identical to what the case studies already use.

### Changed

- `index.html` — `Posts` nav item (desktop + mobile menu); `#posts-teaser` section rendering
  the latest 3 from `posts-index.js`; project-card renderer gains a "Read post" button when
  `POSTS_BY_PROJECT[title]` exists
- `publish.bat` — run `npm run build:posts` before `git add`; widen the explicit add list to
  include `posts/ scripts/ post-*.html posts.html posts-index.js package*.json`
- `.claude/launch.json` — replace `python -m http.server 4173` with `node scripts/dev-server.mjs`
- `.gitignore` — add `node_modules/`

**`projects.js` is not modified.** The project↔post link is declared once, in the post's
`project:` front-matter, and the build emits the reverse lookup. A hand-maintained `postUrl`
field would be a second source of truth for the same fact and could drift out of sync.

### `posts-index.js` shape

```js
window.POSTS = [
  { slug, title, summary, category, categoryName, date, updated,
    tags: [], cover, readingTime, url, project }
];                                    // newest first
window.POST_CATEGORIES = [ { dir, name, blurb, count } ];
window.POSTS_BY_PROJECT = { "Cantonese STT Benchmark": "post-cantonese-stt-benchmark.html" };
```

## Dependencies

Dev-only, installed into `node_modules/` (gitignored). Versions below were checked against
the npm registry while writing this spec and confirmed mutually compatible.

| Package | Version | Role |
|---|---|---|
| `markdown-it` | 15.0.1 | Markdown → HTML |
| `markdown-it-anchor` | 10.0.0 | Heading IDs for TOC (peers `markdown-it: *`) |
| `markdown-it-github-alerts` | 1.0.1 | `> [!NOTE]` callout panels |
| `gray-matter` | 4.0.3 | Front-matter parsing |
| `shiki` | 4.4.3 | Build-time syntax highlighting (needs Node ≥20; local is v24.14.1) |

The dev server uses only Node built-ins — `node:http`, `fs.watch({recursive:true})`, and SSE
for reload. No extra dependency.

Because shiki highlights at build time, **no syntax-highlighting JS ships to the browser**.
The tradeoff: a new language in a post requires registering that language in the build.

## Post Format

### Front-matter

```yaml
---
title:   Benchmarking Cantonese STT across five providers
date:    2026-05-14
updated: 2026-09-02          # optional — drives the UPDATED chip
summary: What happened when I ran the same 40 minutes of audio through
         Google, ElevenLabs, Whisper, faster-whisper and Tencent.
tags:    [WHISPER, BENCHMARK, SPEECH AI]
cover:   images/posts/cantonese-stt-benchmark/wer-chart.png   # optional
project: Cantonese STT Benchmark    # optional — must match a projects.js title
draft:   false                       # optional, default false
---
```

- **No `slug` field** — derived from the filename, so it cannot disagree with itself
- **No `category` field** — derived from the parent folder
- **No `readingTime` field** — computed from word count at 200 wpm
- **`draft: true`** is skipped entirely: not written, not indexed. Unfinished posts are safe to commit
- **`cover`** is optional; absent, the page falls back to the CSS pattern background used by case studies

### Markdown extensions

Callouts, using GitHub's own alert syntax:

```markdown
> [!NOTE]
> faster-whisper and Whisper share weights — the gap is pure inference tuning.

> [!WARNING]
> Tencent rate-limits aggressively above 20 concurrent requests.
```

Supported: `NOTE`, `TIP`, `IMPORTANT`, `WARNING`, `CAUTION`.

Images become figures, with the Markdown title slot as the caption:

```markdown
![WER by provider](images/posts/cantonese-stt-benchmark/wer.png "Fig 1. Word error rate")
```

→ `<figure><img loading="lazy" decoding="async" …><figcaption>Fig 1. …</figcaption></figure>`

### Categories

`posts/categories.json` controls display and ordering. A folder without an entry fails the build.

```json
[
  { "dir": "ai-engineering", "name": "AI ENGINEERING", "blurb": "Models, evals, agents." },
  { "dir": "data-platform",  "name": "DATA PLATFORM",  "blurb": "Pipelines and warehouses." },
  { "dir": "automation",     "name": "AUTOMATION",     "blurb": "Things that run themselves." }
]
```

## Visual Style

Dark and reading-tuned — the site's skin, retuned for long-form prose:

- Article sits on a lifted panel `#111c33`, `1px solid rgba(219,230,255,.09)`, capped at ~72ch
- Body text near-white `#e9f0ff`, 17px, line-height 1.75
- `h2`/`h3` white with a 2px amber left rule — **amber is an accent, never the reading colour**
- Alerts use a cool blue `#5b9bff` so they read as UI rather than decoration
- Code blocks on `#070f20`, shiki-highlighted
- Existing nav markup and CSS variables are reused so posts and case studies never drift

## Layout & Responsive Behaviour

Three states. Measured: sidebar 220 + article ~680 + TOC 200 + gaps 64 = **1164px**, so all
three columns fit above 1280. (Material for MkDocs uses 1220px for the same decision.)

| Breakpoint | Sidebar | Article | TOC | Section picker |
|---|---|---|---|---|
| **≥1280px** | expanded, 220px | 3-col | right rail, 200px | — |
| **1024–1279px** | **collapsed to 0** — chevron tab only | wider | right rail | — |
| **<1024px** | hidden; site nav via ☰ | full width | hidden | bottom sheet |

**Chevron control.** A tab on the sidebar's outer edge that rides with it — `‹` collapses,
`›` restores. Always visible, so the sidebar can't be lost.

**Collapsed means empty.** No icon rail, no category initials, no boxes — width 0, opacity 0.

**Expanding at <1280px overlays** the article (`position:absolute`, `z-index:5`, plus a
dismissable scrim) rather than pushing it. A sidebar that pushed would make the narrow case
worse, not better, by reflowing the reading column.

**Collapse state persists** in `localStorage`, defaulting to expanded ≥1280px and collapsed
below. Applies only ≥1024px.

**Breadcrumb is kept on mobile** — small-screen orientation.

### Mobile bottom sheet

One thumb-zone control with two segments: **On this page** (sections) and **All posts (n)**.
This leaves ☰ at top-left doing only site nav (Works, Experience, Certs, Connect).

Bottom rather than top because the bar sits in the thumb-reachable zone, a sheet gives far
more room than a dropdown for a long list, and the article stays visible behind it.

Scaling behaviour, all verified in the prototype:

| Library size | Categories expanded | Filter box |
|---|---|---|
| ≤ 8 posts | **all** — collapsing is friction when there's little to show | hidden |
| > 8 posts | only the current post's category | hidden |
| > 12 posts | only the current post's category | **shown** |

- Categories are accordions showing a post count; opening one closes the others
- Sheet caps at `max-height: 74%` with `overflow-y: auto`, so it never grows past the screen
- The same accordion-with-counts treatment applies to the desktop sidebar, which has the
  identical problem at 30+ posts, just less visibly

## Pages

**Post page** — breadcrumb → title → meta row (published · updated · reading time) → tag chips
→ optional cover → article → prev/next within category.

**`posts.html`** — sidebar + posts grouped under category headings, newest first within each.

**Homepage teaser** — `#posts-teaser` renders the latest 3 from `posts-index.js` and links to
`posts.html`. Hides its own section if `posts-index.js` is missing.

## Build

`scripts/build-posts.mjs`, run by `npm run build:posts`:

```
read posts/**/*.md
  → gray-matter split front-matter / body
  → validate (see below)
  → markdown-it render (anchor, github-alerts, shiki, figure rule)
  → extract TOC from the h2/h3 token stream
  → inject into templates/post.html   → post-<slug>.html
  → collect metadata                  → posts.html + posts-index.js
```

The TOC is **baked into the HTML at build time**, so it works with JS disabled. Only the
scroll-spy highlight is client-side — an `IntersectionObserver`, wrapped so a failure can't
take the page down.

`scripts/dev-server.mjs` serves the repo root, watches `posts/`, `scripts/templates/` and
`posts/categories.json`, rebuilds on change, and pushes an SSE reload. Dev builds only inject
the reload snippet; production output is unchanged.

## Error Handling

| Fails the build | Warns only |
|---|---|
| Missing `title`, `date` or `summary` | No `cover` |
| Malformed YAML front-matter | No tags |
| `project:` matching no `projects.js` title | Post under ~150 words |
| Referenced image not on disk | |
| Two posts resolving to the same slug | |
| Category folder missing from `categories.json` | |

Everything in the left column silently produces a broken page, so it stops the build instead.
Because the build runs locally before `git add`, a failure means nothing is committed — the
live site is never touched.

Runtime fail-safes: the scroll-spy is wrapped in try/catch; the homepage teaser hides its own
section rather than throwing if `posts-index.js` is absent.

## Authoring Workflow

1. In Claude Code: *"help me write up the Cantonese STT benchmark"* — ideas in, draft out
2. Claude writes `posts/ai-engineering/cantonese-stt-benchmark.md`
3. `npm run dev` — live preview of the real post page, rebuilding on save
4. Iterate conversationally; the browser updates on each edit
5. Double-click `publish.bat`

`.claude/skills/post/SKILL.md` captures post structure and voice so drafts come out consistent
without re-explaining each time.

## Not Changing

- The three existing `case-study-*.html` pages and their JS sidecars
- The scroll-driven pipeline animation, radar chart, sparklines, hero particles
- `tailwind.css` (precompiled, checked in) and the Tailwind config
- GitHub Pages hosting mode — stays "deploy from a branch"
- `content.js`
- `projects.js` — the project↔post link is derived from post front-matter, not stored here

## Testing

`node --test` with `node --experimental-test-coverage` (both built into Node 24 — no framework).
Tests are written before the implementation, per the TDD rule.

The build is one pure pipeline, so its stages test cleanly in isolation:

- `parseFrontMatter` — valid, missing fields, malformed YAML, `draft: true`
- `validatePost` — each failing condition in the table above raises; each warning does not
- `renderMarkdown` — all five alert types, figure + caption, code block, table
- `extractToc` — one entry per `h2`/`h3`, `h1` excluded, IDs match the rendered anchors
- `slugFromPath` / `categoryFromPath` — including duplicate-slug detection
- `readingTime` — word count boundaries

**Fixture post** at `scripts/__tests__/fixtures/kitchen-sink.md` exercising every feature.
It lives outside `posts/` deliberately — anything under `posts/` is a real post in a real
category, and a fixture there would either ship publicly or fail the category check.
Assertions: one TOC entry per heading, every alert type present, `figcaption` present, no
literal `undefined` in the output. It doubles as the visual reference page for styling changes.

**Link integrity check** in the build: every `project:` value resolves to a `projects.js`
title, and every image referenced by a post exists on disk.

## Verification

1. `npm run build:posts` — clean build, expected files generated
2. `npm test` — all pass, coverage ≥ 80% on `build-posts.mjs`
3. `npm run dev`, open `post-<slug>.html`, zero console errors
4. Edit a `.md` — browser reloads with the change
5. Resize through 1280 and 1024 — layout matches the breakpoint table
6. Chevron collapses to zero width; expanding below 1280 overlays with a scrim and does not
   reflow the article
7. Reload — collapse state persisted
8. At 420px — no sidebar, no TOC rail, bottom bar present; sheet opens, both segments work,
   accordion opens one category at a time, sheet scrolls internally
9. `posts.html` groups by category; homepage teaser shows the latest 3
10. A project named by a post's `project:` shows a working "Read post" button on the homepage
11. Introduce a bad `project:` value — build fails with a clear message and commits nothing
12. Disable JS — TOC still renders and links jump correctly

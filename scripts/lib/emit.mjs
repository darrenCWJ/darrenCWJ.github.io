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
  const renderLink = (p, stepNum) => {
    const cls = `post-side-item${stepNum != null ? ' is-step' : ''}${p.slug === currentSlug ? ' is-current' : ''}`;
    const num = stepNum != null ? `<span class="post-side-step">${stepNum}</span>` : '';
    return `<a class="${cls}" href="${p.url}">${num}<span class="post-side-title">${escapeHtml(p.data.title)}</span></a>`;
  };

  const groups = categories.map(cat => {
    const inCat = posts.filter(p => p.category === cat.dir);
    if (inCat.length === 0) return '';
    const isCurrent = inCat.some(p => p.slug === currentSlug);

    // Preserve first-seen order across standalone posts and collapsible series trees
    const emittedSeries = new Set();
    const parts = [];
    for (const p of inCat) {
      if (!p.data.series) {
        parts.push(renderLink(p, null));
      } else if (!emittedSeries.has(p.data.series)) {
        emittedSeries.add(p.data.series);
        const inSeries = inCat.filter(s => s.data.series === p.data.series);
        const seriesCurrent = !currentSlug || inSeries.some(s => s.slug === currentSlug);
        parts.push(
          `<div class="post-side-series${seriesCurrent ? ' is-open' : ''}">`
          + `<button type="button" class="post-side-series-head" aria-expanded="${seriesCurrent}">`
          + `<span class="post-side-caret">&#9656;</span>`
          + `<span class="post-side-series-name">${escapeHtml(p.data.series)}</span>`
          + `<span class="post-side-count">${inSeries.length}</span></button>`
          + `<div class="post-side-series-items">${inSeries.map((s, idx) => renderLink(s, idx + 1)).join('')}</div>`
          + `</div>`
        );
      }
    }

    return `<div class="post-side-group${isCurrent ? ' is-open' : ''}">`
      + `<button type="button" class="post-side-cat" aria-expanded="${isCurrent}">`
      + `<span class="post-side-caret">&#9656;</span>`
      + `<span class="post-side-name">${escapeHtml(cat.name)}</span>`
      + `<span class="post-side-count">${inCat.length}</span></button>`
      + `<div class="post-side-list">${parts.join('')}</div></div>`;
  }).join('');
  return `<div class="post-side-label">BROWSE</div>${groups}`;
}

function pagerHtml(post, posts) {
  const siblings = post.data.series
    ? posts.filter(p => p.category === post.category && p.data.series === post.data.series)
    : posts.filter(p => p.category === post.category && !p.data.series);
  const i = siblings.findIndex(p => p.slug === post.slug);
  const prev = siblings[i - 1];
  const next = siblings[i + 1];
  return (prev ? `<a href="${prev.url}">&larr; ${escapeHtml(prev.data.title)}</a>` : '<span></span>')
       + (next ? `<a href="${next.url}">${escapeHtml(next.data.title)} &rarr;</a>` : '<span></span>');
}

export async function renderPostPage(post, ctx) {
  const tpl = await template('post');
  const crumbTrail = post.data.series
    ? `${escapeHtml(post.categoryName)} / ${escapeHtml(post.data.series.toUpperCase())}`
    : escapeHtml(post.categoryName);
  return fill(tpl, {
    title: escapeHtml(post.data.title),
    summary: escapeHtml(post.data.summary),
    url: post.url,
    ogImage: post.data.cover ? `${SITE}/${post.data.cover}` : DEFAULT_OG,
    categoryName: crumbTrail,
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

export function renderIndexJs(posts, categories) {
  const slim = posts.map(p => ({
    slug: p.slug,
    title: p.data.title,
    summary: p.data.summary,
    category: p.category,
    categoryName: p.categoryName,
    series: p.data.series ?? null,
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
    const inCat = posts.filter(p => p.category === cat.dir);
    const items = inCat.map(p => {
      let seriesBadge = '';
      if (p.data.series) {
        const siblings = inCat.filter(s => s.data.series === p.data.series);
        const idx = siblings.findIndex(s => s.slug === p.slug) + 1;
        seriesBadge = `<div class="post-card-series">${escapeHtml(p.data.series)} · ${idx}/${siblings.length}</div>`;
      }
      return `<a class="post-card" href="${p.url}">`
        + seriesBadge
        + `<h3 class="post-card-title">${escapeHtml(p.data.title)}</h3>`
        + `<div class="post-card-meta">${p.data.date} · ${p.readingTime} MIN</div>`
        + `<p class="post-card-summary">${escapeHtml(p.data.summary)}</p></a>`;
    }).join('');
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

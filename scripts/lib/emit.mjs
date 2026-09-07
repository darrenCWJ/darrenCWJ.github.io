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
